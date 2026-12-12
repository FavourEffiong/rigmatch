import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'scan.ps1');

function asList(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return [value];
  return [];
}

export function scanWindows() {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      { timeout: 25000, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr?.toString().trim() || error.message));
          return;
        }
        const text = stdout.toString().replace(/^\uFEFF/, '').trim();
        try {
          const raw = JSON.parse(text);
          raw.Gpus = asList(raw.Gpus);
          raw.RegistryGpus = asList(raw.RegistryGpus);
          raw.Nvidia = asList(raw.Nvidia);
          raw.Drives = asList(raw.Drives);
          resolve(raw);
        } catch {
          reject(new Error('Scanner returned unreadable data'));
        }
      },
    );
  });
}
