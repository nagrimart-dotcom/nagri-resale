import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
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
  HomepageDisplayMode,
  HomepageSectionRecord,
  HomepageSectionType,
  ListingItem,
} from '../types';

export const HOMEPAGE_SECTIONS_COLLECTION = 'homepage_sections';
export const MAX_SECTION_NAME_LENGTH = 80;
export const MAX_SECTION_PRODUCTS = 50;

export const BUILTIN_SECTION_IDS = {
  featured: 'featured',
  freshArrivals: 'fresh_arrivals',
  topPicks: 'top_picks',
} as const;

const VALID_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

function isValidId(id: string): boolean {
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

function sanitizeProductIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const clean = entry.trim();
    if (!isValidId(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= MAX_SECTION_PRODUCTS) break;
  }
  return out;
}

function clampOrder(raw: unknown, fallback = 0): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1000, Math.max(0, n));
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  return new Date(0).toISOString();
}

export function getDefaultBuiltinSections(): HomepageSectionRecord[] {
  const epoch = new Date(0).toISOString();
  return [
    {
      id: BUILTIN_SECTION_IDS.featured,
      name: 'Featured Products',
      sectionType: 'featured',
      displayOrder: 0,
      isActive: true,
      displayMode: 'manual',
      productIds: [],
      imageUrl: '',
      createdBy: 'system',
      updatedBy: 'system',
      createdAt: epoch,
      updatedAt: epoch,
    },
    {
      id: BUILTIN_SECTION_IDS.freshArrivals,
      name: 'Fresh Arrivals',
      sectionType: 'fresh_arrivals',
      displayOrder: 1,
      isActive: true,
      displayMode: 'auto',
      productIds: [],
      imageUrl: '',
      createdBy: 'system',
      updatedBy: 'system',
      createdAt: epoch,
      updatedAt: epoch,
    },
    {
      id: BUILTIN_SECTION_IDS.topPicks,
      name: 'Top Picks',
      sectionType: 'top_picks',
      displayOrder: 2,
      isActive: true,
      displayMode: 'manual',
      productIds: [],
      imageUrl: '',
      createdBy: 'system',
      updatedBy: 'system',
      createdAt: epoch,
      updatedAt: epoch,
    },
  ];
}

function normalizeSectionFromDoc(
  id: string,
  data: Record<string, unknown>
): HomepageSectionRecord | null {
  if (!isValidId(id)) return null;
  const name = typeof data.name === 'string' ? data.name.trim().slice(0, MAX_SECTION_NAME_LENGTH) : '';
  const validTypes: HomepageSectionType[] = ['featured', 'fresh_arrivals', 'top_picks', 'custom'];
  const rawType = data.sectionType as HomepageSectionType;
  if (!name || !validTypes.includes(rawType)) return null;

  const displayMode: HomepageDisplayMode =
    data.displayMode === 'auto' && rawType === 'fresh_arrivals' ? 'auto' : 'manual';

  return {
    id,
    name,
    sectionType: rawType,
    displayOrder: clampOrder(data.displayOrder, 10),
    isActive: data.isActive !== false,
    displayMode,
    productIds: sanitizeProductIds(data.productIds),
    imageUrl: sanitizeImageUrl(data.imageUrl),
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : '',
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

export function mergeWithDefaultSections(
  cloudSections: HomepageSectionRecord[]
): HomepageSectionRecord[] {
  const byId = new Map<string, HomepageSectionRecord>();
  for (const s of getDefaultBuiltinSections()) {
    byId.set(s.id, s);
  }
  for (const s of cloudSections) {
    byId.set(s.id, s);
  }
  return Array.from(byId.values()).sort((a, b) => {
    if (a.displayOrder !== b.displayOrder) return a.displayOrder - b.displayOrder;
    return a.name.localeCompare(b.name);
  });
}

export function subscribeHomepageSections(
  onData: (sections: HomepageSectionRecord[], cloudIds: Set<string>) => void,
  onError: (errMsg: string) => void
): () => void {
  const q = query(collection(db, HOMEPAGE_SECTIONS_COLLECTION), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const parsed: HomepageSectionRecord[] = [];
      const ids = new Set<string>();
      for (const d of snap.docs) {
        const norm = normalizeSectionFromDoc(d.id, d.data());
        if (norm) {
          parsed.push(norm);
          ids.add(norm.id);
        }
      }
      onData(mergeWithDefaultSections(parsed), ids);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, HOMEPAGE_SECTIONS_COLLECTION);
      } catch {
        onError('Could not connect to homepage configuration in Firestore.');
      }
    }
  );
}

