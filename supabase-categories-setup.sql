-- =============================================================================
-- Nagri Resale — Dynamic Categories Table, Storage Bucket & RLS (Native Supabase Auth)
-- =============================================================================
-- Run this script in: Supabase Dashboard → SQL Editor → New Query
--
-- Prerequisites:
--   1. Run supabase-auth-setup.sql first (creates public.nr_is_admin()).
--   2. Safe to run multiple times (idempotent — reuses existing bucket/table).
--
-- Never expose Supabase Service Role / Secret keys in frontend code.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Ensure the dedicated "categories" bucket exists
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

-- 2. Dynamic categories table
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

-- Auto-update updated_at and enforce created_by immutability on updates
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

-- 3. Enable Row Level Security on public.categories
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "nr_categories_public_read"  ON public.categories;
DROP POLICY IF EXISTS "nr_categories_admin_insert" ON public.categories;
DROP POLICY IF EXISTS "nr_categories_admin_update" ON public.categories;
DROP POLICY IF EXISTS "nr_categories_admin_delete" ON public.categories;

-- Anyone (visitors and shoppers) can view categories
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
  public.nr_is_admin()
  AND created_by = auth.uid()::text
);

-- Only verified Master Super Admin / authorized Admins can edit categories
CREATE POLICY "nr_categories_admin_update"
ON public.categories
FOR UPDATE
TO authenticated
USING (public.nr_is_admin())
WITH CHECK (public.nr_is_admin());

-- Only verified Master Super Admin / authorized Admins can delete categories
CREATE POLICY "nr_categories_admin_delete"
ON public.categories
FOR DELETE
TO authenticated
USING (public.nr_is_admin());

-- 4. Storage RLS policies for the dedicated "categories" bucket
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

-- Refresh PostgREST schema cache so tables are immediately visible
NOTIFY pgrst, 'reload schema';
