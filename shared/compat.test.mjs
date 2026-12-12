import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookup, lookupCpu, interpretLocal, interpretBrowser } from './hardware.mjs';
import { evaluate } from './compat.mjs';
import { isLocalHostHeader } from '../server/host.mjs';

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
assert.equal(evaluate({ ...profile, gpu: { ...profile.gpu, score: 70, vramGb: 8, name: 'RTX 3060', confidence: 'known', kind: 'discrete' }, cpu: { ...profile.cpu, score: 90 } }, title('gta5')).status, 'great');

assert.equal(lookupCpu('Intel Core i7-12700K', scores.cpus).score, 88);
assert.equal(lookupCpu('Intel Core i5-12400F', scores.cpus).score, 74);
assert.equal(lookup('NVIDIA GeForce GTX 1070 Ti', scores.gpus), null);
assert.equal(lookup('NVIDIA GeForce RTX 3070 Laptop GPU', scores.gpus), null);
assert.equal(lookup('NVIDIA GeForce RTX 3060 Ti', scores.gpus).score, 76);

const irisVram = interpretLocal({
  Cpu: { Name: 'Intel Core i7-1165G7', Cores: 4, Threads: 8, Mhz: 2800 },
  RamBytes: 15 * 1024 ** 3,
  Model: 'Laptop',
  Os: { Name: 'Microsoft Windows 11 Home', Version: '10.0.22631', Arch: '64-bit' },
  Gpus: [{ Name: 'Intel(R) Iris(R) Xe Graphics', AdapterBytes: 2147479552, Driver: '1' }],
  RegistryGpus: [{ Name: 'Intel(R) Iris(R) Xe Graphics', VramBytes: 2 * 1024 ** 3 }],
  Nvidia: [],
  Drives: [{ Id: 'C:', SizeBytes: 256 * 1024 ** 3, FreeBytes: 40 * 1024 ** 3 }],
  ChassisTypes: [9],
}, scores);
assert.equal(irisVram.gpu.vramGb, 0);
assert.equal(irisVram.gpu.kind, 'integrated');
assert.equal(irisVram.ramGb, 15);
assert.equal(irisVram.chassis, 'laptop');

const reservedRam = interpretLocal({
  Cpu: { Name: 'Intel Core i5-12400', Cores: 6, Threads: 12, Mhz: 2500 },
  RamBytes: Math.round(15.73 * 1024 ** 3),
  Model: 'Desktop',
  Os: { Name: 'Microsoft Windows 11 Pro', Version: '10.0.22631', Arch: '64-bit' },
  Gpus: [{ Name: 'NVIDIA GeForce RTX 3060', AdapterBytes: 0, Driver: '1' }],
  RegistryGpus: [],
  Nvidia: [{ Name: 'NVIDIA GeForce RTX 3060', VramMb: 12288 }],
  Drives: [{ Id: 'C:', SizeBytes: 512 * 1024 ** 3, FreeBytes: 10 * 1024 ** 3 }],
  ChassisTypes: [3],
}, scores);
assert.equal(reservedRam.ramGb, 16);
assert.equal(evaluate(reservedRam, title('gta5')).status, 'space');

const hybrid = interpretLocal({
  Cpu: { Name: 'Intel Core i7-11800H', Cores: 8, Threads: 16, Mhz: 2300 },
  RamBytes: 16 * 1024 ** 3,
  Model: 'Laptop',
  Os: { Name: 'Microsoft Windows 11 Pro', Version: '10.0.22631', Arch: '64-bit' },
  Gpus: [
    { Name: 'Intel(R) Iris(R) Xe Graphics', AdapterBytes: 0, Driver: '1' },
    { Name: 'NVIDIA GeForce RTX 4050 Laptop GPU', AdapterBytes: 0, Driver: '2' },
  ],
  RegistryGpus: [],
  Nvidia: [],
  Drives: [{ Id: 'C:', SizeBytes: 512 * 1024 ** 3, FreeBytes: 100 * 1024 ** 3 }],
}, scores);
assert.ok(hybrid.gpu.name.includes('4050'));
assert.equal(hybrid.gpu.kind, 'discrete');

const empty = interpretLocal({
  Cpu: { Name: '', Cores: 0, Threads: 0, Mhz: 0 },
  RamBytes: 32 * 1024 ** 3,
  Model: 'Desktop',
  Os: { Name: 'Microsoft Windows 11 Pro', Version: '10.0.22631', Arch: '64-bit' },
  Gpus: [],
  RegistryGpus: [],
  Nvidia: [],
  Drives: [{ Id: 'C:', SizeBytes: 512 * 1024 ** 3, FreeBytes: 200 * 1024 ** 3 }],
}, scores);
assert.equal(empty.cpu.score, null);
assert.equal(empty.completeness, 'partial');
assert.equal(evaluate(empty, title('cyberpunk')).status, 'unknown');

const missingGpu = {
  cpu: { name: 'Intel Core i7-12700', score: 90, confidence: 'known' },
  gpu: { name: 'Unknown graphics', vramGb: 0, score: null, confidence: 'missing', kind: 'unknown' },
  ramGb: 32,
  freeGb: 200,
  os: { name: 'Microsoft Windows 11 Pro', arch: '64-bit' },
};
assert.equal(evaluate(missingGpu, title('cyberpunk')).status, 'unknown');

const browserGpu = interpretBrowser({
  cores: 16,
  gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Direct3D11 vs_5_0 ps_5_0, D3D11)',
  os: 'Windows 10',
  ramHint: 8,
}, scores);
assert.equal(browserGpu.gpu.kind, 'discrete');
assert.equal(browserGpu.gpu.score, 82);
assert.notEqual(evaluate(browserGpu, title('cyberpunk')).status, 'great');
assert.notEqual(evaluate(browserGpu, title('cyberpunk')).status, 'playable');

assert.equal(isLocalHostHeader('127.0.0.1:8787'), true);
assert.equal(isLocalHostHeader('localhost:5173'), true);
assert.equal(isLocalHostHeader('[::1]:8787'), true);
assert.equal(isLocalHostHeader('evil.example'), false);
assert.equal(isLocalHostHeader(''), false);

console.log('compat tests passed');
