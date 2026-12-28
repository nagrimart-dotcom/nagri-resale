import { auth } from '../firebase';
import {
  checkFirebaseSupabaseRoleClaim,
  getSupabaseClient,
  isSupabaseConfigured,
  STORAGE_BUCKETS,
  StorageBucketName,
  supabaseUrl,
} from '../supabase';

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_LISTING_IMAGES = 8;

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

export interface UploadImageResult {
  bucket: StorageBucketName;
  path: string;
  publicUrl: string;
}

export interface ParsedSupabaseUrl {
  bucket: StorageBucketName;
  path: string;
}

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type.toLowerCase())) {
    return `"${file.name}" is not a supported image format. Use JPG, PNG, WebP, GIF, or AVIF.`;
  }
  if (file.size === 0) {
    return `"${file.name}" is empty.`;
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return `"${file.name}" exceeds the 5 MB size limit.`;
  }
  return null;
}

const CATEGORY_OPTIMIZE_MAX_DIM = 800;
const CATEGORY_OPTIMIZE_SKIP_BYTES = 120 * 1024;
const CATEGORY_OPTIMIZE_QUALITY = 0.82;

/**
 * Compresses and resizes large category images in the browser (max 800px WebP/JPEG)
 * for faster mobile loading. Returns the original file if optimization is unsupported
 * or does not reduce file size.
 */
