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

export function requirementPair(title) {
  if (title?.minimum && title?.recommended) {
    return { minimum: title.minimum, recommended: title.recommended };
  }
  const tiers = title?.tiers || [];
  const minimum = tiers.find((tier) => tier.id === 'minimum') || tiers[0] || {};
  const recommended = tiers.find((tier) => tier.id === 'recommended') || minimum;
  return { minimum, recommended };
}

function stated(value) {
  return value !== null && value !== undefined;
}

function sizeLabel(gb) {
  if (!stated(gb)) return 'Not published';
  if (gb > 0 && gb < 1) return `${Math.round(gb * 1024)} MB`;
  return `${gb} GB`;
}

export function evaluate(profile, title) {
  if (!profile) {
    return {
      status: 'unknown',
      summary: 'Scan this PC to compare it with these requirements.',
      tally: '',
      upgrade: '',
      groups: { passed: [], failed: [], unknown: [] },
      rows: [],
    };
  }

  const { minimum, recommended } = requirementPair(title);
  const rows = [];

  const cpuScored = stated(minimum.cpu) || stated(recommended.cpu);
  if (cpuScored || minimum.cpuUnscored || recommended.cpuUnscored) {
    rows.push({
      key: 'cpu',
      label: 'Processor',
      yours: profile.cpu.name,
      detail: profile.cpu.confidence === 'known' ? `Class score ${profile.cpu.score}` : profile.cpu.confidence === 'estimated' ? 'Class estimated' : 'Not read',
      minimumLabel: minimum.cpuLabel,
      recommendedLabel: recommended.cpuLabel,
      value: profile.cpu.score,
      minimum: minimum.cpu,
      recommended: recommended.cpu,
      state: cpuScored ? judge(profile.cpu.score, minimum.cpu, recommended.cpu, {
        known: Number(profile.cpu.score) > 0,
      }) : 'unknown',
      blocksPass: true,
    });
  }

  const gpuRequired = minimum.gpu > 0 || recommended.gpu > 0 || minimum.gpuUnscored || recommended.gpuUnscored;
  const gpuScored = minimum.gpu > 0 || recommended.gpu > 0;
  if (gpuRequired) {
    rows.push({
      key: 'gpu',
      label: 'Graphics',
      yours: profile.gpu.name,
      detail: profile.gpu.confidence === 'known' ? `Class score ${profile.gpu.score}` : profile.gpu.confidence === 'estimated' ? 'Class estimated' : 'Not read',
      minimumLabel: minimum.gpuLabel,
      recommendedLabel: recommended.gpuLabel,
      value: profile.gpu.score,
      minimum: minimum.gpu,
      recommended: recommended.gpu,
      state: gpuScored ? judge(profile.gpu.score, minimum.gpu, recommended.gpu, {
        known: profile.gpu.kind !== 'unknown' && Number(profile.gpu.score) > 0,
      }) : 'unknown',
      blocksPass: true,
    });
  }

  if (stated(minimum.vram) && minimum.vram > 0) {
    rows.push({
      key: 'vram',
      label: 'Graphics memory',
      yours: profile.gpu.vramGb ? `${profile.gpu.vramGb} GB` : 'Not reported',
      detail: profile.gpu.vramGb ? 'Dedicated memory' : 'Shared or unreported',
      minimumLabel: sizeLabel(minimum.vram),
      recommendedLabel: sizeLabel(recommended.vram || minimum.vram),
      value: profile.gpu.vramGb || 0,
      minimum: minimum.vram,
      recommended: recommended.vram || minimum.vram,
      state: judge(profile.gpu.vramGb, minimum.vram, recommended.vram || minimum.vram, {
        known: profile.gpu.vramGb > 0,
      }),
      blocksPass: profile.gpu.kind === 'discrete',
    });
  }

  if (stated(minimum.ram) || stated(recommended.ram)) {
    rows.push({
      key: 'ram',
      label: 'Memory',
      yours: profile.ramGb ? sizeLabel(profile.ramGb) : 'Not reported',
      detail: 'Installed RAM',
      minimumLabel: sizeLabel(minimum.ram),
      recommendedLabel: sizeLabel(recommended.ram),
      value: profile.ramGb || 0,
      minimum: minimum.ram,
      recommended: recommended.ram,
      state: judge(profile.ramGb, minimum.ram, recommended.ram, {
        known: profile.ramGb > 0,
      }),
      blocksPass: true,
    });
  }

  if (stated(minimum.storage) || stated(recommended.storage)) {
    rows.push({
      key: 'storage',
      label: 'Free storage',
      yours: profile.freeGb ? `${profile.freeGb} GB free` : 'Not reported',
      detail: 'Largest free space on a fixed drive',
      minimumLabel: sizeLabel(minimum.storage),
      recommendedLabel: sizeLabel(recommended.storage),
      value: profile.freeGb || 0,
      minimum: minimum.storage,
      recommended: recommended.storage,
      state: judge(profile.freeGb, minimum.storage, recommended.storage, {
        known: profile.freeGb > 0,
      }),
      blocksPass: true,
    });
  }

  if (stated(minimum.os) || stated(recommended.os)) {
    const haveOs = windowsMajor(profile.os.name);
    const needOs = stated(minimum.os) ? minimum.os : recommended.os;
    const wantOs = stated(recommended.os) ? recommended.os : needOs;
    rows.push({
      key: 'os',
      label: 'System',
      yours: profile.os.name || 'Unknown system',
      detail: profile.os.arch || '',
      minimumLabel: `Windows ${needOs}`,
      recommendedLabel: `Windows ${wantOs}`,
      value: haveOs || 0,
      minimum: needOs,
      recommended: wantOs,
      state: judge(haveOs, needOs, wantOs, { known: Boolean(haveOs) }),
      blocksPass: true,
    });
  }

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
  const groups = {
    passed: rows.filter((row) => row.state === 'rec' || row.state === 'min').map((row) => row.label),
    failed: rows.filter((row) => row.state === 'below').map((row) => row.label),
    unknown: rows.filter((row) => row.state === 'unknown').map((row) => row.label),
  };
  return {
    status,
    summary,
    tally: buildTally(rows),
    upgrade: upgradeNote(profile, rows),
    groups,
    rows,
  };
}

