import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  DeletionJobRecord,
  DeletionJobStatus,
  ListingItem,
  MarketType,
  ProductDeleteResult,
  ProductStatus,
} from '../types';
import { partitionProductImages } from './githubPath';
import { deleteImageByUrl, isFirebaseStorageUrl } from './storage';

export interface SyncCatalogFailure {
  id: string;
  name: string;
  error: string;
}

export interface SyncCatalogResult {
  total: number;
  synced: number;
  backfilledStatus: number;
  alreadySynced: number;
  skippedDeleted: number;
  failed: number;
  remaining: number;
  verifiedCount: number;
  failedItems: SyncCatalogFailure[];
  completedAt: string;
}

export const PRODUCTS_COLLECTION = 'products';
export const DELETED_PRODUCTS_COLLECTION = 'deleted_products';
export const DELETION_JOBS_COLLECTION = 'deletion_jobs';

const ALLOWED_SPEC_KEYS = [
  'model',
  'storageRam',
  'battery',
  'warranty',
  'boxBill',
  'km',
  'owners',
  'fuel',
  'rcInsurance',
] as const;

const VALID_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

function isValidDocId(id: string): boolean {
  return VALID_ID_PATTERN.test(id);
}

function sanitizeImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1024) return '';
  if (trimmed.includes('..')) return '';
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (/^\/assets\/products\/[a-zA-Z0-9._\-/]+$/.test(trimmed)) return trimmed;
  return '';
}

function sanitizeSpecs(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  const input = raw as Record<string, unknown>;
  for (const key of ALLOWED_SPEC_KEYS) {
    const val = input[key];
    if (typeof val === 'string' && val.trim()) {
      out[key] = val.trim().slice(0, 160);
    }
  }
  return out;
}

function clampString(raw: unknown, maxLen: number, fallback = ''): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return (s || fallback).slice(0, maxLen);
}

function clampYear(raw: unknown): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return 2022;
  return Math.min(2100, Math.max(1950, n));
}

function clampPrice(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(100000000, n);
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export function normalizeListingItemFromDoc(id: string, data: Record<string, unknown>): ListingItem | null {
  const name = clampString(data.name, 160);
  const market: MarketType | null =
    data.market === 'electronics' || data.market === 'vehicles' ? data.market : null;
  if (!name || !market || !isValidDocId(id)) return null;

  const rawPhotos = Array.isArray(data.photos)
    ? data.photos.map(sanitizeImageUrl).filter(Boolean).slice(0, 8)
    : [];
  const primaryPhoto = sanitizeImageUrl(data.photo) || rawPhotos[0] || '';
  const photos =
    rawPhotos.length > 0 ? rawPhotos : primaryPhoto ? [primaryPhoto] : undefined;

  const rawStatus = data.status;
  const sold =
    rawStatus === 'sold' ? true : rawStatus === 'available' ? false : Boolean(data.sold);
  const status: ProductStatus = sold ? 'sold' : 'available';
  const createdAtMs =
    data.createdAt instanceof Timestamp
      ? data.createdAt.toMillis()
      : typeof data.createdAt === 'string'
      ? Date.parse(data.createdAt) || undefined
      : undefined;

  return {
    id,
    market,
    category: clampString(data.category, 80, market === 'vehicles' ? 'Bike' : 'Phone'),
    name,
    brand: clampString(data.brand, 100, 'Nagri Resale'),
    year: clampYear(data.year),
    price: clampPrice(data.price),
    condition: clampString(data.condition, 80, 'Good'),
    checked: Boolean(data.checked),
    checkedNote: clampString(data.checkedNote, 300) || undefined,
    photo: primaryPhoto,
    photos,
    sold,
    status,
    problems: clampString(data.problems, 300) || undefined,
    reason: clampString(data.reason, 300) || undefined,
    specs: sanitizeSpecs(data.specs),
    createdAtMs,
  };
}

export function buildFirestoreProductCreatePayload(
  item: ListingItem,
  uid: string
): Record<string, unknown> {
  const cleanPhotos = Array.isArray(item.photos)
    ? item.photos.map(sanitizeImageUrl).filter(Boolean).slice(0, 8)
    : [];
  const primaryPhoto = sanitizeImageUrl(item.photo) || cleanPhotos[0] || '';
  const photosList = cleanPhotos.length > 0 ? cleanPhotos : primaryPhoto ? [primaryPhoto] : [];
  const sold = item.status === 'sold' ? true : item.status === 'available' ? false : Boolean(item.sold);
  const status: ProductStatus = sold ? 'sold' : 'available';

  return {
    id: item.id,
    market: item.market,
    category: clampString(item.category, 80, item.market === 'vehicles' ? 'Bike' : 'Phone'),
    name: clampString(item.name, 160, 'Listing'),
    brand: clampString(item.brand, 100, 'Nagri Resale'),
    year: clampYear(item.year),
    price: clampPrice(item.price),
    condition: clampString(item.condition, 80, 'Good'),
    checked: Boolean(item.checked),
    checkedNote: clampString(item.checkedNote, 300),
    photo: primaryPhoto,
    photos: photosList,
    sold,
    status,
    problems: clampString(item.problems, 300),
    reason: clampString(item.reason, 300),
    specs: sanitizeSpecs(item.specs),
    createdBy: uid,
    updatedBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function extractFriendlyErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error.trim();
    }
  } catch {
    // not JSON-wrapped
  }
  return raw.trim() || fallback;
}

