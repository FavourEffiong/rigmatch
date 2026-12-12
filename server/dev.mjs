import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const node = process.execPath;

function launch(args) {
  return spawn(node, args, {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
}

const server = launch(['server/index.mjs']);
const vite = launch(['node_modules/vite/bin/vite.js']);

let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  server.kill();
  vite.kill();
  setTimeout(() => process.exit(code), 250);
}

server.on('exit', (code) => {
  if (!shuttingDown && code) shutdown(code);
});
vite.on('exit', (code) => {
  if (!shuttingDown) shutdown(code || 0);
});

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
