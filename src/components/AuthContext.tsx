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
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { UserRole } from '../types';
import {
  deleteImageByUrl,
  isFirebaseStorageUrl,
  replaceImageInFirebase,
  STORAGE_BUCKETS,
} from '../utils/storage';
import {
  isBootstrappedAdminEmail,
  MASTER_SUPER_ADMIN_EMAIL,
  normalizeAdminEmail,
} from '../utils/superAdmins';

export { MASTER_SUPER_ADMIN_EMAIL };

const MAX_DISPLAY_NAME = 120;
const MAX_EMAIL = 254;
const MAX_PHOTO_URL = 1024;
const USERS_COLLECTION = 'users';
const AUTHORIZED_ADMINS_COLLECTION = 'authorized_admins';

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  emailVerified: boolean;
  provider: string;
}

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  role: UserRole;
  provider: string;
}

interface AuthContextValue {
  user: AppUser | null;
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

function sanitizeDisplayName(name: unknown, email: string): string {
  const cleaned = typeof name === 'string' ? name.trim() : '';
  if (cleaned) return cleaned.slice(0, MAX_DISPLAY_NAME);
  const fallback = email.split('@')[0]?.trim() || 'Nagri User';
  return fallback.slice(0, MAX_DISPLAY_NAME);
}

function sanitizePhotoUrl(url: unknown): string {
  const cleaned = typeof url === 'string' ? url.trim() : '';
  if (!cleaned || !cleaned.startsWith('https://')) return '';
  return cleaned.length <= MAX_PHOTO_URL ? cleaned : '';
}

function mapFirebaseUser(fbUser: FirebaseUser): AppUser {
  const email = (fbUser.email || '').trim().slice(0, MAX_EMAIL);
  const provider = fbUser.providerData?.[0]?.providerId || 'google.com';
  return {
    uid: fbUser.uid,
    email,
    displayName: sanitizeDisplayName(fbUser.displayName, email),
    photoURL: sanitizePhotoUrl(fbUser.photoURL),
    emailVerified: fbUser.emailVerified,
    provider,
  };
}

function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const msg = error instanceof Error ? error.message : String(error);

  if (code === 'auth/popup-closed-by-user') {
    return 'Sign-in popup was closed before finishing. Please try again.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Popup was blocked by your browser. Please allow popups for this site and try again.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Another sign-in popup is already open.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error. Please check your internet connection and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized in Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains.';
  }
  return msg || 'Could not sign in with Google. Please try again.';
}

async function resolveUserRole(appUser: AppUser): Promise<UserRole> {
  if (!appUser.emailVerified || !appUser.email) {
    return 'user';
  }

  const emailLower = normalizeAdminEmail(appUser.email);
  if (emailLower === MASTER_SUPER_ADMIN_EMAIL) {
    return 'master_super_admin';
  }
  if (isBootstrappedAdminEmail(emailLower)) {
    return 'super_admin';
  }

  const docPath = `${AUTHORIZED_ADMINS_COLLECTION}/${emailLower}`;
  try {
    const snap = await getDoc(doc(db, AUTHORIZED_ADMINS_COLLECTION, emailLower));
    if (snap.exists()) {
      return 'super_admin';
    }
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, docPath);
    } catch {
      return 'user';
    }
  }

  return 'user';
}