export function subscribeProducts(
  onData: (items: ListingItem[], existingIds: Set<string>, missingStatusIds: Set<string>) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(collection(db, PRODUCTS_COLLECTION), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items: ListingItem[] = [];
      const ids = new Set<string>();
      const missingStatusIds = new Set<string>();
      for (const d of snap.docs) {
        const raw = d.data();
        const parsed = normalizeListingItemFromDoc(d.id, raw);
        if (parsed) {
          items.push(parsed);
          ids.add(parsed.id);
          if (raw.status !== 'available' && raw.status !== 'sold') {
            missingStatusIds.add(parsed.id);
          }
        }
      }
      onData(items, ids, missingStatusIds);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, PRODUCTS_COLLECTION);
      } catch (wrapped) {
        onError(
          new Error(extractFriendlyErrorMessage(wrapped, 'Could not connect to live products database.'))
        );
      }
    }
  );
}

export function subscribeDeletedProductIds(
  onData: (deletedIds: Set<string>) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(collection(db, DELETED_PRODUCTS_COLLECTION), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const set = new Set<string>();
      for (const d of snap.docs) {
        set.add(d.id);
      }
      onData(set);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, DELETED_PRODUCTS_COLLECTION);
      } catch (wrapped) {
        onError(
          wrapped instanceof Error ? wrapped : new Error('Could not subscribe to deleted products.')
        );
      }
    }
  );
}

export function subscribeDeletionJobs(
  onData: (jobs: DeletionJobRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(collection(db, DELETION_JOBS_COLLECTION), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const rows: DeletionJobRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          const status = data.githubStatus as DeletionJobStatus;
          return {
            id: d.id,
            productId: String(data.productId || ''),
            productName: String(data.productName || 'Product'),
            imagePaths: Array.isArray(data.imagePaths) ? data.imagePaths.map(String) : [],
            skippedSharedPaths: Array.isArray(data.skippedSharedPaths)
              ? data.skippedSharedPaths.map(String)
              : [],
            failedPaths: Array.isArray(data.failedPaths) ? data.failedPaths.map(String) : [],
            dbDeleted: Boolean(data.dbDeleted),
            githubStatus: ['pending', 'completed', 'partial_failed', 'failed', 'not_needed'].includes(
              status
            )
              ? status
              : 'pending',
            lastError: typeof data.lastError === 'string' ? data.lastError : '',
            createdBy: String(data.createdBy || ''),
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
          };
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(rows);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, DELETION_JOBS_COLLECTION);
      } catch (wrapped) {
        onError(
          wrapped instanceof Error ? wrapped : new Error('Could not subscribe to deletion jobs.')
        );
      }
    }
  );
}

