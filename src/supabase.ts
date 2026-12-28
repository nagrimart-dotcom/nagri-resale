import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { auth } from './firebase';
import { MarketType } from './types';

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

export const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
export const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseAnonKey);
}

let cachedClient: SupabaseClient | null = null;

/**
 * Centralized Supabase client configured via VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
 *
 * Uses Supabase's official Third-Party Auth `accessToken` callback to forward the
 * current Firebase Auth user's RS256 ID token on every Database and Storage request
 * without calling any Supabase Auth methods or constructing JWTs manually.
 *
 * Required Supabase Dashboard setup:
 *   Authentication → Sign In / Providers → Third-Party Auth → Firebase (modern-ground-67jcg)
 * Required Firebase Custom Claim on every user token:
 *   { role: 'authenticated' }  (set server-side via Firebase Admin SDK)
 */
export function getSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Supabase Storage is not configured. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
    );
  }

  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      accessToken: async () => {
        const user = auth.currentUser;
        if (!user) return null;
        try {
          return await user.getIdToken();
        } catch {
          return null;
        }
      },
    });
  }

  return cachedClient;
}

/**
 * Checks (read-only) whether the signed-in Firebase user's ID token carries the
 * required `role: 'authenticated'` claim for Supabase Third-Party Auth RLS.
 * Forces a single token refresh if missing so newly applied claims take effect.
 */
export async function checkFirebaseSupabaseRoleClaim(): Promise<{
  signedIn: boolean;
  hasAuthenticatedRole: boolean;
  roleValue: string | null;
}> {
  const user = auth.currentUser;
  if (!user) {
    return { signedIn: false, hasAuthenticatedRole: false, roleValue: null };
  }

  try {
    let tokenResult = await user.getIdTokenResult(false);
    let role = typeof tokenResult.claims.role === 'string' ? tokenResult.claims.role : null;

    if (role !== 'authenticated') {
      tokenResult = await user.getIdTokenResult(true);
      role = typeof tokenResult.claims.role === 'string' ? tokenResult.claims.role : null;
    }

    return {
      signedIn: true,
      hasAuthenticatedRole: role === 'authenticated',
      roleValue: role,
    };
  } catch {
    return { signedIn: true, hasAuthenticatedRole: false, roleValue: null };
  }
}
