import { useEffect, useMemo, useState } from 'react';
import appVersion from '../shared/app-version.json';
import catalog from '../data/catalog/index.mjs';
import scores from '../data/scores.json';
import { interpretBrowser, interpretLocal } from '../shared/hardware.mjs';
import { STATUS_LABEL, evaluate } from '../shared/compat.mjs';
import Dashboard from './Dashboard.jsx';

const PROFILE_KEY = 'rigmatch-profile';
const inApp = import.meta.env.VITE_SURFACE === 'app';
const VERSION_URL = 'https://favoureffiong.github.io/rigmatch/app-version.json';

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

export default function App() {
  const [profile, setProfile] = useState(readSavedProfile);
  const [scanning, setScanning] = useState(true);
  const [scanError, setScanError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedId, setSelectedId] = useState('valorant');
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

  const selected = visible.find((item) => item.id === selectedId) || visible[0] || null;
  const selectedResult = selected ? evaluate(profile, selected) : null;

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

  return (
    <div className="page">
      <header className="top">
        <div>
          <p className="mark">RigMatch</p>
          <h1>Will it run on this PC?</h1>
          <p className="lede">
            RigMatch compares this PC with published requirements. On the website it can see a graphics name and a core count from the browser. It cannot read the exact processor, installed memory, or free disk. The Windows app reads those on the PC and does not send the hardware away. A Mac app is not part of this yet.
          </p>
        </div>
        <div className="actions">
          {inApp ? null : (
            <a className="scan" href={appVersion.url}>Download for Windows</a>
          )}
          <button className="scan" type="button" onClick={rescan} disabled={scanning}>
            {scanning ? 'Reading this PC…' : 'Scan again'}
          </button>
        </div>
      </header>

      {update ? (
        <p className="banner">
          RigMatch {update.version} is ready. <a href={update.url}>Download the installer</a> and run it. That replaces this copy. RigMatch does not update itself in the background.
        </p>
      ) : null}
      {!inApp ? (
        <p className="footnote">The Windows download installs for this user. Uninstall it from Settings, Apps. When a newer version is published, the installed app shows a download link. You run that installer yourself.</p>
      ) : null}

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

      <main className="checker">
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

          {selected && selectedResult && (
            <article className={`detail is-${selectedResult.status}`}>
              <div className="detail-head">
                <div>
                  <p className="eyebrow">{FILTERS.find((item) => item[0] === selected.category)?.[1] || selected.category}</p>
                  <h2>{selected.name}</h2>
                  <p className="blurb">{selected.blurb}</p>
                  {selected.status === 'checked' && selected.source?.url ? (
                    <p className="cite">
                      <a href={selected.source.url} rel="noreferrer">Publisher page</a>
                      {selected.version ? ` · ${selected.version}` : ''}
                      {selected.source.retrieved ? ` · read ${selected.source.retrieved}` : ''}
                    </p>
                  ) : (
                    <p className="cite">Not checked against a publisher page.</p>
                  )}
                  {selected.note ? <p className="cite">{selected.note}</p> : null}
                </div>
                <span className="status">{STATUS_LABEL[selectedResult.status]}</span>
              </div>
              <ResultBody result={selectedResult} />
            </article>
          )}

          <ul className="catalog">
            {visible.map((item) => {
              const result = evaluate(profile, item);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={item.id === selected?.id ? 'card on' : 'card'}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <span>
                      <strong>{item.name}</strong>
                      <small>{item.blurb}</small>
                      {item.status !== 'checked' && <small>Not cited</small>}
                    </span>
                    <em className={`status is-${result.status}`}>{STATUS_LABEL[result.status]}</em>
                  </button>
                </li>
              );
            })}
            {visible.length === 0 && <li className="empty">Nothing in the list matches that search.</li>}
          </ul>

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

          {!inApp && (
            <section className="embed-help" aria-label="Put RigMatch on your website">
              <p className="eyebrow">For reviews and blogs</p>
              <h2>Put RigMatch on your website</h2>
              <p className="blurb">
                Paste one line into a post. The card uses the same catalogue and verdicts as this site. It stays in the visitor’s browser and does not send their hardware to your site. A full read is still the Windows app.
              </p>
              <label className="snippet">
                One title
                <textarea readOnly rows={2} value={'<script src="https://favoureffiong.github.io/rigmatch/embed.js" data-id="cyberpunk"></script>'} />
              </label>
              <label className="snippet">
                A few titles
                <textarea readOnly rows={2} value={'<script src="https://favoureffiong.github.io/rigmatch/embed.js" data-ids="cyberpunk,valorant"></script>'} />
              </label>
              <label className="snippet">
                Search
                <textarea readOnly rows={2} value={'<script src="https://favoureffiong.github.io/rigmatch/embed.js"></script>'} />
              </label>
              <p className="blurb">
                data-id is a catalogue id such as valorant, premiere, obs, vscode, kicad, or libreoffice. At most 8 ids. For every post, put this once in the site footer: the same script with data-auto="article". It uses the page title when that title names a catalogue entry. WordPress does the same from Settings, RigMatch, without editing each post. The card says when a title has not been checked against a publisher page.
              </p>
            </section>
          )}

          <p className="footnote">
            Verdicts follow the minimum and recommended tiers stored for each title. A title marked "Not cited" has not been checked against a publisher page. Low settings can still open some games that land below the line, and ray tracing sits above most recommended GPUs.
          </p>
      </main>
    </div>
  );
}