export async function createProductInFirestore(item: ListingItem): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in as Super Admin first.');
  }
  if (!isValidDocId(item.id)) {
    throw new Error('Invalid product ID format.');
  }
  const docPath = `${PRODUCTS_COLLECTION}/${item.id}`;
  try {
    await setDoc(doc(db, PRODUCTS_COLLECTION, item.id), buildFirestoreProductCreatePayload(item, user.uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}

export async function setProductSoldInFirestore(item: ListingItem, nextSold: boolean): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in as Super Admin first.');
  }
  const ref = doc(db, PRODUCTS_COLLECTION, item.id);
  const docPath = `${PRODUCTS_COLLECTION}/${item.id}`;
  const nextStatus: ProductStatus = nextSold ? 'sold' : 'available';

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        sold: nextSold,
        status: nextStatus,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        buildFirestoreProductCreatePayload({ ...item, sold: nextSold, status: nextStatus }, user.uid)
      );
    }

    // Read-back verification from server to confirm status persisted in Firestore
    const verifySnap = await getDocFromServer(ref);
    if (!verifySnap.exists()) {
      throw new Error('Document could not be verified on Firestore after status update.');
    }
    const verifyData = verifySnap.data();
    if (verifyData.sold !== nextSold || verifyData.status !== nextStatus) {
      throw new Error('Firestore status did not match the requested state after update.');
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

export async function updateProductImagesInFirestore(
  item: ListingItem,
  nextPhotos: string[]
): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in as Super Admin first.');
  }
  const cleanPhotos = nextPhotos.map(sanitizeImageUrl).filter(Boolean).slice(0, 8);
  const primaryPhoto = cleanPhotos[0] || '';
  const ref = doc(db, PRODUCTS_COLLECTION, item.id);
  const docPath = `${PRODUCTS_COLLECTION}/${item.id}`;

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        photo: primaryPhoto,
        photos: cleanPhotos,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        buildFirestoreProductCreatePayload(
          {
            ...item,
            photo: primaryPhoto,
            photos: cleanPhotos.length > 0 ? cleanPhotos : undefined,
          },
          user.uid
        )
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

export type EditableSpecKey = (typeof ALLOWED_SPEC_KEYS)[number];

export interface ProductFieldPatch {
  name?: string;
  brand?: string;
  year?: number;
  price?: number;
  condition?: string;
  checkedNote?: string;
  problems?: string;
  reason?: string;
  sold?: boolean;
  status?: ProductStatus;
  specs?: Partial<Record<EditableSpecKey, string>>;
}

