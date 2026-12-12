import { useEffect, useMemo, useState } from 'react';
import catalog from '../data/catalog.json';
import scores from '../data/scores.json';
import { interpretBrowser, interpretLocal } from '../shared/hardware.mjs';
import { STATUS_LABEL, evaluate } from '../shared/compat.mjs';

const FILTERS = [
  ['all', 'All'],
  ['game', 'Games'],
  ['creative', 'Creative'],
  ['dev', 'Dev tools'],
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

function formatWhen(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function Meter({ value, minimum, recommended, state }) {
  if (state === 'unknown') return <div className="meter is-empty" />;
  const cap = Math.max(recommended, minimum, value, 1) * 1.05;
  const width = Math.min(100, (value / cap) * 100);
  const minAt = Math.min(100, (minimum / cap) * 100);
  const recAt = Math.min(100, (recommended / cap) * 100);
  return (
    <div className={`meter is-${state}`} aria-hidden="true">
      <span className="meter-fill" style={{ width: `${width}%` }} />
      {minimum > 0 && <span className="tick" style={{ left: `${minAt}%` }} />}
      {recommended > minimum && <span className="tick rec" style={{ left: `${recAt}%` }} />}
    </div>
  );
}

function ResultBody({ result }) {
  return (
    <div className="result-body">
      <p className="summary">{result.summary}</p>
      <ul className="rows">
        {result.rows.map((row) => (
          <li key={row.key} className={`row is-${row.state}`}>
            <div className="row-top">
              <strong>{row.label}</strong>
              <span className="state">{STATE_COPY[row.state]}</span>
            </div>
            <p className="yours">{row.yours}</p>
            <Meter value={row.value} minimum={row.minimum} recommended={row.recommended} state={row.state} />
            <p className="targets">
              <span>Minimum {row.minimumLabel}</span>
              <span>Recommended {row.recommendedLabel}</span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function App() {
  const [profile, setProfile] = useState(null);
  const [scanning, setScanning] = useState(true);
  const [scanError, setScanError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedId, setSelectedId] = useState('valorant');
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
        const response = await fetch('/api/scan');
        const body = await response.json();
        if (!response.ok || !body.ok) throw new Error(body.error || 'Scan failed');
        if (!cancelled) setProfile(interpretLocal(body.raw, scores));
      } catch {
        if (!cancelled) {
          setProfile(interpretBrowser(readBrowserHints(), scores));
          setScanError('Full hardware read is available when this app is running on the PC.');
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
      const response = await fetch('/api/scan');
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body.error || 'Scan failed');
      setProfile(interpretLocal(body.raw, scores));
    } catch {
      setProfile(interpretBrowser(readBrowserHints(), scores));
      setScanError('Full hardware read is available when this app is running on the PC.');
    } finally {
      setScanning(false);
    }
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((item) => {
      const categoryOk = filter === 'all' || item.category === filter;
      const textOk = !q || item.name.toLowerCase().includes(q) || item.blurb.toLowerCase().includes(q);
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

  return (
    <div className="page">
      <header className="top">
        <div>
          <p className="mark">RigMatch</p>
          <h1>Will it run on this PC?</h1>
          <p className="lede">
            RigMatch reads the processor, graphics, memory, and free storage on this computer, then compares them with published requirements.
          </p>
        </div>
        <button className="scan" type="button" onClick={rescan} disabled={scanning}>
          {scanning ? 'Reading this PC…' : 'Scan again'}
        </button>
      </header>

      <main className="layout">
        <aside className="pc">
          <div className="pc-head">
            <h2>This PC</h2>
            <span className={`pill source-${profile?.completeness === 'partial' && !scanning ? 'partial' : profile?.source || 'wait'}`}>
              {scanning ? 'Scanning' : profile?.completeness === 'partial' ? 'Partial read' : profile?.source === 'local' ? 'Local read' : 'Browser estimate'}
            </span>
          </div>
          {profile ? (
            <>
              {profile.model && (
                <p className="model">
                  {profile.model}
                  {profile.chassis === 'laptop' || profile.chassis === 'desktop'
                    ? ` · ${profile.chassis === 'laptop' ? 'Laptop' : 'Desktop'}`
                    : ''}
                </p>
              )}
              <dl>
                <div>
                  <dt>Processor</dt>
                  <dd>
                    {profile.cpu.name}
                    {profile.cpu.cores ? <small>{profile.cpu.cores} cores · {profile.cpu.threads} threads</small> : null}
                  </dd>
                </div>
                <div>
                  <dt>Graphics</dt>
                  <dd>
                    {profile.gpu.name}
                    <small>
                      {profile.gpu.vramGb
                        ? `${profile.gpu.vramGb} GB dedicated`
                        : profile.gpu.kind === 'integrated'
                          ? 'Shared memory'
                          : 'Memory not reported'}
                    </small>
                  </dd>
                </div>
                <div>
                  <dt>Memory</dt>
                  <dd>
                    {profile.ramGb ? `${profile.ramGb} GB` : 'Hidden in the browser'}
                    {profile.memoryModules?.length > 0 && (
                      <small>
                        {profile.memoryModules.map((mod) => (
                          `${mod.sizeGb} GB${mod.type ? ` ${mod.type}` : ''}${mod.speedMhz ? ` ${mod.speedMhz} MHz` : ''}`
                        )).join(' · ')}
                      </small>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Free space</dt>
                  <dd>
                    {profile.freeGb ? `${profile.freeGb} GB largest free block` : 'Hidden in the browser'}
                    {profile.drives?.length > 0 && (
                      <small>{profile.drives.map((drive) => `${drive.id} ${drive.freeGb} GB free`).join(' · ')}</small>
                    )}
                    {profile.disks?.some((disk) => disk.mediaType) && (
                      <small>{profile.disks.filter((disk) => disk.mediaType).map((disk) => `${disk.mediaType}${disk.model ? ` ${disk.model}` : ''}`).join(' · ')}</small>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>System</dt>
                  <dd>
                    {profile.os.name || 'Unknown'}
                    {profile.os.arch ? <small>{profile.os.arch}</small> : null}
                  </dd>
                </div>
              </dl>
              <p className="when">Read at {formatWhen(profile.scannedAt)}</p>
              {profile.notes.length > 0 && (
                <ul className="notes">
                  {profile.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="waiting">Looking at this computer…</p>
          )}
          {scanError && <p className="banner">{scanError}</p>}
        </aside>

        <section className="checker">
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
                  <p className="eyebrow">{selected.category}</p>
                  <h2>{selected.name}</h2>
                  <p className="blurb">{selected.blurb}</p>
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

          <p className="footnote">
            Verdicts follow the usual published minimum and recommended specs. A clear result means this PC meets those numbers. Low settings can still open some games that land below the line, and ray tracing sits above most recommended GPUs.
          </p>
        </section>
      </main>
    </div>
  );
}
