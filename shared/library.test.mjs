import assert from 'node:assert/strict';
import catalog from '../data/catalog/index.mjs';
import scores from '../data/scores.json' with { type: 'json' };
import { evaluate } from './compat.mjs';
import { itemLogo, parseSteamRequirements, publisherLogo, steamTitle } from './library.mjs';

const minimum = '<strong>Minimum:</strong><br><ul><li><strong>OS:</strong> Windows 10<br></li><li><strong>Processor:</strong> INTEL CORE I5-8400 or AMD RYZEN 3 3300X<br></li><li><strong>Memory:</strong> 12 GB RAM<br></li><li><strong>Graphics:</strong> NVIDIA GEFORCE GTX 1060 3 GB or AMD RADEON RX 580 4 GB<br></li><li><strong>Storage:</strong> 60 GB available space<br></li></ul>';
const recommended = '<strong>Recommended:</strong><br><ul><li><strong>OS:</strong> Windows 10/11<br></li><li><strong>Processor:</strong> INTEL CORE I7-8700K or AMD RYZEN 5 3600X<br></li><li><strong>Memory:</strong> 16 GB RAM<br></li><li><strong>Graphics:</strong> NVIDIA GEFORCE GTX 1070 8 GB or AMD RADEON RX VEGA 56 8 GB<br></li><li><strong>Storage:</strong> 60 GB available space<br></li></ul>';

const parsed = parseSteamRequirements(minimum);
assert.equal(parsed.os, 10);
assert.equal(parsed.ram, 12);
assert.equal(parsed.storage, 60);
assert.equal(parsed.vram, 3);

const title = steamTitle('1245620', {
  name: 'ELDEN RING',
  type: 'game',
  short_description: 'A fantasy action RPG.',
  header_image: 'https://example.test/header.jpg',
  pc_requirements: { minimum, recommended },
}, scores, '2026-12-13');

assert.equal(title.logo, 'https://example.test/header.jpg');
assert.equal(title.status, 'checked');
assert.equal(title.source.url, 'https://store.steampowered.com/app/1245620');
assert.equal(title.tiers[0].cpu, 52);
assert.equal(title.tiers[0].gpu, 42);
assert.equal(title.tiers[1].cpu, 64);
assert.equal(title.tiers[1].gpu, 52);
assert.match(title.tiers[1].notes, /3600X/);
assert.match(title.tiers[1].notes, /VEGA 56/);

const unscored = steamTitle('1', {
  name: 'Example',
  type: 'game',
  short_description: 'Example',
  header_image: '',
  pc_requirements: {
    minimum: '<strong>Processor:</strong> AMD RYZEN 5 3600X<br><strong>Graphics:</strong> AMD RADEON RX VEGA 56<br><strong>Memory:</strong> 8 GB RAM<br><strong>OS:</strong> Windows 10<br><strong>Storage:</strong> 20 GB available space',
  },
}, scores, '2026-12-13');
const strong = {
  source: 'manual',
  cpu: { name: 'Core i7-12700', score: 88, confidence: 'known' },
  gpu: { name: 'RTX 4070', score: 88, confidence: 'known', kind: 'discrete', vramGb: 12 },
  ramGb: 32,
  freeGb: 200,
  os: { name: 'Windows 11' },
  chassis: 'desktop',
};
assert.equal(evaluate(strong, unscored).status, 'unknown');

const windows11 = catalog.find((item) => item.id === 'windows-11');
const windows10 = catalog.find((item) => item.id === 'windows-10');
assert.equal(windows11.category, 'os');
assert.equal(windows11.source.url.includes('windows-11-specifications'), true);
assert.equal(evaluate(strong, windows11).status, 'unknown');
assert.equal(evaluate(strong, windows10).status, 'great');
assert.equal(publisherLogo('https://code.visualstudio.com/docs/supporting/requirements'), 'https://www.google.com/s2/favicons?domain=code.visualstudio.com&sz=128');
assert.equal(publisherLogo(''), '');
assert.match(itemLogo({ id: 'blender', source: { url: '' } }), /blender\.org/);

console.log('library tests passed');
