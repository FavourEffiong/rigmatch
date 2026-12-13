import express from 'express';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import catalog from '../data/catalog/index.mjs';
import scores from '../data/scores.json' with { type: 'json' };
import { libraryResponse } from '../shared/library.mjs';
import { scanWindows } from './scan.mjs';
import { isLocalHostHeader } from './host.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 8787);
export const app = express();

function requireLocalHost(req, res) {
  if (isLocalHostHeader(req.headers.host)) return true;
  res.status(403).json({ ok: false, error: 'The scanner only answers on this computer.' });
  return false;
}

app.get('/api/health', (req, res) => {
  if (!requireLocalHost(req, res)) return;
  res.json({ ok: true });
});

app.get('/api/library', async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const url = new URL(req.originalUrl, 'http://127.0.0.1');
  const result = await libraryResponse(url, { catalog, scores });
  res.status(result.status).json(result.body);
});

app.get('/api/scan', async (req, res) => {
  if (!requireLocalHost(req, res)) return;
  try {
    const raw = await scanWindows();
    res.json({ ok: true, raw });
  } catch (error) {
    console.error(error);
    res.status(500).json({ ok: false, error: 'This PC could not be read.' });
  }
});

if (process.env.SERVE_STATIC === '1') {
  const dist = path.join(root, 'dist');
  app.use(express.static(dist));
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    res.sendFile(path.join(dist, 'index.html'), (error) => {
      if (error) next(error);
    });
  });
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  app.listen(port, '127.0.0.1', () => {
    console.log(`RigMatch scanner on http://127.0.0.1:${port}`);
  });
}
