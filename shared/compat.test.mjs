import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookup, lookupCpu, interpretLocal, interpretBrowser } from './hardware.mjs';
import { evaluate } from './compat.mjs';
import { isLocalHostHeader } from '../server/host.mjs';
import catalog from '../data/catalog/index.mjs';

const scores = JSON.parse(readFileSync(new URL('../data/scores.json', import.meta.url), 'utf8'));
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
    Pc: { Name: 'BENCH', Manufacturer: 'Dell Inc.', Product: 'Latitude 5421', Family: 'Latitude', Bios: '1.19.0' },
    Os: { Name: 'Microsoft Windows 11 Pro', Version: '10.0.26200', Arch: '64-bit' },
    Gpus: [{ Name: 'Intel(R) Iris(R) Xe Graphics', AdapterBytes: 1073741824, Driver: '1' }],
    RegistryGpus: [{ Name: 'Intel(R) Iris(R) Xe Graphics', VramBytes: 1073741824 }],
    Nvidia: [],
    Drives: [{ Id: 'C:', SizeBytes: 512 * 1024 ** 3, FreeBytes: 120 * 1024 ** 3 }],
  },
  scores,
);

assert.equal(profile.pc.name, 'BENCH');
assert.equal(profile.pc.family, 'Latitude');
assert.equal(profile.pc.bios, '1.19.0');
assert.equal(profile.model, 'Dell Inc. Latitude 5421');
assert.equal(profile.cpu.score, 64);
assert.equal(profile.gpu.score, 20);
assert.equal(profile.ramGb, 16);
const valorant = evaluate(profile, title('valorant'));
assert.equal(valorant.status, 'playable');
assert.match(valorant.summary, /graphics sits under the recommended level/i);
assert.match(valorant.tally, /Passed: processor \(recommended\)/);
assert.match(valorant.tally, /graphics \(minimum\)/);
assert.equal(valorant.upgrade, 'This scan cannot tell whether an upgrade will fit.');
const laptop = { ...profile, chassis: 'laptop' };
assert.match(evaluate(laptop, title('valorant')).upgrade, /cannot take a desktop graphics card/);
assert.equal(evaluate({ ...laptop, ramGb: 4 }, title('cyberpunk')).upgrade, 'This scan cannot tell whether an upgrade will fit.');
assert.match(evaluate({ ...laptop, ramGb: 4, memorySlots: { total: 2, used: 1 } }, title('cyberpunk')).upgrade, /1 empty memory slot/);
assert.equal(evaluate(profile, title('valorant')).rows.some((row) => row.key === 'storage'), false);
assert.match(evaluate(laptop, title('cyberpunk')).summary, /below the published minimum on graphics/i);
assert.ok(evaluate(laptop, title('cyberpunk')).groups.failed.includes('Graphics'));
assert.match(evaluate(laptop, title('cyberpunk')).tally, /Not reported: graphics memory/);
assert.match(evaluate({ ...profile, chassis: 'desktop' }, title('cyberpunk')).upgrade, /power supply/);
assert.equal(evaluate(laptop, title('vscode')).upgrade, '');
assert.match(evaluate({ ...laptop, cpu: { ...profile.cpu, score: 40 } }, {
  name: 'CPU only',
  minimum: { cpu: 30, cpuLabel: 'a', gpu: 0, gpuLabel: 'none', vram: 0, ram: 4, storage: 1, os: 10 },
  recommended: { cpu: 80, cpuLabel: 'b', gpu: 0, gpuLabel: 'none', vram: 0, ram: 4, storage: 1, os: 10 },
}).upgrade, /processor socket/);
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
const browserBare = interpretBrowser({ cores: 8, gpu: '', os: 'Windows 10', ramHint: 8 }, scores);
const bareCode = evaluate(browserBare, title('vscode'));
assert.equal(bareCode.status, 'unknown');
assert.match(bareCode.summary, /memory/);
assert.equal(evaluate(browserBare, title('fl-studio')).status, 'unknown');
const typed = {
  ...browserBare,
  source: 'manual',
  cpu: { ...browserBare.cpu, name: 'Core i5-12400', score: 74, confidence: 'known' },
  gpu: { ...browserBare.gpu, name: 'RTX 3060', score: 68, vramGb: 12, kind: 'discrete', confidence: 'known' },
  ramGb: 16,
  freeGb: 200,
  os: { name: 'Windows 11', version: '', arch: '64-bit' },
};
assert.equal(evaluate(typed, title('vscode')).status, 'great');

assert.equal(isLocalHostHeader('127.0.0.1:8787'), true);
assert.equal(isLocalHostHeader('localhost:5173'), true);
assert.equal(isLocalHostHeader('[::1]:8787'), true);
assert.equal(isLocalHostHeader('evil.example'), false);
assert.equal(isLocalHostHeader(''), false);

assert.equal(catalog.filter((item) => item.status === 'unchecked').length, 17);
assert.equal(title('valorant').source.url, 'https://playvalorant.com/en-us/specs/');
assert.equal(title('vscode').source.url, 'https://code.visualstudio.com/docs/supporting/requirements');
assert.equal(title('obs').source.url, 'https://obsproject.com/kb/system-requirements');
assert.equal(title('fl-studio').category, 'audio');
assert.equal(title('valorant').tiers.find((tier) => tier.id === 'minimum').cpu, 1);
assert.equal(title('valorant').tiers.find((tier) => tier.id === 'minimum').gpu, 6);
assert.ok(catalog.filter((item) => item.status === 'checked').every((item) => item.source.url.startsWith('https://') && item.source.retrieved));
assert.equal(evaluate(profile, title('libreoffice')).status, 'great');
assert.equal(evaluate(profile, title('kicad')).status, 'great');
assert.equal(evaluate(profile, title('audacity')).status, 'great');
assert.equal(evaluate(profile, title('audacity')).rows.some((row) => row.key === 'ram'), false);
assert.equal(evaluate(profile, title('libreoffice')).rows.find((row) => row.key === 'ram').minimumLabel, '256 MB');
assert.equal(evaluate(profile, {
  name: 'Custom software',
  minimum: { cpu: 52, cpuLabel: 'Core i5-8400', gpu: 42, gpuLabel: 'GTX 1060', vram: 4, ram: 16, storage: 50, os: 10 },
  recommended: { cpu: 52, cpuLabel: 'Same as minimum', gpu: 42, gpuLabel: 'Same as minimum', vram: 4, ram: 16, storage: 50, os: 10 },
}).status, 'short');

console.log('compat tests passed');
