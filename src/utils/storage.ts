import { auth } from '../firebase';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  STORAGE_BUCKETS,
  StorageBucketName,
  supabaseAnonKey,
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

function formatStorageError(status: number | undefined, rawMessage: string): string {
  const lower = rawMessage.toLowerCase();
  if (status === 401 || status === 403 || lower.includes('row-level security') || lower.includes('unauthorized')) {
    return 'Upload blocked by Supabase Storage security policies. Enable Firebase Third-Party Auth in Supabase and apply supabase-storage-policies.sql.';
  }
  if (status === 404 || lower.includes('bucket not found')) {
    return 'Storage bucket not found in Supabase. Make sure vehicle-images, mobile-images, and profile-images exist.';
  }
  if (status === 413 || lower.includes('payload too large') || lower.includes('exceeded the maximum')) {
    return 'Image file is too large for the bucket size limit (max 5 MB).';
  }
  return rawMessage || 'Image upload failed. Please try again.';
}

async function uploadWithProgressXhr(
  bucket: StorageBucketName,
  path: string,
  file: File,
  idToken: string,
  onProgress?: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const encodedPath = path
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const endpoint = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;

    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);
    xhr.setRequestHeader('apikey', supabaseAnonKey);
    xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('cache-control', '3600');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.min(99, Math.max(1, Math.round((event.loaded / event.total) * 100)));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
        return;
      }
      let message = `Upload failed (HTTP ${xhr.status}).`;
      try {
        const body = JSON.parse(xhr.responseText) as { message?: string; error?: string };
        message = body.message || body.error || message;
      } catch {
        // Keep generic message
      }
      reject(new Error(formatStorageError(xhr.status, message)));
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading image. Please check your connection and try again.'));
    };

    xhr.onabort = () => {
      reject(new Error('Image upload was cancelled.'));
    };

    xhr.send(file);
  });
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

  const idToken = await user.getIdToken();
  const path = buildObjectPath(file, user.uid, folder);

  onProgress?.(1);
  await uploadWithProgressXhr(bucket, path, file, idToken, onProgress);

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

  const client = getSupabaseClient();
  const { error } = await client.storage.from(parsed.bucket).remove([parsed.path]);
  if (error) {
    return { deleted: false, error: formatStorageError(undefined, error.message) };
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
