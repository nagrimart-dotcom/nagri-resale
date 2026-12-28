# Firebase Custom Claims Setup (`role: "authenticated"`)

Supabase Third-Party Auth expects every Firebase ID token to include `role: "authenticated"` so Postgres maps requests to its built-in `authenticated` role. Admin privileges stay in a separate claim (`app_role`) so `role` is never overwritten.

> **Security:** Never commit Firebase Admin service account JSON files or add private keys to Cloudflare/Vite (`VITE_*`) environment variables.

## Status Check
Your Supabase project (`eihahscifynklyomkkle`) now accepts Google/Firebase `RS256` tokens via Third-Party Auth. The remaining step is assigning the `role: "authenticated"` custom claim via the **Firebase Admin SDK** (required because client browsers cannot mint custom claims).

## Option 1 — Automatic Cloud Functions (Recommended for production; requires Firebase Blaze plan)
This deploys two functions in `us-central1`:
- `assignSupabaseAuthenticatedRole` (`auth.user().onCreate`): automatically sets `role: "authenticated"` for every newly registered user.
- `ensureAuthenticatedClaim` (`https.onCall`): securely lets an already-signed-in user backfill their own `role: "authenticated"` claim while strictly preserving all existing custom claims and admin roles. The Nagri Resale frontend calls it automatically when needed and force-refreshes the ID token.

Deploy steps:
```bash
npm install -g firebase-tools
firebase login
cd firebase-functions
npm install
npm run build
firebase deploy --only functions --project modern-ground-67jcg
```

After deploying, run Option 2 once (or simply have existing users sign in again — the app calls `ensureAuthenticatedClaim` and refreshes their Firebase ID token automatically).

## Option 2 — One-Time Local Backfill Script (Works on free Spark plan too)
1. Download a Firebase service account key from **Firebase Console → Project Settings → Service accounts → Generate new private key** and save it **outside** this repository (e.g. `~/keys/service-account.json`).
2. Install dependencies in `firebase-functions`:
   ```bash
   cd firebase-functions && npm install
   ```
3. Run the backfill script:
   ```bash
   export GOOGLE_APPLICATION_CREDENTIALS="$HOME/keys/service-account.json"
   node scripts/set-authenticated-claim.mjs
   ```
   *(Or pass a single email: `node scripts/set-authenticated-claim.mjs your-email@gmail.com`)*
4. Delete the downloaded JSON key file once done, then **sign out and sign back in** on Nagri Resale (or refresh the page after sign-in) so Supabase receives the refreshed ID token.

## Note on Storage & Category RLS Policies
If you have not run them yet, also execute `/supabase-storage-policies.sql` and `/supabase-categories-setup.sql` in **Supabase Dashboard → SQL Editor** so uploads and deletions pass RLS.
