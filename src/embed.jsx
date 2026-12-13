import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import catalog from '../data/catalog/index.mjs';
import scores from '../data/scores.json';
import appVersion from '../shared/app-version.json';
import { interpretBrowser } from '../shared/hardware.mjs';
import { STATUS_LABEL, evaluate } from '../shared/compat.mjs';
import { matchCatalogTitle, resolveEmbedIds, searchCatalog } from '../shared/embed.mjs';
import './embed.css';

const lookQuery = new URLSearchParams(window.location.search);
const lookTheme = lookQuery.get('theme') === 'light' ? 'light' : 'dark';
const lookTone = ['lime', 'blue', 'amber', 'rose'].includes(lookQuery.get('tone')) ? lookQuery.get('tone') : 'lime';
const lookDetail = lookQuery.get('detail') === 'compact' ? 'compact' : 'full';
document.documentElement.dataset.theme = lookTheme;
document.documentElement.dataset.tone = lookTone;
document.documentElement.dataset.detail = lookDetail;

const PROFILE_KEY = 'rigmatch-embed-profile';
const CATEGORY = {
  game: 'Game',
  creative: 'Creative',
  audio: 'Audio',
  dev: 'Dev tools',
  engineering: 'Engineering',
  productivity: 'Productivity',
};
const STATE_COPY = {
  rec: 'Meets recommended',
  min: 'Meets minimum',
  below: 'Below minimum',
  unknown: 'Not reported',
};
const CPU_CLASSES = [
  [30, 'Older dual-core'],
  [46, 'Core i7-6700'],
  [52, 'Core i5-8400'],
  [64, 'Core i5-11400H'],
  [74, 'Core i5-12400'],
  [88, 'Core i7-12700'],
];
const GPU_CLASSES = [
  [0, 'No graphics requirement'],
  [10, 'Intel UHD'],
  [20, 'Iris Xe'],
  [32, 'GTX 1050 Ti'],
  [42, 'GTX 1060'],
  [58, 'RTX 2060'],
  [68, 'RTX 3060'],
  [80, 'RTX 2080'],
];

function readBrowserHints() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
  let gpu = '';
  if (gl) {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) gpu = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '';
  }
  let os = 'Unknown system';
  const ua = navigator.userAgent;
  if (/Windows NT 10/.test(ua)) os = 'Windows 10';
  else if (/Mac OS X/.test(ua)) os = 'macOS';
  else if (/Linux/.test(ua)) os = 'Linux';
  return { cores: navigator.hardwareConcurrency || 0, ramHint: navigator.deviceMemory || 0, gpu, os };
}

function manualProfile(entry) {
  const cpuScore = Number(entry.cpu);
  const gpuScore = Number(entry.gpu);
  const cpuLabel = CPU_CLASSES.find((item) => item[0] === cpuScore)?.[1] || 'Chosen class';
  const gpuLabel = GPU_CLASSES.find((item) => item[0] === gpuScore)?.[1] || 'Chosen class';
  const vramGb = Number(entry.vram) || 0;
  const kind = gpuScore <= 0 ? 'unknown' : gpuScore <= 20 ? 'integrated' : 'discrete';
  return {
    source: 'manual',
    scannedAt: new Date().toISOString(),
    model: 'Entered by you',
    pc: { name: '', manufacturer: '', product: '', family: '', bios: '' },
    chassis: 'unknown',
    completeness: 'full',
    cpu: { name: cpuLabel, cores: 0, threads: 0, mhz: 0, score: cpuScore, confidence: 'known' },
    gpus: [],
    gpu: {
      name: gpuLabel,
      vramGb,
      memoryKind: vramGb > 0 ? 'dedicated' : 'unreported',
      score: gpuScore,
      confidence: gpuScore > 0 ? 'known' : 'missing',
      kind,
    },
    ramGb: Number(entry.ram) || 0,
    memoryModules: [],
    os: { name: `Windows ${entry.os}`, version: '', arch: '' },
    drives: [],
    disks: [],
    freeGb: Number(entry.free) || 0,
    notes: ['These specs were typed in. They are not a scan of this computer.'],
  };
}

function parentTarget() {
  try {
    const value = new URL(new URLSearchParams(window.location.search).get('parent') || '');
    if (value.protocol !== 'https:' && value.protocol !== 'http:') return '';
    return value.origin;
  } catch {
    return '';
  }
}

function TitleCard({ title, profile }) {
  const result = evaluate(profile, title);
  const cited = title.status === 'checked' && title.source?.url;
  return (
    <article className="card">
      <div className="head">
        <div>
          <p className="kicker">{CATEGORY[title.category] || title.category}</p>
          <h2>{title.name}</h2>
        </div>
        <span className={`status is-${result.status}`}>{STATUS_LABEL[result.status]}</span>
      </div>
      <p className="blurb">{title.blurb}</p>
      <p className="summary">{result.summary}</p>
      {result.tally ? <p className="tally">{result.tally}</p> : null}
      {result.rows.length > 0 && (
        <ul className="rows">
          {result.rows.map((row) => (
            <li key={row.key}>
              <span>{row.label}: {STATE_COPY[row.state]}</span>
              {' '}
              <span className="yours">{row.yours}</span>
            </li>
          ))}
        </ul>
      )}
      {cited ? (
        <p className="cite">
          <a href={title.source.url} target="_blank" rel="noreferrer">Publisher page</a>
          {title.source.retrieved ? ` · read ${title.source.retrieved}` : ''}
        </p>
      ) : (
        <p className="cite">Not cited. This title has not been checked against a publisher page.</p>
      )}
    </article>
  );
}

