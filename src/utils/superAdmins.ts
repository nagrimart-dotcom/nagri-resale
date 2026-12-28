import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

export const MASTER_SUPER_ADMIN_EMAIL = 'sarvagyamishra70@gmail.com';
const LOWER_EMAIL_PATTERN = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const MAX_EMAIL_LENGTH = 254;
const SUPER_ADMINS_COLLECTION = 'super_admins';

export interface SuperAdminEntry {
  email: string;
  role: 'super_admin';
  addedByUid: string;
  addedByEmail: string;
  createdAt?: Timestamp | null;
}

export function normalizeAdminEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateAdminEmail(raw: string): { email: string; error?: string } {
  const email = normalizeAdminEmail(raw);
  if (!email) {
    return { email, error: 'Please enter a Gmail or email address.' };
  }
  if (email.length > MAX_EMAIL_LENGTH || !LOWER_EMAIL_PATTERN.test(email)) {
    return { email, error: 'Please enter a valid email address (for example, name@gmail.com).' };
  }
  if (email === MASTER_SUPER_ADMIN_EMAIL) {
    return {
      email,
      error: 'Master Super Admin – Owner is already permanently authorized and protected.',
    };
  }
  return { email };
}

export async function fetchSuperAdmins(): Promise<SuperAdminEntry[]> {
  try {
    const q = query(collection(db, SUPER_ADMINS_COLLECTION), limit(100));
    const snapshot = await getDocs(q);
    const entries: SuperAdminEntry[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      entries.push({
        email: String(data.email || docSnap.id),
        role: 'super_admin',
        addedByUid: String(data.addedByUid || ''),
        addedByEmail: String(data.addedByEmail || ''),
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null,
      });
    });
    entries.sort((a, b) => a.email.localeCompare(b.email));
    return entries;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, SUPER_ADMINS_COLLECTION);
  }
}

export async function authorizeSuperAdmin(
  rawEmail: string,
  currentUser: User
): Promise<{ ok: true; entry: SuperAdminEntry } | { ok: false; error: string }> {
  const { email, error } = validateAdminEmail(rawEmail);
  if (error) {
    return { ok: false, error };
  }

  const callerEmail = (currentUser.email || '').trim().toLowerCase();
  if (!currentUser.emailVerified || callerEmail !== MASTER_SUPER_ADMIN_EMAIL) {
    return {
      ok: false,
      error: 'Only the Master Super Admin – Owner can authorize additional Super Admins.',
    };
  }

  const targetRef = doc(db, SUPER_ADMINS_COLLECTION, email);
  const targetPath = `${SUPER_ADMINS_COLLECTION}/${email}`;

  let existing;
  try {
    existing = await getDoc(targetRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, targetPath);
  }

  if (existing.exists()) {
    return { ok: false, error: `${email} is already an authorized Super Admin.` };
  }

  try {
    await setDoc(targetRef, {
      email,
      role: 'super_admin',
      addedByUid: currentUser.uid,
      addedByEmail: callerEmail,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, targetPath);
  }

  return {
    ok: true,
    entry: {
      email,
      role: 'super_admin',
      addedByUid: currentUser.uid,
      addedByEmail: callerEmail,
      createdAt: null,
    },
  };
}

export async function revokeSuperAdmin(
  rawEmail: string,
  currentUser: User
): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = normalizeAdminEmail(rawEmail);
  if (email === MASTER_SUPER_ADMIN_EMAIL) {
    return {
      ok: false,
      error: 'Master Super Admin – Owner is permanently protected and cannot be removed.',
    };
  }

  const callerEmail = (currentUser.email || '').trim().toLowerCase();
  if (!currentUser.emailVerified || callerEmail !== MASTER_SUPER_ADMIN_EMAIL) {
    return {
      ok: false,
      error: 'Only the Master Super Admin – Owner can remove Super Admins.',
    };
  }

  const targetRef = doc(db, SUPER_ADMINS_COLLECTION, email);
  const targetPath = `${SUPER_ADMINS_COLLECTION}/${email}`;

  try {
    await deleteDoc(targetRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, targetPath);
  }

  return { ok: true };
}
