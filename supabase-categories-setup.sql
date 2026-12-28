-- =============================================================================
-- Nagri Resale — Dynamic Categories Table, Storage Bucket & RLS Policies
-- =============================================================================
-- Run this script in: Supabase Dashboard → SQL Editor → New Query
--
-- Prerequisites:
--   1. Supabase Dashboard → Authentication → Sign In / Providers →
--      Third-Party Auth → Add Firebase project ID: modern-ground-67jcg
--   2. Safe to run multiple times (idempotent — reuses existing bucket/table).
--
-- Notes:
--   - Firebase UIDs are alphanumeric strings (not UUIDs), so created_by is text
--     and policies verify (auth.jwt() ->> 'sub') rather than auth.uid().
--   - Never expose Supabase Service Role / Secret keys in frontend code.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Ensure the dedicated "categories" bucket exists (reuses it if present)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'categories',
  'categories',
  true,
  5242880,
  ARRAY['image/jpeg','image/png','image/webp','image/gif','image/avif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Optional Supabase-side authorized admin allowlist for extra Super Admins
--    (managed strictly by the permanent Master Super Admin – Owner).
CREATE TABLE IF NOT EXISTS public.authorized_admins (
  email text PRIMARY KEY CHECK (email = lower(btrim(email)) AND email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  added_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.authorized_admins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "nr_authorized_admins_owner_select" ON public.authorized_admins;
DROP POLICY IF EXISTS "nr_authorized_admins_owner_insert" ON public.authorized_admins;
DROP POLICY IF EXISTS "nr_authorized_admins_owner_delete" ON public.authorized_admins;

CREATE POLICY "nr_authorized_admins_owner_select"
ON public.authorized_admins
FOR SELECT
USING (
  COALESCE((auth.jwt() ->> 'email_verified')::boolean, false) = true
  AND lower(COALESCE(auth.jwt() ->> 'email', '')) = 'sarvagyamishra70@gmail.com'
);

CREATE POLICY "nr_authorized_admins_owner_insert"
ON public.authorized_admins
FOR INSERT
WITH CHECK (
  COALESCE((auth.jwt() ->> 'email_verified')::boolean, false) = true
  AND lower(COALESCE(auth.jwt() ->> 'email', '')) = 'sarvagyamishra70@gmail.com'
  AND added_by = (auth.jwt() ->> 'sub')
);

CREATE POLICY "nr_authorized_admins_owner_delete"
ON public.authorized_admins
FOR DELETE
USING (
  COALESCE((auth.jwt() ->> 'email_verified')::boolean, false) = true
  AND lower(COALESCE(auth.jwt() ->> 'email', '')) = 'sarvagyamishra70@gmail.com'
);

-- 3. Helper functions verifying Firebase JWT identity & admin authorization
CREATE OR REPLACE FUNCTION public.nr_is_firebase_verified()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT auth.role() = 'authenticated'
     AND COALESCE((auth.jwt() ->> 'email_verified')::boolean, false) = true
     AND COALESCE(auth.jwt() ->> 'sub', '') <> '';
$$;

-- Use `app_role` (NOT `role`) for admin claims so Firebase's `role` claim stays
-- `'authenticated'` as required by Supabase Third-Party Auth.
CREATE OR REPLACE FUNCTION public.nr_is_storage_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.nr_is_firebase_verified()
     AND (
       lower(COALESCE(auth.jwt() ->> 'email', '')) = 'sarvagyamishra70@gmail.com'
       OR COALESCE(auth.jwt() ->> 'app_role', '') IN ('master_super_admin', 'super_admin')
       OR EXISTS (
         SELECT 1
         FROM public.authorized_admins a
         WHERE a.email = lower(COALESCE(auth.jwt() ->> 'email', ''))
       )
     );
$$;

-- 4. Dynamic categories table
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  description text CHECK (description IS NULL OR char_length(description) <= 300),
  image_url text NOT NULL CHECK (image_url ~ '^https://'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by text NOT NULL CHECK (char_length(btrim(created_by)) > 0)
);

-- Prevent duplicate category names regardless of letter case or extra spaces
CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_name_unique
  ON public.categories (lower(btrim(name)));

CREATE INDEX IF NOT EXISTS idx_categories_created_at
  ON public.categories (created_at ASC);

-- Auto-update updated_at on every modification
CREATE OR REPLACE FUNCTION public.nr_set_categories_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'created_by cannot be changed';
  END IF;
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_categories_updated_at ON public.categories;
CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.nr_set_categories_updated_at();

-- 5. Enable Row Level Security on public.categories
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "nr_categories_public_read"  ON public.categories;
DROP POLICY IF EXISTS "nr_categories_admin_insert" ON public.categories;
DROP POLICY IF EXISTS "nr_categories_admin_update" ON public.categories;
DROP POLICY IF EXISTS "nr_categories_admin_delete" ON public.categories;

-- Anyone (visitors and logged-in shoppers) can view categories
CREATE POLICY "nr_categories_public_read"
ON public.categories
FOR SELECT
USING (true);

-- Only verified Master Super Admin / authorized Admins can create categories
CREATE POLICY "nr_categories_admin_insert"
ON public.categories
FOR INSERT
TO authenticated
WITH CHECK (
  public.nr_is_storage_admin()
  AND created_by = (auth.jwt() ->> 'sub')
);

-- Only verified Master Super Admin / authorized Admins can edit categories
-- (trigger prevents changing created_by).
CREATE POLICY "nr_categories_admin_update"
ON public.categories
FOR UPDATE
TO authenticated
USING (public.nr_is_storage_admin())
WITH CHECK (public.nr_is_storage_admin());

-- Only verified Master Super Admin / authorized Admins can delete categories
CREATE POLICY "nr_categories_admin_delete"
ON public.categories
FOR DELETE
TO authenticated
USING (public.nr_is_storage_admin());

-- 6. Storage RLS policies for the dedicated "categories" bucket
DROP POLICY IF EXISTS "nr_categories_bucket_public_read"  ON storage.objects;
DROP POLICY IF EXISTS "nr_categories_bucket_admin_insert" ON storage.objects;
DROP POLICY IF EXISTS "nr_categories_bucket_admin_update" ON storage.objects;
DROP POLICY IF EXISTS "nr_categories_bucket_admin_delete" ON storage.objects;

CREATE POLICY "nr_categories_bucket_public_read"
ON storage.objects
FOR SELECT
USING (bucket_id = 'categories');

CREATE POLICY "nr_categories_bucket_admin_insert"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'categories'
  AND public.nr_is_storage_admin()
  AND (storage.foldername(name))[1] = (auth.jwt() ->> 'sub')
);

CREATE POLICY "nr_categories_bucket_admin_update"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'categories'
  AND public.nr_is_storage_admin()
)
WITH CHECK (
  bucket_id = 'categories'
  AND public.nr_is_storage_admin()
);

CREATE POLICY "nr_categories_bucket_admin_delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'categories'
  AND public.nr_is_storage_admin()
);

-- Refresh PostgREST schema cache so the new table is immediately visible
NOTIFY pgrst, 'reload schema';