export async function optimizeCategoryImage(file: File): Promise<File> {
  const mime = file.type.toLowerCase();
  if (
    typeof document === 'undefined' ||
    mime === 'image/gif' ||
    mime === 'image/avif' ||
    file.size <= CATEGORY_OPTIMIZE_SKIP_BYTES
  ) {
    return file;
  }

  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode_failed'));
      el.src = objectUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) return file;

    const longest = Math.max(width, height);
    const scale = longest > CATEGORY_OPTIMIZE_MAX_DIM ? CATEGORY_OPTIMIZE_MAX_DIM / longest : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const exportBlob = (type: string, quality: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

    let blob = await exportBlob('image/webp', CATEGORY_OPTIMIZE_QUALITY);
    let outExt = 'webp';
    if (!blob || blob.type !== 'image/webp') {
      blob = await exportBlob('image/jpeg', CATEGORY_OPTIMIZE_QUALITY);
      outExt = 'jpg';
    }

    if (!blob || blob.size === 0 || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'category';
    return new File([blob], `${baseName}.${outExt}`, {
      type: blob.type,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

function getFileExtension(file: File): string {
  const fromMime = MIME_TO_EXT[file.type.toLowerCase()];
  if (fromMime) return fromMime;
  const parts = file.name.split('.');
  const raw = parts.length > 1 ? parts[parts.length - 1].toLowerCase() : 'jpg';
  return /^[a-z0-9]{2,5}$/.test(raw) ? raw : 'jpg';
}

function sanitizeSegment(segment: string): string {
  return segment.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'general';
}

function buildObjectPath(file: File, ownerUid: string, folder?: string): string {
  const safeOwner = sanitizeSegment(ownerUid);
  const ext = getFileExtension(file);
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  if (folder) {
    return `${safeOwner}/${sanitizeSegment(folder)}/${unique}.${ext}`;
  }
  return `${safeOwner}/${unique}.${ext}`;
}

export function isSupabasePublicImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return parseSupabasePublicUrl(url) !== null;
}

export function parseSupabasePublicUrl(url: string): ParsedSupabaseUrl | null {
  try {
    const parsed = new URL(url);
    const marker = '/storage/v1/object/public/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return null;

    if (supabaseUrl) {
      const configuredOrigin = new URL(supabaseUrl).origin;
      if (parsed.origin !== configuredOrigin) return null;
    }

    const remainder = parsed.pathname.slice(idx + marker.length);
    const slashIdx = remainder.indexOf('/');
    if (slashIdx <= 0) return null;

    const bucket = remainder.slice(0, slashIdx) as StorageBucketName;
    const validBuckets: string[] = Object.values(STORAGE_BUCKETS);
    if (!validBuckets.includes(bucket)) return null;

    const path = decodeURIComponent(remainder.slice(slashIdx + 1));
    if (!path || path.includes('..')) return null;

    return { bucket, path };
  } catch {
    return null;
  }
}

export function getPublicImageUrl(bucket: StorageBucketName, path: string): string {
  const client = getSupabaseClient();
  const { data } = client.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

function formatStorageError(
  rawMessage: string,
  claimInfo?: { hasAuthenticatedRole: boolean; roleValue: string | null }
): string {
  const lower = rawMessage.toLowerCase();

  if (lower.includes('"alg"') || (lower.includes('algorithm') && lower.includes('not allowed'))) {
    return 'Supabase rejected the Firebase RS256 ID token ("alg" header not allowed). Enable Firebase Third-Party Auth in Supabase Dashboard → Authentication → Sign In / Providers → Third-Party Auth with project ID "modern-ground-67jcg".';
  }

  if (lower.includes('role') && lower.includes('does not exist')) {
    return 'Firebase token has an invalid Postgres role claim. Set custom claim role: "authenticated" (and use app_role for admin privileges).';
  }

  if (
    lower.includes('row-level security') ||
    lower.includes('unauthorized') ||
    lower.includes('accessdenied') ||
    lower.includes('permission denied')
  ) {
    if (claimInfo && !claimInfo.hasAuthenticatedRole) {
      return `Upload blocked by Supabase Storage security policies: your Firebase account token is missing the required custom claim role: "authenticated" (current: ${claimInfo.roleValue ?? 'none'}). Run the Firebase Admin claim script or Cloud Function and sign out/in again.`;
    }
    return 'Upload blocked by Supabase Storage security policies. Make sure Firebase Third-Party Auth ("modern-ground-67jcg") is enabled and supabase-storage-policies.sql has been applied.';
  }

  if (lower.includes('bucket not found') || lower.includes('nosuchbucket')) {
    return 'Storage bucket not found or inaccessible in Supabase. Make sure vehicle-images, mobile-images, profile-images, and categories exist and supabase-storage-policies.sql has been applied.';
  }

  if (lower.includes('payload too large') || lower.includes('exceeded the maximum')) {
    return 'Image file is too large for the bucket size limit (max 5 MB).';
  }

  return rawMessage || 'Image upload failed. Please try again.';
}

export async function uploadImageToSupabase(params: {
  file: File;
  bucket: StorageBucketName;
  folder?: string;
  onProgress?: (percent: number) => void;
}): Promise<UploadImageResult> {
  const { file, bucket, folder, onProgress } = params;

  if (!isSupabaseConfigured()) {
    throw new Error(
      'Supabase Storage is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
    );
  }

  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with Google before uploading images.');
  }

  const validationError = validateImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  onProgress?.(10);
  const claimInfo = await checkFirebaseSupabaseRoleClaim();
  const path = buildObjectPath(file, user.uid, folder);

  onProgress?.(35);
  const client = getSupabaseClient();
  const { error } = await client.storage.from(bucket).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type || 'application/octet-stream',
  });

  if (error) {
    onProgress?.(0);
    throw new Error(formatStorageError(error.message, claimInfo));
  }

  onProgress?.(100);
  const publicUrl = getPublicImageUrl(bucket, path);
  return { bucket, path, publicUrl };
}

/**
 * Deletes an image from Supabase Storage when the user owns it or is an authorized admin.
 * Silently ignores non-Supabase URLs (e.g. legacy seeded item images).
 */
export async function deleteImageByUrl(url: string): Promise<{ deleted: boolean; error?: string }> {
  const parsed = parseSupabasePublicUrl(url);
  if (!parsed) {
    return { deleted: false };
  }

  if (!isSupabaseConfigured()) {
    return { deleted: false, error: 'Supabase Storage is not configured.' };
  }

  const user = auth.currentUser;
  if (!user) {
    return { deleted: false, error: 'Please sign in to delete uploaded images.' };
  }

  const claimInfo = await checkFirebaseSupabaseRoleClaim();
  const client = getSupabaseClient();
  const { error } = await client.storage.from(parsed.bucket).remove([parsed.path]);
  if (error) {
    return { deleted: false, error: formatStorageError(error.message, claimInfo) };
  }

  return { deleted: true };
}

/**
 * Replaces an existing image by uploading the new file first, then removing the old
 * Supabase Storage object (best-effort) so a failed upload never leaves a broken image.
 */
export async function replaceImageInSupabase(params: {
  oldUrl?: string;
  file: File;
  bucket: StorageBucketName;
  folder?: string;
  onProgress?: (percent: number) => void;
}): Promise<UploadImageResult> {
  const uploaded = await uploadImageToSupabase({
    file: params.file,
    bucket: params.bucket,
    folder: params.folder,
    onProgress: params.onProgress,
  });

  if (params.oldUrl && isSupabasePublicImageUrl(params.oldUrl)) {
    const deleteResult = await deleteImageByUrl(params.oldUrl);
    if (deleteResult.error) {
      console.warn('Could not remove replaced image:', deleteResult.error);
    }
  }

  return uploaded;
}
