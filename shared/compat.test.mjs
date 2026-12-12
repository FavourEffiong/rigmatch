import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookup, interpretLocal } from './hardware.mjs';
import { evaluate } from './compat.mjs';

const scores = JSON.parse(readFileSync(new URL('../data/scores.json', import.meta.url), 'utf8'));
const catalog = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
const title = (id) => catalog.find((item) => item.id === id);

assert.equal(lookup('Intel(R) Core(TM) i5-12400 CPU @ 2.50GHz', scores.cpus).score, 74);
assert.equal(lookup('NVIDIA GeForce RTX 3060 Ti', scores.gpus).score, 76);
assert.equal(lookup('NVIDIA GeForce RTX 3060', scores.gpus).score, 68);
assert.equal(lookup('11th Gen Intel(R) Core(TM) i7-11850H @ 2.50GHz', scores.cpus).score, 76);
assert.equal(lookup('Intel(R) Iris(R) Xe Graphics', scores.gpus).score, 20);
assert.notEqual(lookup('AMD Ryzen 5 5600H', scores.cpus).score, 78);

const profile = interpretLocal(
  {
    Cpu: { Name: '11th Gen Intel(R) Core(TM) i5-11400H @ 2.70GHz', Cores: 6, Threads: 12, Mhz: 2700 },
    RamBytes: 16 * 1024 ** 3,
    Model: 'Dell Inc. Latitude 5421',
    Os: { Name: 'Microsoft Windows 11 Pro', Version: '10.0.26200', Arch: '64-bit' },
    Gpus: [{ Name: 'Intel(R) Iris(R) Xe Graphics', AdapterBytes: 1073741824, Driver: '1' }],
    RegistryGpus: [{ Name: 'Intel(R) Iris(R) Xe Graphics', VramBytes: 1073741824 }],
    Nvidia: [],
    Drives: [{ Id: 'C:', SizeBytes: 512 * 1024 ** 3, FreeBytes: 120 * 1024 ** 3 }],
  },
  scores,
);

assert.equal(profile.cpu.score, 64);
assert.equal(profile.gpu.score, 20);
assert.equal(profile.ramGb, 16);
assert.equal(evaluate(profile, title('valorant')).status, 'playable');
assert.equal(evaluate(profile, title('cyberpunk')).status, 'short');
assert.equal(evaluate(profile, title('vscode')).status, 'great');
assert.equal(evaluate(null, title('vscode')).status, 'unknown');

const tightDisk = { ...profile, freeGb: 20 };
assert.equal(evaluate(tightDisk, title('cyberpunk')).status, 'short');
assert.equal(evaluate({ ...profile, gpu: { ...profile.gpu, score: 70, vramGb: 8, name: 'RTX 3060', confidence: 'known' }, cpu: { ...profile.cpu, score: 90 } }, title('gta5')).status, 'great');

console.log('compat tests passed');
