import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
import { auth, firebaseConfig, storage } from '../firebase';
import { MarketType } from '../types';

export const STORAGE_BUCKETS = {
  vehicles: 'vehicle-images',
  mobiles: 'mobile-images',
  profiles: 'profile-images',
  categories: 'categories',
} as const;

export type StorageBucketName = (typeof STORAGE_BUCKETS)[keyof typeof STORAGE_BUCKETS];

export function getListingBucket(market: MarketType): StorageBucketName {
  return market === 'vehicles' ? STORAGE_BUCKETS.vehicles : STORAGE_BUCKETS.mobiles;
}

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

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
};

function resolveImageMimeType(file: File): string {
  const raw = (file.type || '').toLowerCase().trim();
  if (raw === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_IMAGE_MIME_TYPES.has(raw)) return raw;
  const parts = (file.name || '').split('.');
  const ext = parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
  return EXT_TO_MIME[ext] || '';
}

export function validateImageFile(file: File): string | null {
  const mime = resolveImageMimeType(file);
  if (!mime) {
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
 * Compresses and resizes large category images in the browser for faster mobile loading.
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

    const exportBlob = (type: string, quality?: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

    // Use universally supported PNG (preserves transparency) or JPEG (opaque photos)
    // so every browser — including older Safari, Brave, Firefox, and Android WebViews — decodes cleanly.
    const preserveAlpha = mime === 'image/png' || mime === 'image/webp';
    let blob = preserveAlpha
      ? await exportBlob('image/png')
      : await exportBlob('image/jpeg', CATEGORY_OPTIMIZE_QUALITY);
    let outExt = preserveAlpha ? 'png' : 'jpg';
    if (!blob) {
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

function buildObjectPath(
  bucket: StorageBucketName,
  file: File,
  ownerUid: string,
  folder?: string
): string {
  const safeOwner = sanitizeSegment(ownerUid);
  const ext = getFileExtension(file);
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  if (folder) {
    return `${bucket}/${safeOwner}/${sanitizeSegment(folder)}/${unique}.${ext}`;
  }
  return `${bucket}/${safeOwner}/${unique}.${ext}`;
}

export function isFirebaseStorageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'firebasestorage.googleapis.com' ||
      parsed.hostname === firebaseConfig.storageBucket ||
      parsed.hostname.endsWith('.firebasestorage.app')
    );
  } catch {
    return false;
  }
}

function formatStorageError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const message = error instanceof Error ? error.message : String(error);

  if (code === 'storage/unauthorized' || message.toLowerCase().includes('permission')) {
    return 'Upload blocked by Firebase Storage rules. Make sure you are signed in and Firebase Storage rules allow uploads.';
  }
  if (code === 'storage/quota-exceeded') {
    return 'Firebase Storage quota exceeded.';
  }
  if (code === 'storage/canceled') {
    return 'Image upload was canceled.';
  }
  if (code === 'storage/bucket-not-found') {
    return 'Firebase Storage bucket not found. Enable Storage in your Firebase console.';
  }
  return message || 'Image upload failed. Please try again.';
}

export async function uploadImageToFirebase(params: {
  file: File;
  bucket: StorageBucketName;
  folder?: string;
  onProgress?: (percent: number) => void;
}): Promise<UploadImageResult> {
  const { file, bucket, folder, onProgress } = params;

  const validationError = validateImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with Google before uploading images.');
  }

  const path = buildObjectPath(bucket, file, user.uid, folder);
  const storageRef = ref(storage, path);

  const resolvedMime = resolveImageMimeType(file) || 'image/jpeg';

  try {
    await new Promise<void>((resolve, reject) => {
      const task = uploadBytesResumable(storageRef, file, {
        contentType: resolvedMime,
        cacheControl: 'public,max-age=86400',
      });

      task.on(
        'state_changed',
        (snapshot) => {
          if (snapshot.totalBytes > 0) {
            const pct = Math.min(99, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
            onProgress?.(pct);
          }
        },
        (err) => reject(err),
        () => resolve()
      );
    });

    const publicUrl = await getDownloadURL(storageRef);
    onProgress?.(100);
    return { bucket, path, publicUrl };
  } catch (err) {
    onProgress?.(0);
    throw new Error(formatStorageError(err));
  }
}

/**
 * Deletes an image from Firebase Storage by download URL.
 * Silently ignores non-Firebase URLs (e.g., bundled /assets/products/... photos).
 */
export async function deleteImageByUrl(url: string): Promise<{ deleted: boolean; error?: string }> {
  if (!isFirebaseStorageUrl(url)) {
    return { deleted: false };
  }

  if (!auth.currentUser) {
    return { deleted: false, error: 'Please sign in to delete uploaded images.' };
  }

  try {
    const fileRef = ref(storage, url);
    await deleteObject(fileRef);
    return { deleted: true };
  } catch (err) {
    return { deleted: false, error: formatStorageError(err) };
  }
}

/**
 * Replaces an existing image by uploading the new file first, then removing the old
 * Firebase Storage object (best-effort) so a failed upload never leaves a broken image.
 */
export async function replaceImageInFirebase(params: {
  oldUrl?: string;
  file: File;
  bucket: StorageBucketName;
  folder?: string;
  onProgress?: (percent: number) => void;
}): Promise<UploadImageResult> {
  const uploaded = await uploadImageToFirebase({
    file: params.file,
    bucket: params.bucket,
    folder: params.folder,
    onProgress: params.onProgress,
  });

  if (params.oldUrl && isFirebaseStorageUrl(params.oldUrl)) {
    const deleteResult = await deleteImageByUrl(params.oldUrl);
    if (deleteResult.error) {
      console.warn('Could not remove replaced image:', deleteResult.error);
    }
  }

  return uploaded;
}
