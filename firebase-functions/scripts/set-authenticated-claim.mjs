/**
 * One-time server-side script (run on your machine or trusted CI, NEVER in frontend code)
 * to add `role: 'authenticated'` custom claim to existing Firebase users so Supabase
 * Third-Party Auth recognizes them in Storage and Database RLS policies.
 *
 * Usage:
 *   export GOOGLE_APPLICATION_CREDENTIALS="/path/to/service-account.json"
 *   node firebase-functions/scripts/set-authenticated-claim.mjs
 *
 * Optional: pass a single email to target one user:
 *   node firebase-functions/scripts/set-authenticated-claim.mjs user@example.com
 */

import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const MASTER_SUPER_ADMIN_EMAIL = 'sarvagyamishra70@gmail.com';

initializeApp({
  credential: applicationDefault(),
  projectId: process.env.FIREBASE_PROJECT_ID || 'modern-ground-67jcg',
});

const auth = getAuth();
const targetEmail = process.argv[2]?.trim().toLowerCase() || null;

async function applyClaim(user) {
  const email = (user.email || '').trim().toLowerCase();
  const existing = user.customClaims || {};
  const isOwner = Boolean(user.emailVerified && email === MASTER_SUPER_ADMIN_EMAIL);

  const nextClaims = {
    ...existing,
    role: 'authenticated',
    ...(isOwner ? { app_role: 'master_super_admin' } : {}),
  };

  if (existing.role === 'authenticated' && (!isOwner || existing.app_role === 'master_super_admin')) {
    console.log(`SKIP (already set): ${email || user.uid}`);
    return;
  }

  await auth.setCustomUserClaims(user.uid, nextClaims);
  console.log(`UPDATED: ${email || user.uid} -> role=authenticated${isOwner ? ', app_role=master_super_admin' : ''}`);
}

async function main() {
  if (targetEmail) {
    const user = await auth.getUserByEmail(targetEmail);
    await applyClaim(user);
    return;
  }

  let nextPageToken;
  do {
    const page = await auth.listUsers(1000, nextPageToken);
    for (const user of page.users) {
      await applyClaim(user);
    }
    nextPageToken = page.pageToken;
  } while (nextPageToken);
}

main().catch((err) => {
  console.error('Failed to update Firebase custom claims:', err);
  process.exit(1);
});