async function syncUserProfile(
  appUser: AppUser,
  resolvedRole: UserRole
): Promise<UserProfileRecord> {
  const fallbackProfile: UserProfileRecord = {
    uid: appUser.uid,
    displayName: appUser.displayName,
    email: appUser.email,
    photoURL: appUser.photoURL,
    role: resolvedRole,
    provider: appUser.provider,
  };

  if (!appUser.emailVerified || !appUser.email) {
    return fallbackProfile;
  }

  const docPath = `${USERS_COLLECTION}/${appUser.uid}`;
  const userRef = doc(db, USERS_COLLECTION, appUser.uid);

  try {
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: appUser.uid,
        displayName: appUser.displayName,
        email: appUser.email,
        photoURL: appUser.photoURL,
        role: 'user',
        provider: appUser.provider,
        createdAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });
      return fallbackProfile;
    }

    const data = snap.data();
    const existingPhoto = typeof data.photoURL === 'string' ? data.photoURL : '';
    const keepCustomPhoto = isFirebaseStorageUrl(existingPhoto);
    const effectivePhotoUrl = keepCustomPhoto ? existingPhoto : appUser.photoURL;
    const effectiveName =
      typeof data.displayName === 'string' && data.displayName.trim()
        ? data.displayName.trim().slice(0, MAX_DISPLAY_NAME)
        : appUser.displayName;

    await updateDoc(userRef, {
      displayName: effectiveName,
      photoURL: effectivePhotoUrl,
      lastLoginAt: serverTimestamp(),
    });

    return {
      uid: appUser.uid,
      displayName: effectiveName,
      email: appUser.email,
      photoURL: effectivePhotoUrl,
      role: resolvedRole,
      provider: typeof data.provider === 'string' && data.provider ? data.provider : appUser.provider,
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      return fallbackProfile;
    }
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [role, setRole] = useState<UserRole>('user');
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [adminChecking, setAdminChecking] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncedUidRef = useRef<string | null>(null);
  const activeAuthRequestRef = useRef(0);

  const handleFirebaseUser = useCallback(async (fbUser: FirebaseUser | null) => {
    const requestId = ++activeAuthRequestRef.current;

    if (!fbUser) {
      syncedUidRef.current = null;
      setUser(null);
      setProfile(null);
      setRole('user');
      setAdminChecking(false);
      setAuthReady(true);
      return;
    }

    const mappedUser = mapFirebaseUser(fbUser);
    setUser(mappedUser);
    setAuthReady(true);
    setAdminChecking(true);

    let resolvedRole: UserRole = 'user';
    try {
      resolvedRole = await resolveUserRole(mappedUser);
      if (activeAuthRequestRef.current !== requestId) return;
      setRole(resolvedRole);
    } catch {
      if (activeAuthRequestRef.current !== requestId) return;
      setRole('user');
    } finally {
      if (activeAuthRequestRef.current === requestId) {
        setAdminChecking(false);
      }
    }

    if (syncedUidRef.current !== mappedUser.uid) {
      syncedUidRef.current = mappedUser.uid;
      const synced = await syncUserProfile(mappedUser, resolvedRole);
      if (activeAuthRequestRef.current === requestId) {
        setProfile(synced);
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      void handleFirebaseUser(fbUser);
    });
    return unsubscribe;
  }, [handleFirebaseUser]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      syncedUidRef.current = null;
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(formatFirebaseAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      syncedUidRef.current = null;
      await signOut(auth);
      setUser(null);
      setProfile(null);
      setRole('user');
    } catch (error) {
      setAuthError(formatFirebaseAuthError(error));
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
      if (!user) {
        return { ok: false, error: 'Please sign in first.' };
      }

      const oldUrl = profile?.photoURL || '';
      let uploadedUrl = '';
      try {
        const result = await replaceImageInFirebase({
          oldUrl: isFirebaseStorageUrl(oldUrl) ? oldUrl : undefined,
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

      const docPath = `${USERS_COLLECTION}/${user.uid}`;
      try {
        await updateDoc(doc(db, USERS_COLLECTION, user.uid), {
          photoURL: uploadedUrl,
          lastLoginAt: serverTimestamp(),
        });
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, docPath);
        } catch {
          console.warn('Could not persist profile photo URL in Firestore.');
        }
      }

      setProfile((prev) =>
        prev
          ? { ...prev, photoURL: uploadedUrl }
          : {
              uid: user.uid,
              displayName: user.displayName,
              email: user.email,
              photoURL: uploadedUrl,
              role,
              provider: user.provider,
            }
      );

      return { ok: true, url: uploadedUrl };
    },
    [user, profile?.photoURL, role]
  );

  const removeProfilePhoto = useCallback(async (): Promise<
    { ok: true } | { ok: false; error: string }
  > => {
    if (!user) {
      return { ok: false, error: 'Please sign in first.' };
    }

    const oldUrl = profile?.photoURL || '';
    if (isFirebaseStorageUrl(oldUrl)) {
      const del = await deleteImageByUrl(oldUrl);
      if (del.error) {
        return { ok: false, error: del.error };
      }
    }

    const fallbackPhoto = sanitizePhotoUrl(user.photoURL);
    const docPath = `${USERS_COLLECTION}/${user.uid}`;
    try {
      await updateDoc(doc(db, USERS_COLLECTION, user.uid), {
        photoURL: fallbackPhoto,
        lastLoginAt: serverTimestamp(),
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, docPath);
      } catch {
        console.warn('Could not clear profile photo URL in Firestore.');
      }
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
