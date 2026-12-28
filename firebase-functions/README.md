# Firebase Admin SDK — Supabase Third-Party Auth Setup

Supabase Third-Party Auth requires two server-side configurations for Firebase Auth (`modern-ground-67jcg`) to work with Supabase Storage and Postgres RLS:

1. **Supabase Dashboard (fixes `"alg" (Algorithm) Header Parameter value not allowed`)**
   - Go to **Authentication → Sign In / Providers → Third-Party Auth**.
   - Click **Add provider → Firebase** and enter project ID: `modern-ground-67jcg`.
   - This lets Supabase fetch Google's `RS256` JWKS keys instead of only accepting its own `ES256` key.

2. **Firebase Custom Claim `role: "authenticated"` (required for RLS)**
   - Supabase executes `SET LOCAL ROLE <jwt.role>` for every request.
   - Always keep `role: "authenticated"` and store admin privileges in a separate claim (`app_role: "master_super_admin"` or `"super_admin"`).
   - **Never** commit service account JSON files or expose Firebase Admin credentials in frontend/Cloudflare env vars.

### Option A: Automatic Cloud Function (requires Firebase Blaze plan)
Deploy `firebase-functions/src/index.ts` from a Firebase CLI project initialized with `firebase-admin` and `firebase-functions`.

### Option B: One-time Local Backfill Script (works on any plan)
1. In a temporary local folder, install `firebase-admin`: `npm install firebase-admin`.
2. Download a service account key locally (keep it outside the git repo!).
3. Run:
   ```bash
   export GOOGLE_APPLICATION_CREDENTIALS="/path/outside/repo/service-account.json"
   node firebase-functions/scripts/set-authenticated-claim.mjs
   ```
4. Delete the downloaded key file when finished, then sign out and sign back in on Nagri Resale to receive the updated token.