export function makeCustomSectionId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 6);
  return `sec-${slug || 'section'}-${Date.now().toString(36)}-${rand}`.slice(0, 128);
}

export async function upsertHomepageSection(
  section: Pick<
    HomepageSectionRecord,
    'id' | 'name' | 'sectionType' | 'displayOrder' | 'isActive' | 'displayMode' | 'productIds' | 'imageUrl'
  >
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in as Super Admin first.');
  if (!isValidId(section.id)) throw new Error('Invalid section ID.');

  const cleanName = section.name.trim().slice(0, MAX_SECTION_NAME_LENGTH);
  if (!cleanName) throw new Error('Section name is required.');

  const cleanProductIds = sanitizeProductIds(section.productIds);
  const cleanImageUrl = sanitizeImageUrl(section.imageUrl);
  const cleanOrder = clampOrder(section.displayOrder, 0);
  const ref = doc(db, HOMEPAGE_SECTIONS_COLLECTION, section.id);
  const docPath = `${HOMEPAGE_SECTIONS_COLLECTION}/${section.id}`;

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        name: cleanName,
        displayOrder: cleanOrder,
        isActive: Boolean(section.isActive),
        displayMode: section.sectionType === 'fresh_arrivals' ? section.displayMode : 'manual',
        productIds: cleanProductIds,
        imageUrl: cleanImageUrl,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: section.id,
        name: cleanName,
        sectionType: section.sectionType,
        displayOrder: cleanOrder,
        isActive: Boolean(section.isActive),
        displayMode: section.sectionType === 'fresh_arrivals' ? section.displayMode : 'manual',
        productIds: cleanProductIds,
        imageUrl: cleanImageUrl,
        createdBy: user.uid,
        updatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, docPath);
  }
}

