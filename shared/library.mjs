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
    name: data?.name || `Store title ${appid}`,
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
    note: minimum.notes || recommended.notes || (minimumHtml ? '' : 'The store page did not publish PC requirements for this item.'),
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
  if (!response.ok) throw new Error('The store did not answer.');
  return response.json();
}

export function foldName(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function matchRank(name, query) {
  const title = foldName(name);
  const q = foldName(query);
  if (!q || !title) return 5;
  if (title === q) return 0;
  if (title.startsWith(`${q} `) || title.startsWith(q)) return 1;
  const index = title.split(' ').findIndex((word) => word.startsWith(q));
  if (index === 0) return 1;
  if (index > 0) return 2;
  if (title.includes(q)) return 3;
  return 4;
}

const SOURCE_ORDER = { catalogue: 0, steam: 1, gog: 2, microsoft: 3 };

export function mergeLibraryHits(query, groups) {
  const seen = new Map();
  for (const hit of groups.flat()) {
    const key = foldName(hit.name);
    if (!key) continue;
    const previous = seen.get(key);
    if (!previous || SOURCE_ORDER[hit.kind] < SOURCE_ORDER[previous.kind]) seen.set(key, hit);
  }
  return [...seen.values()]
    .filter((hit) => matchRank(hit.name, query) <= 3)
    .sort((left, right) => {
      const gap = matchRank(left.name, query) - matchRank(right.name, query);
      if (gap) return gap;
      const place = foldName(left.name).indexOf(foldName(query)) - foldName(right.name).indexOf(foldName(query));
      if (place) return place;
      const length = left.name.length - right.name.length;
      if (length) return length;
      return left.name.localeCompare(right.name);
    })
    .slice(0, 24);
}

function catalogueHits(catalog, query) {
  const q = query.toLowerCase();
  return (catalog || [])
    .filter((item) => {
      const aliases = (item.aliases || []).join(' ');
      const haystack = `${item.name} ${item.blurb || ''} ${aliases}`.toLowerCase();
      return haystack.includes(q);
    })
    .slice(0, 24)
    .map((item) => ({
      id: item.id,
      appid: null,
      name: item.name,
      logo: itemLogo(item),
      origin: 'catalogue',
      kind: 'catalogue',
      category: item.category,
    }));
}

function rowText(rows, id, slot) {
  return rows.find((row) => row.id === id)?.[slot] || '';
}

function tierFromFields(fields, id, label, scores) {
  const cpu = scoreChip(fields.processor, scores.cpus, lookupCpu);
  const gpu = scoreChip(fields.graphics, scores.gpus, lookup);
  const notes = [];
  if (cpu.missed.length) notes.push(`No class score for ${cpu.missed.join(' or ')}.`);
  if (gpu.missed.length) notes.push(`No class score for ${gpu.missed.join(' or ')}.`);
  return {
    id,
    label,
    cpu: cpu.score,
    cpuLabel: cpu.label || fields.processor || 'Not published',
    cpuUnscored: cpu.unscored,
    gpu: gpu.score,
    gpuLabel: gpu.label || fields.graphics || 'Not published',
    gpuUnscored: gpu.unscored,
    vram: gigabytes(fields.graphics) ?? gigabytes(fields.other),
    ram: gigabytes(fields.memory),
    storage: gigabytes(String(fields.storage || '').replace(/(\d+(?:\.\d+)?)\s+ssd\s+gb/i, '$1 GB')),
    os: windowsVersion(fields.os),
    notes: notes.join(' '),
  };
}

export function gogTitle(product, requirements, scores, retrieved) {
  const rows = requirements?.windows || [];
  const fieldsFor = (slot) => ({
    os: rowText(rows, 'system', slot),
    processor: rowText(rows, 'processor', slot),
    graphics: rowText(rows, 'graphics', slot),
    memory: rowText(rows, 'memory', slot),
    storage: rowText(rows, 'storage', slot),
    other: rowText(rows, 'other', slot),
  });
  const minimum = tierFromFields(fieldsFor('minimum'), 'minimum', 'Minimum', scores);
  const recommendedFields = fieldsFor('recommended');
  const recommended = tierFromFields(
    recommendedFields.processor || recommendedFields.graphics || recommendedFields.memory ? recommendedFields : fieldsFor('minimum'),
    'recommended',
    'Recommended',
    scores,
  );
  const published = rows.some((row) => row.minimum || row.recommended);
  return {
    id: `gog-${product.id}`,
    name: product.title,
    version: '',
    edition: '',
    category: 'game',
    blurb: htmlText(product.description?.lead || product.description || '').slice(0, 220),
    status: published ? 'checked' : 'unchecked',
    source: {
      url: product.storeLink || `https://www.gog.com/en/game/${product.slug || product.id}`,
      retrieved,
    },
    aliases: [],
    note: minimum.notes || recommended.notes || (published ? '' : 'The store page did not publish PC requirements for this item.'),
    logo: product.coverHorizontal || product.logo || '',
    tiers: [minimum, recommended],
  };
}

function specification(items, names) {
  const wanted = new Set(names);
  const hit = (items || []).find((item) => wanted.has(String(item.Name || '').toLowerCase()));
  return hit?.Description || '';
}

export function microsoftTitle(payload, scores, retrieved) {
  const items = payload?.SystemRequirements?.Minimum?.Items || payload?.SystemRequirements?.Recommended?.Items || [];
  const fields = {
    os: specification(items, ['os', 'operating system']),
    processor: specification(items, ['processor', 'cpu']),
    graphics: specification(items, ['graphics', 'gpu', 'video card', 'graphics card']),
    memory: specification(items, ['memory', 'ram']),
    storage: specification(items, ['storage', 'hard disk space', 'disk space', 'hard drive']),
    other: '',
  };
  const minimum = tierFromFields(fields, 'minimum', 'Minimum', scores);
  const recommendedItems = payload?.SystemRequirements?.Recommended?.Items || [];
  const recommendedFields = recommendedItems.length ? {
    os: specification(recommendedItems, ['os', 'operating system']) || fields.os,
    processor: specification(recommendedItems, ['processor', 'cpu']),
    graphics: specification(recommendedItems, ['graphics', 'gpu', 'video card', 'graphics card']),
    memory: specification(recommendedItems, ['memory', 'ram']),
    storage: specification(recommendedItems, ['storage', 'hard disk space', 'disk space', 'hard drive']),
    other: '',
  } : fields;
  const recommended = tierFromFields(
    recommendedFields.processor || recommendedFields.graphics || recommendedFields.memory ? recommendedFields : fields,
    'recommended',
    'Recommended',
    scores,
  );
  const published = Boolean(fields.os || fields.processor || fields.graphics || fields.memory || fields.storage);
  const logo = (payload?.Images || []).find((image) => image.ImageType === 'logo')?.Url || '';
  const game = /game/i.test(`${payload?.ProductType || ''} ${payload?.ProductFamilyName || ''}`);
  return {
    id: `ms-${payload?.ProductId || ''}`,
    name: payload?.Title || 'Windows app',
    version: '',
    edition: '',
    category: game ? 'game' : 'productivity',
    blurb: htmlText(payload?.Description || '').slice(0, 220),
    status: published ? 'checked' : 'unchecked',
    source: {
      url: `https://apps.microsoft.com/detail/${payload?.ProductId || ''}`,
      retrieved,
    },
    aliases: [],
    note: minimum.notes || recommended.notes || (published ? '' : 'The store page did not publish PC requirements for this item.'),
    logo,
    tiers: [minimum, recommended],
  };
}

function extractAssignment(html, marker) {
  const start = String(html || '').indexOf(marker);
  if (start < 0) return null;
  const text = html.slice(start + marker.length).trim();
  if (!text.startsWith('{')) return null;
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(0, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

async function textGet(url) {
  const response = await fetch(url, {
    headers: {
      Accept: 'text/html,application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error('The store did not answer.');
  return response.text();
}

function pageMeta(html, property) {
  const source = String(html || '');
  const match = source.match(new RegExp(`<meta[^>]+property="${property}"[^>]+content="([^"]*)"`, 'i'))
    || source.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+property="${property}"`, 'i'));
  return match ? htmlText(match[1]) : '';
}

export function gogPageTitle(html, slug, scores, retrieved) {
  const requirements = extractAssignment(html, 'cardProductSystemRequirements =');
  return gogTitle({
    id: slug,
    title: pageMeta(html, 'og:title') || slug,
    slug,
    storeLink: `https://www.gog.com/en/game/${slug}`,
    coverHorizontal: pageMeta(html, 'og:image'),
    description: pageMeta(html, 'og:description'),
  }, requirements, scores, retrieved);
}

async function steamSearch(query) {
  const payload = await steamGet(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&l=english&cc=US`);
  return (payload?.items || [])
    .filter((item) => item?.platforms?.windows && item.id && item.name)
    .slice(0, 12)
    .map((item) => ({
      id: `steam-${item.id}`,
      ref: String(item.id),
      appid: item.id,
      name: item.name,
      logo: item.tiny_image || '',
      origin: 'steam',
      kind: 'steam',
      category: 'store',
    }));
}

async function gogSearch(query) {
  const payload = await steamGet(`https://catalog.gog.com/v1/catalog?limit=12&query=${encodeURIComponent(query)}&productType=in:game,pack&system=in:windows`);
  return (payload?.products || [])
    .filter((item) => (item.operatingSystems || []).includes('windows') && item.slug && item.title)
    .slice(0, 12)
    .map((item) => ({
      id: `gog-${item.id}`,
      ref: item.slug,
      name: item.title,
      logo: item.coverHorizontal || item.logo || '',
      origin: 'gog',
      kind: 'gog',
      category: 'game',
    }));
}

async function microsoftSearch(query) {
  const payload = await steamGet(`https://apps.microsoft.com/api/products/search?gl=US&hl=en-us&query=${encodeURIComponent(query)}&mediaType=all`);
  return (payload?.productsList || [])
    .filter((item) => item?.productId && item.title)
    .slice(0, 12)
    .map((item) => ({
      id: `ms-${item.productId}`,
      ref: item.productId,
      name: item.title,
      logo: item.iconUrl || '',
      origin: 'microsoft',
      kind: 'microsoft',
      category: /game/i.test(`${item.productFamilyName || ''} ${item.typeTag || ''}`) ? 'game' : 'productivity',
    }));
}

async function quietly(load) {
  try {
    return await load();
  } catch {
    return [];
  }
}

export async function libraryResponse(url, { catalog = [], scores, now = new Date() } = {}) {
  const retrieved = now.toISOString().slice(0, 10);
  const appid = String(url.searchParams.get('appid') || '');
  const gog = String(url.searchParams.get('gog') || '');
  const ms = String(url.searchParams.get('ms') || '');
  const query = String(url.searchParams.get('q') || '').trim().slice(0, 80);
  try {
    if (/^\d{1,10}$/.test(appid)) {
      const payload = await remember(`app:${appid}`, () => steamGet(`https://store.steampowered.com/api/appdetails?appids=${appid}&l=english`));
      const entry = payload?.[appid];
      if (!entry?.success || !entry.data) {
        return { status: 404, body: { ok: false, error: 'That store page is not available.' } };
      }
      return { status: 200, body: { ok: true, title: steamTitle(appid, entry.data, scores, retrieved) } };
    }
    if (/^[a-z0-9_-]{2,80}$/i.test(gog)) {
      const html = await remember(`gog:${gog}`, () => textGet(`https://www.gog.com/en/game/${gog}`));
      const title = gogPageTitle(html, gog, scores, retrieved);
      if (!title.name) return { status: 404, body: { ok: false, error: 'That store page is not available.' } };
      return { status: 200, body: { ok: true, title } };
    }
    if (/^[a-z0-9]{8,24}$/i.test(ms)) {
      const payload = await remember(`ms:${ms}`, () => steamGet(`https://storeedgefd.dsx.mp.microsoft.com/v9.0/products/${ms}?market=US&locale=en-us&deviceFamily=Windows.Desktop`));
      const product = payload?.Payload;
      if (!product?.Title) return { status: 404, body: { ok: false, error: 'That store page is not available.' } };
      return { status: 200, body: { ok: true, title: microsoftTitle(product, scores, retrieved) } };
    }
    if (query.length < 2) {
      return { status: 200, body: { ok: true, results: [] } };
    }
    const key = query.toLowerCase();
    const [steam, gogHits, microsoft] = await Promise.all([
      quietly(() => remember(`steam:${key}`, () => steamSearch(query))),
      quietly(() => remember(`gog:${key}`, () => gogSearch(query))),
      quietly(() => remember(`ms:${key}`, () => microsoftSearch(query))),
    ]);
    return {
      status: 200,
      body: { ok: true, results: mergeLibraryHits(query, [catalogueHits(catalog, query), steam, gogHits, microsoft]) },
    };
  } catch {
    return { status: 502, body: { ok: false, error: 'The library did not answer.' } };
  }
}