function EmbedApp() {
  const query = useMemo(() => new URLSearchParams(window.location.search), []);
  const resolved = useMemo(() => {
    const pickedIds = resolveEmbedIds({ id: query.get('id'), ids: query.get('ids') }, catalog);
    if (pickedIds.mode !== 'search') return pickedIds;
    const matched = matchCatalogTitle(catalog, query.get('text') || '');
    if (!matched) return pickedIds;
    return { mode: 'one', titles: [matched], missing: [], rejected: [], dropped: [] };
  }, [query]);
  const [picked, setPicked] = useState(null);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [manual, setManual] = useState({ cpu: 52, gpu: 20, vram: 0, ram: 16, free: 100, os: 11 });
  const [profile, setProfile] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null');
      if (saved?.source === 'manual' && saved.cpu && saved.gpu) return saved;
    } catch {
      // A broken saved profile falls back to the browser estimate.
    }
    return interpretBrowser(readBrowserHints(), scores);
  });
  const matches = searchCatalog(catalog, search);
  const showing = resolved.mode === 'search' ? (picked ? [picked] : []) : resolved.titles;
  const target = parentTarget();

  useEffect(() => {
    if (!target || window.parent === window) return undefined;
    const send = () => {
      const height = Math.ceil(document.documentElement.scrollHeight);
      window.parent.postMessage({ type: 'rigmatch-embed-height', height }, target);
    };
    send();
    const observer = new ResizeObserver(send);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [target, showing, showForm, search, profile, resolved.missing, resolved.dropped]);

  return (
    <main className="embed">
      <p className="brand">RigMatch</p>
      {resolved.mode === 'search' && !picked && (
        <section className="search">
          <label>
            <span>Find a game or app</span>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cyberpunk, Valorant, Blender…" />
          </label>
          <ul className="search-list">
            {matches.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => setPicked(item)}>{item.name}</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {resolved.mode === 'search' && picked && (
        <button className="back" type="button" onClick={() => setPicked(null)}>Choose another title</button>
      )}
      {resolved.missing.length > 0 && (
        <p className="note">Not in the catalogue: {resolved.missing.join(', ')}.</p>
      )}
      {resolved.rejected.length > 0 && (
        <p className="note">Ignored titles that are not catalogue ids.</p>
      )}
      {resolved.dropped.length > 0 && (
        <p className="note">Only the first 8 titles are shown.</p>
      )}
      {showing.map((title) => (
        <TitleCard key={title.id} title={title} profile={profile} />
      ))}
      <p className="note">
        This is a browser estimate, or specs you type. It does not read the processor model, memory, or disk.
        {' '}
        <a href={appVersion.url}>The Windows app</a>
        {' '}
        does that read on the PC.
      </p>
      <button type="button" onClick={() => setShowForm((open) => !open)}>
        {showForm ? 'Hide specs' : 'Type a PC'}
      </button>
      {showForm && (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            const next = manualProfile(manual);
            setProfile(next);
            localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
          }}
        >
          <div className="fields">
            <label>
              <span>Processor class</span>
              <select value={manual.cpu} onChange={(event) => setManual({ ...manual, cpu: Number(event.target.value) })}>
                {CPU_CLASSES.map(([score, label]) => <option key={score} value={score}>{label}</option>)}
              </select>
            </label>
            <label>
              <span>Graphics class</span>
              <select value={manual.gpu} onChange={(event) => setManual({ ...manual, gpu: Number(event.target.value) })}>
                {GPU_CLASSES.filter((item) => item[0] > 0).map(([score, label]) => <option key={score} value={score}>{label}</option>)}
              </select>
            </label>
            <label>
              <span>Dedicated VRAM (GB)</span>
              <input type="number" min="0" value={manual.vram} onChange={(event) => setManual({ ...manual, vram: Number(event.target.value) })} />
            </label>
            <label>
              <span>RAM (GB)</span>
              <input type="number" min="1" value={manual.ram} onChange={(event) => setManual({ ...manual, ram: Number(event.target.value) })} />
            </label>
            <label>
              <span>Free storage (GB)</span>
              <input type="number" min="0" value={manual.free} onChange={(event) => setManual({ ...manual, free: Number(event.target.value) })} />
            </label>
            <label>
              <span>Windows</span>
              <select value={manual.os} onChange={(event) => setManual({ ...manual, os: Number(event.target.value) })}>
                <option value={10}>Windows 10</option>
                <option value={11}>Windows 11</option>
              </select>
            </label>
          </div>
          <button type="submit">Use these specs</button>
        </form>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<EmbedApp />);