function buildValidatedUpdatePatch(
  item: ListingItem,
  patch: ProductFieldPatch,
  uid: string
): { updateFields: Record<string, unknown>; nextItem: ListingItem } {
  const updateFields: Record<string, unknown> = {
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
  const nextItem: ListingItem = {
    ...item,
    specs: { ...(item.specs || {}) },
  };

  if (patch.name !== undefined) {
    const clean = patch.name.trim();
    if (!clean) throw new Error('Product name cannot be empty.');
    if (clean.length > 160) throw new Error('Product name must be 160 characters or less.');
    updateFields.name = clean;
    nextItem.name = clean;
  }

  if (patch.brand !== undefined) {
    const clean = patch.brand.trim();
    if (!clean) throw new Error('Brand cannot be empty.');
    if (clean.length > 100) throw new Error('Brand must be 100 characters or less.');
    updateFields.brand = clean;
    nextItem.brand = clean;
  }

  if (patch.year !== undefined) {
    const parsed = Number(patch.year);
    if (!Number.isInteger(parsed) || parsed < 1950 || parsed > 2100) {
      throw new Error('Year must be a whole number between 1950 and 2100.');
    }
    updateFields.year = parsed;
    nextItem.year = parsed;
  }

  if (patch.price !== undefined) {
    const parsed = Number(patch.price);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100000000) {
      throw new Error('Price must be between 0 and 10,00,00,000.');
    }
    updateFields.price = parsed;
    nextItem.price = parsed;
  }

  if (patch.condition !== undefined) {
    const clean = patch.condition.trim();
    if (!clean) throw new Error('Condition cannot be empty.');
    if (clean.length > 80) throw new Error('Condition must be 80 characters or less.');
    updateFields.condition = clean;
    nextItem.condition = clean;
  }

  if (patch.checkedNote !== undefined) {
    const clean = patch.checkedNote.trim();
    if (clean.length > 300) throw new Error('Checked note must be 300 characters or less.');
    updateFields.checkedNote = clean;
    nextItem.checkedNote = clean || undefined;
  }

  if (patch.problems !== undefined) {
    const clean = patch.problems.trim();
    if (clean.length > 300) throw new Error('Known problems must be 300 characters or less.');
    updateFields.problems = clean;
    nextItem.problems = clean || undefined;
  }

  if (patch.reason !== undefined) {
    const clean = patch.reason.trim();
    if (clean.length > 300) throw new Error('Why selling must be 300 characters or less.');
    updateFields.reason = clean;
    nextItem.reason = clean || undefined;
  }

  if (patch.sold !== undefined || patch.status !== undefined) {
    const nextSold =
      patch.status !== undefined ? patch.status === 'sold' : Boolean(patch.sold);
    const nextStatus: ProductStatus = nextSold ? 'sold' : 'available';
    updateFields.sold = nextSold;
    updateFields.status = nextStatus;
    nextItem.sold = nextSold;
    nextItem.status = nextStatus;
  }

  if (patch.specs !== undefined) {
    const mergedSpecs: Record<string, string> = sanitizeSpecs(item.specs);
    for (const key of ALLOWED_SPEC_KEYS) {
      if (Object.prototype.hasOwnProperty.call(patch.specs, key)) {
        const raw = patch.specs[key];
        const clean = typeof raw === 'string' ? raw.trim() : '';
        if (clean.length > 160) {
          throw new Error(`Specification "${key}" must be 160 characters or less.`);
        }
        if (clean) {
          mergedSpecs[key] = clean;
        } else {
          delete mergedSpecs[key];
        }
      }
    }
    updateFields.specs = mergedSpecs;
    nextItem.specs = mergedSpecs;
  }

  return { updateFields, nextItem };
}

