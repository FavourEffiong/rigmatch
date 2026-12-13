import { useEffect, useMemo, useState } from 'react';
import appVersion from '../shared/app-version.json';
import catalog from '../data/catalog/index.mjs';
import scores from '../data/scores.json';
import { interpretBrowser, interpretLocal } from '../shared/hardware.mjs';
import { STATUS_LABEL, evaluate } from '../shared/compat.mjs';
import Dashboard from './Dashboard.jsx';
import { foldName, itemLogo, matchRank } from '../shared/library.mjs';
import { Home, HowPage, Missing, SiteFooter, SiteNav, WebsitesPage, WindowsPage, href, useRoute } from './site.jsx';

const PROFILE_KEY = 'rigmatch-profile';
const inApp = import.meta.env.VITE_SURFACE === 'app';
const VERSION_URL = 'https://favoureffiong.github.io/rigmatch/app-version.json';

function storeId(item) {
  return /^(steam|gog|ms)-/.test(String(item?.id || ''));
}

function hitKind(hit) {
  if (hit?.kind) return hit.kind;
  if (hit?.origin === 'steam') return 'steam';
  if (hit?.origin === 'catalogue') return 'catalogue';
  return '';
}

function localLogo(item) {
  if (!item?.id || storeId(item)) return '';
  return `${import.meta.env.BASE_URL}logos/${item.id}.png`;
}

function Mark({ item, className = 'mark-logo' }) {
  const src = (storeId(item) && item.logo) || localLogo(item) || itemLogo(item);
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <span className={`logo-fallback mark-fallback ${className}`}>{String(item?.name || 'A').slice(0, 1)}</span>;
  }
  return <img className={className} src={src} alt="" onError={() => setFailed(true)} />;
}

function libraryUrl(query) {
  const path = `${import.meta.env.BASE_URL}api/library?${query}`;
  if (import.meta.env.DEV || import.meta.env.VITE_SURFACE === 'app') return path;
  return `https://rigmatch-pearl.vercel.app/api/library?${query}`;
}

function compareVersions(left, right) {
  const a = String(left || '').split('.').map(Number);
  const b = String(right || '').split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    const gap = (a[i] || 0) - (b[i] || 0);
    if (gap) return gap;
  }
  return 0;
}

function readSavedProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null');
    if ((saved?.source === 'local' || saved?.source === 'manual') && saved.cpu && saved.gpu) return saved;
  } catch {
    return null;
  }
  return null;
}

async function readHardware() {
  const response = await fetch(`${import.meta.env.BASE_URL}api/scan`);
  const text = await response.text();
  let body = {};
  try {
    body = JSON.parse(text);
  } catch {
    body = {};
  }
  if (!response.ok || !body.ok) {
    throw new Error(body.error || 'Full hardware read runs in the RigMatch Windows app on this PC.');
  }
  return interpretLocal(body.raw, scores);
}

function keepEntered(current) {
  if (current?.source === 'local' || current?.source === 'manual') return current;
  return interpretBrowser(readBrowserHints(), scores);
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

const FILTERS = [
  ['all', 'All'],
  ['game', 'Games'],
  ['creative', 'Creative'],
  ['audio', 'Audio'],
  ['dev', 'Dev tools'],
  ['engineering', 'Engineering'],
  ['productivity', 'Productivity'],
  ['os', 'Operating systems'],
];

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

const STATE_COPY = {
  rec: 'Meets recommended',
  min: 'Meets minimum',
  below: 'Below minimum',
  unknown: 'Not reported',
};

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
  return {
    cores: navigator.hardwareConcurrency || 0,
    ramHint: navigator.deviceMemory || 0,
    gpu,
    os,
  };
}

