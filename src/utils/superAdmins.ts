import { getSupabaseClient } from '../supabase';

export const MASTER_SUPER_ADMIN_EMAIL = 'sarvagyamishra70@gmail.com';
const LOWER_EMAIL_PATTERN = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const MAX_EMAIL_LENGTH = 254;
const AUTHORIZED_ADMINS_TABLE = 'authorized_admins';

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

function formatAdminDbError(err: { code?: string; message?: string } | null | undefined): string {
  const code = err?.code || '';
  const msg = (err?.message || '').toLowerCase();
  if (code === 'PGRST205' || msg.includes('could not find the table')) {
    return 'The authorized_admins table is not created in Supabase yet. Run supabase-auth-setup.sql in your Supabase SQL Editor.';
  }
  if (code === '23505' || msg.includes('duplicate key')) {
    return 'This email is already an authorized Super Admin.';
  }
  if (code === '42501' || msg.includes('row-level security') || msg.includes('permission denied')) {
    return 'Permission denied by Supabase security policies. Only the verified Master Super Admin – Owner can manage Super Admins.';
  }
  return err?.message || 'Could not update Super Admins. Please try again.';
}

export async function fetchSuperAdmins(): Promise<SuperAdminEntry[]> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from(AUTHORIZED_ADMINS_TABLE)
    .select('email, added_by, created_at')
    .order('email', { ascending: true });

  if (error) {
    throw new Error(formatAdminDbError(error));
  }

  return (data || []).map((row) => ({
    email: String(row.email || ''),
    role: 'super_admin' as const,
    addedByUid: String(row.added_by || ''),
    createdAt: typeof row.created_at === 'string' ? row.created_at : null,
  }));
}

export async function authorizeSuperAdmin(
  rawEmail: string,
  currentUser: AuthUserRef
): Promise<{ ok: true; entry: SuperAdminEntry } | { ok: false; error: string }> {
  const { email, error } = validateAdminEmail(rawEmail);
  if (error) {
    return { ok: false, error };
  }

  const callerEmail = currentUser.email.trim().toLowerCase();
  if (!currentUser.emailVerified || callerEmail !== MASTER_SUPER_ADMIN_EMAIL) {
    return {
      ok: false,
      error: 'Only the Master Super Admin – Owner can authorize additional Super Admins.',
    };
  }

  const client = getSupabaseClient();
  const { data, error: insertError } = await client
    .from(AUTHORIZED_ADMINS_TABLE)
    .insert({
      email,
      added_by: currentUser.uid,
    })
    .select('email, added_by, created_at')
    .single();

  if (insertError || !data) {
    return { ok: false, error: formatAdminDbError(insertError) };
  }

  return {
    ok: true,
    entry: {
      email: String(data.email),
      role: 'super_admin',
      addedByUid: String(data.added_by),
      createdAt: typeof data.created_at === 'string' ? data.created_at : null,
    },
  };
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

  const callerEmail = currentUser.email.trim().toLowerCase();
  if (!currentUser.emailVerified || callerEmail !== MASTER_SUPER_ADMIN_EMAIL) {
    return {
      ok: false,
      error: 'Only the Master Super Admin – Owner can remove Super Admins.',
    };
  }

  const client = getSupabaseClient();
  const { error } = await client
    .from(AUTHORIZED_ADMINS_TABLE)
    .delete()
    .eq('email', email);

  if (error) {
    return { ok: false, error: formatAdminDbError(error) };
  }

  return { ok: true };
}
