import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanWindows } from './scan.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 8787);
const app = express();

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/scan', async (_req, res) => {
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
  app.get('*', (_req, res) => {
    res.sendFile(path.join(dist, 'index.html'));
  });
}

app.listen(port, '127.0.0.1', () => {
  console.log(`RigMatch scanner on http://127.0.0.1:${port}`);
});
