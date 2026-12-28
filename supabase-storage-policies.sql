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

-- 2. Helper: True only when the verified Firebase token belongs to the Master Super Admin
--    (or carries a trusted custom claim role = 'super_admin' / 'master_super_admin').
CREATE OR REPLACE FUNCTION public.nr_is_firebase_verified()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE((auth.jwt() ->> 'email_verified')::boolean, false) = true
     AND COALESCE(auth.jwt() ->> 'sub', '') <> '';
$$;

CREATE OR REPLACE FUNCTION public.nr_is_storage_admin()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT public.nr_is_firebase_verified()
     AND (
       lower(COALESCE(auth.jwt() ->> 'email', '')) = 'sarvagyamishra70@gmail.com'
       OR COALESCE(auth.jwt() ->> 'role', '') IN ('master_super_admin', 'super_admin')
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
WITH CHECK (
  bucket_id IN ('vehicle-images', 'mobile-images', 'profile-images')
  AND public.nr_is_firebase_verified()
  AND (storage.foldername(name))[1] = (auth.jwt() ->> 'sub')
);

-- 6. Owners can update their own files; authorized admins can update listing images
CREATE POLICY "nr_owner_or_admin_update"
ON storage.objects
FOR UPDATE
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
USING (
  bucket_id IN ('vehicle-images', 'mobile-images', 'profile-images')
  AND public.nr_is_firebase_verified()
  AND (
    (storage.foldername(name))[1] = (auth.jwt() ->> 'sub')
    OR (bucket_id IN ('vehicle-images', 'mobile-images') AND public.nr_is_storage_admin())
  )
);
