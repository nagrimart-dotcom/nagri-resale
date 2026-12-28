-- =============================================================================
-- Nagri Resale — Supabase Storage Buckets & Security Policies (Native Supabase Auth)
-- =============================================================================
-- Run this script in: Supabase Dashboard → SQL Editor → New Query
--
-- Prerequisites:
--   1. Run supabase-auth-setup.sql first (creates public.nr_is_verified_user()
--      and public.nr_is_admin() backed by native Supabase Auth + auth.users).
--   2. Safe to run multiple times (idempotent).
--
-- Never expose Supabase Service Role / Secret keys in frontend code.
-- =============================================================================

-- 1. Ensure all 4 buckets exist as public-read with 5 MB limit and image MIME allowlist
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('vehicle-images', 'vehicle-images', true, 5242880, ARRAY['image/jpeg','image/png','image/webp','image/gif','image/avif']),
  ('mobile-images',  'mobile-images',  true, 5242880, ARRAY['image/jpeg','image/png','image/webp','image/gif','image/avif']),
  ('profile-images', 'profile-images', true, 5242880, ARRAY['image/jpeg','image/png','image/webp','image/gif','image/avif']),
  ('categories',     'categories',     true, 5242880, ARRAY['image/jpeg','image/png','image/webp','image/gif','image/avif'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Remove previous versions of these policies if re-running
DROP POLICY IF EXISTS "nr_public_read_images"             ON storage.objects;
DROP POLICY IF EXISTS "nr_auth_upload_own_folder"         ON storage.objects;
DROP POLICY IF EXISTS "nr_owner_or_admin_update"          ON storage.objects;
DROP POLICY IF EXISTS "nr_owner_or_admin_delete"          ON storage.objects;
DROP POLICY IF EXISTS "nr_categories_bucket_public_read"  ON storage.objects;
DROP POLICY IF EXISTS "nr_categories_bucket_admin_insert" ON storage.objects;
DROP POLICY IF EXISTS "nr_categories_bucket_admin_update" ON storage.objects;
DROP POLICY IF EXISTS "nr_categories_bucket_admin_delete" ON storage.objects;

-- 3. Public read for listing and profile images (via public URLs)
CREATE POLICY "nr_public_read_images"
ON storage.objects
FOR SELECT
USING (bucket_id IN ('vehicle-images', 'mobile-images', 'profile-images'));

-- 4. Authenticated Supabase users can upload into their own UID folder
--    Path format: <supabase-auth-uid>/<optional-listing-id>/<filename>
CREATE POLICY "nr_auth_upload_own_folder"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id IN ('vehicle-images', 'mobile-images', 'profile-images')
  AND auth.role() = 'authenticated'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- 5. Owners can update their own files; authorized admins can update listing images
CREATE POLICY "nr_owner_or_admin_update"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id IN ('vehicle-images', 'mobile-images', 'profile-images')
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR (bucket_id IN ('vehicle-images', 'mobile-images') AND public.nr_is_admin())
  )
)
WITH CHECK (
  bucket_id IN ('vehicle-images', 'mobile-images', 'profile-images')
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR (bucket_id IN ('vehicle-images', 'mobile-images') AND public.nr_is_admin())
  )
);

-- 6. Owners can delete their own files; authorized admins can delete listing images.
--    Normal users can NEVER delete another user's profile or listing images.
CREATE POLICY "nr_owner_or_admin_delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id IN ('vehicle-images', 'mobile-images', 'profile-images')
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR (bucket_id IN ('vehicle-images', 'mobile-images') AND public.nr_is_admin())
  )
);

-- 7. Dedicated "categories" bucket (public-read, admin-only upload/update/delete)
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
  AND public.nr_is_admin()
  AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "nr_categories_bucket_admin_update"
ON storage.objects
FOR UPDATE
TO authenticated
USING (bucket_id = 'categories' AND public.nr_is_admin())
WITH CHECK (bucket_id = 'categories' AND public.nr_is_admin());

CREATE POLICY "nr_categories_bucket_admin_delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (bucket_id = 'categories' AND public.nr_is_admin());
