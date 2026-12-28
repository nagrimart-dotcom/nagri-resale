import { createClient, SupabaseClient } from '@supabase/supabase-js';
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
 * Single centralized Supabase client for Authentication, Database, and Storage.
 * Configured via VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY with persistent
 * browser sessions, automatic token refresh, and OAuth callback URL detection.
 */
export function getSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Supabase is not configured. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
    );
  }

  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }

  return cachedClient;
}
