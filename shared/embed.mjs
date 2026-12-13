export const EMBED_ID_LIMIT = 8;
const ID_PATTERN = /^[a-z0-9-]{1,40}$/;

function cleanList(value) {
  return String(value || '')
    .toLowerCase()
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

export function resolveEmbedIds(input, catalog, limit = EMBED_ID_LIMIT) {
  const idsField = cleanList(input?.ids);
  const idField = cleanList(input?.id);
  const requested = idsField.length ? idsField : idField;
  const accepted = [];
  const rejected = [];
  const dropped = [];
  for (const id of requested) {
    if (!ID_PATTERN.test(id)) {
      rejected.push(id);
      continue;
    }
    if (accepted.includes(id)) continue;
    if (accepted.length >= limit) {
      dropped.push(id);
      continue;
    }
    accepted.push(id);
  }
  const titles = [];
  const missing = [];
  for (const id of accepted) {
    const title = (catalog || []).find((item) => item.id === id);
    if (title) titles.push(title);
    else missing.push(id);
  }
  let mode = 'search';
  if (idsField.length) mode = 'many';
  else if (idField.length) mode = 'one';
  return { mode, titles, missing, rejected, dropped };
}

export function searchCatalog(catalog, query, limit = 6) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  return (catalog || []).filter((item) => {
    const aliases = (item.aliases || []).map((alias) => String(alias).toLowerCase());
    return item.name.toLowerCase().includes(q)
      || String(item.blurb || '').toLowerCase().includes(q)
      || item.id.includes(q)
      || aliases.some((alias) => alias.includes(q) || q.includes(alias));
  }).slice(0, limit);
}
