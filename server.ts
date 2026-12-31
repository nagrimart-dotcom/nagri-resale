import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  type BackendEnv,
  handleGitHubDeleteImagesRequest,
  handleGitHubStatusRequest,
} from './server/githubDeleteHandler.ts';
import { DEFAULT_ITEMS } from './src/data/seed.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function loadFirebaseConfig(): { projectId: string; firestoreDatabaseId: string } {
  const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
  return JSON.parse(raw) as { projectId: string; firestoreDatabaseId: string };
}

const fbConfig = loadFirebaseConfig();

function getBackendEnv(): BackendEnv {
  return {
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    GITHUB_REPO_OWNER: process.env.GITHUB_REPO_OWNER,
    GITHUB_REPO_NAME: process.env.GITHUB_REPO_NAME,
    GITHUB_BRANCH: process.env.GITHUB_BRANCH || 'main',
    FIREBASE_PROJECT_ID: fbConfig.projectId,
    FIREBASE_DATABASE_ID: fbConfig.firestoreDatabaseId,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/admin/github-status', async (req, res) => {
    const result = await handleGitHubStatusRequest(req.headers.authorization, getBackendEnv());
    res.status(result.status).json(result.body);
  });

  app.post('/api/admin/github-delete-images', async (req, res) => {
    const result = await handleGitHubDeleteImagesRequest(
      req.headers.authorization,
      req.body,
      getBackendEnv(),
      DEFAULT_ITEMS
    );
    res.status(result.status).json(result.body);
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Nagri Resale server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