export async function updateProductFieldsInFirestore(
  item: ListingItem,
  patch: ProductFieldPatch
): Promise<ListingItem> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in as Super Admin first.');
  }
  if (!isValidDocId(item.id)) {
    throw new Error('Invalid product ID format.');
  }

  const { updateFields, nextItem } = buildValidatedUpdatePatch(item, patch, user.uid);
  const changedKeys = Object.keys(updateFields).filter(
    (k) => k !== 'updatedBy' && k !== 'updatedAt'
  );
  if (changedKeys.length === 0) {
    return item;
  }

  const ref = doc(db, PRODUCTS_COLLECTION, item.id);
  const docPath = `${PRODUCTS_COLLECTION}/${item.id}`;

  try {
    const snap = await getDocFromServer(ref);
    if (snap.exists()) {
      await updateDoc(ref, updateFields);
    } else {
      await setDoc(ref, buildFirestoreProductCreatePayload(nextItem, user.uid));
    }

    const verifySnap = await getDocFromServer(ref);
    if (!verifySnap.exists()) {
      throw new Error('Updated product could not be verified on the live database.');
    }
    const normalized = normalizeListingItemFromDoc(verifySnap.id, verifySnap.data());
    if (!normalized) {
      throw new Error('Updated product data returned an invalid format.');
    }
    return normalized;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

export async function syncSeedProductsToFirestore(
  seedItems: ListingItem[],
  deletedIds: Set<string>
): Promise<SyncCatalogResult> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in as Super Admin first.');
  }

  let synced = 0;
  let backfilledStatus = 0;
  let alreadySynced = 0;
  let skippedDeleted = 0;
  let verifiedCount = 0;
  const failedItems: SyncCatalogFailure[] = [];

  for (const item of seedItems) {
    if (deletedIds.has(item.id)) {
      skippedDeleted++;
      continue;
    }

    const ref = doc(db, PRODUCTS_COLLECTION, item.id);
    try {
      // Always check the authoritative server document (never rely on stale client cache)
      const existingSnap = await getDocFromServer(ref);
      if (existingSnap.exists()) {
        const data = existingSnap.data();
        const existingSold =
          data.status === 'sold' ? true : data.status === 'available' ? false : Boolean(data.sold);
        const expectedStatus: ProductStatus = existingSold ? 'sold' : 'available';
        if (data.status !== expectedStatus || data.sold !== existingSold) {
          // Backfill explicit status without overwriting an existing SOLD/AVAILABLE state
          await updateDoc(ref, {
            sold: existingSold,
            status: expectedStatus,
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          });
          const verifiedSnap = await getDocFromServer(ref);
          const vData = verifiedSnap.data();
          if (verifiedSnap.exists() && vData?.status === expectedStatus && vData?.sold === existingSold) {
            backfilledStatus++;
            verifiedCount++;
          } else {
            failedItems.push({
              id: item.id,
              name: item.name,
              error: 'Backfilled status could not be verified on Firestore server.',
            });
          }
        } else {
          alreadySynced++;
          verifiedCount++;
        }
        continue;
      }

      // Check tombstone directly on server before creating so deleted items never resurrect
      const tombSnap = await getDocFromServer(doc(db, DELETED_PRODUCTS_COLLECTION, item.id));
      if (tombSnap.exists()) {
        skippedDeleted++;
        continue;
      }

      await setDoc(ref, buildFirestoreProductCreatePayload(item, user.uid));

      // Verify the newly created document exists on the live Firestore server
      const verifySnap = await getDocFromServer(ref);
      if (verifySnap.exists()) {
        synced++;
        verifiedCount++;
      } else {
        failedItems.push({
          id: item.id,
          name: item.name,
          error: 'Write returned success but document was not readable from server.',
        });
      }
    } catch (err) {
      failedItems.push({
        id: item.id,
        name: item.name,
        error: extractFriendlyErrorMessage(err, 'Firestore write failed.'),
      });
    }
  }

  return {
    total: seedItems.length,
    synced,
    backfilledStatus,
    alreadySynced,
    skippedDeleted,
    failed: failedItems.length,
    remaining: failedItems.length,
    verifiedCount,
    failedItems,
    completedAt: new Date().toISOString(),
  };
}

export async function checkGitHubBackendStatus(): Promise<{
  configured: boolean;
  branch?: string;
  error?: string;
}> {
  const user = auth.currentUser;
  if (!user) return { configured: false, error: 'Not signed in.' };
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/admin/github-status', {
      headers: { Authorization: `Bearer ${idToken}`, Accept: 'application/json' },
    });
    if (!res.ok) {
      return { configured: false, error: `Status check failed (${res.status}).` };
    }
    const data = (await res.json()) as { configured?: boolean; branch?: string };
    return { configured: Boolean(data.configured), branch: data.branch };
  } catch {
    return { configured: false, error: 'Backend status endpoint unavailable.' };
  }
}

interface BackendDeleteResponse {
  ok?: boolean;
  configured?: boolean;
  deleted?: string[];
  alreadyMissing?: string[];
  skippedShared?: string[];
  failed?: Array<{ path: string; status: number; error: string }>;
  error?: string;
}

