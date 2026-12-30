import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

export const MASTER_SUPER_ADMIN_EMAIL = 'sarvagyamishra70@gmail.com';
export const BOOTSTRAPPED_ADMIN_EMAILS: readonly string[] = [
  MASTER_SUPER_ADMIN_EMAIL,
  'nagrimart@gmail.com',
];

const LOWER_EMAIL_PATTERN = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const MAX_EMAIL_LENGTH = 254;
const AUTHORIZED_ADMINS_COLLECTION = 'authorized_admins';

export interface SuperAdminEntry {
  email: string;
  role: 'super_admin';
  addedByUid: string;
  createdAt: string | null;
}

export interface AuthUserRef {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export function normalizeAdminEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isBootstrappedAdminEmail(email: string): boolean {
  const lower = normalizeAdminEmail(email);
  return BOOTSTRAPPED_ADMIN_EMAILS.includes(lower);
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

function timestampToIso(value: unknown): string | null {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return null;
}

export async function fetchSuperAdmins(): Promise<SuperAdminEntry[]> {
  try {
    const snap = await getDocs(
      queryAdmins()
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        email: String(data.email || d.id),
        role: 'super_admin' as const,
        addedByUid: String(data.addedByUid || ''),
        createdAt: timestampToIso(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, AUTHORIZED_ADMINS_COLLECTION);
  }
}

function queryAdmins() {
  return query(
    collection(db, AUTHORIZED_ADMINS_COLLECTION),
    orderBy('email', 'asc'),
    limit(100)
  );
}

export async function authorizeSuperAdmin(
  rawEmail: string,
  currentUser: AuthUserRef
): Promise<{ ok: true; entry: SuperAdminEntry } | { ok: false; error: string }> {
  const { email, error } = validateAdminEmail(rawEmail);
  if (error) {
    return { ok: false, error };
  }

  const callerEmail = normalizeAdminEmail(currentUser.email);
  if (!currentUser.emailVerified || callerEmail !== MASTER_SUPER_ADMIN_EMAIL) {
    return {
      ok: false,
      error: 'Only the Master Super Admin – Owner can authorize additional Super Admins.',
    };
  }

  const docPath = `${AUTHORIZED_ADMINS_COLLECTION}/${email}`;
  try {
    await setDoc(doc(db, AUTHORIZED_ADMINS_COLLECTION, email), {
      email,
      role: 'super_admin',
      addedByUid: currentUser.uid,
      createdAt: serverTimestamp(),
    });

    return {
      ok: true,
      entry: {
        email,
        role: 'super_admin',
        addedByUid: currentUser.uid,
        createdAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.CREATE, docPath);
    } catch (wrapped) {
      return {
        ok: false,
        error:
          wrapped instanceof Error && wrapped.message.includes('permission')
            ? 'Permission denied by Firestore security rules. Only the verified Master Super Admin – Owner can manage Super Admins.'
            : 'Could not authorize this email. It may already exist or you may lack permission.',
      };
    }
  }
}

export async function revokeSuperAdmin(
  rawEmail: string,
  currentUser: AuthUserRef
): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = normalizeAdminEmail(rawEmail);
  if (email === MASTER_SUPER_ADMIN_EMAIL) {
    return {
      ok: false,
      error: 'Master Super Admin – Owner is permanently protected and cannot be removed.',
    };
  }

  const callerEmail = normalizeAdminEmail(currentUser.email);
  if (!currentUser.emailVerified || callerEmail !== MASTER_SUPER_ADMIN_EMAIL) {
    return {
      ok: false,
      error: 'Only the Master Super Admin – Owner can remove Super Admins.',
    };
  }

  const docPath = `${AUTHORIZED_ADMINS_COLLECTION}/${email}`;
  try {
    await deleteDoc(doc(db, AUTHORIZED_ADMINS_COLLECTION, email));
    return { ok: true };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    } catch {
      return {
        ok: false,
        error: 'Permission denied or network error while removing Super Admin.',
      };
    }
  }
}
