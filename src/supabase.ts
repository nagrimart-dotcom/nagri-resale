import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { auth } from './firebase';
import { MarketType } from './types';

export const STORAGE_BUCKETS = {
  vehicles: 'vehicle-images',
  mobiles: 'mobile-images',
  profiles: 'profile-images',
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
 * Forwards the signed-in Firebase Auth ID token so Supabase Storage RLS policies
 * can verify user identity and ownership without replacing Firebase Auth.
 */
export function getSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Supabase Storage is not configured. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
    );
  }

  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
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