async function callGitHubDeleteApi(
  productId: string,
  imagePaths: string[]
): Promise<{ ok: boolean; configured: boolean; data: BackendDeleteResponse; error?: string }> {
  const user = auth.currentUser;
  if (!user) {
    return {
      ok: false,
      configured: false,
      data: {},
      error: 'Please sign in as Super Admin to delete repository images.',
    };
  }

  const idToken = await user.getIdToken();
  const res = await fetch('/api/admin/github-delete-images', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
    body: JSON.stringify({ productId, imagePaths }),
  });

  let data: BackendDeleteResponse = {};
  try {
    data = (await res.json()) as BackendDeleteResponse;
  } catch {
    // non-JSON response (e.g., static hosting without worker attached)
  }

  if (res.ok && data.ok) {
    return { ok: true, configured: data.configured !== false, data };
  }

  const errMsg =
    data.error ||
    (res.status === 404
      ? 'GitHub deletion API endpoint (/api/admin/github-delete-images) is not deployed on this host.'
      : `GitHub deletion API returned HTTP ${res.status}.`);
  return {
    ok: false,
    configured: Boolean(data.configured),
    data,
    error: errMsg,
  };
}

/**
 * Full permanent deletion workflow:
 * 1. Partition images into exclusive vs. shared across all active listings.
 * 2. Create a recoverable tracking record in /deletion_jobs/{jobId}.
 * 3. Atomically delete /products/{id} and create /deleted_products/{id} tombstone in Firestore.
 *    (Stops immediately if Firestore rejects permission/network — never deletes images first!)
 * 4. Delete exclusive Firebase Storage images (if any).
 * 5. Call secure backend endpoint to delete exclusive GitHub repository images.
 * 6. Update /deletion_jobs/{jobId} with exact completed/partial_failed/failed state.
 */
