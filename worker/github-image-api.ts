/**
 * Cloudflare Worker adapter for Nagri Resale's secure GitHub image deletion endpoints.
 *
 * Configure secrets in Cloudflare Workers (NEVER commit tokens to Git or frontend code):
 *   wrangler secret put GITHUB_TOKEN
 *   wrangler secret put GITHUB_REPO_OWNER
 *   wrangler secret put GITHUB_REPO_NAME
 *   (optional) GITHUB_BRANCH = "main"
 */
import firebaseConfig from '../firebase-applet-config.json';
import {
  type BackendEnv,
  handleGitHubDeleteImagesRequest,
  handleGitHubStatusRequest,
} from '../server/githubDeleteHandler.ts';
import { DEFAULT_ITEMS } from '../src/data/seed.ts';

export interface WorkerEnv {
  GITHUB_TOKEN?: string;
  GITHUB_REPO_OWNER?: string;
  GITHUB_REPO_NAME?: string;
  GITHUB_BRANCH?: string;
  ASSETS?: { fetch: (request: Request) => Promise<Response> };
}

function toBackendEnv(env: WorkerEnv): BackendEnv {
  return {
    GITHUB_TOKEN: env.GITHUB_TOKEN,
    GITHUB_REPO_OWNER: env.GITHUB_REPO_OWNER,
    GITHUB_REPO_NAME: env.GITHUB_REPO_NAME,
    GITHUB_BRANCH: env.GITHUB_BRANCH || 'main',
    FIREBASE_PROJECT_ID: firebaseConfig.projectId,
    FIREBASE_DATABASE_ID: firebaseConfig.firestoreDatabaseId,
  };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const backendEnv = toBackendEnv(env);
    const authHeader = request.headers.get('Authorization');

    if (url.pathname === '/api/admin/github-status' && request.method === 'GET') {
      const result = await handleGitHubStatusRequest(authHeader, backendEnv);
      return jsonResponse(result.status, result.body);
    }

    if (url.pathname === '/api/admin/github-delete-images' && request.method === 'POST') {
      let body: unknown = null;
      try {
        body = await request.json();
      } catch {
        return jsonResponse(400, { ok: false, error: 'Invalid JSON request body.' });
      }
      const result = await handleGitHubDeleteImagesRequest(
        authHeader,
        body,
        backendEnv,
        DEFAULT_ITEMS
      );
      return jsonResponse(result.status, result.body);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not found', { status: 404 });
  },
};
