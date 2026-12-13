import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 8788);
const dataDir = path.join(process.env.LOCALAPPDATA || path.join(root, '.rigmatch'), 'RigMatch');

function log(line) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.appendFileSync(path.join(dataDir, 'app.log'), `${new Date().toISOString()} ${line}\n`);
  } catch {
    // The window still opens if the log folder cannot be written.
  }
}

function browserLaunch(url) {
  const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const local = process.env.LOCALAPPDATA || '';
  const candidates = [
    path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(local, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ];
  const executable = candidates.find((file) => fs.existsSync(file));
  if (!executable) return null;
  const profile = path.join(dataDir, 'window');
  fs.mkdirSync(profile, { recursive: true });
  return spawn(executable, [
    `--app=${url}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--disable-sync',
    '--disable-extensions',
  ], { stdio: 'ignore', windowsHide: false });
}

function openFallback(url) {
  spawn('cmd.exe', ['/c', 'start', '', url], { stdio: 'ignore', windowsHide: true });
}

async function pageIsThisApp() {
  try {
    const health = await fetch(`http://127.0.0.1:${port}/api/health`);
    if (!health.ok) return false;
    const page = await fetch(`http://127.0.0.1:${port}/`);
    const text = await page.text();
    return page.ok && text.includes('RigMatch');
  } catch {
    return false;
  }
}

function ensurePageBuilt() {
  const index = path.join(root, 'dist', 'index.html');
  const html = fs.existsSync(index) ? fs.readFileSync(index, 'utf8') : '';
  if (html.includes('src="/assets/') && html.includes('rigmatch-surface')) return;
  const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(vite)) {
    console.error('The RigMatch page is missing. From the project folder run: npm run build');
    process.exit(1);
  }
  const build = spawnSync(process.execPath, [vite, 'build'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, VITE_BASE: '/', VITE_SURFACE: 'app' },
  });
  if (build.status !== 0) process.exit(build.status || 1);
}

function canListen() {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, '127.0.0.1', () => {
      probe.close(() => resolve(true));
    });
  });
}

ensurePageBuilt();

if (await pageIsThisApp()) {
  const url = `http://127.0.0.1:${port}/`;
  const window = browserLaunch(url);
  if (!window) openFallback(url);
  process.exit(0);
}

if (!(await canListen())) {
  console.error(`Port ${port} is already in use on this PC.`);
  process.exit(1);
}

process.env.SERVE_STATIC = '1';
process.env.PORT = String(port);
const { app } = await import('./index.mjs');

const server = app.listen(port, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${port}/`;
  log(`listening ${url}`);
  console.log(`RigMatch app on ${url}`);
  const window = browserLaunch(url);
  if (!window) {
    openFallback(url);
    console.log('Close this window to quit RigMatch.');
    return;
  }
  const openedAt = Date.now();
  window.on('exit', (code) => {
    if (Date.now() - openedAt < 1500) {
      log(`browser handed off (${code ?? 0}); leaving the app running`);
      console.log('RigMatch is open. Close this window to quit.');
      return;
    }
    log('window closed');
    server.close();
    process.exit(0);
  });
});

server.on('error', (error) => {
  log(error.message);
  console.error(error.message);
  process.exit(1);
});

function quit() {
  server.close();
  process.exit(0);
}

process.on('SIGINT', quit);
process.on('SIGTERM', quit);
