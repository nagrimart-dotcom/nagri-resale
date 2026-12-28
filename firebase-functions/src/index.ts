import { initializeApp } from 'firebase-admin/app';
import { getAuth, UserRecord } from 'firebase-admin/auth';
import * as functions from 'firebase-functions/v1';

initializeApp();

const MASTER_SUPER_ADMIN_EMAIL = 'sarvagyamishra70@gmail.com';
const ADMIN_APP_ROLES = new Set(['master_super_admin', 'super_admin']);

/**
 * Builds the next custom claims object while strictly preserving every existing
 * custom claim and never downgrading or overwriting Super Admin permissions.
 *
 * IMPORTANT:
 * - Supabase Third-Party Auth maps JWT `role` directly to Postgres `SET LOCAL ROLE`.
 * - Therefore `role` must ALWAYS be `'authenticated'`.
 * - Admin privileges are stored under `app_role` (migrated safely if previously in `role`).
 */
function buildPreservedClaims(user: UserRecord): {
  nextClaims: Record<string, unknown>;
  changed: boolean;
} {
  const existing = (user.customClaims || {}) as Record<string, unknown>;
  const email = (user.email || '').trim().toLowerCase();
  const isOwner = Boolean(user.emailVerified && email === MASTER_SUPER_ADMIN_EMAIL);

  const legacyAdminRole =
    typeof existing.role === 'string' && ADMIN_APP_ROLES.has(existing.role)
      ? existing.role
      : undefined;

  const currentAppRole =
    typeof existing.app_role === 'string' ? existing.app_role : legacyAdminRole;

  const nextClaims: Record<string, unknown> = {
    ...existing,
    role: 'authenticated',
    ...(isOwner
      ? { app_role: 'master_super_admin' }
      : currentAppRole
      ? { app_role: currentAppRole }
      : {}),
  };

  const changed =
    existing.role !== nextClaims.role || existing.app_role !== nextClaims.app_role;

  return { nextClaims, changed };
}

/**
 * Automatically assigns `role: 'authenticated'` to every newly registered Firebase user
 * (including Google Sign-In) while preserving any existing claims.
 */
export const assignSupabaseAuthenticatedRole = functions
  .region('us-central1')
  .auth.user()
  .onCreate(async (user) => {
    const auth = getAuth();
    const record = await auth.getUser(user.uid);
    const { nextClaims, changed } = buildPreservedClaims(record);
    if (changed) {
      await auth.setCustomUserClaims(user.uid, nextClaims);
    }
  });

/**
 * Secure callable endpoint for existing (or newly signed-in) Firebase users whose token
 * does not yet carry `role: 'authenticated'`.
 *
 * Security guarantees:
 * - Requires a valid Firebase Auth session (`context.auth`).
 * - Operates strictly on the caller's own UID (`context.auth.uid`); ignores client input.
 * - Preserves all existing custom claims and never grants admin privileges unless the
 *   caller is the verified permanent Master Super Admin email.
 */
export const ensureAuthenticatedClaim = functions
  .region('us-central1')
  .https.onCall(async (_data, context) => {
    if (!context.auth?.uid) {
      throw new functions.https.HttpsError(
        'unauthenticated',
        'Authentication is required to sync your account claim.'
      );
    }

    const auth = getAuth();
    const record = await auth.getUser(context.auth.uid);
    const { nextClaims, changed } = buildPreservedClaims(record);

    if (changed) {
      await auth.setCustomUserClaims(record.uid, nextClaims);
    }

    return {
      ok: true,
      updated: changed,
      role: 'authenticated',
    };
  });
