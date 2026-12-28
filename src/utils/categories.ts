import { getSupabaseClient, isSupabaseConfigured, STORAGE_BUCKETS } from '../supabase';
import { CategoryRecord } from '../types';
import {
  deleteImageByUrl,
  isSupabasePublicImageUrl,
  optimizeCategoryImage,
  uploadImageToSupabase,
  validateImageFile,
} from './storage';

const CATEGORIES_TABLE = 'categories';
export const MAX_CATEGORY_NAME_LENGTH = 80;
export const MAX_CATEGORY_DESCRIPTION_LENGTH = 300;

const CATEGORY_COLUMNS = 'id, name, description, image_url, created_at, updated_at, created_by';

export function isValidHttpsImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateCategoryInput(
  rawName: string,
  rawDescription: string
): { name: string; description: string | null; error?: string } {
  const name = rawName.trim().replace(/\s+/g, ' ');
  const description = rawDescription.trim();

  if (!name) {
    return { name: '', description: null, error: 'Category name is required.' };
  }
  if (name.length > MAX_CATEGORY_NAME_LENGTH) {
    return {
      name,
      description: null,
      error: `Category name must be ${MAX_CATEGORY_NAME_LENGTH} characters or fewer.`,
    };
  }
  if (description.length > MAX_CATEGORY_DESCRIPTION_LENGTH) {
    return {
      name,
      description: null,
      error: `Description must be ${MAX_CATEGORY_DESCRIPTION_LENGTH} characters or fewer.`,
    };
  }

  return { name, description: description ? description : null };
}

function formatCategoryDbError(err: { code?: string; message?: string } | null | undefined): string {
  const code = err?.code || '';
  const msg = (err?.message || '').toLowerCase();

  if (code === 'PGRST205' || msg.includes('could not find the table') || msg.includes('relation "public.categories" does not exist')) {
    return 'The categories table has not been created in Supabase yet. Run supabase-categories-setup.sql in your Supabase SQL Editor.';
  }
  if (code === '23505' || msg.includes('duplicate key') || msg.includes('idx_categories_name_unique')) {
    return 'A category with that name already exists.';
  }
  if (
    code === '42501' ||
    msg.includes('row-level security') ||
    msg.includes('permission denied') ||
    msg.includes('unauthorized')
  ) {
    return 'Permission denied by Supabase security policies. Make sure you are signed in as an authorized admin and supabase-auth-setup.sql + supabase-categories-setup.sql are applied.';
  }
  if (code === '23514' || msg.includes('check constraint')) {
    return 'Invalid category details. Please check the name length, description length, and image URL.';
  }
  return err?.message || 'Could not complete category action. Please try again.';
}

export async function fetchCategories(): Promise<{
  categories: CategoryRecord[];
  error: string | null;
  tableMissing?: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return {
      categories: [],
      error: 'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
    };
  }

  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from(CATEGORIES_TABLE)
      .select(CATEGORY_COLUMNS)
      .order('created_at', { ascending: true });

    if (error) {
      const missing =
        error.code === 'PGRST205' ||
        error.message.toLowerCase().includes('could not find the table');
      return {
        categories: [],
        error: formatCategoryDbError(error),
        tableMissing: missing,
      };
    }

    const safeRows: CategoryRecord[] = (data || []).filter(
      (row): row is CategoryRecord =>
        Boolean(row && typeof row.id === 'string' && typeof row.name === 'string') &&
        isValidHttpsImageUrl(row.image_url)
    );

    return { categories: safeRows, error: null };
  } catch (err) {
    return {
      categories: [],
      error: err instanceof Error ? err.message : 'Could not load categories from Supabase.',
    };
  }
}

