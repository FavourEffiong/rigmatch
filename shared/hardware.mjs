export function norm(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\(r\)|\(tm\)|\(c\)/g, ' ')
    .replace(/\b(cpu|processor)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const VARIANT_WORDS = ['ti', 'super', 'xt', 'laptop', 'max q'];

function findSpan(haystack, needle) {
  let from = 0;
  while (from <= haystack.length) {
    const index = haystack.indexOf(needle, from);
    if (index < 0) return null;
    const after = haystack[index + needle.length] || '';
    if (!/[a-z0-9]/.test(after)) {
      return haystack.slice(index + needle.length).trim();
    }
    from = index + 1;
  }
  return null;
}

function restHasVariant(rest) {
  if (!rest) return false;
  return VARIANT_WORDS.some((word) => {
    if (!rest.startsWith(word)) return false;
    const after = rest[word.length] || '';
    return after === '' || !/[a-z0-9]/.test(after);
  });
}

export function lookup(name, table) {
  const haystack = norm(name);
  const hits = [];
  for (const entry of table) {
    const needle = norm(entry.match);
    if (!needle) continue;
    const rest = findSpan(haystack, needle);
    if (rest === null || restHasVariant(rest)) continue;
    hits.push({ entry, needle });
  }
  hits.sort((a, b) => b.needle.length - a.needle.length);
  return hits[0]?.entry || null;
}

function stripIntelBinSuffix(name) {
  const haystack = norm(name);
  const next = haystack.replace(/\b(i[3579] \d{4,5})(?:kf|k|f)\b/g, '$1');
  return next === haystack ? '' : next;
}

export function lookupCpu(name, table) {
  const direct = lookup(name, table);
  if (direct) return direct;
  const stripped = stripIntelBinSuffix(name);
  if (!stripped) return null;
  return lookup(stripped, table);
}

function snapRam(gb) {
  if (!gb) return 0;
  const standards = [4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128];
  for (const size of standards) {
    const gap = size - gb;
    const allowance = Math.max(0.25, size * 0.03);
    if (gap >= 0 && gap <= allowance) return size;
  }
  return Math.round(gb * 10) / 10;
}

function snapVram(gb) {
  if (!gb) return 0;
  const standards = [1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 24];
  for (const size of standards) {
    if (Math.abs(gb - size) <= 0.4) return size;
  }
  return Math.round(gb * 10) / 10;
}

function estimateCpu(cores, mhz) {
  if (!cores || !mhz) return null;
  const score = Math.round(cores * 6 + (mhz / 1000) * 8);
  return Math.max(8, Math.min(100, score));
}

function estimateGpu(name, vramGb) {
  const n = norm(name);
  const integrated = /uhd|hd graphics|iris|vega|radeon graphics/.test(n) && !/\brx\b|\brtx\b|\bgtx\b|\barc\b/.test(n);
  if (integrated) {
    if (/iris xe/.test(n)) return 20;
    if (/vega/.test(n)) return 16;
    return 10;
  }
  if (vramGb >= 12) return 78;
  if (vramGb >= 8) return 64;
  if (vramGb >= 6) return 52;
  if (vramGb >= 4) return 40;
  if (vramGb >= 2) return 28;
  return 16;
}

function namesMatch(a, b) {
  const left = norm(a);
  const right = norm(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  if (!longer.includes(shorter)) return false;
  const extra = longer.replace(shorter, ' ');
  return !/\d/.test(extra);
}

function isIntegrated(name) {
  const n = norm(name);
  return /uhd|hd graphics|iris|vega|radeon graphics/.test(n) && !/\brx\b|\brtx\b|\bgtx\b|\barc\b/.test(n);
}

function vramGbFor(gpu, raw) {
  const name = gpu.Name || gpu.name;
  if (isIntegrated(name)) return { gb: 0, memoryKind: 'unreported' };

  const nvidia = (raw.Nvidia || []).find((item) => namesMatch(name, item.Name));
  if (nvidia?.VramMb > 0) return { gb: snapVram(nvidia.VramMb / 1024), memoryKind: 'dedicated' };

  const registry = (raw.RegistryGpus || []).find((item) => namesMatch(name, item.Name));
  if (registry?.VramBytes > 256 * 1024 * 1024) {
    return { gb: snapVram(registry.VramBytes / 1024 ** 3), memoryKind: 'dedicated' };
  }

  const adapter = Number(gpu.AdapterBytes || 0);
  if (adapter > 256 * 1024 * 1024 && adapter < 3.5 * 1024 ** 3) {
    return { gb: snapVram(adapter / 1024 ** 3), memoryKind: 'dedicated' };
  }
  return { gb: 0, memoryKind: 'unreported' };
}

const LAPTOP_CHASSIS = new Set([8, 9, 10, 11, 14, 30, 31, 32]);
const DESKTOP_CHASSIS = new Set([3, 4, 5, 6, 7, 13, 15, 16, 24]);
const DDR_TYPES = { 20: 'DDR', 21: 'DDR2', 22: 'DDR2', 24: 'DDR3', 26: 'DDR4', 34: 'DDR5' };

export function gpuKind(name) {
  const n = norm(name);
  if (!n || n.includes('unknown')) return 'unknown';
  if (isIntegrated(name)) return 'integrated';
  if (/\brtx\b|\bgtx\b|\bgt\b|\brx\b|\barc\b|\bgeforce\b|\bquadro\b|\bradeon pro\b|\bradeon rx\b/.test(n)) {
    return 'discrete';
  }
  return 'unknown';
}

function chassisFrom(types) {
  const list = (Array.isArray(types) ? types : []).map(Number);
  if (list.some((kind) => LAPTOP_CHASSIS.has(kind))) return 'laptop';
  if (list.some((kind) => DESKTOP_CHASSIS.has(kind))) return 'desktop';
  return 'unknown';
}

function mediaKind(value) {
  const n = norm(value);
  if (!n || n === 'unspecified') return '';
  if (n.includes('ssd') || n.includes('solid')) return 'SSD';
  if (n === 'hdd' || n.includes('hard disk drive')) return 'HDD';
  return '';
}

function scoreGpuRecord(name, vramGb, table) {
  const known = lookup(name, table);
  if (known) {
    return { score: known.score, confidence: 'known', matched: known.match };
  }
  return { score: estimateGpu(name, vramGb), confidence: 'estimated', matched: '' };
}

function tidy(name) {
  return String(name || '')
    .replace(/\(R\)|\(TM\)|\(C\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanName(name) {
  return tidy(name) || 'Unknown';
}

function readPc(raw) {
  const pc = raw.Pc || {};
  return {
    name: tidy(pc.Name),
    manufacturer: tidy(pc.Manufacturer),
    product: tidy(pc.Product),
    family: tidy(pc.Family),
    bios: tidy(pc.Bios),
  };
}

function choosePrimary(gpus) {
  const discrete = gpus.filter((gpu) => gpu.kind === 'discrete');
  const pool = discrete.length ? discrete : gpus;
  return [...pool].sort((a, b) => (b.score || 0) - (a.score || 0))[0] || null;
}

export function interpretLocal(raw, tables) {
  const notes = [];
  const cpuName = cleanName(raw.Cpu?.Name);
  const cores = Number(raw.Cpu?.Cores || 0);
  const threads = Number(raw.Cpu?.Threads || 0);
  const mhz = Number(raw.Cpu?.Mhz || 0);
  const cpuMissing = (!cpuName || cpuName === 'Unknown') && !cores && !mhz;
  const knownCpu = cpuMissing ? null : lookupCpu(cpuName, tables.cpus);
  let cpuScore = null;
  let cpuConfidence = 'missing';
  if (!cpuMissing && knownCpu) {
    cpuScore = knownCpu.score;
    cpuConfidence = 'known';
  } else if (!cpuMissing && cores && mhz) {
    cpuScore = estimateCpu(cores, mhz);
    cpuConfidence = 'estimated';
    notes.push('CPU class was estimated from core count and clock speed.');
  } else if (!cpuMissing) {
    cpuConfidence = 'estimated';
    notes.push('CPU class could not be estimated without a clock speed.');
  } else {
    notes.push('The processor was not reported.');
  }
  const cpu = { name: cpuName, cores, threads, mhz, score: cpuScore, confidence: cpuConfidence };

  const gpus = (raw.Gpus || []).map((gpu) => {
    const name = cleanName(gpu.Name);
    const memory = vramGbFor(gpu, raw);
    const scored = scoreGpuRecord(name, memory.gb, tables.gpus);
    return {
      name,
      vramGb: memory.gb,
      memoryKind: memory.memoryKind,
      driver: gpu.Driver || '',
      score: scored.score,
      confidence: scored.confidence,
      kind: gpuKind(name),
    };
  });

  if (gpus.length === 0 && (raw.RegistryGpus || []).length) {
    for (const item of raw.RegistryGpus) {
      if (!item.Name || /microsoft basic/i.test(item.Name)) continue;
      const name = cleanName(item.Name);
      const memory = isIntegrated(name) || !(item.VramBytes > 256 * 1024 * 1024)
        ? { gb: 0, memoryKind: 'unreported' }
        : { gb: snapVram(item.VramBytes / 1024 ** 3), memoryKind: 'dedicated' };
      const scored = scoreGpuRecord(name, memory.gb, tables.gpus);
      gpus.push({
        name,
        vramGb: memory.gb,
        memoryKind: memory.memoryKind,
        driver: '',
        score: scored.score,
        confidence: scored.confidence,
        kind: gpuKind(name),
      });
    }
  }

  const gpu = choosePrimary(gpus) || {
    name: 'Unknown graphics',
    vramGb: 0,
    memoryKind: 'unreported',
    score: null,
    confidence: 'missing',
    kind: 'unknown',
  };
  gpus.sort((a, b) => (b.score || 0) - (a.score || 0));

  if (gpu.confidence === 'estimated') {
    notes.push('Graphics class was estimated, because this chip is not in the built-in list.');
  }
  if (gpu.confidence === 'missing') {
    notes.push('No graphics adapter was reported.');
  } else if (!gpu.vramGb) {
    notes.push(gpu.kind === 'integrated'
      ? 'This graphics adapter uses shared memory, so dedicated VRAM is not reported.'
      : 'Dedicated graphics memory was not reported.');
  }

  const ramGb = snapRam(Number(raw.RamBytes || 0) / 1024 ** 3);
  const drives = (raw.Drives || []).map((drive) => ({
    id: drive.Id,
    sizeGb: Math.round((Number(drive.SizeBytes || 0) / 1024 ** 3) * 10) / 10,
    freeGb: Math.round((Number(drive.FreeBytes || 0) / 1024 ** 3) * 10) / 10,
  }));
  const freeGb = drives.reduce((sum, drive) => Math.max(sum, drive.freeGb), 0);
  const memoryModules = (raw.MemoryModules || []).map((mod) => ({
    sizeGb: snapRam(Number(mod.CapacityBytes || 0) / 1024 ** 3),
    speedMhz: Number(mod.SpeedMhz || 0),
    type: DDR_TYPES[Number(mod.SmbiosType)] || '',
    manufacturer: cleanName(mod.Manufacturer || ''),
  })).filter((mod) => mod.sizeGb);
  const disks = (raw.Disks || []).map((disk) => ({
    model: cleanName(disk.Model || ''),
    mediaType: mediaKind(disk.MediaType),
    sizeGb: Math.round((Number(disk.SizeBytes || 0) / 1024 ** 3) * 10) / 10,
  })).filter((disk) => disk.model || disk.sizeGb);
  const chassis = chassisFrom(raw.ChassisTypes);
  const completeness = cpuMissing || !raw.RamBytes || gpu.confidence === 'missing' ? 'partial' : 'full';
  if (completeness === 'partial') {
    notes.push('This read is incomplete. Verdicts stay unfinished where a part is missing.');
  }

  return {
    source: 'local',
    scannedAt: new Date().toISOString(),
    model: cleanName(raw.Model),
    pc: readPc(raw),
    chassis,
    completeness,
    cpu,
    gpus,
    gpu,
    ramGb,
    memoryModules,
    os: {
      name: cleanName(raw.Os?.Name),
      version: raw.Os?.Version || '',
      arch: raw.Os?.Arch || '',
    },
    drives,
    disks,
    freeGb,
    notes,
  };
}

export function interpretBrowser(hints, tables) {
  const cores = Number(hints.cores || 0);
  const gpuName = cleanName(hints.gpu || 'Unknown graphics');
  const kind = gpuKind(gpuName);
  const scoredGpu = kind === 'unknown'
    ? { score: null, confidence: 'missing' }
    : scoreGpuRecord(gpuName, 0, tables.gpus);
  const notes = [
    'This is a browser estimate. The CPU model, exact memory, and free disk space stay hidden from a web page.',
    'Run RigMatch on this computer for a full hardware read.',
  ];
  if (hints.ramHint) {
    notes.push(`The browser reports about ${hints.ramHint} GB of memory. That number is often capped, so it is left out of the verdict.`);
  }
  return {
    source: 'browser',
    scannedAt: new Date().toISOString(),
    model: '',
    pc: { name: '', manufacturer: '', product: '', family: '', bios: '' },
    cpu: {
      name: cores ? `${cores} logical cores` : 'Unknown CPU',
      cores,
      threads: cores,
      mhz: 0,
      score: cores ? estimateCpu(Math.max(1, Math.round(cores / 2)), 2200) : null,
      confidence: cores ? 'estimated' : 'missing',
    },
    gpus: [],
    gpu: {
      name: gpuName,
      vramGb: 0,
      memoryKind: 'unreported',
      score: scoredGpu.score,
      confidence: scoredGpu.confidence,
      kind,
    },
    ramGb: 0,
    memoryModules: [],
    os: { name: hints.os || 'Unknown system', version: '', arch: '' },
    drives: [],
    disks: [],
    freeGb: 0,
    notes,
    chassis: 'unknown',
    completeness: 'partial',
  };
}
