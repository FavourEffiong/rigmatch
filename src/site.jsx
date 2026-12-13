import { useEffect, useState } from 'react';

export function href(path) {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${base}${path === '/' ? '/' : path}`;
}

function readPath() {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  let path = window.location.pathname;
  if (base && path.startsWith(base)) path = path.slice(base.length);
  if (!path.startsWith('/')) path = `/${path}`;
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  return path || '/';
}

export function useRoute() {
  const [path, setPath] = useState(readPath);
  useEffect(() => {
    const sync = () => setPath(readPath());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  function visit(event) {
    const anchor = event.currentTarget;
    if (!(anchor instanceof HTMLAnchorElement)) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    if (anchor.target && anchor.target !== '_self') return;
    const url = new URL(anchor.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    event.preventDefault();
    const next = `${url.pathname}${url.search}${url.hash}`;
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.pushState({}, '', next);
    }
    setPath(readPath());
    window.scrollTo(0, 0);
  }
  return { path, visit };
}

export function SiteNav({ path, visit, inApp, downloadUrl }) {
  const [open, setOpen] = useState(false);
  const links = inApp
    ? [['/check', 'Check'], ['/pc', 'This PC']]
    : [
      ['/check', 'Check'],
      ['/pc', 'This PC'],
      ['/windows', 'Windows app'],
      ['/websites', 'For websites'],
      ['/how', 'How it works'],
    ];
  function go(event) {
    setOpen(false);
    visit(event);
  }
  return (
    <header className={open ? 'nav open' : 'nav'}>
      <a className="nav-brand" href={href(inApp ? '/check' : '/')} onClick={go}>RigMatch</a>
      <nav className="nav-links" aria-label="Pages">
        {links.map(([to, label]) => (
          <a key={to} className={path === to ? 'on' : ''} href={href(to)} onClick={go}>{label}</a>
        ))}
      </nav>
      <button className="nav-toggle" type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {open ? 'Close' : 'Menu'}
      </button>
      {!inApp && <a className="scan nav-cta" href={downloadUrl}>Download</a>}
    </header>
  );
}

export function SiteFooter({ visit }) {
  const links = [
    ['/check', 'Check'],
    ['/pc', 'This PC'],
    ['/windows', 'Windows app'],
    ['/websites', 'For websites'],
    ['/how', 'How it works'],
  ];
  return (
    <footer className="site-foot">
      <nav aria-label="Footer">
        {links.map(([to, label]) => (
          <a key={to} href={href(to)} onClick={visit}>{label}</a>
        ))}
      </nav>
      <p>A full hardware read stays on this PC in the Windows app. The website does not send a hardware profile away.</p>
    </footer>
  );
}

export function Home({ visit, downloadUrl, profile }) {
  const seen = profile?.source === 'local'
    ? `This browser already has a scan from ${profile.cpu?.name || 'this PC'}.`
    : profile?.source === 'manual'
      ? 'This browser is using specs you typed.'
      : 'This page can see a graphics name and a core count. A full read is the Windows app.';
  return (
    <>
      <header className="hero">
        <p className="mark">PC compatibility</p>
        <h1>Will it run on this PC?</h1>
        <p className="lede">
          Pick a game or an app and RigMatch compares it with this computer. The website makes a browser estimate. The Windows app reads the processor, memory, graphics, and free disk on the PC.
        </p>
        <p className="lede">{seen}</p>
        <div className="actions hero-actions">
          <a className="scan" href={href('/check')} onClick={visit}>Check a game or app</a>
          <a className="ghost" href={downloadUrl}>Download for Windows</a>
        </div>
      </header>
      <section className="paths" aria-label="Where to go">
        <a className="path" href={href('/check')} onClick={visit}>
          <p className="mark">1</p>
          <h2>Check</h2>
          <p>Search the hand-checked list, or a Windows game on Steam. Steam results include the store logo and the requirement text from that page.</p>
        </a>
        <a className="path" href={href('/pc')} onClick={visit}>
          <p className="mark">2</p>
          <h2>This PC</h2>
          <p>See the browser estimate, type a different PC, or open the Windows app when you want the real hardware read.</p>
        </a>
        <a className="path" href={href('/websites')} onClick={visit}>
          <p className="mark">3</p>
          <h2>For websites</h2>
          <p>Put the same card on a blog. WordPress can add it to posts after one upload.</p>
        </a>
      </section>
    </>
  );
}

export function WindowsPage({ downloadUrl }) {
  return (
    <article className="sheet">
      <p className="mark">Windows</p>
      <h1>The app that reads this PC</h1>
      <p className="lede">
        The installer reads the processor, graphics, memory, disks, Windows version, computer name, model, and BIOS. That read stays on this PC. It does not collect a serial number or the Windows username.
      </p>
      <p className="actions hero-actions">
        <a className="scan" href={downloadUrl}>Download for Windows</a>
      </p>
      <ol className="install-steps">
        <li>Run the installer. It installs for this Windows user and adds a Start menu shortcut.</li>
        <li>Open RigMatch and use Check. Scan again on This PC when the hardware changes.</li>
        <li>Uninstall it from Settings, Apps. The name there is RigMatch.</li>
        <li>When a newer version is published, the installed app shows a download. You run that installer yourself. It does not replace itself in the background.</li>
      </ol>
      <p className="lede">A Mac app is not part of this yet. On the website, Check still works from the browser estimate or from specs you type on This PC.</p>
    </article>
  );
}

export function HowPage({ visit }) {
  return (
    <article className="sheet">
      <p className="mark">How a verdict is made</p>
      <h1>What RigMatch can and cannot see</h1>
      <div className="paths">
        <div className="path">
          <h2>On the website</h2>
          <p>The browser can name the graphics chip and count processor cores. It cannot read the exact processor model, installed memory, or free disk. Those rows stay “Not reported” until you type them or use the Windows app.</p>
        </div>
        <div className="path">
          <h2>In the Windows app</h2>
          <p>The scan runs on this computer and the profile stays in this browser profile. It is not posted to RigMatch or to a page that embeds the card.</p>
        </div>
        <div className="path">
          <h2>The words on a card</h2>
          <p>Runs well, Playable, Needs disk space, Below minimum, and Needs a scan come from the stored minimum and recommended lines. “Not cited” means that title has not been checked against a publisher page.</p>
        </div>
      </div>
      <p className="lede">
        The class numbers are a hand-built ladder for comparing chips. They are not frames per second, and they are not a temperature. Low settings can still open some games that land below the line.
      </p>
      <p className="actions hero-actions">
        <a className="scan" href={href('/check')} onClick={visit}>Check a title</a>
        <a className="ghost" href={href('/pc')} onClick={visit}>See this PC</a>
      </p>
    </article>
  );
}

function embedSnippet(look) {
  const attrs = ['src="https://favoureffiong.github.io/rigmatch/embed.js"'];
  if (look.mode === 'one') attrs.push('data-id="cyberpunk"');
  if (look.mode === 'few') attrs.push('data-ids="cyberpunk,valorant"');
  if (look.mode === 'auto') attrs.push('data-auto="article"');
  if (look.mode === 'auto' && look.place === 'start') attrs.push('data-place="start"');
  attrs.push(`data-theme="${look.theme}"`);
  attrs.push(`data-tone="${look.tone}"`);
  attrs.push(`data-detail="${look.detail}"`);
  return `<script ${attrs.join(' ')}></script>`;
}

export function WebsitesPage() {
  const [look, setLook] = useState({ theme: 'dark', tone: 'lime', detail: 'full', place: 'end', mode: 'auto' });
  return (
    <article className="sheet">
      <p className="mark">For reviews and blogs</p>
      <h1>Put RigMatch on your website</h1>
      <p className="lede">
        Download the WordPress plugin and upload it once. Cards turn on for posts by themselves. The same settings change how a card looks, whether WordPress adds it or you paste it into one post.
      </p>
      <p className="actions embed-actions">
        <a className="scan" href={`${import.meta.env.BASE_URL}rigmatch-wordpress.zip`}>Download the WordPress plugin</a>
      </p>
      <ol className="install-steps">
        <li>In WordPress open Plugins, Add New, Upload Plugin, and choose that zip.</li>
        <li>Activate it. Every post gets a card. A title that names a catalogue game shows that game. Other posts show search.</li>
        <li>Open Settings, RigMatch to change the colour, the compact or full card, and whether automatic cards sit at the start or the end. Cards you place with the block or the shortcode use that same look.</li>
      </ol>
      <div className="look">
        <label>
          Where it goes
          <select value={look.mode} onChange={(event) => setLook({ ...look, mode: event.target.value })}>
            <option value="auto">Every post, from one footer script</option>
            <option value="one">One title in a post</option>
            <option value="few">A few titles in a post</option>
            <option value="search">Search in a post</option>
          </select>
        </label>
        {look.mode === 'auto' && (
          <label>
            Position
            <select value={look.place} onChange={(event) => setLook({ ...look, place: event.target.value })}>
              <option value="end">End of the article</option>
              <option value="start">Start of the article</option>
            </select>
          </label>
        )}
        <label>
          Card
          <select value={look.detail} onChange={(event) => setLook({ ...look, detail: event.target.value })}>
            <option value="full">Full, with the requirement lines</option>
            <option value="compact">Compact, status and summary</option>
          </select>
        </label>
        <label>
          Background
          <select value={look.theme} onChange={(event) => setLook({ ...look, theme: event.target.value })}>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
        </label>
        <label>
          Accent
          <select value={look.tone} onChange={(event) => setLook({ ...look, tone: event.target.value })}>
            <option value="lime">Lime</option>
            <option value="blue">Blue</option>
            <option value="amber">Amber</option>
            <option value="rose">Rose</option>
          </select>
        </label>
      </div>
      <iframe
        className="preview-frame"
        title="RigMatch card preview"
        style={{ height: look.detail === 'compact' ? 280 : 460 }}
        src={`${import.meta.env.BASE_URL}embed.html?id=cyberpunk&theme=${look.theme}&tone=${look.tone}&detail=${look.detail}`}
      />
      <label className="snippet">
        Script for this look
        <textarea readOnly rows={3} value={embedSnippet(look)} />
      </label>
      <p className="lede">
        Paste that script into a post, or once in the site footer when every post is selected. Catalogue ids include valorant, premiere, obs, vscode, kicad, and libreoffice. At most 8 ids. The card says when a title has not been checked against a publisher page.
      </p>
    </article>
  );
}

export function Missing({ visit }) {
  return (
    <article className="sheet">
      <h1>That page is not on RigMatch</h1>
      <p className="lede">The checker, this PC, the Windows app, and the website card are in the menu.</p>
      <p className="actions hero-actions">
        <a className="scan" href={href('/')} onClick={visit}>Back to the start</a>
      </p>
    </article>
  );
}
