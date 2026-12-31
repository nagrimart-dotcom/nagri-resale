/**
 * Portable, zero-dependency (Web Crypto + fetch) backend handler for secure GitHub product
 * image deletion. Works identically in Node.js 22+ (Express) and Cloudflare Workers.
 *
 * Security guarantees:
 * - Verifies Firebase ID token RS256 signature against Google's official public JWKs.
 * - Verifies email_verified === true and Super Admin membership (owner/bootstrapped/Firestore allowlist).
 * - Confines deletions strictly to individual image files inside public/assets/products/.
 * - Re-checks live Firestore /products to refuse deleting any image still referenced by another product.
 * - Never exposes GITHUB_TOKEN or repo secrets to the browser.
 */

export interface BackendEnv {
  GITHUB_TOKEN?: string;
  GITHUB_REPO_OWNER?: string;
  GITHUB_REPO_NAME?: string;
  GITHUB_BRANCH?: string;
  FIREBASE_PROJECT_ID: string;
  FIREBASE_DATABASE_ID: string;
}

export interface VerifiedAdminIdentity {
  uid: string;
  email: string;
}

interface JwkKey {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n: string;
  e: string;
}

interface JwkCache {
  keys: JwkKey[];
  expiresAt: number;
}

export interface GitHubDeleteFailure {
  path: string;
  status: number;
  error: string;
}

export interface GitHubDeleteResponseBody {
  ok: boolean;
  configured: boolean;
  productId: string;
  deleted: string[];
  alreadyMissing: string[];
  skippedShared: string[];
  failed: GitHubDeleteFailure[];
  error?: string;
}

const GOOGLE_JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MASTER_SUPER_ADMIN_EMAIL = 'sarvagyamishra70@gmail.com';
const BOOTSTRAPPED_ADMIN_EMAILS = new Set([
  MASTER_SUPER_ADMIN_EMAIL,
  'nagrimart@gmail.com',
]);
const PRODUCT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_REPO_IMAGE_PATTERN =
  /^public\/assets\/products\/[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*\.(jpg|jpeg|png|webp|gif|avif)$/i;
const REPO_SEGMENT_PATTERN = /^[a-zA-Z0-9._-]{1,100}$/;
const BRANCH_PATTERN = /^[a-zA-Z0-9._/-]{1,100}$/;

let jwkCache: JwkCache | null = null;

function isSafeRepoPath(repoPath: unknown): repoPath is string {
  if (typeof repoPath !== 'string') return false;
  if (repoPath.length > 300) return false;
  if (repoPath.includes('..') || repoPath.includes('\\') || repoPath.includes('\0')) return false;
  if (repoPath.includes('//')) return false;
  return SAFE_REPO_IMAGE_PATTERN.test(repoPath);
}

function base64UrlToUint8Array(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function parseJsonSegment<T>(segment: string): T | null {
  try {
    const bytes = base64UrlToUint8Array(segment);
    const decoded = new TextDecoder().decode(bytes);
    return JSON.parse(decoded) as T;
  } catch {
    return null;
  }
}

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 300;
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (!match) return 300;
  const secs = Number(match[1]);
  return Number.isFinite(secs) && secs > 60 ? Math.min(secs, 3600) : 300;
}

async function fetchGoogleJwks(forceRefresh = false): Promise<JwkKey[]> {
  const now = Date.now();
  if (!forceRefresh && jwkCache && jwkCache.expiresAt > now) {
    return jwkCache.keys;
  }

  const res = await fetch(GOOGLE_JWK_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Could not fetch Google token certificates (${res.status}).`);
  }
  const data = (await res.json()) as { keys?: JwkKey[] };
  if (!Array.isArray(data.keys) || data.keys.length === 0) {
    throw new Error('Google token certificate response was empty.');
  }

  const maxAgeMs = parseMaxAgeSeconds(res.headers.get('cache-control')) * 1000;
  jwkCache = {
    keys: data.keys,
    expiresAt: now + maxAgeMs,
  };
  return data.keys;
}

async function verifyFirebaseIdToken(
  token: string,
  projectId: string
): Promise<VerifiedAdminIdentity | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const header = parseJsonSegment<{ alg?: string; kid?: string }>(parts[0]);
  const payload = parseJsonSegment<{
    iss?: string;
    aud?: string;
    exp?: number;
    iat?: number;
    sub?: string;
    email?: string;
    email_verified?: boolean;
  }>(parts[1]);

  if (!header || !payload) return null;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIss = `https://securetoken.google.com/${projectId}`;
  if (payload.iss !== expectedIss) return null;
  if (payload.aud !== projectId) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) return null;
  if (typeof payload.sub !== 'string' || !PRODUCT_ID_PATTERN.test(payload.sub)) return null;
  if (payload.email_verified !== true || typeof payload.email !== 'string') return null;

  let keys = await fetchGoogleJwks(false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await fetchGoogleJwks(true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) return null;

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const signedText = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const signedBytes = new Uint8Array(new ArrayBuffer(signedText.length));
  signedBytes.set(signedText);
  const signatureBytes = base64UrlToUint8Array(parts[2]);

  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signatureBytes,
    signedBytes
  );
  if (!valid) return null;

  return {
    uid: payload.sub,
    email: payload.email.trim().toLowerCase(),
  };
}

async function isAuthorizedSuperAdmin(
  identity: VerifiedAdminIdentity,
  bearerToken: string,
  env: BackendEnv
): Promise<boolean> {
  if (BOOTSTRAPPED_ADMIN_EMAILS.has(identity.email)) {
    return true;
  }

  // Forward the caller's own verified ID token to Firestore REST API (zero IAM required;
  // Firestore rules allow a verified user to read their own /authorized_admins/{email} doc).
  const encodedEmail = encodeURIComponent(identity.email);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    env.FIREBASE_PROJECT_ID
  )}/databases/${encodeURIComponent(
    env.FIREBASE_DATABASE_ID
  )}/documents/authorized_admins/${encodedEmail}`;

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${bearerToken}`, Accept: 'application/json' },
    });
    if (!res.ok) return false;
    const doc = (await res.json()) as {
      fields?: { role?: { stringValue?: string } };
    };
    return doc.fields?.role?.stringValue === 'super_admin';
  } catch {
    return false;
  }
}