function ResultBody({ result }) {
  if (!result.rows.length) {
    return (
      <div className="result-body">
        <p className="summary">{result.summary}</p>
      </div>
    );
  }
  return (
    <div className="result-body">
      <p className="summary">{result.summary}</p>
      {result.tally ? <p className="tally">{result.tally}</p> : null}
      {result.upgrade ? <p className="upgrade">{result.upgrade}</p> : null}
      <div className="report-wrap">
        <table className="report">
          <thead>
            <tr>
              <th>Requirement</th>
              <th>This PC</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row) => (
              <tr key={row.key} className={`is-${row.state}`}>
                <th scope="row">
                  {row.label}
                  <span>Minimum {row.minimumLabel}. Recommended {row.recommendedLabel}.</span>
                </th>
                <td>{row.yours}</td>
                <td className="state">{STATE_COPY[row.state]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const PAGE_TITLES = {
  '/': 'RigMatch — Will it run on this PC?',
  '/check': 'Check a game or app — RigMatch',
  '/pc': 'This PC — RigMatch',
  '/windows': 'Windows app — RigMatch',
  '/websites': 'For websites — RigMatch',
  '/how': 'How RigMatch decides — RigMatch',
};

export default function App() {
  const [profile, setProfile] = useState(readSavedProfile);
  const [scanning, setScanning] = useState(true);
  const [scanError, setScanError] = useState('');
  const [query, setQuery] = useState('');
  const [libraryHits, setLibraryHits] = useState([]);
  const [libraryNote, setLibraryNote] = useState('');
  const [libraryPick, setLibraryPick] = useState(null);
  const [filter, setFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(catalog[0]?.id || '');
  const [manual, setManual] = useState({
    cpu: 52,
    gpu: 20,
    vram: 0,
    ram: 16,
    free: 100,
    os: 11,
  });
  const [custom, setCustom] = useState({
    name: '',
    cpu: 52,
    gpu: 42,
    vram: 4,
    ram: 16,
    storage: 50,
    os: 10,
  });

  useEffect(() => {
    let cancelled = false;

    async function scan() {
      setScanning(true);
      setScanError('');
      try {
        if (!cancelled) setProfile(await readHardware());
      } catch (error) {
        if (!cancelled) {
          setProfile((current) => keepEntered(current));
          setScanError(error.message || 'Full hardware read runs in the RigMatch Windows app on this PC.');
        }
      } finally {
        if (!cancelled) setScanning(false);
      }
    }

    scan();
    return () => {
      cancelled = true;
    };
  }, []);

  async function rescan() {
    setScanning(true);
    setScanError('');
    try {
      setProfile(await readHardware());
    } catch (error) {
      setProfile((current) => keepEntered(current));
      setScanError(error.message || 'Full hardware read runs in the RigMatch Windows app on this PC.');
    } finally {
      setScanning(false);
    }
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((item) => {
      const categoryOk = filter === 'all' || item.category === filter;
      const aliases = (item.aliases || []).map((alias) => alias.toLowerCase());
      const textOk = !q || item.name.toLowerCase().includes(q) || item.blurb.toLowerCase().includes(q) || aliases.some((alias) => alias.includes(q) || q.includes(alias));
      return categoryOk && textOk;
    });
  }, [filter, query]);

  const selected = visible.find((item) => item.id === selectedId) || null;
  const active = libraryPick || selected;
  const activeResult = active ? evaluate(profile, active) : null;
  const rows = useMemo(() => {
    const q = query.trim();
    const extras = q.length < 2 ? [] : libraryHits.filter((hit) => {
      if (hitKind(hit) === 'catalogue') return false;
      if (visible.some((item) => foldName(item.name) === foldName(hit.name))) return false;
      if (filter === 'all') return true;
      if (filter === 'game') return hit.category === 'game' || hit.category === 'store';
      if (filter === 'os') return false;
      return hit.category === 'productivity';
    });
    return [
      ...visible.map((item) => ({ key: item.id, item, rank: q ? matchRank(item.name, q) : 5 })),
      ...extras.map((hit) => ({ key: `${hitKind(hit)}-${hit.id}`, hit, rank: matchRank(hit.name, q) })),
    ].sort((left, right) => left.rank - right.rank || Number(Boolean(right.item)) - Number(Boolean(left.item)));
  }, [filter, libraryHits, query, visible]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setLibraryHits([]);
      setLibraryNote('');
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        setLibraryNote('Searching the library…');
        const response = await fetch(libraryUrl(`q=${encodeURIComponent(q)}`), { signal: controller.signal });
        const body = await response.json();
        if (!response.ok || !body.ok) throw new Error(body.error || 'The library did not answer.');
        setLibraryHits(body.results || []);
        setLibraryNote('');
      } catch (error) {
        if (error.name === 'AbortError') return;
        setLibraryHits([]);
        setLibraryNote('The library did not answer. The list below still works.');
      }
    }, 350);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query]);

  async function openHit(hit) {
    const kind = hitKind(hit);
    if (kind === 'catalogue') {
      setLibraryPick(null);
      setSelectedId(hit.id);
      return;
    }
    const ref = hit.ref || hit.appid;
    const param = kind === 'gog' ? `gog=${encodeURIComponent(ref)}` : kind === 'microsoft' ? `ms=${encodeURIComponent(ref)}` : `appid=${encodeURIComponent(ref)}`;
    setLibraryNote('Reading the store page…');
    try {
      const response = await fetch(libraryUrl(param));
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body.error || 'That store page did not load.');
      setLibraryPick(body.title);
      setLibraryNote('');
    } catch (error) {
      setLibraryNote(error.message || 'That store page did not load.');
    }
  }

  const customTitle = {
    name: custom.name.trim() || 'Custom software',
    minimum: {
      cpu: Number(custom.cpu),
      cpuLabel: CPU_CLASSES.find((item) => item[0] === Number(custom.cpu))?.[1] || 'Chosen class',
      gpu: Number(custom.gpu),
      gpuLabel: GPU_CLASSES.find((item) => item[0] === Number(custom.gpu))?.[1] || 'Chosen class',
      vram: Number(custom.vram),
      ram: Number(custom.ram),
      storage: Number(custom.storage),
      os: Number(custom.os),
    },
    recommended: {
      cpu: Number(custom.cpu),
      cpuLabel: 'Same as minimum',
      gpu: Number(custom.gpu),
      gpuLabel: 'Same as minimum',
      vram: Number(custom.vram),
      ram: Number(custom.ram),
      storage: Number(custom.storage),
      os: Number(custom.os),
    },
  };
  const customResult = evaluate(profile, customTitle);

  const [update, setUpdate] = useState(null);

  useEffect(() => {
    if (profile?.source === 'local' || profile?.source === 'manual') {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    }
  }, [profile]);

  useEffect(() => {
    if (!inApp) return undefined;
    let stopped = false;
    fetch(VERSION_URL)
      .then((response) => (response.ok ? response.json() : null))
      .then((remote) => {
        if (stopped || !remote?.version || !remote.url) return;
        if (compareVersions(remote.version, appVersion.version) > 0) setUpdate(remote);
      })
      .catch(() => {});
    return () => {
      stopped = true;
    };
  }, []);

  const { path, visit } = useRoute();
  const page = inApp ? (path === '/pc' ? '/pc' : '/check') : path;
  useEffect(() => {
    document.title = PAGE_TITLES[page] || 'RigMatch';
  }, [page]);
  const sourceLine = profile?.source === 'local'
    ? 'These verdicts use the scan from this PC.'
    : profile?.source === 'manual'
      ? 'These verdicts use the specs you typed.'
      : 'These verdicts use a browser estimate. The exact processor, memory, and disk are on This PC after a Windows scan.';

  return (
    <>
    <SiteNav path={page} visit={visit} inApp={inApp} downloadUrl={appVersion.url} />
    <div className="page">
      {update ? (
        <p className="banner">
          RigMatch {update.version} is ready. <a href={update.url}>Download the installer</a> and run it. That replaces this copy. RigMatch does not update itself in the background.
        </p>
      ) : null}
      {page === '/' && <Home visit={visit} downloadUrl={appVersion.url} profile={profile} />}
      {page === '/windows' && <WindowsPage downloadUrl={appVersion.url} />}
      {page === '/websites' && <WebsitesPage />}
      {page === '/how' && <HowPage visit={visit} />}
      {!inApp && !['/', '/check', '/pc', '/windows', '/websites', '/how'].includes(page) && <Missing visit={visit} />}

      {page === '/pc' && (
      <>
      <header className="hero">
        <p className="mark">This PC</p>
        <h1>What RigMatch can see</h1>
        <p className="lede">{sourceLine}</p>
        <div className="actions hero-actions">
          <button className="scan" type="button" onClick={rescan} disabled={scanning}>
            {scanning ? 'Reading this PC…' : 'Scan again'}
          </button>
        </div>
      </header>
      <Dashboard profile={profile} scanning={scanning} scanError={scanError} />

      <form
        className="manual"
        onSubmit={(event) => {
          event.preventDefault();
          setProfile(manualProfile(manual));
          setScanError('');
        }}
      >
        <div className="detail-head">
          <div>
            <p className="eyebrow">Entered by you</p>
            <h2>Type a PC</h2>
            <p className="blurb">Use this on the website, or for a computer that is not the one running the scan. These numbers are not read from hardware.</p>
          </div>
        </div>
        <div className="fields">
          <label>
            Processor class
            <select value={manual.cpu} onChange={(event) => setManual({ ...manual, cpu: Number(event.target.value) })}>
              {CPU_CLASSES.map(([score, label]) => (
                <option key={score} value={score}>{label}</option>
              ))}
            </select>
          </label>
          <label>
            Graphics class
            <select value={manual.gpu} onChange={(event) => setManual({ ...manual, gpu: Number(event.target.value) })}>
              {GPU_CLASSES.filter((item) => item[0] > 0).map(([score, label]) => (
                <option key={label} value={score}>{label}</option>
              ))}
            </select>
          </label>
          <label>
            Dedicated VRAM (GB)
            <input type="number" min="0" value={manual.vram} onChange={(event) => setManual({ ...manual, vram: Number(event.target.value) })} />
          </label>
          <label>
            RAM (GB)
            <input type="number" min="1" value={manual.ram} onChange={(event) => setManual({ ...manual, ram: Number(event.target.value) })} />
          </label>
          <label>
            Free storage (GB)
            <input type="number" min="1" value={manual.free} onChange={(event) => setManual({ ...manual, free: Number(event.target.value) })} />
          </label>
          <label>
            Windows
            <select value={manual.os} onChange={(event) => setManual({ ...manual, os: Number(event.target.value) })}>
              <option value={10}>Windows 10</option>
              <option value={11}>Windows 11</option>
            </select>
          </label>
        </div>
        <button className="scan" type="submit">Use these specs</button>
      </form>
      </>
      )}

      {page === '/check' && (
      <main className="checker">
          <header className="hero">
            <p className="mark">Check</p>
            <h1>Will it run?</h1>
            <p className="lede">{sourceLine} <a href={href('/pc')} onClick={visit}>Open This PC</a></p>
          </header>
          <div className="tools">
            <label className="search">
              <span>Software or game</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cyberpunk, Premiere, Valorant…"
              />
            </label>
            <div className="filters" role="tablist" aria-label="Catalog">
              {FILTERS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={filter === id ? 'on' : ''}
                  onClick={() => setFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className="blurb">Games, apps, and Windows sit in one list. A search of two or more letters also checks public Windows stores and keeps each logo.</p>
          {libraryNote ? <p className="blurb">{libraryNote}</p> : null}

          {active && activeResult && (
            <article className={`detail is-${activeResult.status}`}>
              <div className="detail-head">
                <div>
                  <p className="eyebrow">{FILTERS.find((item) => item[0] === active.category)?.[1] || active.category}</p>
                  <h2>{active.name}</h2>
                  <Mark item={active} className={/^(steam|gog)-/.test(String(active.id)) ? 'logo-hero' : 'mark-logo detail-mark'} />
                  <p className="blurb">{active.blurb}</p>
                  {active.status === 'checked' && active.source?.url ? (
                    <p className="cite">
                      <a href={active.source.url} rel="noreferrer">{storeId(active) ? 'Store page' : 'Publisher page'}</a>
                      {active.version ? ` · ${active.version}` : ''}
                      {active.source.retrieved ? ` · read ${active.source.retrieved}` : ''}
                    </p>
                  ) : (
                    <p className="cite">Not checked against a publisher page.</p>
                  )}
                  {active.note ? <p className="cite">{active.note}</p> : null}
                </div>
                <span className="status">{STATUS_LABEL[activeResult.status]}</span>
              </div>
              <ResultBody result={activeResult} />
            </article>
          )}

          <ul className="catalog">
            {rows.map((row) => {
              if (row.item) {
                const item = row.item;
                const result = evaluate(profile, item);
                return (
                  <li key={row.key}>
                    <button
                      type="button"
                      className={!libraryPick && item.id === selected?.id ? 'card on' : 'card'}
                      onClick={() => { setLibraryPick(null); setSelectedId(item.id); }}
                    >
                      <Mark item={item} />
                      <span>
                        <strong>{item.name}</strong>
                        <small>{item.blurb}</small>
                        {item.status !== 'checked' && <small>Not cited</small>}
                      </span>
                      <em className={`status is-${result.status}`}>{STATUS_LABEL[result.status]}</em>
                    </button>
                  </li>
                );
              }
              const hit = row.hit;
              const label = hit.category === 'game' ? 'Game' : hit.category === 'productivity' ? 'App' : 'Game or app';
              return (
                <li key={row.key}>
                  <button
                    type="button"
                    className={libraryPick?.id === hit.id ? 'card on' : 'card'}
                    onClick={() => openHit(hit)}
                  >
                    <Mark item={hit} />
                    <span>
                      <strong>{hit.name}</strong>
                      <small>{label}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {rows.length === 0 && <p className="empty">Nothing in the library matches that search.</p>}

          <form
            className="custom"
            onSubmit={(event) => {
              event.preventDefault();
              setSelectedId('');
            }}
          >
            <div className="detail-head">
              <div>
                <p className="eyebrow">Outside the list</p>
                <h2>Check your own requirements</h2>
              </div>
              <span className={`status is-${customResult.status}`}>{STATUS_LABEL[customResult.status]}</span>
            </div>
            <div className="fields">
              <label>
                Name
                <input
                  value={custom.name}
                  onChange={(event) => setCustom({ ...custom, name: event.target.value })}
                  placeholder="A game or app"
                />
              </label>
              <label>
                Processor class
                <select value={custom.cpu} onChange={(event) => setCustom({ ...custom, cpu: Number(event.target.value) })}>
                  {CPU_CLASSES.map(([score, label]) => (
                    <option key={score} value={score}>{label}</option>
                  ))}
                </select>
              </label>
              <label>
                Graphics class
                <select value={custom.gpu} onChange={(event) => setCustom({ ...custom, gpu: Number(event.target.value) })}>
                  {GPU_CLASSES.map(([score, label]) => (
                    <option key={label} value={score}>{label}</option>
                  ))}
                </select>
              </label>
              <label>
                GPU memory (GB)
                <input type="number" min="0" value={custom.vram} onChange={(event) => setCustom({ ...custom, vram: Number(event.target.value) })} />
              </label>
              <label>
                RAM (GB)
                <input type="number" min="1" value={custom.ram} onChange={(event) => setCustom({ ...custom, ram: Number(event.target.value) })} />
              </label>
              <label>
                Install size (GB)
                <input type="number" min="1" value={custom.storage} onChange={(event) => setCustom({ ...custom, storage: Number(event.target.value) })} />
              </label>
              <label>
                Windows
                <select value={custom.os} onChange={(event) => setCustom({ ...custom, os: Number(event.target.value) })}>
                  <option value={10}>Windows 10</option>
                  <option value={11}>Windows 11</option>
                </select>
              </label>
            </div>
            <ResultBody result={customResult} />
          </form>

          <p className="footnote">
            Verdicts follow the minimum and recommended tiers stored for each title. A title marked "Not cited" has not been checked against a publisher page. Low settings can still open some games that land below the line, and ray tracing sits above most recommended GPUs.
          </p>
      </main>
      )}
    </div>
    {!inApp && <SiteFooter visit={visit} />}
    </>
  );
}
