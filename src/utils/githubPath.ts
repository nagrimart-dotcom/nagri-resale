import type { ListingItem } from '../types';

export const ALLOWED_PRODUCT_IMAGE_PREFIX = 'public/assets/products/';
export const PUBLIC_PRODUCT_IMAGE_URL_PREFIX = '/assets/products/';

const SAFE_REPO_IMAGE_PATTERN =
  /^public\/assets\/products\/[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*\.(jpg|jpeg|png|webp|gif|avif)$/i;

/**
 * Normalizes a first-party product image URL (e.g. "/assets/products/maruti-swift-vxi.jpg")
 * into its exact GitHub repository path ("public/assets/products/maruti-swift-vxi.jpg").
 * Returns null for external URLs (Firebase Storage, https://, data:, blob:) or unsafe paths.
 */
export function imageUrlToRepoPath(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let cleaned = rawUrl.trim();
  if (!cleaned) return null;

  // Strip query string / hash (e.g., retry cache-busters like ?_nr_retry=1)
  const qIdx = cleaned.indexOf('?');
  if (qIdx !== -1) cleaned = cleaned.slice(0, qIdx);
  const hIdx = cleaned.indexOf('#');
  if (hIdx !== -1) cleaned = cleaned.slice(0, hIdx);

  // Convert relative URL prefix if present
  if (cleaned.startsWith(PUBLIC_PRODUCT_IMAGE_URL_PREFIX)) {
    const candidate = `public${cleaned}`;
    return isSafeRepoProductImagePath(candidate) ? candidate : null;
  }

  // Handle full same-origin absolute URLs pointing to /assets/products/...
  if (/^https?:\/\//i.test(cleaned)) {
    return null;
  }

  // Also accept already-normalized repo paths strictly inside public/assets/products/
  if (cleaned.startsWith(ALLOWED_PRODUCT_IMAGE_PREFIX)) {
    return isSafeRepoProductImagePath(cleaned) ? cleaned : null;
  }

  return null;
}

/**
 * Strict confinement check ensuring GitHub deletions can ONLY ever target individual image
 * files inside public/assets/products/. Blocks traversal, folders, source files, and logos.
 */
export function isSafeRepoProductImagePath(repoPath: string | null | undefined): boolean {
  if (!repoPath || typeof repoPath !== 'string') return false;
  if (repoPath.length > 300) return false;
  if (repoPath.includes('..') || repoPath.includes('\\') || repoPath.includes('\0')) return false;
  if (repoPath.includes('//')) return false;
  if (!repoPath.startsWith(ALLOWED_PRODUCT_IMAGE_PREFIX)) return false;
  return SAFE_REPO_IMAGE_PATTERN.test(repoPath);
}

/**
 * Returns every unique image URL associated with a listing.
 */
export function getAllItemImageUrls(item: Pick<ListingItem, 'photo' | 'photos'>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const rawList = [...(Array.isArray(item.photos) ? item.photos : []), item.photo];
  for (const raw of rawList) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const dedupeKey = trimmed.split('?')[0].split('#')[0];
    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      out.push(trimmed);
    }
  }
  return out;
}

export interface PartitionedProductImages {
  exclusiveRepoPaths: string[];
  sharedRepoPaths: string[];
  exclusiveExternalUrls: string[];
  sharedExternalUrls: string[];
}

/**
 * Separates a product's images into exclusive vs. shared references across ALL active listings
 * so deleting one product never deletes a photo still used by another product.
 */
export function partitionProductImages(
  targetItem: ListingItem,
  allActiveItems: ListingItem[]
): PartitionedProductImages {
  const otherRepoPaths = new Set<string>();
  const otherExternalUrls = new Set<string>();

  for (const other of allActiveItems) {
    if (other.id === targetItem.id) continue;
    for (const url of getAllItemImageUrls(other)) {
      const repoPath = imageUrlToRepoPath(url);
      if (repoPath) {
        otherRepoPaths.add(repoPath.toLowerCase());
      } else if (/^https:\/\//i.test(url)) {
        otherExternalUrls.add(url.split('?')[0]);
      }
    }
  }

  const exclusiveRepoPaths: string[] = [];
  const sharedRepoPaths: string[] = [];
  const exclusiveExternalUrls: string[] = [];
  const sharedExternalUrls: string[] = [];

  for (const url of getAllItemImageUrls(targetItem)) {
    const repoPath = imageUrlToRepoPath(url);
    if (repoPath) {
      if (otherRepoPaths.has(repoPath.toLowerCase())) {
        sharedRepoPaths.push(repoPath);
      } else {
        exclusiveRepoPaths.push(repoPath);
      }
    } else if (/^https:\/\//i.test(url)) {
      const key = url.split('?')[0];
      if (otherExternalUrls.has(key)) {
        sharedExternalUrls.push(url);
      } else {
        exclusiveExternalUrls.push(url);
      }
    }
  }

  return {
    exclusiveRepoPaths,
    sharedRepoPaths,
    exclusiveExternalUrls,
    sharedExternalUrls,
  };
}
