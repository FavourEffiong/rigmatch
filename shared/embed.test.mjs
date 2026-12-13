import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import catalog from '../data/catalog/index.mjs';
import { interpretBrowser } from './hardware.mjs';
import { evaluate } from './compat.mjs';
import { EMBED_ID_LIMIT, matchCatalogTitle, resolveEmbedIds, searchCatalog } from './embed.mjs';

const scores = JSON.parse(readFileSync(new URL('../data/scores.json', import.meta.url), 'utf8'));

const one = resolveEmbedIds({ id: 'cyberpunk' }, catalog);
assert.equal(one.mode, 'one');
assert.equal(one.titles.length, 1);
assert.equal(one.titles[0].id, 'cyberpunk');
assert.equal(one.missing.length, 0);

const many = resolveEmbedIds({ ids: 'cyberpunk, valorant' }, catalog);
assert.equal(many.mode, 'many');
assert.deepEqual(many.titles.map((item) => item.id), ['cyberpunk', 'valorant']);

const invalid = resolveEmbedIds({ ids: 'cyberpunk,not a title,<script>' }, catalog);
assert.equal(invalid.titles.length, 1);
assert.equal(invalid.titles[0].id, 'cyberpunk');
assert.ok(invalid.rejected.length >= 1);
assert.equal(invalid.missing.length, 0);

const unknown = resolveEmbedIds({ id: 'not-a-real-game' }, catalog);
assert.equal(unknown.titles.length, 0);
assert.deepEqual(unknown.missing, ['not-a-real-game']);

const tooMany = resolveEmbedIds({
  ids: catalog.map((item) => item.id).join(','),
}, catalog);
assert.equal(tooMany.titles.length, EMBED_ID_LIMIT);
assert.ok(tooMany.dropped.length > 0);

const search = searchCatalog(catalog, '');
assert.equal(search.length, 0);
assert.ok(searchCatalog(catalog, 'lol').some((item) => item.id === 'league'));

const browserBare = interpretBrowser({ cores: 8, gpu: '', os: 'Windows 10', ramHint: 8 }, scores);
const fromEmbed = evaluate(browserBare, catalog.find((item) => item.id === 'vscode'));
const direct = evaluate(browserBare, catalog.find((item) => item.id === 'vscode'));
assert.equal(fromEmbed.status, direct.status);
assert.equal(fromEmbed.status, 'unknown');

const typed = {
  source: 'manual',
  cpu: { name: 'Core i5-8400', score: 52, confidence: 'known' },
  gpu: { name: 'GTX 1060', score: 42, vramGb: 6, kind: 'discrete', confidence: 'known' },
  ramGb: 16,
  freeGb: 100,
  os: { name: 'Windows 11' },
  chassis: 'unknown',
};
assert.equal(evaluate(typed, catalog.find((item) => item.id === 'vscode')).status, 'great');

assert.equal(matchCatalogTitle(catalog, 'Can your PC run Cyberpunk 2077').id, 'cyberpunk');
assert.equal(matchCatalogTitle(catalog, 'League of Legends settings guide').id, 'league');
assert.equal(matchCatalogTitle(catalog, 'A look at lol this season').id, 'league');
assert.equal(matchCatalogTitle(catalog, 'Hello from the blog'), null);
assert.equal(matchCatalogTitle(catalog, ''), null);

console.log('embed tests passed');