function normalizeUrlToRepoPath(rawUrl: string): string | null {
  let cleaned = rawUrl.trim();
  const qIdx = cleaned.indexOf('?');
  if (qIdx !== -1) cleaned = cleaned.slice(0, qIdx);
  const hIdx = cleaned.indexOf('#');
  if (hIdx !== -1) cleaned = cleaned.slice(0, hIdx);
  if (cleaned.startsWith('/assets/products/')) {
    const candidate = `public${cleaned}`;
    return isSafeRepoPath(candidate) ? candidate.toLowerCase() : null;
  }
  if (isSafeRepoPath(cleaned)) {
    return cleaned.toLowerCase();
  }
  return null;
}

export interface CatalogImageEntry {
  id: string;
  photo?: string;
  photos?: string[];
}

async function runPublicCollectionQuery(
  base: string,
  collectionId: string,
  limitCount = 200
): Promise<{
  ok: boolean;
  status: number;
  documents: Array<{
    name?: string;
    fields?: {
      id?: { stringValue?: string };
      photo?: { stringValue?: string };
      photos?: { arrayValue?: { values?: Array<{ stringValue?: string }> } };
    };
  }>;
}> {
  const res = await fetch(`${base}:runQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        limit: limitCount,
      },
    }),
  });
  if (!res.ok) {
    return { ok: false, status: res.status, documents: [] };
  }
  const rows = (await res.json()) as Array<{
    document?: {
      name?: string;
      fields?: {
        id?: { stringValue?: string };
        photo?: { stringValue?: string };
        photos?: { arrayValue?: { values?: Array<{ stringValue?: string }> } };
      };
    };
  }>;
  return {
    ok: true,
    status: res.status,
    documents: rows.filter((r) => Boolean(r.document)).map((r) => r.document!),
  };
}

/**
 * Fetches active products from Firestore REST API (public :runQuery) to verify on the server
 * that no other active product references the image paths requested for deletion.
 * Also merges any bundled fallback catalog items that have no tombstone in /deleted_products.
 */
async function collectOtherActiveProductRepoPaths(
  targetProductId: string,
  env: BackendEnv,
  fallbackCatalog: readonly CatalogImageEntry[] = []
): Promise<Set<string>> {
  const shared = new Set<string>();
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    env.FIREBASE_PROJECT_ID
  )}/databases/${encodeURIComponent(env.FIREBASE_DATABASE_ID)}/documents`;

  const [productsRes, deletedRes] = await Promise.all([
    runPublicCollectionQuery(base, 'products', 200),
    runPublicCollectionQuery(base, 'deleted_products', 200),
  ]);

  if (!productsRes.ok) {
    // Fail safe instead of risking deletion of a shared image.
    throw new Error(`Could not verify shared image references from database (${productsRes.status}).`);
  }

  const deletedIds = new Set<string>();
  if (deletedRes.ok) {
    for (const doc of deletedRes.documents) {
      const id = doc.fields?.id?.stringValue || doc.name?.split('/').pop() || '';
      if (id) deletedIds.add(id);
    }
  }

  const data = { documents: productsRes.documents };

  for (const doc of data.documents || []) {
    const docId = doc.fields?.id?.stringValue || doc.name?.split('/').pop() || '';
    if (docId === targetProductId || deletedIds.has(docId)) continue;

    const photo = doc.fields?.photo?.stringValue;
    if (photo) {
      const normalized = normalizeUrlToRepoPath(photo);
      if (normalized) shared.add(normalized);
    }

    const photos = doc.fields?.photos?.arrayValue?.values || [];
    for (const entry of photos) {
      if (typeof entry.stringValue === 'string') {
        const normalized = normalizeUrlToRepoPath(entry.stringValue);
        if (normalized) shared.add(normalized);
      }
    }
  }

  for (const seed of fallbackCatalog) {
    if (seed.id === targetProductId || deletedIds.has(seed.id)) continue;
    if (seed.photo) {
      const normalized = normalizeUrlToRepoPath(seed.photo);
      if (normalized) shared.add(normalized);
    }
    for (const p of seed.photos || []) {
      const normalized = normalizeUrlToRepoPath(p);
      if (normalized) shared.add(normalized);
    }
  }

  return shared;
}

export function isGitHubConfigured(env: BackendEnv): boolean {
  const token = (env.GITHUB_TOKEN || '').trim();
  const owner = (env.GITHUB_REPO_OWNER || '').trim();
  const repo = (env.GITHUB_REPO_NAME || '').trim();
  const branch = (env.GITHUB_BRANCH || 'main').trim();
  return (
    token.length > 0 &&
    REPO_SEGMENT_PATTERN.test(owner) &&
    REPO_SEGMENT_PATTERN.test(repo) &&
    BRANCH_PATTERN.test(branch) &&
    !branch.includes('..')
  );
}

function extractBearerToken(authHeader: string | null | undefined): string | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  return token.length > 20 ? token : null;
}

