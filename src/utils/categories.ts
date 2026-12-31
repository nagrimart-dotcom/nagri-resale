import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { CategoryRecord } from '../types';
import {
  deleteImageByUrl,
  isFirebaseStorageUrl,
  optimizeCategoryImage,
  STORAGE_BUCKETS,
  uploadImageToFirebase,
  validateImageFile,
} from './storage';

const CATEGORIES_COLLECTION = 'categories';
export const MAX_CATEGORY_NAME_LENGTH = 80;
export const MAX_CATEGORY_DESCRIPTION_LENGTH = 300;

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

function makeCategoryId(): string {
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 8);
  return `cat-${Date.now()}-${rand}`;
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

function parseCategoryDocs(docs: Array<{ id: string; data: () => Record<string, unknown> }>): CategoryRecord[] {
  const safeRows: CategoryRecord[] = [];
  for (const d of docs) {
    const data = d.data();
    const imageUrl = typeof data.image_url === 'string' ? data.image_url : '';
    const name = typeof data.name === 'string' ? data.name : '';
    if (!name || !isValidHttpsImageUrl(imageUrl)) continue;
    safeRows.push({
      id: d.id,
      name,
      description:
        typeof data.description === 'string' && data.description.trim()
          ? data.description.trim()
          : null,
      image_url: imageUrl,
      created_at: timestampToIso(data.created_at),
      updated_at: timestampToIso(data.updated_at),
      created_by: typeof data.created_by === 'string' ? data.created_by : '',
    });
  }
  return safeRows;
}

export function subscribeCategories(
  onData: (categories: CategoryRecord[]) => void,
  onError: (err: string) => void
): () => void {
  const q = query(
    collection(db, CATEGORIES_COLLECTION),
    orderBy('created_at', 'asc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(parseCategoryDocs(snap.docs));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, CATEGORIES_COLLECTION);
      } catch {
        onError('Could not subscribe to categories from Firebase Firestore.');
      }
    }
  );
}

export async function fetchCategories(): Promise<{
  categories: CategoryRecord[];
  error: string | null;
  tableMissing?: boolean;
}> {
  try {
    const q = query(
      collection(db, CATEGORIES_COLLECTION),
      orderBy('created_at', 'asc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return { categories: parseCategoryDocs(snap.docs), error: null };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, CATEGORIES_COLLECTION);
    } catch {
      return {
        categories: [],
        error: 'Could not load categories from Firebase Firestore.',
      };
    }
  }
}

export async function createCategory(params: {
  name: string;
  description: string;
  imageFile: File;
  onProgress?: (percent: number) => void;
}): Promise<CategoryRecord> {
  const user = auth.currentUser;
  if (!user) {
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
  const uploaded = await uploadImageToFirebase({
    file: optimizedFile,
    bucket: STORAGE_BUCKETS.categories,
    folder: 'items',
    onProgress: params.onProgress,
  });

  const id = makeCategoryId();
  const docPath = `${CATEGORIES_COLLECTION}/${id}`;
  const nowIso = new Date().toISOString();

  try {
    await setDoc(doc(db, CATEGORIES_COLLECTION, id), {
      id,
      name: validated.name,
      description: validated.description || '',
      image_url: uploaded.publicUrl,
      created_by: user.uid,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  } catch (err) {
    await deleteImageByUrl(uploaded.publicUrl).catch(() => {});
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }

  return {
    id,
    name: validated.name,
    description: validated.description,
    image_url: uploaded.publicUrl,
    created_at: nowIso,
    updated_at: nowIso,
    created_by: user.uid,
  };
}

export async function updateCategory(params: {
  existing: CategoryRecord;
  name: string;
  description: string;
  newImageFile?: File | null;
  onProgress?: (percent: number) => void;
}): Promise<CategoryRecord> {
  const user = auth.currentUser;
  if (!user) {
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
    const uploaded = await uploadImageToFirebase({
      file: optimizedFile,
      bucket: STORAGE_BUCKETS.categories,
      folder: 'items',
      onProgress: params.onProgress,
    });
    newUploadedUrl = uploaded.publicUrl;
  }

  const nextImageUrl = newUploadedUrl || params.existing.image_url;
  const docPath = `${CATEGORIES_COLLECTION}/${params.existing.id}`;

  try {
    await updateDoc(doc(db, CATEGORIES_COLLECTION, params.existing.id), {
      name: validated.name,
      description: validated.description || '',
      image_url: nextImageUrl,
      updated_at: serverTimestamp(),
    });
  } catch (err) {
    if (newUploadedUrl) {
      await deleteImageByUrl(newUploadedUrl).catch(() => {});
    }
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }

  if (
    newUploadedUrl &&
    params.existing.image_url &&
    params.existing.image_url !== newUploadedUrl &&
    isFirebaseStorageUrl(params.existing.image_url)
  ) {
    const removed = await deleteImageByUrl(params.existing.image_url);
    if (removed.error) {
      console.warn('Old category image could not be removed:', removed.error);
    }
  }

  return {
    ...params.existing,
    name: validated.name,
    description: validated.description,
    image_url: nextImageUrl,
    updated_at: new Date().toISOString(),
  };
}

export async function deleteCategory(category: CategoryRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with an authorized admin account first.');
  }

  const docPath = `${CATEGORIES_COLLECTION}/${category.id}`;
  try {
    await deleteDoc(doc(db, CATEGORIES_COLLECTION, category.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }

  if (category.image_url && isFirebaseStorageUrl(category.image_url)) {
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
