-- =============================================================================
-- Nagri Resale — Supabase Storage Buckets & Security Policies (Firebase Auth)
-- =============================================================================
-- Run this script in: Supabase Dashboard → SQL Editor → New Query
--
-- Prerequisite (Required for Firebase Auth JWT verification in Storage RLS):
--   Supabase Dashboard → Authentication → Sign In / Providers → Third-Party Auth
--   → Add Firebase project ID: modern-ground-67jcg
--
-- Note: Firebase UIDs are alphanumeric strings (not UUIDs), so policies read
-- (auth.jwt() ->> 'sub') instead of auth.uid().
-- Never expose Supabase Service Role / Secret keys in frontend code.
-- =============================================================================

-- 1. Ensure buckets exist as public-read with 5 MB limit and image MIME allowlist
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('vehicle-images', 'vehicle-images', true, 5242880, ARRAY['image/jpeg','image/png','image/webp','image/gif','image/avif']),
  ('mobile-images',  'mobile-images',  true, 5242880, ARRAY['image/jpeg','image/png','image/webp','image/gif','image/avif']),
  ('profile-images', 'profile-images', true, 5242880, ARRAY['image/jpeg','image/png','image/webp','image/gif','image/avif'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Helper: True only when the verified Firebase token maps to Postgres `authenticated`
--    role and carries a verified email and Firebase UID (`sub`).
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
AS $$
  SELECT public.nr_is_firebase_verified()
     AND (
       lower(COALESCE(auth.jwt() ->> 'email', '')) = 'sarvagyamishra70@gmail.com'
       OR COALESCE(auth.jwt() ->> 'app_role', '') IN ('master_super_admin', 'super_admin')
     );
$$;

-- 3. Remove previous versions of these policies if re-running
DROP POLICY IF EXISTS "nr_public_read_images"        ON storage.objects;
DROP POLICY IF EXISTS "nr_auth_upload_own_folder"    ON storage.objects;
DROP POLICY IF EXISTS "nr_owner_or_admin_update"     ON storage.objects;
DROP POLICY IF EXISTS "nr_owner_or_admin_delete"     ON storage.objects;

-- 4. Public read for listing and profile images (via public URLs)
CREATE POLICY "nr_public_read_images"
ON storage.objects
FOR SELECT
USING (bucket_id IN ('vehicle-images', 'mobile-images', 'profile-images'));

-- 5. Only verified authenticated Firebase users can upload into their own UID folder
--    Path format: <firebase-uid>/<optional-listing-id>/<filename>
CREATE POLICY "nr_auth_upload_own_folder"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id IN ('vehicle-images', 'mobile-images', 'profile-images')
  AND public.nr_is_firebase_verified()
  AND (storage.foldername(name))[1] = (auth.jwt() ->> 'sub')
);

-- 6. Owners can update their own files; authorized admins can update listing images
CREATE POLICY "nr_owner_or_admin_update"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id IN ('vehicle-images', 'mobile-images', 'profile-images')
  AND public.nr_is_firebase_verified()
  AND (
    (storage.foldername(name))[1] = (auth.jwt() ->> 'sub')
    OR (bucket_id IN ('vehicle-images', 'mobile-images') AND public.nr_is_storage_admin())
  )
)
WITH CHECK (
  bucket_id IN ('vehicle-images', 'mobile-images', 'profile-images')
  AND public.nr_is_firebase_verified()
  AND (
    (storage.foldername(name))[1] = (auth.jwt() ->> 'sub')
    OR (bucket_id IN ('vehicle-images', 'mobile-images') AND public.nr_is_storage_admin())
  )
);

-- 7. Owners can delete their own files; authorized admins can delete other users' listing images
--    Users can NEVER delete another user's profile or listing images.
CREATE POLICY "nr_owner_or_admin_delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id IN ('vehicle-images', 'mobile-images', 'profile-images')
  AND public.nr_is_firebase_verified()
  AND (
    (storage.foldername(name))[1] = (auth.jwt() ->> 'sub')
    OR (bucket_id IN ('vehicle-images', 'mobile-images') AND public.nr_is_storage_admin())
  )
);

-- 8. Dedicated "categories" bucket (public-read, admin-only upload/update/delete)
--    Also run supabase-categories-setup.sql to create the public.categories table.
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
USING (bucket_id = 'categories' AND public.nr_is_storage_admin())
WITH CHECK (bucket_id = 'categories' AND public.nr_is_storage_admin());

CREATE POLICY "nr_categories_bucket_admin_delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (bucket_id = 'categories' AND public.nr_is_storage_admin());