export async function deleteCustomHomepageSection(sectionId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in as Super Admin first.');
  if (
    sectionId === BUILTIN_SECTION_IDS.featured ||
    sectionId === BUILTIN_SECTION_IDS.freshArrivals ||
    sectionId === BUILTIN_SECTION_IDS.topPicks
  ) {
    throw new Error('Built-in homepage sections cannot be deleted. You can disable them instead.');
  }
  const docPath = `${HOMEPAGE_SECTIONS_COLLECTION}/${sectionId}`;
  try {
    await deleteDoc(doc(db, HOMEPAGE_SECTIONS_COLLECTION, sectionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export async function reorderHomepageSectionsInFirestore(
  orderedSections: HomepageSectionRecord[]
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in as Super Admin first.');
  try {
    const batch = writeBatch(db);
    for (let i = 0; i < orderedSections.length; i++) {
      const s = orderedSections[i];
      const ref = doc(db, HOMEPAGE_SECTIONS_COLLECTION, s.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        batch.update(ref, {
          displayOrder: i,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          id: s.id,
          name: s.name.trim().slice(0, MAX_SECTION_NAME_LENGTH),
          sectionType: s.sectionType,
          displayOrder: i,
          isActive: Boolean(s.isActive),
          displayMode: s.sectionType === 'fresh_arrivals' ? s.displayMode : 'manual',
          productIds: sanitizeProductIds(s.productIds),
          imageUrl: sanitizeImageUrl(s.imageUrl),
          createdBy: user.uid,
          updatedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, HOMEPAGE_SECTIONS_COLLECTION);
  }
}

/**
 * Automatically removes a SOLD or permanently deleted product ID from any
 * Firestore homepage_sections document referencing it. Never fails the caller.
 */
export async function removeProductFromAllHomepageSections(productId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !isValidId(productId)) return;
  try {
    const snap = await getDocs(query(collection(db, HOMEPAGE_SECTIONS_COLLECTION), limit(50)));
    const batch = writeBatch(db);
    let dirty = 0;
    for (const d of snap.docs) {
      const data = d.data();
      const ids = Array.isArray(data.productIds) ? (data.productIds as unknown[]).map(String) : [];
      if (!ids.includes(productId)) continue;
      const nextIds = ids.filter((id) => id !== productId).slice(0, MAX_SECTION_PRODUCTS);
      batch.update(doc(db, HOMEPAGE_SECTIONS_COLLECTION, d.id), {
        productIds: nextIds,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      dirty++;
    }
    if (dirty > 0) {
      await batch.commit();
    }
  } catch (err) {
    console.warn('Could not prune product from homepage sections:', err);
  }
}

/**
 * Picks a diverse cross-category slice of available items for graceful fallback
 * before Super Admin customizes Featured Products / Top Picks.
 */
export function selectDiverseAvailableItems(
  availableItems: ListingItem[],
  maxCount: number,
  excludeIds?: Set<string>
): ListingItem[] {
  const pool = excludeIds
    ? availableItems.filter((it) => !excludeIds.has(it.id))
    : availableItems;
  const picked: ListingItem[] = [];
  const pickedIds = new Set<string>();
  const seenCategories = new Set<string>();

  // Pass 1: one per distinct category for rich marketplace variety
  for (const item of pool) {
    const catKey = item.category.trim().toLowerCase();
    if (!seenCategories.has(catKey)) {
      seenCategories.add(catKey);
      picked.push(item);
      pickedIds.add(item.id);
      if (picked.length >= maxCount) return picked;
    }
  }

  // Pass 2: fill remaining slots from remaining available items
  for (const item of pool) {
    if (!pickedIds.has(item.id)) {
      picked.push(item);
      pickedIds.add(item.id);
      if (picked.length >= maxCount) break;
    }
  }
  return picked;
}

/**
 * Resolves the exact ordered, deduplicated, strictly AVAILABLE products for a section.
 * Automatically excludes SOLD items, deleted items, and missing product IDs.
 */
export function resolveSectionProducts(
  section: HomepageSectionRecord,
  allActiveItems: ListingItem[],
  options?: {
    fallbackMax?: number;
    useFallbackWhenEmpty?: boolean;
    excludeIdsForFallback?: Set<string>;
  }
): { products: ListingItem[]; isFallback: boolean } {
  const availableItems = allActiveItems.filter((it) => !it.sold && it.status !== 'sold');
  const byId = new Map(availableItems.map((it) => [it.id, it]));

  if (section.sectionType === 'fresh_arrivals' && section.displayMode === 'auto') {
    const sorted = availableItems.slice().sort((a, b) => {
      const aTime = a.createdAtMs ?? 0;
      const bTime = b.createdAtMs ?? 0;
      if (aTime !== bTime) return bTime - aTime;
      return 0;
    });
    return { products: sorted.slice(0, 8), isFallback: false };
  }

  const resolved: ListingItem[] = [];
  const seen = new Set<string>();
  for (const pid of section.productIds) {
    if (seen.has(pid)) continue;
    const item = byId.get(pid);
    if (!item) continue;
    seen.add(pid);
    resolved.push(item);
  }

  if (
    resolved.length === 0 &&
    options?.useFallbackWhenEmpty &&
    (options.fallbackMax ?? 0) > 0
  ) {
    const fallback = selectDiverseAvailableItems(
      availableItems,
      options.fallbackMax ?? 8,
      options.excludeIdsForFallback
    );
    return { products: fallback, isFallback: true };
  }

  return { products: resolved, isFallback: false };
}
