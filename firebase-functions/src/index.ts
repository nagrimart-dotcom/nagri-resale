import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import * as functions from 'firebase-functions/v1';

initializeApp();

const MASTER_SUPER_ADMIN_EMAIL = 'sarvagyamishra70@gmail.com';

/**
 * Sets `role: 'authenticated'` on every newly created Firebase user so Supabase
 * Third-Party Auth maps the JWT to Postgres's built-in `authenticated` role.
 *
 * IMPORTANT: Never put 'super_admin' or 'master_super_admin' in `role` because
 * Supabase executes `SET LOCAL ROLE <jwt.role>`. Use `app_role` for admin level.
 */
export const assignSupabaseAuthenticatedRole = functions.auth.user().onCreate(async (user) => {
  const email = (user.email || '').trim().toLowerCase();
  const isOwner = Boolean(user.emailVerified && email === MASTER_SUPER_ADMIN_EMAIL);

  const auth = getAuth();
  const record = await auth.getUser(user.uid);
  const existingClaims = record.customClaims || {};

  await auth.setCustomUserClaims(user.uid, {
    ...existingClaims,
    role: 'authenticated',
    ...(isOwner ? { app_role: 'master_super_admin' } : {}),
  });
});
