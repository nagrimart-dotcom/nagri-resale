import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { UserRole } from '../types';
import {
  deleteImageByUrl,
  isSupabasePublicImageUrl,
  replaceImageInSupabase,
} from '../utils/storage';
import {
  checkFirebaseSupabaseRoleClaim,
  resetClaimSyncCache,
  STORAGE_BUCKETS,
} from '../supabase';
import { MASTER_SUPER_ADMIN_EMAIL } from '../utils/superAdmins';

export { MASTER_SUPER_ADMIN_EMAIL };

const MAX_DISPLAY_NAME = 120;
const MAX_EMAIL = 254;
const MAX_PHOTO_URL = 1024;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  role: UserRole;
  provider: 'google.com';
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfileRecord | null;
  role: UserRole;
  authReady: boolean;
  authLoading: boolean;
  adminChecking: boolean;
  isMasterSuperAdmin: boolean;
  isAdmin: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  updateProfilePhoto: (
    file: File,
    onProgress?: (percent: number) => void
  ) => Promise<{ ok: true; url: string } | { ok: false; error: string }>;
  removeProfilePhoto: () => Promise<{ ok: true } | { ok: false; error: string }>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function sanitizeDisplayName(name: string | null | undefined, email: string): string {
  const cleaned = (name || '').trim();
  if (cleaned) return cleaned.slice(0, MAX_DISPLAY_NAME);
  const fallback = email.split('@')[0]?.trim() || 'Nagri User';
  return fallback.slice(0, MAX_DISPLAY_NAME);
}

function sanitizePhotoUrl(url: string | null | undefined): string {
  const cleaned = (url || '').trim();
  if (!cleaned || !cleaned.startsWith('https://')) return '';
  return cleaned.length <= MAX_PHOTO_URL ? cleaned : '';
}

function formatAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in cancelled. Tap Continue with Google to try again.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in window is already open.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Console yet. Add it under Authentication → Settings → Authorized domains.';
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is not enabled in Firebase Console yet.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return 'Could not sign in with Google. Please try again.';
  }
}

async function resolveUserRole(user: User): Promise<UserRole> {
  if (!user.emailVerified) return 'user';
  const emailLower = (user.email || '').trim().toLowerCase();
  if (!emailLower) return 'user';

  if (emailLower === MASTER_SUPER_ADMIN_EMAIL) {
    return 'master_super_admin';
  }

  // Primary allowlist: /super_admins/{emailLower} (managed only by Master Super Admin)
  try {
    const superAdminSnap = await getDoc(doc(db, 'super_admins', emailLower));
    if (superAdminSnap.exists()) {
      return 'super_admin';
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `super_admins/${emailLower}`);
  }

  // Legacy UID allowlist preserved untouched for backwards compatibility
  try {
    const legacyAdminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (legacyAdminSnap.exists()) {
      return 'super_admin';
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `admins/${user.uid}`);
  }

  return 'user';
}