function buildTally(rows) {
  const passed = rows.filter((row) => row.state === 'rec' || row.state === 'min');
  const failed = rows.filter((row) => row.state === 'below');
  const unknown = rows.filter((row) => row.state === 'unknown');
  const bits = [];
  if (passed.length) {
    const names = passed.map((row) => `${row.label.toLowerCase()} (${row.state === 'rec' ? 'recommended' : 'minimum'})`);
    bits.push(`Passed: ${joinLabels(names)}.`);
  }
  if (failed.length) bits.push(`Below the line: ${joinLabels(failed.map((row) => row.label.toLowerCase()))}.`);
  if (unknown.length) bits.push(`Not reported: ${joinLabels(unknown.map((row) => row.label.toLowerCase()))}.`);
  return bits.join(' ');
}

function slotsKnown(slots) {
  return Boolean(slots) && Number.isFinite(slots.total) && slots.total > 0 && Number.isFinite(slots.used);
}

export function upgradeNote(profile, rows) {
  const gaps = rows.filter((row) => (row.state === 'below' || row.state === 'min') && ['cpu', 'gpu', 'vram', 'ram'].includes(row.key));
  if (gaps.length === 0) return '';

  const chassis = profile?.chassis;
  if (chassis !== 'laptop' && chassis !== 'desktop') {
    return 'This scan cannot tell whether an upgrade will fit.';
  }

  const ramGap = gaps.some((row) => row.key === 'ram');
  const gpuGap = gaps.some((row) => row.key === 'gpu' || row.key === 'vram');
  const cpuGap = gaps.some((row) => row.key === 'cpu');
  if (ramGap && !slotsKnown(profile.memorySlots)) {
    return 'This scan cannot tell whether an upgrade will fit.';
  }

  const parts = [];
  const machine = chassis === 'laptop' ? 'This laptop' : 'This desktop';
  if (gpuGap && chassis === 'laptop') {
    parts.push('This laptop chassis cannot take a desktop graphics card.');
  }
  if (gpuGap && chassis === 'desktop') {
    parts.push('This is a desktop. The scan does not read the power supply or case clearance, so it cannot say a larger graphics card will fit.');
  }
  if (ramGap) {
    const empty = profile.memorySlots.total - profile.memorySlots.used;
    if (empty > 0) {
      parts.push(`${machine} reports ${empty} empty memory ${empty === 1 ? 'slot' : 'slots'}.`);
    } else {
      parts.push(`${machine} has no empty memory slot in the scan.`);
    }
  }
  if (cpuGap) {
    parts.push('The scan does not read the processor socket, so it cannot say a different CPU will fit.');
  }
  return parts.join(' ');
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
