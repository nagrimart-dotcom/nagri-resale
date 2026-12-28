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
import { User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured, STORAGE_BUCKETS } from '../supabase';
import { UserRole } from '../types';
import {
  deleteImageByUrl,
  isSupabasePublicImageUrl,
  replaceImageInSupabase,
} from '../utils/storage';
import { MASTER_SUPER_ADMIN_EMAIL } from '../utils/superAdmins';

export { MASTER_SUPER_ADMIN_EMAIL };

const MAX_DISPLAY_NAME = 120;
const MAX_EMAIL = 254;
const MAX_PHOTO_URL = 1024;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PROFILES_TABLE = 'profiles';
const AUTHORIZED_ADMINS_TABLE = 'authorized_admins';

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

export type AuthActionResult =
  | { ok: true; needsEmailConfirm?: boolean }
  | { ok: false; error: string };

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
  authNotice: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<AuthActionResult>;
  signUpWithEmail: (
    email: string,
    password: string,
    fullName?: string
  ) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  updateProfilePhoto: (
    file: File,
    onProgress?: (percent: number) => void
  ) => Promise<{ ok: true; url: string } | { ok: false; error: string }>;
  removeProfilePhoto: () => Promise<{ ok: true } | { ok: false; error: string }>;
  clearAuthError: () => void;
  clearAuthNotice: () => void;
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

function mapSupabaseUser(sbUser: User): AppUser {
  const metadata = (sbUser.user_metadata || {}) as Record<string, unknown>;
  const appMeta = (sbUser.app_metadata || {}) as Record<string, unknown>;
  const email = (sbUser.email || '').trim().slice(0, MAX_EMAIL);
  const rawName = metadata.full_name || metadata.name || metadata.display_name;
  const rawPhoto = metadata.avatar_url || metadata.picture;
  const provider =
    typeof appMeta.provider === 'string' && appMeta.provider
      ? appMeta.provider
      : 'email';

  return {
    uid: sbUser.id,
    email,
    displayName: sanitizeDisplayName(rawName, email),
    photoURL: sanitizePhotoUrl(rawPhoto),
    emailVerified: Boolean(sbUser.email_confirmed_at),
    provider,
  };
}

function formatSupabaseAuthError(error: unknown, mode: 'google' | 'email' | 'signup' | 'logout'): string {
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message)
      : '';
  const lower = msg.toLowerCase();

  if (
    lower.includes('unsupported provider') ||
    lower.includes('provider is not enabled') ||
    lower.includes('validation_failed')
  ) {
    return 'Google Sign-In is not enabled in Supabase yet. Enable Google under Authentication → Providers → Google, or sign in with Email & Password below.';
  }
  if (lower.includes('invalid login credentials') || lower.includes('invalid_credentials')) {
    return 'Incorrect email or password. Please check and try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address from the link sent to your inbox before signing in.';
  }
  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'An account already exists with this email. Try signing in instead.';
  }
  if (lower.includes('password should be at least') || lower.includes('weak password')) {
    return 'Password must be at least 6 characters long.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return 'Network error. Please check your internet connection and try again.';
  }
  if (lower.includes('not configured')) {
    return 'Supabase is not configured. Please check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.';
  }
  if (mode === 'google') {
    return msg || 'Could not start Google sign-in. Please try again.';
  }
  if (mode === 'signup') {
    return msg || 'Could not create your account. Please try again.';
  }
  if (mode === 'logout') {
    return msg || 'Could not sign out. Please try again.';
  }
  return msg || 'Could not sign in. Please try again.';
}

function isMissingRpcOrTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = err.code || '';
  const msg = (err.message || '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    code === '42883' ||
    code === '42P01' ||
    msg.includes('could not find the function') ||
    msg.includes('could not find the table')
  );
}

/**
 * Authoritative role check via server-side Supabase RPC `nr_get_my_role()`.
 * If SQL setup has not been applied yet (PGRST202), falls back safely requiring
 * a verified email address before checking Master Super Admin / allowlist.
 */
