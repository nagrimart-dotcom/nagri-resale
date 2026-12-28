/**
 * Server-side Firebase Admin SDK backfill script (run locally or in trusted CI).
 * NEVER commit a service account JSON file or expose credentials in frontend code.
 *
 * Adds `role: 'authenticated'` to existing Firebase users so Supabase Third-Party Auth
 * maps them to Postgres's `authenticated` role, while strictly preserving all existing
 * custom claims and Super Admin permissions (migrating any legacy admin `role` value
 * safely to `app_role`).
 *
 * Usage:
 *   export GOOGLE_APPLICATION_CREDENTIALS="/path/outside/repo/service-account.json"
 *   node firebase-functions/scripts/set-authenticated-claim.mjs
 *
 * Optional — update a single user by email:
 *   node firebase-functions/scripts/set-authenticated-claim.mjs user@gmail.com
 */

import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const MASTER_SUPER_ADMIN_EMAIL = 'sarvagyamishra70@gmail.com';
const ADMIN_APP_ROLES = new Set(['master_super_admin', 'super_admin']);

initializeApp({
  credential: applicationDefault(),
  projectId: process.env.FIREBASE_PROJECT_ID || 'modern-ground-67jcg',
});

const auth = getAuth();
const targetEmail = process.argv[2]?.trim().toLowerCase() || null;

let updatedCount = 0;
let skippedCount = 0;

async function applyClaim(user) {
  const email = (user.email || '').trim().toLowerCase();
  const existing = user.customClaims || {};
  const isOwner = Boolean(user.emailVerified && email === MASTER_SUPER_ADMIN_EMAIL);

  const legacyAdminRole =
    typeof existing.role === 'string' && ADMIN_APP_ROLES.has(existing.role)
      ? existing.role
      : undefined;
  const currentAppRole =
    typeof existing.app_role === 'string' ? existing.app_role : legacyAdminRole;

  const nextClaims = {
    ...existing,
    role: 'authenticated',
    ...(isOwner
      ? { app_role: 'master_super_admin' }
      : currentAppRole
      ? { app_role: currentAppRole }
      : {}),
  };

  if (existing.role === nextClaims.role && existing.app_role === nextClaims.app_role) {
    skippedCount++;
    console.log(`SKIP (already set): ${email || user.uid}`);
    return;
  }

  await auth.setCustomUserClaims(user.uid, nextClaims);
  updatedCount++;
  console.log(
    `UPDATED: ${email || user.uid} -> role=authenticated${
      nextClaims.app_role ? `, app_role=${nextClaims.app_role}` : ''
    }`
  );
}

async function main() {
  if (targetEmail) {
    const user = await auth.getUserByEmail(targetEmail);
    await applyClaim(user);
  } else {
    let nextPageToken;
    do {
      const page = await auth.listUsers(1000, nextPageToken);
      for (const user of page.users) {
        await applyClaim(user);
      }
      nextPageToken = page.pageToken;
    } while (nextPageToken);
  }

  console.log(`Done. Updated: ${updatedCount}, Skipped: ${skippedCount}.`);
  console.log('Users must sign out and back in (or refresh ID token) to receive updated claims.');
}

main().catch((err) => {
  console.error('Failed to update Firebase custom claims:', err);
  process.exit(1);
});
