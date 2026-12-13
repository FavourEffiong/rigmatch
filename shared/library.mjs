import { lookup, lookupCpu } from './hardware.mjs';

const ICON_HOST = {
  league: 'www.leagueoflegends.com',
  minecraft: 'www.minecraft.net',
  roblox: 'www.roblox.com',
  cs2: 'www.counter-strike.net',
  fortnite: 'www.fortnite.com',
  gta5: 'www.rockstargames.com',
  rdr2: 'www.rockstargames.com',
  'elden-ring': 'en.bandainamcoent.eu',
  bg3: 'baldursgate3.game',
  cyberpunk: 'www.cyberpunk.net',
  hogwarts: 'www.hogwartslegacy.com',
  blender: 'www.blender.org',
  photoshop: 'www.adobe.com',
  premiere: 'www.adobe.com',
  resolve: 'www.blackmagicdesign.com',
  'fl-studio': 'www.image-line.com',
  unreal: 'www.unrealengine.com',
};

export function publisherLogo(url) {
  try {
    const host = new URL(url || '').hostname.replace(/^www\./, '');
    if (!host) return '';
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`;
  } catch {
    return '';
  }
}

export function itemLogo(item) {
  if (item?.logo) return item.logo;
  return publisherLogo(item?.source?.url) || publisherLogo(ICON_HOST[item?.id] ? `https://${ICON_HOST[item.id]}/` : '');
}

const LABELS = ['OS', 'Processor', 'Memory', 'Graphics', 'DirectX', 'Network', 'Storage', 'Sound Card', 'Additional Notes', 'VR Support'];
const cache = new Map();

export function htmlText(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function field(text, label) {
  const names = LABELS.map((name) => name.replace(/ /g, '\\s+')).join('|');
  const re = new RegExp(`${label.replace(/ /g, '\\s+')}:\\s*(.*?)(?=\\s+(?:${names}):|$)`, 'i');
  const match = text.match(re);
  return match ? match[1].trim() : '';
}

function gigabytes(text) {
  const amounts = [];
  const re = /(\d+(?:\.\d+)?)\s*(gb|mb)/gi;
  let match = re.exec(String(text || ''));
  while (match) {
    const size = Number(match[1]);
    amounts.push(/mb/i.test(match[2]) ? size / 1024 : size);
    match = re.exec(String(text || ''));
  }
  if (!amounts.length) return null;
  return Math.min(...amounts);
}

function windowsVersion(text) {
  const found = [...String(text || '').matchAll(/windows\s*(\d+)/gi)].map((item) => Number(item[1]));
  if (!found.length) return null;
  return Math.min(...found);
}

export function parseSteamRequirements(html) {
  const text = htmlText(html);
  const graphics = field(text, 'Graphics');
  return {
    os: windowsVersion(field(text, 'OS')),
    processor: field(text, 'Processor'),
    graphics,
    ram: gigabytes(field(text, 'Memory')),
    storage: gigabytes(field(text, 'Storage')),
    vram: gigabytes(graphics),
  };
}

function partsOf(text) {
  return String(text || '')
    .split(/\s+or\s+|\s+\/\s+/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

function scoreChip(text, table, find) {
  const scored = [];
  const missed = [];
  for (const part of partsOf(text)) {
    const hit = find(part, table);
    if (hit) scored.push({ score: hit.score, label: part });
    else missed.push(part);
  }
  if (scored.length) {
    scored.sort((left, right) => left.score - right.score);
    return { score: scored[0].score, label: scored[0].label, missed, unscored: false };
  }
  return { score: null, label: missed[0] || '', missed, unscored: missed.length > 0 };
}

function tierFrom(html, id, label, scores) {
  const parsed = parseSteamRequirements(html);
  const cpu = scoreChip(parsed.processor, scores.cpus, lookupCpu);
  const gpu = scoreChip(parsed.graphics, scores.gpus, lookup);
  const notes = [];
  if (cpu.missed.length) notes.push(`No class score for ${cpu.missed.join(' or ')}.`);
  if (gpu.missed.length) notes.push(`No class score for ${gpu.missed.join(' or ')}.`);
  return {
    id,
    label,
    cpu: cpu.score,
    cpuLabel: cpu.label || parsed.processor || 'Not published',
    cpuUnscored: cpu.unscored,
    gpu: gpu.score,
    gpuLabel: gpu.label || parsed.graphics || 'Not published',
    gpuUnscored: gpu.unscored,
    vram: parsed.vram,
    ram: parsed.ram,
    storage: parsed.storage,
    os: parsed.os,
    notes: notes.join(' '),
  };
}

export function steamTitle(appid, data, scores, retrieved) {
  const requirements = data?.pc_requirements || {};
  const minimumHtml = typeof requirements.minimum === 'string' ? requirements.minimum : '';
  const recommendedHtml = typeof requirements.recommended === 'string' ? requirements.recommended : '';
  const minimum = tierFrom(minimumHtml, 'minimum', 'Minimum', scores);
  const recommended = tierFrom(recommendedHtml || minimumHtml, 'recommended', 'Recommended', scores);
  const kind = data?.type === 'game' || data?.type === 'dlc' ? 'game' : 'productivity';
  return {
    id: `steam-${appid}`,
    appid: Number(appid),
    name: data?.name || `Steam ${appid}`,
    version: '',
    edition: '',
    category: kind,
    blurb: htmlText(data?.short_description || '').slice(0, 220),
    status: minimumHtml || recommendedHtml ? 'checked' : 'unchecked',
    source: {
      url: `https://store.steampowered.com/app/${appid}`,
      retrieved,
    },
    aliases: [],
    note: minimum.notes || recommended.notes || (minimumHtml ? '' : 'Steam did not publish PC requirements for this item.'),
    logo: data?.header_image || data?.capsule_image || '',
    tiers: [minimum, recommended],
  };
}

async function remember(key, load) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await load();
  cache.set(key, { until: Date.now() + 10 * 60 * 1000, value });
  return value;
}

async function steamGet(url) {
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'RigMatch' },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error('Steam did not answer.');
  return response.json();
}

function catalogueHits(catalog, query) {
  const q = query.toLowerCase();
  return (catalog || [])
    .filter((item) => {
      const aliases = (item.aliases || []).join(' ');
      const haystack = `${item.name} ${item.blurb || ''} ${aliases}`.toLowerCase();
      return haystack.includes(q);
    })
    .slice(0, 8)
    .map((item) => ({
      id: item.id,
      appid: null,
      name: item.name,
      logo: itemLogo(item),
      origin: 'catalogue',
      category: item.category,
    }));
}

export async function libraryResponse(url, { catalog = [], scores, now = new Date() } = {}) {
  const retrieved = now.toISOString().slice(0, 10);
  const appid = String(url.searchParams.get('appid') || '');
  const query = String(url.searchParams.get('q') || '').trim().slice(0, 80);
  try {
    if (/^\d{1,10}$/.test(appid)) {
      const payload = await remember(`app:${appid}`, () => steamGet(`https://store.steampowered.com/api/appdetails?appids=${appid}&l=english`));
      const entry = payload?.[appid];
      if (!entry?.success || !entry.data) {
        return { status: 404, body: { ok: false, error: 'Steam has no PC page for that id.' } };
      }
      return { status: 200, body: { ok: true, title: steamTitle(appid, entry.data, scores, retrieved) } };
    }
    if (query.length < 2) {
      return { status: 200, body: { ok: true, results: [] } };
    }
    const local = catalogueHits(catalog, query);
    const payload = await remember(`q:${query.toLowerCase()}`, () => steamGet(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&l=english&cc=US`));
    const steam = (payload?.items || [])
      .filter((item) => item?.platforms?.windows && item.id)
      .slice(0, local.length ? 4 : 8)
      .map((item) => ({
        id: `steam-${item.id}`,
        appid: item.id,
        name: item.name,
        logo: item.tiny_image || '',
        origin: 'steam',
        category: 'game',
      }));
    return { status: 200, body: { ok: true, results: [...local, ...steam] } };
  } catch {
    return { status: 502, body: { ok: false, error: 'The game library did not answer.' } };
  }
}
