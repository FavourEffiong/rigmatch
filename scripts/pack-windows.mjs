import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'release', 'RigMatch');
const version = process.version.replace(/^v/, '');

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(source, target);
    else fs.copyFileSync(source, target);
  }
}

function run(command, args, cwd, env = {}, shell = false) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell,
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) process.exit(result.status || 1);
}

const appInfo = JSON.parse(fs.readFileSync(path.join(root, 'shared', 'app-version.json'), 'utf8'));
console.log(`Building the page for ${appInfo.version}...`);
run(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], root, { VITE_BASE: '/', VITE_SURFACE: 'app' });

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
copyDir(path.join(root, 'server'), path.join(out, 'server'));
copyDir(path.join(root, 'dist'), path.join(out, 'dist'));

fs.writeFileSync(path.join(out, 'package.json'), JSON.stringify({
  name: 'rigmatch',
  private: true,
  type: 'module',
  dependencies: { express: '^4.21.2' },
}, null, 2));

console.log('Installing the local server...');
run('npm.cmd', ['install', '--omit=dev', '--no-fund', '--no-audit'], out, {}, true);

const nodeDir = path.join(out, 'node');
fs.mkdirSync(nodeDir, { recursive: true });
const nodeCache = path.join(root, 'release', 'cache', `node-v${version}.exe`);
if (fs.existsSync(nodeCache)) {
  fs.copyFileSync(nodeCache, path.join(nodeDir, 'node.exe'));
} else {
  const zipPath = path.join(root, 'release', `node-v${version}-win-x64.zip`);
  const zipUrl = `https://nodejs.org/dist/v${version}/node-v${version}-win-x64.zip`;
  console.log(`Downloading Node ${version}...`);
  const response = await fetch(zipUrl);
  if (!response.ok) {
    console.error(`Could not download Node (${response.status}). The folder still runs with Node installed on the PC.`);
  } else {
    fs.writeFileSync(zipPath, Buffer.from(await response.arrayBuffer()));
    const extract = path.join(root, 'release', 'node-extract');
    fs.rmSync(extract, { recursive: true, force: true });
    fs.mkdirSync(extract, { recursive: true });
    run('tar', ['-xf', zipPath, '-C', extract], root);
    const unpacked = fs.readdirSync(extract).find((name) => name.startsWith('node-'));
    fs.mkdirSync(path.dirname(nodeCache), { recursive: true });
    fs.copyFileSync(path.join(extract, unpacked, 'node.exe'), nodeCache);
    fs.copyFileSync(nodeCache, path.join(nodeDir, 'node.exe'));
    fs.rmSync(extract, { recursive: true, force: true });
    fs.rmSync(zipPath, { force: true });
  }
}

const bundledNode = fs.existsSync(path.join(nodeDir, 'node.exe'));
const nodeLine = bundledNode
  ? 'nodeExe = folder & "\\node\\node.exe"'
  : 'nodeExe = "node"';

fs.writeFileSync(path.join(out, 'RigMatch.vbs'), [
  'Set fso = CreateObject("Scripting.FileSystemObject")',
  'Set sh = CreateObject("Wscript.Shell")',
  'folder = fso.GetParentFolderName(WScript.ScriptFullName)',
  'sh.CurrentDirectory = folder',
  nodeLine,
  'script = folder & "\\server\\desktop.mjs"',
  'sh.Run """" & nodeExe & """ """ & script & """", 0, False',
  '',
].join('\r\n'));

fs.writeFileSync(path.join(out, 'README.txt'), [
  'RigMatch for Windows',
  '',
  'Open RigMatch from the Start menu.',
  'Uninstall it from Settings, Apps.',
  'The window reads this PC on this computer. The hardware stays here.',
  'Close the RigMatch window to quit.',
  '',
].join('\r\n'));

const zipOut = path.join(root, 'release', 'RigMatch-windows.zip');
fs.rmSync(zipOut, { force: true });
run('tar', ['-a', '-c', '-f', zipOut, '-C', path.join(root, 'release'), 'RigMatch'], root);

const csc = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
const setupExe = path.join(root, 'release', 'RigMatch-Setup.exe');
if (!fs.existsSync(csc)) {
  console.error(`Packed ${zipOut}`);
  console.error('The Windows compiler was not found, so RigMatch-Setup.exe was not built.');
  process.exit(1);
}
const setupSource = fs.readFileSync(path.join(root, 'scripts', 'RigMatchSetup.cs'), 'utf8')
  .replaceAll('@@VERSION@@', appInfo.version);
const setupCs = path.join(root, 'release', 'RigMatchSetup.cs');
fs.writeFileSync(setupCs, setupSource);
const responseFile = path.join(root, 'release', 'setup.rsp');
fs.writeFileSync(responseFile, [
  '/nologo',
  '/optimize',
  '/target:winexe',
  '/r:System.Windows.Forms.dll',
  '/r:System.IO.Compression.FileSystem.dll',
  `/resource:"${zipOut}",RigMatchPayload`,
  `/out:"${setupExe}"`,
  `"${setupCs}"`,
  '',
].join('\r\n'));
console.log('Building the installer...');
run(csc, [`@${responseFile}`], root);
fs.rmSync(setupCs, { force: true });
fs.rmSync(responseFile, { force: true });
console.log(`Installer ${setupExe}`);