async function resolveUserRole(appUser: AppUser): Promise<UserRole> {
  if (!appUser.emailVerified || !appUser.email) {
    return 'user';
  }

  const client = getSupabaseClient();

  try {
    const { data, error } = await client.rpc('nr_get_my_role');
    if (!error && typeof data === 'string') {
      if (data === 'master_super_admin' || data === 'super_admin' || data === 'user') {
        return data;
      }
    }
    if (error && !isMissingRpcOrTableError(error)) {
      console.warn('Role RPC error:', error.message);
      return 'user';
    }
  } catch (err) {
    console.warn('Role RPC request failed:', err);
  }

  // Fallback strictly while supabase-auth-setup.sql has not been run yet.
  const emailLower = appUser.email.trim().toLowerCase();
  if (emailLower === MASTER_SUPER_ADMIN_EMAIL) {
    return 'master_super_admin';
  }

  try {
    const { data, error } = await client
      .from(AUTHORIZED_ADMINS_TABLE)
      .select('email')
      .eq('email', emailLower)
      .maybeSingle();
    if (!error && data?.email) {
      return 'super_admin';
    }
  } catch {
    // Allowlist table may not exist yet; keep least-privilege role.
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

  if (!appUser.email || !EMAIL_PATTERN.test(appUser.email)) {
    return fallbackProfile;
  }

  const client = getSupabaseClient();

  try {
    const { data: existing, error: selectError } = await client
      .from(PROFILES_TABLE)
      .select('id, email, display_name, photo_url, role, provider')
      .eq('id', appUser.uid)
      .maybeSingle();

    if (selectError) {
      if (!isMissingRpcOrTableError(selectError)) {
        console.warn('Profile read warning:', selectError.message);
      }
      return fallbackProfile;
    }

    if (!existing) {
      // Insert with least-privilege role='user' to satisfy RLS WITH CHECK.
      const { error: insertError } = await client.from(PROFILES_TABLE).insert({
        id: appUser.uid,
        email: appUser.email,
        display_name: appUser.displayName,
        photo_url: appUser.photoURL,
        role: 'user',
        provider: appUser.provider,
      });

      if (insertError && insertError.code !== '23505') {
        console.warn('Profile insert warning:', insertError.message);
        return fallbackProfile;
      }

      if (resolvedRole !== 'user') {
        // Trigger `trg_protect_profile_fields` recomputes authoritative role server-side.
        await client
          .from(PROFILES_TABLE)
          .update({
            role: resolvedRole,
            last_login_at: new Date().toISOString(),
          })
          .eq('id', appUser.uid);
      }

      return fallbackProfile;
    }

    const existingPhoto =
      typeof existing.photo_url === 'string' ? existing.photo_url : '';
    const keepCustomPhoto = isSupabasePublicImageUrl(existingPhoto);
    const effectivePhotoUrl = keepCustomPhoto ? existingPhoto : appUser.photoURL;
    const effectiveName =
      typeof existing.display_name === 'string' && existing.display_name.trim()
        ? existing.display_name.trim()
        : appUser.displayName;

    const updates: Record<string, string> = {
      last_login_at: new Date().toISOString(),
    };
    if (effectiveName !== existing.display_name) updates.display_name = effectiveName;
    if (effectivePhotoUrl !== existingPhoto) updates.photo_url = effectivePhotoUrl;
    if (existing.role !== resolvedRole) updates.role = resolvedRole;

    const { error: updateError } = await client
      .from(PROFILES_TABLE)
      .update(updates)
      .eq('id', appUser.uid);

    if (updateError) {
      console.warn('Profile update warning:', updateError.message);
    }

    return {
      uid: appUser.uid,
      displayName: effectiveName,
      email: appUser.email,
      photoURL: effectivePhotoUrl,
      role: resolvedRole,
      provider:
        typeof existing.provider === 'string' && existing.provider
          ? existing.provider
          : appUser.provider,
    };
  } catch (err) {
    console.warn('Profile sync failed:', err);
    return fallbackProfile;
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
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const syncedUidRef = useRef<string | null>(null);
  const activeAuthRequestRef = useRef(0);

  const handleSupabaseUser = useCallback(async (sbUser: User | null) => {
    const requestId = ++activeAuthRequestRef.current;

    if (!sbUser) {
      syncedUidRef.current = null;
      setUser(null);
      setProfile(null);
      setRole('user');
      setAdminChecking(false);
      setAuthReady(true);
      return;
    }

    const mappedUser = mapSupabaseUser(sbUser);
    setUser(mappedUser);
    setAuthReady(true);
    setAdminChecking(true);

    let resolvedRole: UserRole = 'user';
    try {
      resolvedRole = await resolveUserRole(mappedUser);
      if (activeAuthRequestRef.current !== requestId) return;
      setRole(resolvedRole);
    } catch (err) {
      console.error('Role verification failed:', err);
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
    if (!isSupabaseConfigured()) {
      setAuthReady(true);
      return;
    }

    const client = getSupabaseClient();
    let mounted = true;

    void client.auth
      .getSession()
      .then(({ data: { session }, error }) => {
        if (!mounted) return;
        if (error) {
          console.warn('Supabase session check failed:', error.message);
          setAuthReady(true);
          return;
        }
        void handleSupabaseUser(session?.user ?? null);
      })
      .catch((err) => {
        console.warn('Supabase session error:', err);
        if (mounted) setAuthReady(true);
      });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      // Avoid blocking inside Supabase's auth callback tick.
      window.setTimeout(() => {
        if (!mounted) return;
        void handleSupabaseUser(session?.user ?? null);
      }, 0);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [handleSupabaseUser]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setAuthNotice(null);
    setAuthLoading(true);
    try {
      const client = getSupabaseClient();
      syncedUidRef.current = null;
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.href,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      if (error) {
        setAuthError(formatSupabaseAuthError(error, 'google'));
      }
    } catch (error) {
      setAuthError(formatSupabaseAuthError(error, 'google'));
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const signInWithEmail = useCallback(
    async (rawEmail: string, password: string): Promise<AuthActionResult> => {
      const email = rawEmail.trim().toLowerCase();
      if (!email || !EMAIL_PATTERN.test(email)) {
        const error = 'Please enter a valid email address.';
        setAuthError(error);
        return { ok: false, error };
      }
      if (!password) {
        const error = 'Please enter your password.';
        setAuthError(error);
        return { ok: false, error };
      }

      setAuthError(null);
      setAuthNotice(null);
      setAuthLoading(true);
      try {
        const client = getSupabaseClient();
        syncedUidRef.current = null;
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error) {
          const message = formatSupabaseAuthError(error, 'email');
          setAuthError(message);
          return { ok: false, error: message };
        }
        return { ok: true };
      } catch (error) {
        const message = formatSupabaseAuthError(error, 'email');
        setAuthError(message);
        return { ok: false, error: message };
      } finally {
        setAuthLoading(false);
      }
    },
    []
  );

  const signUpWithEmail = useCallback(
    async (
      rawEmail: string,
      password: string,
      fullName?: string
    ): Promise<AuthActionResult> => {
      const email = rawEmail.trim().toLowerCase();
      if (!email || !EMAIL_PATTERN.test(email)) {
        const error = 'Please enter a valid email address.';
        setAuthError(error);
        return { ok: false, error };
      }
      if (password.length < 6) {
        const error = 'Password must be at least 6 characters long.';
        setAuthError(error);
        return { ok: false, error };
      }

      setAuthError(null);
      setAuthNotice(null);
      setAuthLoading(true);
      try {
        const client = getSupabaseClient();
        const trimmedName = (fullName || '').trim().slice(0, MAX_DISPLAY_NAME);
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.href,
            data: trimmedName ? { full_name: trimmedName } : undefined,
          },
        });
        if (error) {
          const message = formatSupabaseAuthError(error, 'signup');
          setAuthError(message);
          return { ok: false, error: message };
        }

        if (!data.session) {
          setAuthNotice(
            'Account created. Check your email inbox to confirm your address before signing in.'
          );
          return { ok: true, needsEmailConfirm: true };
        }

        return { ok: true, needsEmailConfirm: false };
      } catch (error) {
        const message = formatSupabaseAuthError(error, 'signup');
        setAuthError(message);
        return { ok: false, error: message };
      } finally {
        setAuthLoading(false);
      }
    },
    []
  );

  const logout = useCallback(async () => {
    setAuthError(null);
    setAuthNotice(null);
    setAuthLoading(true);
    try {
      const client = getSupabaseClient();
      syncedUidRef.current = null;
      const { error } = await client.auth.signOut();
      if (error) {
        setAuthError(formatSupabaseAuthError(error, 'logout'));
        return;
      }
      setUser(null);
      setProfile(null);
      setRole('user');
    } catch (error) {
      setAuthError(formatSupabaseAuthError(error, 'logout'));
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const clearAuthNotice = useCallback(() => {
    setAuthNotice(null);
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

      try {
        const client = getSupabaseClient();
        const { error } = await client
          .from(PROFILES_TABLE)
          .update({
            photo_url: uploadedUrl,
            last_login_at: new Date().toISOString(),
          })
          .eq('id', user.uid);
        if (error && !isMissingRpcOrTableError(error)) {
          console.warn('Could not persist profile photo URL:', error.message);
        }
      } catch (err) {
        console.warn('Profile photo update warning:', err);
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
    if (isSupabasePublicImageUrl(oldUrl)) {
      const del = await deleteImageByUrl(oldUrl);
      if (del.error) {
        return { ok: false, error: del.error };
      }
    }

    const fallbackPhoto = sanitizePhotoUrl(user.photoURL);
    try {
      const client = getSupabaseClient();
      const { error } = await client
        .from(PROFILES_TABLE)
        .update({
          photo_url: fallbackPhoto,
          last_login_at: new Date().toISOString(),
        })
        .eq('id', user.uid);
      if (error && !isMissingRpcOrTableError(error)) {
        console.warn('Could not clear profile photo URL:', error.message);
      }
    } catch (err) {
      console.warn('Profile photo clear warning:', err);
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
      authNotice,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      logout,
      updateProfilePhoto,
      removeProfilePhoto,
      clearAuthError,
      clearAuthNotice,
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
      authNotice,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      logout,
      updateProfilePhoto,
      removeProfilePhoto,
      clearAuthError,
      clearAuthNotice,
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
