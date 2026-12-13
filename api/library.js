import catalog from '../data/catalog/index.mjs';
import scores from '../data/scores.json' with { type: 'json' };
import { libraryResponse } from '../shared/library.mjs';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.status(204).end();
    return;
  }
  const url = new URL(req.url || '/api/library', 'https://rigmatch.local');
  const result = await libraryResponse(url, { catalog, scores });
  res.status(result.status).json(result.body);
}
