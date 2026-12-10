import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getDb } from './src/server/db';
import { createRouter, BASE, type RouterOptions } from './src/server/routes';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');

/** Mounts the beauty center app (API + web) at /beauty. The Novera POS server calls this too. */
export function mountBeauty(app: express.Express, dist: string, opts: RouterOptions = {}) {
  getDb(); // open + create tables now, so a problem shows at start-up, not on the first visit
  app.use(BASE + '/api', express.json({ limit: '1mb' }), createRouter(opts));
  app.use(BASE + '/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
  if (fs.existsSync(dist)) {
    app.use(BASE, express.static(dist));
    app.get(BASE + '/*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
}

export function createApp() {
  getDb();
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); next(); });
  app.use(cookieParser());
  mountBeauty(app, path.join(here, 'dist'));
  app.get('/', (_req, res) => res.redirect(BASE + '/'));
  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) createApp().listen(PORT, HOST, () => console.log(`Juwankarya Sardam running at http://${HOST}:${PORT}`));
