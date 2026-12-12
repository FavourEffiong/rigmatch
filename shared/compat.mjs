function windowsMajor(name) {
  const text = String(name || '');
  const match = text.match(/windows\s+(\d+)/i);
  if (match) return Number(match[1]);
  return null;
}

function judge(value, minimum, recommended, { known = true } = {}) {
  if (!known || value === null || value === undefined || Number.isNaN(value)) return 'unknown';
  if (recommended > 0 && value >= recommended) return 'rec';
  if (value >= minimum) return 'min';
  return 'below';
}

function joinLabels(items) {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;
}

export function evaluate(profile, title) {
  if (!profile) {
    return {
      status: 'unknown',
      summary: 'Scan this PC to compare it with these requirements.',
      rows: [],
    };
  }

  const rows = [];

  rows.push({
    key: 'cpu',
    label: 'Processor',
    yours: profile.cpu.name,
    detail: profile.cpu.confidence === 'known' ? `Class score ${profile.cpu.score}` : profile.cpu.confidence === 'estimated' ? 'Class estimated' : 'Not read',
    minimumLabel: title.minimum.cpuLabel,
    recommendedLabel: title.recommended.cpuLabel,
    value: profile.cpu.score,
    minimum: title.minimum.cpu,
    recommended: title.recommended.cpu,
    state: judge(profile.cpu.score, title.minimum.cpu, title.recommended.cpu, {
      known: Number(profile.cpu.score) > 0,
    }),
    blocksPass: true,
  });

  const gpuRequired = title.minimum.gpu > 0 || title.recommended.gpu > 0;
  if (gpuRequired) {
    rows.push({
      key: 'gpu',
      label: 'Graphics',
      yours: profile.gpu.name,
      detail: profile.gpu.confidence === 'known' ? `Class score ${profile.gpu.score}` : profile.gpu.confidence === 'estimated' ? 'Class estimated' : 'Not read',
      minimumLabel: title.minimum.gpuLabel,
      recommendedLabel: title.recommended.gpuLabel,
      value: profile.gpu.score,
      minimum: title.minimum.gpu,
      recommended: title.recommended.gpu,
      state: judge(profile.gpu.score, title.minimum.gpu, title.recommended.gpu, {
        known: profile.gpu.kind !== 'unknown' && Number(profile.gpu.score) > 0,
      }),
      blocksPass: true,
    });
  }

  if (title.minimum.vram > 0) {
    rows.push({
      key: 'vram',
      label: 'Graphics memory',
      yours: profile.gpu.vramGb ? `${profile.gpu.vramGb} GB` : 'Not reported',
      detail: profile.gpu.vramGb ? 'Dedicated memory' : 'Shared or unreported',
      minimumLabel: `${title.minimum.vram} GB`,
      recommendedLabel: `${title.recommended.vram || title.minimum.vram} GB`,
      value: profile.gpu.vramGb || 0,
      minimum: title.minimum.vram,
      recommended: title.recommended.vram || title.minimum.vram,
      state: judge(profile.gpu.vramGb, title.minimum.vram, title.recommended.vram || title.minimum.vram, {
        known: profile.gpu.vramGb > 0,
      }),
      blocksPass: profile.gpu.kind === 'discrete',
    });
  }

  rows.push({
    key: 'ram',
    label: 'Memory',
    yours: profile.ramGb ? `${profile.ramGb} GB` : 'Not reported',
    detail: 'Installed RAM',
    minimumLabel: `${title.minimum.ram} GB`,
    recommendedLabel: `${title.recommended.ram} GB`,
    value: profile.ramGb || 0,
    minimum: title.minimum.ram,
    recommended: title.recommended.ram,
    state: judge(profile.ramGb, title.minimum.ram, title.recommended.ram, {
      known: profile.ramGb > 0,
    }),
  });

  rows.push({
    key: 'storage',
    label: 'Free storage',
    yours: profile.freeGb ? `${profile.freeGb} GB free` : 'Not reported',
    detail: 'Largest free space on a fixed drive',
    minimumLabel: `${title.minimum.storage} GB`,
    recommendedLabel: `${title.recommended.storage} GB`,
    value: profile.freeGb || 0,
    minimum: title.minimum.storage,
    recommended: title.recommended.storage,
    state: judge(profile.freeGb, title.minimum.storage, title.recommended.storage, {
      known: profile.freeGb > 0,
    }),
  });

  const haveOs = windowsMajor(profile.os.name);
  const needOs = title.minimum.os || 10;
  rows.push({
    key: 'os',
    label: 'System',
    yours: profile.os.name || 'Unknown system',
    detail: profile.os.arch || '',
    minimumLabel: `Windows ${needOs}`,
    recommendedLabel: `Windows ${title.recommended.os || needOs}`,
    value: haveOs || 0,
    minimum: needOs,
    recommended: title.recommended.os || needOs,
    state: judge(haveOs, needOs, title.recommended.os || needOs, { known: Boolean(haveOs) }),
  });

  const counted = rows.filter((row) => row.state !== 'unknown');
  const below = rows.filter((row) => row.state === 'below');
  const belowHard = below.filter((row) => row.key !== 'storage');
  const blocked = rows.some((row) => row.blocksPass && row.state === 'unknown');
  const atMinimum = rows.filter((row) => row.state === 'min');

  let status = 'unknown';
  if (counted.length === 0) status = 'unknown';
  else if (belowHard.length) status = 'short';
  else if (blocked) status = 'unknown';
  else if (below.length) status = 'space';
  else if (atMinimum.length) status = 'playable';
  else status = 'great';

  const summary = buildSummary(status, title.name, below, atMinimum, rows);
  return { status, summary, rows };
}

function buildSummary(status, name, below, atMinimum, rows = []) {
  if (status === 'unknown') {
    const missing = rows.filter((row) => row.blocksPass && row.state === 'unknown').map((row) => row.label.toLowerCase());
    if (missing.length === 0) return `Scan this PC before treating the ${name} result as final.`;
    const verb = missing.length === 1 ? 'is' : 'are';
    return `${name} stays unfinished until ${joinLabels(missing)} ${verb} read.`;
  }
  if (status === 'great') {
    return `${name} clears the published recommended specs on this PC.`;
  }
  if (status === 'playable') {
    const parts = atMinimum.map((row) => row.label.toLowerCase());
    const verb = parts.length === 1 ? 'sits' : 'sit';
    const list = joinLabels(parts);
    const lead = list ? list.charAt(0).toUpperCase() + list.slice(1) : list;
    return `${name} clears the published minimum. ${lead} ${verb} under the recommended level.`;
  }
  if (status === 'space') {
    return `${name} fits this hardware. Free up disk space before installing it.`;
  }
  if (status === 'short') {
    const parts = joinLabels(below.map((row) => row.label.toLowerCase()));
    return `${name} is below the published minimum on ${parts}.`;
  }
  return `Scan this PC before treating the ${name} result as final.`;
}

export const STATUS_LABEL = {
  great: 'Runs well',
  playable: 'Playable',
  space: 'Needs disk space',
  short: 'Below minimum',
  unknown: 'Needs a scan',
};
