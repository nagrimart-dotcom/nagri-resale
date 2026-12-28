-- =============================================================================
-- Nagri Resale — Native Supabase Authentication, Profiles & Super Admin RBAC
-- =============================================================================
-- Run this script in: Supabase Dashboard → SQL Editor → New Query
--
-- Safe to run multiple times (idempotent).
-- Removes any dependency on Firebase Auth; uses native Supabase auth.uid()
-- and verified auth.users rows for server-side authorization.
--
-- Never expose Supabase Service Role / Secret keys in frontend code.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Authorized Super Admin allowlist (managed strictly by Master Super Admin – Owner)
CREATE TABLE IF NOT EXISTS public.authorized_admins (
  email text PRIMARY KEY CHECK (
    email = lower(btrim(email))
    AND email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    AND email <> 'sarvagyamishra70@gmail.com'
  ),
  added_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Drop old Firebase-specific policies if upgrading an existing database
DROP POLICY IF EXISTS "nr_authorized_admins_owner_select" ON public.authorized_admins;
DROP POLICY IF EXISTS "nr_authorized_admins_owner_insert" ON public.authorized_admins;
DROP POLICY IF EXISTS "nr_authorized_admins_owner_delete" ON public.authorized_admins;
DROP POLICY IF EXISTS "nr_authorized_admins_self_check"   ON public.authorized_admins;

ALTER TABLE public.authorized_admins ENABLE ROW LEVEL SECURITY;

-- 2. Server-side authorization helpers (read directly from auth.users — tamper-proof)
CREATE OR REPLACE FUNCTION public.nr_is_verified_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT auth.role() = 'authenticated'
     AND auth.uid() IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM auth.users u
       WHERE u.id = auth.uid()
         AND u.email_confirmed_at IS NOT NULL
     );
$$;

CREATE OR REPLACE FUNCTION public.nr_is_master_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT auth.role() = 'authenticated'
     AND auth.uid() IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM auth.users u
       WHERE u.id = auth.uid()
         AND u.email_confirmed_at IS NOT NULL
         AND lower(u.email) = 'sarvagyamishra70@gmail.com'
     );
$$;

CREATE OR REPLACE FUNCTION public.nr_is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.nr_is_master_super_admin()
      OR EXISTS (
        SELECT 1
        FROM auth.users u
        JOIN public.authorized_admins a ON a.email = lower(u.email)
        WHERE u.id = auth.uid()
          AND u.email_confirmed_at IS NOT NULL
      );
$$;

-- Authoritative RPC called by the frontend to resolve the caller's role server-side
CREATE OR REPLACE FUNCTION public.nr_get_my_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT CASE
    WHEN public.nr_is_master_super_admin() THEN 'master_super_admin'
    WHEN public.nr_is_admin() THEN 'super_admin'
    ELSE 'user'
  END;
$$;

REVOKE ALL ON FUNCTION public.nr_get_my_role() FROM anon;
GRANT EXECUTE ON FUNCTION public.nr_get_my_role() TO authenticated;

-- RLS policies on public.authorized_admins
CREATE POLICY "nr_authorized_admins_owner_select"
ON public.authorized_admins
FOR SELECT
TO authenticated
USING (public.nr_is_master_super_admin());

CREATE POLICY "nr_authorized_admins_self_check"
ON public.authorized_admins
FOR SELECT
TO authenticated
USING (
  public.nr_is_verified_user()
  AND email = lower(COALESCE(auth.jwt() ->> 'email', ''))
);

CREATE POLICY "nr_authorized_admins_owner_insert"
ON public.authorized_admins
FOR INSERT
TO authenticated
WITH CHECK (
  public.nr_is_master_super_admin()
  AND added_by = auth.uid()::text
  AND email <> 'sarvagyamishra70@gmail.com'
);

CREATE POLICY "nr_authorized_admins_owner_delete"
ON public.authorized_admins
FOR DELETE
TO authenticated
USING (
  public.nr_is_master_super_admin()
  AND email <> 'sarvagyamishra70@gmail.com'
);

-- 3. User profiles table (replaces Firestore users/{uid})
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  display_name text NOT NULL DEFAULT '' CHECK (char_length(display_name) <= 120),
  photo_url text NOT NULL DEFAULT '' CHECK (photo_url = '' OR (photo_url ~ '^https://' AND char_length(photo_url) <= 1024)),
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('master_super_admin', 'super_admin', 'user')),
  provider text NOT NULL DEFAULT 'email',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz NOT NULL DEFAULT now()
);

-- Prevent normal users from ever modifying their own role, email, or id
CREATE OR REPLACE FUNCTION public.nr_protect_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'profile id cannot be changed';
  END IF;
  IF NEW.email IS DISTINCT FROM OLD.email AND NOT public.nr_is_master_super_admin() THEN
    NEW.email = OLD.email;
  END IF;
  -- Always compute authoritative role server-side instead of trusting client writes
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    NEW.role = CASE
      WHEN EXISTS (
        SELECT 1 FROM auth.users u
        WHERE u.id = NEW.id AND u.email_confirmed_at IS NOT NULL
          AND lower(u.email) = 'sarvagyamishra70@gmail.com'
      ) THEN 'master_super_admin'
      WHEN EXISTS (
        SELECT 1 FROM auth.users u
        JOIN public.authorized_admins a ON a.email = lower(u.email)
        WHERE u.id = NEW.id AND u.email_confirmed_at IS NOT NULL
      ) THEN 'super_admin'
      ELSE 'user'
    END;
  END IF;
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.nr_protect_profile_fields();

-- Automatically create a profile row whenever a new Supabase Auth user registers
CREATE OR REPLACE FUNCTION public.nr_handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_email text := lower(COALESCE(NEW.email, ''));
  v_name text := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'name'), ''),
    split_part(COALESCE(NEW.email, 'Nagri User'), '@', 1)
  );
  v_photo text := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'avatar_url'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'picture'), ''),
    ''
  );
  v_provider text := COALESCE(NEW.raw_app_meta_data ->> 'provider', 'email');
  v_role text := 'user';
BEGIN
  IF v_photo NOT LIKE 'https://%' THEN
    v_photo := '';
  END IF;

  IF NEW.email_confirmed_at IS NOT NULL THEN
    IF v_email = 'sarvagyamishra70@gmail.com' THEN
      v_role := 'master_super_admin';
    ELSIF EXISTS (SELECT 1 FROM public.authorized_admins a WHERE a.email = v_email) THEN
      v_role := 'super_admin';
    END IF;
  END IF;

  INSERT INTO public.profiles (id, email, display_name, photo_url, role, provider)
  VALUES (NEW.id, COALESCE(NEW.email, ''), left(v_name, 120), left(v_photo, 1024), v_role, v_provider)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.nr_handle_new_auth_user();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "nr_profiles_select_own_or_admin" ON public.profiles;
DROP POLICY IF EXISTS "nr_profiles_insert_own"          ON public.profiles;
DROP POLICY IF EXISTS "nr_profiles_update_own"          ON public.profiles;

CREATE POLICY "nr_profiles_select_own_or_admin"
ON public.profiles
FOR SELECT
TO authenticated
USING (auth.uid() = id OR public.nr_is_admin());

CREATE POLICY "nr_profiles_insert_own"
ON public.profiles
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = id AND role = 'user');

CREATE POLICY "nr_profiles_update_own"
ON public.profiles
FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

NOTIFY pgrst, 'reload schema';