export async function permanentlyDeleteProductWorkflow(
  item: ListingItem,
  allActiveItems: ListingItem[]
): Promise<ProductDeleteResult> {
  const user = auth.currentUser;
  if (!user) {
    return {
      ok: false,
      dbDeleted: false,
      githubStatus: 'failed',
      deletedRepoPaths: [],
      alreadyMissingRepoPaths: [],
      skippedSharedPaths: [],
      failedRepoPaths: [],
      firebaseImageErrors: [],
      error: 'Please sign in as Super Admin to permanently delete products.',
    };
  }

  const { exclusiveRepoPaths, sharedRepoPaths, exclusiveExternalUrls } = partitionProductImages(
    item,
    allActiveItems
  );
  const jobId = `del-${item.id}-${Date.now()}`.slice(0, 128);
  const jobRef = doc(db, DELETION_JOBS_COLLECTION, jobId);

  const initialStatus: DeletionJobStatus =
    exclusiveRepoPaths.length > 0 ? 'pending' : 'not_needed';

  // Step 1: Persist tracking record first for safe recovery
  try {
    await setDoc(jobRef, {
      id: jobId,
      productId: item.id,
      productName: clampString(item.name, 160, 'Product'),
      imagePaths: exclusiveRepoPaths.slice(0, 8),
      skippedSharedPaths: sharedRepoPaths.slice(0, 8),
      failedPaths: [],
      dbDeleted: false,
      githubStatus: initialStatus,
      lastError: '',
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    const msg =
      err instanceof Error && err.message.toLowerCase().includes('permission')
        ? 'Permission denied. Only a verified Super Admin can permanently delete products.'
        : 'Could not start deletion workflow in Firestore. Nothing was deleted.';
    return {
      ok: false,
      dbDeleted: false,
      githubStatus: 'failed',
      deletedRepoPaths: [],
      alreadyMissingRepoPaths: [],
      skippedSharedPaths: sharedRepoPaths,
      failedRepoPaths: [],
      firebaseImageErrors: [],
      error: msg,
    };
  }

  // Step 2: Atomically remove product doc & write tombstone so caches/seeds cannot restore it
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, PRODUCTS_COLLECTION, item.id));
    batch.set(doc(db, DELETED_PRODUCTS_COLLECTION, item.id), {
      id: item.id,
      deletedBy: user.uid,
      deletedAt: serverTimestamp(),
    });
    batch.update(jobRef, {
      dbDeleted: true,
      githubStatus: initialStatus,
      lastError: '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    const msg =
      err instanceof Error && err.message.toLowerCase().includes('permission')
        ? 'Permission denied while deleting product from database. Nothing was removed.'
        : 'Database deletion failed. The product and its images were preserved.';
    await updateDoc(jobRef, {
      dbDeleted: false,
      githubStatus: 'failed',
      lastError: msg.slice(0, 500),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
    return {
      ok: false,
      dbDeleted: false,
      githubStatus: 'failed',
      deletedRepoPaths: [],
      alreadyMissingRepoPaths: [],
      skippedSharedPaths: sharedRepoPaths,
      failedRepoPaths: [],
      firebaseImageErrors: [],
      error: msg,
      jobId,
    };
  }

  // Step 3: Remove exclusive Firebase Storage images (if this listing had uploaded photos)
  const firebaseImageErrors: string[] = [];
  const fbUrls = exclusiveExternalUrls.filter((u) => isFirebaseStorageUrl(u));
  if (fbUrls.length > 0) {
    const settled = await Promise.all(fbUrls.map((u) => deleteImageByUrl(u)));
    for (const r of settled) {
      if (r.error) firebaseImageErrors.push(r.error);
    }
  }

  // Step 4: If there are no exclusive GitHub repo image paths, we're completely done!
  if (exclusiveRepoPaths.length === 0) {
    if (firebaseImageErrors.length > 0) {
      const errText = `Product deleted from database, but ${firebaseImageErrors.length} uploaded storage image(s) failed to delete.`;
      await updateDoc(jobRef, {
        dbDeleted: true,
        githubStatus: 'not_needed',
        lastError: errText.slice(0, 500),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      return {
        ok: false,
        dbDeleted: true,
        githubStatus: 'not_needed',
        deletedRepoPaths: [],
        alreadyMissingRepoPaths: [],
        skippedSharedPaths: sharedRepoPaths,
        failedRepoPaths: [],
        firebaseImageErrors,
        error: errText,
        jobId,
      };
    }

    return {
      ok: true,
      dbDeleted: true,
      githubStatus: 'not_needed',
      deletedRepoPaths: [],
      alreadyMissingRepoPaths: [],
      skippedSharedPaths: sharedRepoPaths,
      failedRepoPaths: [],
      firebaseImageErrors: [],
      jobId,
    };
  }

  // Step 5: Secure backend GitHub deletion for exclusive repository images
  try {
    const apiResult = await callGitHubDeleteApi(item.id, exclusiveRepoPaths);
    const deletedRepoPaths = apiResult.data.deleted || [];
    const alreadyMissingRepoPaths = apiResult.data.alreadyMissing || [];
    const serverShared = apiResult.data.skippedShared || [];
    const mergedShared = Array.from(new Set([...sharedRepoPaths, ...serverShared]));
    const failedFromServer = (apiResult.data.failed || []).map((f) => f.path);

    if (apiResult.ok) {
      await updateDoc(jobRef, {
        dbDeleted: true,
        githubStatus: 'completed',
        failedPaths: [],
        skippedSharedPaths: mergedShared.slice(0, 8),
        lastError: '',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      return {
        ok: firebaseImageErrors.length === 0,
        dbDeleted: true,
        githubStatus: 'completed',
        deletedRepoPaths,
        alreadyMissingRepoPaths,
        skippedSharedPaths: mergedShared,
        failedRepoPaths: [],
        firebaseImageErrors,
        configured: apiResult.configured,
        error:
          firebaseImageErrors.length > 0
            ? `Product and GitHub image(s) deleted, but ${firebaseImageErrors.length} storage image(s) failed.`
            : undefined,
        jobId,
      };
    }

    const failedPaths =
      failedFromServer.length > 0 ? failedFromServer : exclusiveRepoPaths;
    const nextStatus: DeletionJobStatus =
      deletedRepoPaths.length > 0 || alreadyMissingRepoPaths.length > 0
        ? 'partial_failed'
        : 'failed';
    const errText =
      apiResult.error ||
      'Product removed from database, but GitHub image deletion failed and can be retried.';

    await updateDoc(jobRef, {
      dbDeleted: true,
      githubStatus: nextStatus,
      failedPaths: failedPaths.slice(0, 8),
      skippedSharedPaths: mergedShared.slice(0, 8),
      lastError: errText.slice(0, 500),
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    return {
      ok: false,
      dbDeleted: true,
      githubStatus: nextStatus,
      deletedRepoPaths,
      alreadyMissingRepoPaths,
      skippedSharedPaths: mergedShared,
      failedRepoPaths: failedPaths,
      firebaseImageErrors,
      configured: apiResult.configured,
      error: errText,
      jobId,
    };
  } catch (err) {
    const errText =
      err instanceof Error
        ? `Product removed from database, but GitHub image deletion could not be reached: ${err.message}`
        : 'Product removed from database, but GitHub image deletion failed.';
    await updateDoc(jobRef, {
      dbDeleted: true,
      githubStatus: 'failed',
      failedPaths: exclusiveRepoPaths.slice(0, 8),
      skippedSharedPaths: sharedRepoPaths.slice(0, 8),
      lastError: errText.slice(0, 500),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
    return {
      ok: false,
      dbDeleted: true,
      githubStatus: 'failed',
      deletedRepoPaths: [],
      alreadyMissingRepoPaths: [],
      skippedSharedPaths: sharedRepoPaths,
      failedRepoPaths: exclusiveRepoPaths,
      firebaseImageErrors,
      configured: false,
      error: errText,
      jobId,
    };
  }
}

export async function retryDeletionJob(job: DeletionJobRecord): Promise<{
  ok: boolean;
  error?: string;
}> {
  const user = auth.currentUser;
  if (!user) return { ok: false, error: 'Please sign in as Super Admin first.' };

  const pathsToRetry = job.failedPaths.length > 0 ? job.failedPaths : job.imagePaths;
  if (pathsToRetry.length === 0) {
    await updateDoc(doc(db, DELETION_JOBS_COLLECTION, job.id), {
      githubStatus: 'completed',
      failedPaths: [],
      lastError: '',
      updatedAt: serverTimestamp(),
    });
    return { ok: true };
  }

  try {
    const apiResult = await callGitHubDeleteApi(job.productId, pathsToRetry);
    const jobRef = doc(db, DELETION_JOBS_COLLECTION, job.id);
    const mergedShared = Array.from(
      new Set([...job.skippedSharedPaths, ...(apiResult.data.skippedShared || [])])
    );

    if (apiResult.ok) {
      await updateDoc(jobRef, {
        githubStatus: 'completed',
        failedPaths: [],
        skippedSharedPaths: mergedShared.slice(0, 8),
        lastError: '',
        updatedAt: serverTimestamp(),
      });
      return { ok: true };
    }

    const failedPaths = (apiResult.data.failed || []).map((f) => f.path);
    const nextFailed = failedPaths.length > 0 ? failedPaths : pathsToRetry;
    const status: DeletionJobStatus =
      (apiResult.data.deleted?.length || 0) > 0 ? 'partial_failed' : 'failed';
    const msg = apiResult.error || 'Retry failed. Please check GitHub backend secrets.';

    await updateDoc(jobRef, {
      githubStatus: status,
      failedPaths: nextFailed.slice(0, 8),
      skippedSharedPaths: mergedShared.slice(0, 8),
      lastError: msg.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
    return { ok: false, error: msg };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error retrying GitHub deletion.';
    return { ok: false, error: msg };
  }
}

export async function removeDeletionJob(jobId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in as Super Admin first.');
  await deleteDoc(doc(db, DELETION_JOBS_COLLECTION, jobId));
}
