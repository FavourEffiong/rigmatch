# Paste this into ChatGPT

You are helping Favour, a software engineer, extend RigMatch. Work in the existing repo. Keep the current behavior working. Read the files before editing. After a change, run `npm test` and, for UI changes, `npm run dev` and check http://localhost:5173/.

## Product

RigMatch tells you if a game or other software fits the PC you are using. Locally, a Windows scanner reads real hardware and the page compares it with published minimum and recommended specs. On Vercel, the same page can only use a browser estimate, because a website cannot see CPU model, RAM, or free disk space.

Verdict labels: Runs well, Playable, Needs disk space, Below minimum, Needs a scan.

Do not turn this into a remote scanner. The PowerShell scan must stay on the user's machine, bound to 127.0.0.1, and must keep running only the fixed script in `server/scan.ps1`. Never accept shell commands from the browser.

## Stack

- Vite 6 + React 18, no router, no TypeScript.
- Local API: Express in `server/index.mjs` on port 8787, started with Vite by `server/dev.mjs`.
- Vite proxies `/api` to that server (`vite.config.js`).
- Shared logic is plain ESM in `shared/`, imported by both Node tests and the React page.
- Catalog and score tables are JSON in `data/`.
- Vercel hosts `npm run build` (`dist`) plus `api/scan.js`, which only returns "full scan is local".
- Tests: `node shared/compat.test.mjs` via `npm test`.
- Windows, PowerShell. `gh` may be missing. Do not change git config.

## File map

- `src/App.jsx` — page state, scan on load, search, filters, detail, custom requirement form.
- `src/styles.css` — dark olive UI, Fraunces + Outfit.
- `shared/hardware.mjs` — `norm`, `lookup`, `interpretLocal`, `interpretBrowser`.
- `shared/compat.mjs` — `evaluate(profile, title)` and `STATUS_LABEL`.
- `data/catalog.json` — titles. Categories: `game`, `creative`, `dev`.
- `data/scores.json` — `{ cpus: [{ match, score }], gpus: [...] }`.
- `server/scan.ps1` — CIM + GPU registry + optional nvidia-smi. Emits one JSON object.
- `server/scan.mjs` — runs the ps1 file. Normalizes single objects into arrays.
- `api/scan.js` — Vercel-only refusal. Local dev does not use this file.
- `README.md` — user-facing explanation. Update it when behavior changes.

## Profile shape after interpretLocal

```js
{
  source: 'local' | 'browser',
  scannedAt, model,
  cpu: { name, cores, threads, mhz, score, confidence }, // confidence: 'known' | 'estimated'
  gpu: { name, vramGb, score, confidence },
  gpus: [],
  ramGb, freeGb, drives: [{ id, sizeGb, freeGb }],
  os: { name, version, arch },
  notes: []
}
```

## Catalog entry shape

`minimum` and `recommended` each have `cpu`, `cpuLabel`, `gpu`, `gpuLabel`, `vram`, `ram`, `storage`, `os`. Scores are the class ladder in `data/scores.json`, not benchmark points. A label and its score must agree. Example: `gtx 1060` is score 42. `gpu: 0` means no GPU requirement. `os` is 10 or 11. Windows 11 satisfies a Windows 10 minimum.

## Scoring rules to preserve

- Longest matching model wins. A later letter or digit blocks a shorter match, so `i7-11850H` must not match `i7-11850`, and `Ryzen 5 5600H` must not match `Ryzen 5 5600`.
- Integrated GPU names that match uhd / hd graphics / iris / vega / "radeon graphics" (and do not match rx, rtx, gtx, arc) ignore AdapterRAM. That value is often a fake 1–2 GB.
- Real VRAM comes from nvidia-smi, then the registry qword `HardwareInformation.qwMemorySize`, then a plausible AdapterRAM value under 3.5 GB.
- Unknown CPU score is `cores * 6 + (mhz/1000) * 8`, clamped 8–100, and confidence is `estimated`.
- Missing VRAM, RAM, disk, or OS does not by itself mark the row below minimum. `evaluate` uses state `unknown`.
- Overall status: all cleared at recommended → `great`. Any minimum-only row and no below-minimum row → `playable`. Only storage below minimum → `space`. Any other below-minimum row → `short`.

## UI facts

- Scan runs automatically in `useEffect`. Rescan calls `GET /api/scan`.
- If the response is not `{ ok: true, raw }`, the page builds a browser profile and shows a banner.
- Browser RAM (`navigator.deviceMemory`) is capped and is not used in the verdict. GPU name comes from WebGL `UNMASKED_RENDERER_WEBGL`. Windows 11 still reports `Windows NT 10` in the user agent, so the browser path cannot claim Windows 11.
- The selected title must be one of the titles currently visible in the search filter.
- Custom requirements reuse `evaluate` with the same minimum and recommended values.

## Safe improvements to prefer

- More catalog titles and more CPU/GPU match strings, with scores kept consistent with existing neighbors.
- Clearer copy when the hosted site is showing a browser estimate.
- A way to save the local profile and re-check later.
- macOS/Linux scan only if it stays local and optional. Do not remove the Windows path.
- Import requirements from a file the user chooses. Do not scrape Steam in a way that needs secret keys in the client.

## Avoid

- Arbitrary command execution, a public scan endpoint, or sending the hardware profile to a third party by default.
- Replacing the class-score system with invented benchmark numbers.
- New frameworks, a database, or an auth system unless Favour asks.
- Breaking `npm test`.

## Check your work

```powershell
cd "C:\Users\LATITUDE 5421\GitHub\rigmatch"
npm test
npm run build
npm run dev
```

Confirm a known chip still scores from `data/scores.json`, an unknown chip is marked estimated, and a heavy game on integrated graphics can land below minimum while a light app can land on Runs well.