function encodeRepoPathForGitHub(repoPath: string): string {
  return repoPath.split('/').map(encodeURIComponent).join('/');
}

async function deleteSingleFileFromGitHub(
  repoPath: string,
  productId: string,
  env: BackendEnv
): Promise<{ status: 'deleted' | 'already_missing' | 'failed'; httpStatus: number; error?: string }> {
  const token = (env.GITHUB_TOKEN || '').trim();
  const owner = (env.GITHUB_REPO_OWNER || '').trim();
  const repo = (env.GITHUB_REPO_NAME || '').trim();
  const branch = (env.GITHUB_BRANCH || 'main').trim();

  const encodedPath = encodeRepoPathForGitHub(repoPath);
  const contentUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/${encodedPath}`;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Nagri-Resale-Admin-Backend',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  // Step 1: Retrieve exact file SHA from the configured branch
  const metaRes = await fetch(`${contentUrl}?ref=${encodeURIComponent(branch)}`, {
    method: 'GET',
    headers,
  });

  if (metaRes.status === 404) {
    return { status: 'already_missing', httpStatus: 404 };
  }

  if (!metaRes.ok) {
    const errText = await metaRes.text().catch(() => '');
    return {
      status: 'failed',
      httpStatus: metaRes.status,
      error: `GitHub metadata lookup failed (${metaRes.status}): ${errText.slice(0, 180)}`,
    };
  }

  const meta = (await metaRes.json()) as { type?: string; sha?: string };
  if (meta.type !== 'file' || typeof meta.sha !== 'string' || !meta.sha) {
    return {
      status: 'failed',
      httpStatus: 400,
      error: 'Target GitHub path is not an individual file; refusing to delete.',
    };
  }

  // Step 2: Delete only that exact file using its current SHA
  const deleteRes = await fetch(contentUrl, {
    method: 'DELETE',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: `Remove deleted product image (${productId}): ${repoPath}`,
      sha: meta.sha,
      branch,
    }),
  });

  if (deleteRes.ok) {
    return { status: 'deleted', httpStatus: deleteRes.status };
  }

  const errText = await deleteRes.text().catch(() => '');
  return {
    status: 'failed',
    httpStatus: deleteRes.status,
    error: `GitHub delete failed (${deleteRes.status}): ${errText.slice(0, 180)}`,
  };
}

export async function authenticateAdminRequest(
  authHeader: string | null | undefined,
  env: BackendEnv
): Promise<{ ok: true; identity: VerifiedAdminIdentity } | { ok: false; status: number; error: string }> {
  const bearer = extractBearerToken(authHeader);
  if (!bearer) {
    return { ok: false, status: 401, error: 'Authentication required. Please sign in as Super Admin.' };
  }

  let identity: VerifiedAdminIdentity | null = null;
  try {
    identity = await verifyFirebaseIdToken(bearer, env.FIREBASE_PROJECT_ID);
  } catch {
    return { ok: false, status: 401, error: 'Could not verify authentication token.' };
  }

  if (!identity) {
    return { ok: false, status: 401, error: 'Invalid or expired authentication token.' };
  }

  const authorized = await isAuthorizedSuperAdmin(identity, bearer, env);
  if (!authorized) {
    return { ok: false, status: 403, error: 'Forbidden. Super Admin permission is required.' };
  }

  return { ok: true, identity };
}

export async function handleGitHubStatusRequest(
  authHeader: string | null | undefined,
  env: BackendEnv
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = await authenticateAdminRequest(authHeader, env);
  if (!auth.ok) {
    return { status: auth.status, body: { ok: false, error: auth.error } };
  }
  return {
    status: 200,
    body: {
      ok: true,
      configured: isGitHubConfigured(env),
      branch: (env.GITHUB_BRANCH || 'main').trim(),
    },
  };
}

export async function handleGitHubDeleteImagesRequest(
  authHeader: string | null | undefined,
  rawBody: unknown,
  env: BackendEnv,
  fallbackCatalog: readonly CatalogImageEntry[] = []
): Promise<{ status: number; body: GitHubDeleteResponseBody }> {
  const emptyBody = (productId = ''): GitHubDeleteResponseBody => ({
    ok: false,
    configured: isGitHubConfigured(env),
    productId,
    deleted: [],
    alreadyMissing: [],
    skippedShared: [],
    failed: [],
  });

  // 1. Verify caller identity & Super Admin role strictly on the backend
  const auth = await authenticateAdminRequest(authHeader, env);
  if (!auth.ok) {
    return {
      status: auth.status,
      body: { ...emptyBody(), error: auth.error },
    };
  }

  // 2. Validate payload structure and image path confinement
  if (!rawBody || typeof rawBody !== 'object') {
    return {
      status: 400,
      body: { ...emptyBody(), error: 'Invalid request body.' },
    };
  }

  const body = rawBody as { productId?: unknown; imagePaths?: unknown };
  if (typeof body.productId !== 'string' || !PRODUCT_ID_PATTERN.test(body.productId)) {
    return {
      status: 400,
      body: { ...emptyBody(), error: 'Invalid product ID.' },
    };
  }
  const productId = body.productId;

  if (!Array.isArray(body.imagePaths) || body.imagePaths.length === 0 || body.imagePaths.length > 8) {
    return {
      status: 400,
      body: { ...emptyBody(productId), error: 'Provide 1 to 8 product image paths.' },
    };
  }

  const uniquePaths: string[] = [];
  const seen = new Set<string>();
  for (const rawPath of body.imagePaths) {
    if (!isSafeRepoPath(rawPath)) {
      return {
        status: 400,
        body: {
          ...emptyBody(productId),
          error: 'Invalid or forbidden image path. Only files inside public/assets/products/ are allowed.',
        },
      };
    }
    const key = rawPath.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      uniquePaths.push(rawPath);
    }
  }

  // 3. Re-verify shared image ownership on the server against live Firestore /products
  let otherActivePaths: Set<string>;
  try {
    otherActivePaths = await collectOtherActiveProductRepoPaths(productId, env, fallbackCatalog);
  } catch (err) {
    return {
      status: 502,
      body: {
        ...emptyBody(productId),
        failed: uniquePaths.map((p) => ({
          path: p,
          status: 502,
          error: err instanceof Error ? err.message : 'Shared reference check failed.',
        })),
        error: 'Could not verify shared image references before deletion. No images were deleted.',
      },
    };
  }

  const exclusivePaths: string[] = [];
  const skippedShared: string[] = [];
  for (const p of uniquePaths) {
    if (otherActivePaths.has(p.toLowerCase())) {
      skippedShared.push(p);
    } else {
      exclusivePaths.push(p);
    }
  }

  if (exclusivePaths.length === 0) {
    return {
      status: 200,
      body: {
        ok: true,
        configured: isGitHubConfigured(env),
        productId,
        deleted: [],
        alreadyMissing: [],
        skippedShared,
        failed: [],
      },
    };
  }

  // 4. Require secure backend GitHub secrets (never fabricate success!)
  if (!isGitHubConfigured(env)) {
    return {
      status: 503,
      body: {
        ok: false,
        configured: false,
        productId,
        deleted: [],
        alreadyMissing: [],
        skippedShared,
        failed: exclusivePaths.map((p) => ({
          path: p,
          status: 503,
          error: 'GitHub backend secret not configured.',
        })),
        error:
          'GitHub image deletion is not configured on the server yet. Set GITHUB_TOKEN, GITHUB_REPO_OWNER, and GITHUB_REPO_NAME as backend/Cloudflare Worker secrets, then retry from Pending Image Deletions in Admin.',
      },
    };
  }

  // 5. Delete each verified exclusive image file individually via GitHub Contents API
  const deleted: string[] = [];
  const alreadyMissing: string[] = [];
  const failed: GitHubDeleteFailure[] = [];

  for (const repoPath of exclusivePaths) {
    try {
      const outcome = await deleteSingleFileFromGitHub(repoPath, productId, env);
      if (outcome.status === 'deleted') {
        deleted.push(repoPath);
      } else if (outcome.status === 'already_missing') {
        alreadyMissing.push(repoPath);
      } else {
        failed.push({
          path: repoPath,
          status: outcome.httpStatus,
          error: outcome.error || 'GitHub deletion failed.',
        });
      }
    } catch (err) {
      failed.push({
        path: repoPath,
        status: 502,
        error: err instanceof Error ? err.message : 'Network error calling GitHub API.',
      });
    }
  }

  const allSucceeded = failed.length === 0;
  return {
    status: allSucceeded ? 200 : 207,
    body: {
      ok: allSucceeded,
      configured: true,
      productId,
      deleted,
      alreadyMissing,
      skippedShared,
      failed,
      ...(allSucceeded
        ? {}
        : {
            error: `Deleted ${deleted.length + alreadyMissing.length} of ${exclusivePaths.length} image(s); ${failed.length} failed and can be retried.`,
          }),
    },
  };
}