async function syncUserProfile(user: User, resolvedRole: UserRole): Promise<UserProfileRecord | null> {
  const rawEmail = (user.email || '').trim().slice(0, MAX_EMAIL);
  if (!user.emailVerified || !rawEmail || !EMAIL_PATTERN.test(rawEmail)) {
    return null;
  }

  const sanitized: UserProfileRecord = {
    uid: user.uid,
    displayName: sanitizeDisplayName(user.displayName, rawEmail),
    email: rawEmail,
    photoURL: sanitizePhotoUrl(user.photoURL),
    role: resolvedRole,
    provider: 'google.com',
  };

  const userRef = doc(db, 'users', user.uid);
  const path = `users/${user.uid}`;

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existingSnap.exists()) {
    try {
      await setDoc(userRef, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return sanitized;
  }

  const existingData = existingSnap.data();
  const existingPhoto =
    typeof existingData.photoURL === 'string' ? existingData.photoURL : '';
  const keepCustomPhoto = isSupabasePublicImageUrl(existingPhoto);
  const effectivePhotoUrl = keepCustomPhoto ? existingPhoto : sanitized.photoURL;

  const profileChanged =
    existingData.displayName !== sanitized.displayName ||
    existingData.email !== sanitized.email ||
    existingData.photoURL !== effectivePhotoUrl ||
    existingData.role !== sanitized.role;

  try {
    await updateDoc(
      userRef,
      profileChanged
        ? {
            displayName: sanitized.displayName,
            email: sanitized.email,
            photoURL: effectivePhotoUrl,
            role: sanitized.role,
            updatedAt: serverTimestamp(),
            lastLoginAt: serverTimestamp(),
          }
        : {
            updatedAt: serverTimestamp(),
            lastLoginAt: serverTimestamp(),
          }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  return { ...sanitized, photoURL: effectivePhotoUrl };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [role, setRole] = useState<UserRole>('user');
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [adminChecking, setAdminChecking] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncedUidRef = useRef<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);

      if (!nextUser) {
        syncedUidRef.current = null;
        resetClaimSyncCache();
        setProfile(null);
        setRole('user');
        setAdminChecking(false);
        setAuthReady(true);
        return;
      }

      setAuthReady(true);
      setAdminChecking(true);

      // Non-blocking: ensures Supabase Third-Party Auth receives a refreshed ID token
      // carrying `role: 'authenticated'` if the Cloud Function or Admin script is active.
      void checkFirebaseSupabaseRoleClaim();

      let resolvedRole: UserRole = 'user';
      try {
        resolvedRole = await resolveUserRole(nextUser);
        setRole(resolvedRole);
      } catch (err) {
        console.error('Role verification failed:', err);
        setRole('user');
      } finally {
        setAdminChecking(false);
      }

      // Sync profile once per active sign-in session to preserve quota.
      if (syncedUidRef.current !== nextUser.uid) {
        syncedUidRef.current = nextUser.uid;
        try {
          const synced = await syncUserProfile(nextUser, resolvedRole);
          setProfile(synced);
        } catch (err) {
          console.error('Failed to sync user profile:', err);
          setProfile({
            uid: nextUser.uid,
            displayName: sanitizeDisplayName(nextUser.displayName, nextUser.email || 'user@nagri'),
            email: nextUser.email || '',
            photoURL: sanitizePhotoUrl(nextUser.photoURL),
            role: resolvedRole,
            provider: 'google.com',
          });
        }
      }
    });

    return () => unsubscribe();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      syncedUidRef.current = null;
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      syncedUidRef.current = null;
      resetClaimSyncCache();
      await signOut(auth);
      setProfile(null);
      setRole('user');
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const updateProfilePhoto = useCallback(
    async (
      file: File,
      onProgress?: (percent: number) => void
    ): Promise<{ ok: true; url: string } | { ok: false; error: string }> => {
      if (!user || !user.emailVerified) {
        return { ok: false, error: 'Please sign in with a verified Google account first.' };
      }

      const oldUrl = profile?.photoURL || '';
      let uploadedUrl = '';
      try {
        const result = await replaceImageInSupabase({
          oldUrl: isSupabasePublicImageUrl(oldUrl) ? oldUrl : undefined,
          file,
          bucket: STORAGE_BUCKETS.profiles,
          onProgress,
        });
        uploadedUrl = result.publicUrl;
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Could not upload profile picture.',
        };
      }

      const userRef = doc(db, 'users', user.uid);
      try {
        await updateDoc(userRef, {
          photoURL: uploadedUrl,
          updatedAt: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }

      setProfile((prev) =>
        prev
          ? { ...prev, photoURL: uploadedUrl }
          : {
              uid: user.uid,
              displayName: sanitizeDisplayName(user.displayName, user.email || 'user@nagri'),
              email: user.email || '',
              photoURL: uploadedUrl,
              role,
              provider: 'google.com',
            }
      );

      return { ok: true, url: uploadedUrl };
    },
    [user, profile?.photoURL, role]
  );

  const removeProfilePhoto = useCallback(async (): Promise<
    { ok: true } | { ok: false; error: string }
  > => {
    if (!user || !user.emailVerified) {
      return { ok: false, error: 'Please sign in first.' };
    }

    const oldUrl = profile?.photoURL || '';
    if (isSupabasePublicImageUrl(oldUrl)) {
      const del = await deleteImageByUrl(oldUrl);
      if (del.error) {
        return { ok: false, error: del.error };
      }
    }

    const fallbackPhoto = sanitizePhotoUrl(user.photoURL);
    const userRef = doc(db, 'users', user.uid);
    try {
      await updateDoc(userRef, {
        photoURL: fallbackPhoto,
        updatedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }

    setProfile((prev) => (prev ? { ...prev, photoURL: fallbackPhoto } : prev));
    return { ok: true };
  }, [user, profile?.photoURL]);

  const isMasterSuperAdmin = role === 'master_super_admin';
  const isAdmin = role === 'master_super_admin' || role === 'super_admin';

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      role,
      authReady,
      authLoading,
      adminChecking,
      isMasterSuperAdmin,
      isAdmin,
      authError,
      signInWithGoogle,
      logout,
      updateProfilePhoto,
      removeProfilePhoto,
      clearAuthError,
    }),
    [
      user,
      profile,
      role,
      authReady,
      authLoading,
      adminChecking,
      isMasterSuperAdmin,
      isAdmin,
      authError,
      signInWithGoogle,
      logout,
      updateProfilePhoto,
      removeProfilePhoto,
      clearAuthError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
