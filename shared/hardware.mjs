export function norm(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\(r\)|\(tm\)|\(c\)/g, ' ')
    .replace(/\b(cpu|processor)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function includesModel(haystack, needle) {
  let from = 0;
  while (from <= haystack.length) {
    const index = haystack.indexOf(needle, from);
    if (index < 0) return false;
    const after = haystack[index + needle.length] || '';
    if (!/[a-z0-9]/.test(after)) return true;
    from = index + 1;
  }
  return false;
}

export function lookup(name, table) {
  const haystack = norm(name);
  let best = null;
  for (const entry of table) {
    const needle = norm(entry.match);
    if (!needle || !includesModel(haystack, needle)) continue;
    if (!best || needle.length > norm(best.match).length) best = entry;
  }
  return best;
}

function snapRam(gb) {
  const standards = [4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128];
  for (const size of standards) {
    if (Math.abs(gb - size) / size < 0.08) return size;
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
  const score = Math.round((cores || 2) * 6 + ((mhz || 2000) / 1000) * 8);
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
  return left.includes(right) || right.includes(left);
}

function isIntegrated(name) {
  const n = norm(name);
  return /uhd|hd graphics|iris|vega|radeon graphics/.test(n) && !/\brx\b|\brtx\b|\bgtx\b|\barc\b/.test(n);
}

function vramGbFor(gpu, raw) {
  const nvidia = (raw.Nvidia || []).find((item) => namesMatch(gpu.Name, item.Name));
  if (nvidia?.VramMb > 0) return snapVram(nvidia.VramMb / 1024);

  const registry = (raw.RegistryGpus || []).find((item) => namesMatch(gpu.Name, item.Name));
  if (registry?.VramBytes > 256 * 1024 * 1024) {
    return snapVram(registry.VramBytes / 1024 ** 3);
  }

  // Windows often reports a fake 1–2 GB aperture for integrated graphics.
  if (isIntegrated(gpu.Name || gpu.name)) return 0;

  const adapter = Number(gpu.AdapterBytes || 0);
  if (adapter > 256 * 1024 * 1024 && adapter < 3.5 * 1024 ** 3) {
    return snapVram(adapter / 1024 ** 3);
  }
  return 0;
}

function scoreGpuRecord(name, vramGb, table) {
  const known = lookup(name, table);
  if (known) {
    return { score: known.score, confidence: 'known', matched: known.match };
  }
  return { score: estimateGpu(name, vramGb), confidence: 'estimated', matched: '' };
}

function cleanName(name) {
  return String(name || 'Unknown')
    .replace(/\(R\)|\(TM\)|\(C\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function interpretLocal(raw, tables) {
  const notes = [];
  const cpuName = cleanName(raw.Cpu?.Name);
  const cores = Number(raw.Cpu?.Cores || 0);
  const threads = Number(raw.Cpu?.Threads || 0);
  const mhz = Number(raw.Cpu?.Mhz || 0);
  const knownCpu = lookup(cpuName, tables.cpus);
  const cpu = {
    name: cpuName,
    cores,
    threads,
    mhz,
    score: knownCpu ? knownCpu.score : estimateCpu(cores, mhz),
    confidence: knownCpu ? 'known' : 'estimated',
  };
  if (!knownCpu) {
    notes.push('CPU class was estimated from core count and clock speed.');
  }

  const gpus = (raw.Gpus || []).map((gpu) => {
    const name = cleanName(gpu.Name);
    const vramGb = vramGbFor(gpu, raw);
    const scored = scoreGpuRecord(name, vramGb, tables.gpus);
    return {
      name,
      vramGb,
      driver: gpu.Driver || '',
      score: scored.score,
      confidence: scored.confidence,
    };
  });

  if (gpus.length === 0 && (raw.RegistryGpus || []).length) {
    for (const item of raw.RegistryGpus) {
      if (!item.Name || /microsoft basic/i.test(item.Name)) continue;
      const name = cleanName(item.Name);
      const vramGb = item.VramBytes > 0 ? snapVram(item.VramBytes / 1024 ** 3) : 0;
      const scored = scoreGpuRecord(name, vramGb, tables.gpus);
      gpus.push({ name, vramGb, driver: '', score: scored.score, confidence: scored.confidence });
    }
  }

  gpus.sort((a, b) => b.score - a.score);
  const gpu = gpus[0] || {
    name: 'Unknown graphics',
    vramGb: 0,
    score: 0,
    confidence: 'estimated',
  };

  if (gpu.confidence === 'estimated') {
    notes.push('Graphics class was estimated, because this chip is not in the built-in list.');
  }
  if (!gpu.vramGb) {
    notes.push('Dedicated graphics memory was not reported. Shared memory is common on laptops.');
  }

  const ramGb = snapRam(Number(raw.RamBytes || 0) / 1024 ** 3);
  const drives = (raw.Drives || []).map((drive) => ({
    id: drive.Id,
    sizeGb: Math.round((Number(drive.SizeBytes || 0) / 1024 ** 3) * 10) / 10,
    freeGb: Math.round((Number(drive.FreeBytes || 0) / 1024 ** 3) * 10) / 10,
  }));
  const freeGb = drives.reduce((sum, drive) => Math.max(sum, drive.freeGb), 0);

  return {
    source: 'local',
    scannedAt: new Date().toISOString(),
    model: cleanName(raw.Model),
    cpu,
    gpus,
    gpu,
    ramGb,
    os: {
      name: cleanName(raw.Os?.Name),
      version: raw.Os?.Version || '',
      arch: raw.Os?.Arch || '',
    },
    drives,
    freeGb,
    notes,
  };
}

export function interpretBrowser(hints, tables) {
  const cores = Number(hints.cores || 0);
  const gpuName = cleanName(hints.gpu || 'Unknown graphics');
  const scoredGpu = scoreGpuRecord(gpuName, 0, tables.gpus);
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
    cpu: {
      name: cores ? `${cores} logical cores` : 'Unknown CPU',
      cores,
      threads: cores,
      mhz: 0,
      score: estimateCpu(Math.max(1, Math.round(cores / 2) || 2), 2200),
      confidence: 'estimated',
    },
    gpus: [],
    gpu: {
      name: gpuName,
      vramGb: 0,
      score: scoredGpu.score,
      confidence: scoredGpu.confidence === 'known' ? 'known' : 'estimated',
    },
    ramGb: 0,
    os: { name: hints.os || 'Unknown system', version: '', arch: '' },
    drives: [],
    freeGb: 0,
    notes,
  };
}