export async function createCategory(params: {
  name: string;
  description: string;
  imageFile: File;
  onProgress?: (percent: number) => void;
}): Promise<CategoryRecord> {
  const client = getSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser();
  if (authError || !user) {
    throw new Error('Please sign in with an authorized admin account first.');
  }

  const validated = validateCategoryInput(params.name, params.description);
  if (validated.error) {
    throw new Error(validated.error);
  }

  const fileError = validateImageFile(params.imageFile);
  if (fileError) {
    throw new Error(fileError);
  }

  const optimizedFile = await optimizeCategoryImage(params.imageFile);
  const uploaded = await uploadImageToSupabase({
    file: optimizedFile,
    bucket: STORAGE_BUCKETS.categories,
    folder: 'items',
    onProgress: params.onProgress,
  });

  const { data, error } = await client
    .from(CATEGORIES_TABLE)
    .insert({
      name: validated.name,
      description: validated.description,
      image_url: uploaded.publicUrl,
      created_by: user.id,
    })
    .select(CATEGORY_COLUMNS)
    .single();

  if (error || !data) {
    // Clean up the newly uploaded file if saving the database record fails
    await deleteImageByUrl(uploaded.publicUrl).catch(() => {});
    throw new Error(formatCategoryDbError(error));
  }

  return data as CategoryRecord;
}

export async function updateCategory(params: {
  existing: CategoryRecord;
  name: string;
  description: string;
  newImageFile?: File | null;
  onProgress?: (percent: number) => void;
}): Promise<CategoryRecord> {
  const client = getSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser();
  if (authError || !user) {
    throw new Error('Please sign in with an authorized admin account first.');
  }

  const validated = validateCategoryInput(params.name, params.description);
  if (validated.error) {
    throw new Error(validated.error);
  }

  let newUploadedUrl: string | null = null;
  if (params.newImageFile) {
    const fileError = validateImageFile(params.newImageFile);
    if (fileError) {
      throw new Error(fileError);
    }
    const optimizedFile = await optimizeCategoryImage(params.newImageFile);
    const uploaded = await uploadImageToSupabase({
      file: optimizedFile,
      bucket: STORAGE_BUCKETS.categories,
      folder: 'items',
      onProgress: params.onProgress,
    });
    newUploadedUrl = uploaded.publicUrl;
  }

  const payload: {
    name: string;
    description: string | null;
    image_url?: string;
    updated_at: string;
  } = {
    name: validated.name,
    description: validated.description,
    updated_at: new Date().toISOString(),
  };

  if (newUploadedUrl) {
    payload.image_url = newUploadedUrl;
  }

  const { data, error } = await client
    .from(CATEGORIES_TABLE)
    .update(payload)
    .eq('id', params.existing.id)
    .select(CATEGORY_COLUMNS)
    .single();

  if (error || !data) {
    // Keep old image untouched; remove only the newly uploaded file on failure
    if (newUploadedUrl) {
      await deleteImageByUrl(newUploadedUrl).catch(() => {});
    }
    throw new Error(formatCategoryDbError(error));
  }

  // Delete the old image only after the new image uploaded AND the DB update succeeded
  if (
    newUploadedUrl &&
    params.existing.image_url &&
    params.existing.image_url !== newUploadedUrl &&
    isSupabasePublicImageUrl(params.existing.image_url)
  ) {
    const removed = await deleteImageByUrl(params.existing.image_url);
    if (removed.error) {
      console.warn('Old category image could not be removed:', removed.error);
    }
  }

  return data as CategoryRecord;
}

export async function deleteCategory(category: CategoryRecord): Promise<void> {
  const client = getSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser();
  if (authError || !user) {
    throw new Error('Please sign in with an authorized admin account first.');
  }

  const { error } = await client.from(CATEGORIES_TABLE).delete().eq('id', category.id);
  if (error) {
    throw new Error(formatCategoryDbError(error));
  }

  // Best-effort storage cleanup after database row deletion succeeds
  if (category.image_url && isSupabasePublicImageUrl(category.image_url)) {
    const removed = await deleteImageByUrl(category.image_url);
    if (removed.error) {
      console.warn('Category image could not be removed from storage:', removed.error);
    }
  }
}

export function mergeCategoryNames(
  baseNames: string[],
  dynamicCategories: CategoryRecord[]
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const name of baseNames) {
    const clean = name.trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }

  for (const cat of dynamicCategories) {
    const clean = cat.name.trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }

  return result;
}
