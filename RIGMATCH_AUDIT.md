# RigMatch engineering audit

Date: 12 December 2026. Scope: the repository at `C:\Users\LATITUDE 5421\GitHub\rigmatch` on `main`, as it exists after the first public commit. This pass did not change application source, install packages, or redesign the UI.

Commands actually run during this audit:

- `npm test` — passed (`compat tests passed`).
- `npm run build` — passed. Vite 6.4.6 wrote `dist/index.html`, a 5.16 kB CSS file, and a 171.96 kB JS file (54.68 kB gzipped).
- `server/scan.ps1` through `scanWindows()` on this PC.
- A throwaway Node script, outside the repo, that called `lookup`, `interpretLocal`, `interpretBrowser`, and `evaluate` with fixtures. The results cited below come from that run.

Publisher requirement pages were not re-checked in this audit. The catalogue has no source URLs, so those numbers cannot be treated as verified.

## Executive summary

RigMatch already has the right skeleton for the product: a Windows scan that stays on `127.0.0.1`, a shared scoring module, a small JSON catalogue, a React page, and a Vercel function that refuses to scan visitors. The existing tests and production build pass. That foundation should stay.

It does not yet reliably understand a PC. The live scanner on this Latitude 5421 returns a useful CPU name, RAM byte count, one Intel UHD adapter, and one fixed drive. Interpretation then loses or invents information in cases the current tests do not cover:

- A missing GPU is treated as unknown, and unknown rows do not fail a verdict. A fixture with a strong CPU, 32 GB RAM, plenty of disk, Windows 11, and `gpu.score` of 0 was marked **Runs well** for Cyberpunk 2077.
- On a hybrid-GPU fixture, an unrecognized RTX 4050 Laptop (estimated score 16) lost to Intel Iris Xe (known score 20). The page would judge the game against the integrated GPU.
- `RTX 3070 Laptop GPU` matches the desktop `rtx 3070` entry. `GTX 1070 Ti` matches `gtx 1070`. `i7-12700K` and `i5-12400F` match nothing and fall through to the estimator.
- Registry VRAM is trusted before the integrated-GPU exception. An Iris Xe fixture with a 2 GB registry value was reported as 2 GB dedicated.
- RAM snapping fixes the common "16 GB module reads as 15.7 GB" case and also turns a true 15 GB value into 16 GB.

The public site can search 20 titles and explain a browser estimate, but visitors cannot enter their own CPU, GPU, RAM, or disk. The "custom" form describes software requirements, not the user's computer. Live temperatures, utilization, and FPS from the reference dashboards are not available from this scanner and must not be invented.

First implementation milestone, after this report is reviewed: make detection trustworthy. Do that inside the current files. Do not add a database, auth, or a new frontend framework for that work.

## Current architecture

```
Browser (Vite + React 18, src/App.jsx)
    |  GET /api/scan
    |  dev: Vite proxy -> 127.0.0.1:8787
    |  Vercel: api/scan.js returns HTTP 501
    v
Express (server/index.mjs)  -- listens on 127.0.0.1 only
    v
server/scan.mjs  -- powershell.exe -File server/scan.ps1
    v
Fixed CIM / registry / nvidia-smi script
    v
interpretLocal() or interpretBrowser() in shared/hardware.mjs
    v
evaluate() in shared/compat.mjs
    v
data/catalog.json + data/scores.json
```

| Piece | What it actually is |
| --- | --- |
| UI | One React page. No router, no TypeScript, no component split. |
| Dev | `server/dev.mjs` starts Express and `vite` together. |
| Local API | `GET /api/health`, `GET /api/scan`. No other routes. |
| Hosted API | `api/scan.js` returns `{ ok: false }` with status 501. |
| Vercel | `vercel.json` sets Vite, `npm run build`, output `dist`. The Express server is not deployed. |
| Catalogue | 20 titles in one JSON file, imported into the client bundle. |
| Scores | 131 `match` strings in `data/scores.json` (CPU list, then GPU list). |
| Tests | One Node file, `shared/compat.test.mjs`. No test runner, no browser test, no scanner test. |

Data flow for a local scan:

1. PowerShell emits one JSON object: `Cpu`, `RamBytes`, `Model`, `Os`, `Gpus`, `RegistryGpus`, `Nvidia`, `Drives`.
2. `scan.mjs` parses it and forces single objects into arrays. PowerShell `ConvertTo-Json` otherwise turns a one-item list into an object.
3. `interpretLocal` picks a class score, snaps RAM and VRAM, and chooses the highest-scoring GPU as primary.
4. `evaluate` builds one row per requirement and a status: `great`, `playable`, `space`, `short`, or `unknown`.

Browser detection never calls PowerShell. `readBrowserHints()` in `src/App.jsx` uses `navigator.hardwareConcurrency`, the WebGL unmasked renderer, `navigator.deviceMemory` (stored only as a hint), and the user agent.

## What works

- The scanner binds to `127.0.0.1` only (`server/index.mjs`).
- The script path is fixed. The browser cannot send a command string. `ExecutionPolicy Bypass` applies only to `server/scan.ps1`.
- Vercel cannot run the PowerShell scan. `api/scan.js` is an explicit refusal, and the page falls back to a browser profile.
- On this PC, the live scan returned the fields the product needs as a starting point:
  - CPU: `11th Gen Intel(R) Core(TM) i7-11850H @ 2.50GHz`, 8 cores, 16 threads, WMI clock 2496 MHz.
  - RAM: 15.7 GB as reported by CIM (a full 16 GB module typically shows up this way).
  - Model: Dell Inc. Latitude 5421.
  - OS: Microsoft Windows 11 Pro, version 10.0.26300, 64-bit.
  - GPU: Intel UHD Graphics. Registry VRAM 0. `nvidia-smi` not present.
  - Drive: `C:`, about 476 GB, about 102 GB free.
- Known-name matching works for the cases in the test file: `i5-12400` scores 74, `RTX 3060 Ti` scores 76 and does not collapse to `RTX 3060`, `i7-11850H` scores 76, `Iris Xe` scores 20, and `Ryzen 5 5600H` does not take the desktop `Ryzen 5 5600` score of 78.
- A storage-only miss returns `space` ("Needs disk space"). Confirmed with a GTA V fixture that cleared CPU, GPU, VRAM, RAM, and Windows, with 10 GB free.
- Windows 11 satisfies a Windows 10 minimum. Windows 10 against DaVinci Resolve (minimum 10, recommended 11) stays on "meets minimum" rather than failing.
- Missing VRAM, RAM, disk, or OS does not by itself create a "below minimum" row. That rule is implemented in `judge()`.
- Integrated graphics skip the fake `AdapterRAM` value when registry VRAM is under 256 MB. This PC's UHD registry value is 0, so that path behaves.
- The page labels `local` versus `browser`, shows a timestamp, can rescan, and explains each row against a minimum label and a recommended label.
- The class-score ladder is isolated in JSON. The UI does not invent 3DMark numbers.

## Hardware detection

### CPU

`scan.ps1` reads the first `Win32_Processor`: name, core count, logical processors, and `MaxClockSpeed`. It does not read cache, family, or a second socket.

`MaxClockSpeed` on this machine is 2496. That is the base clock in the CPU name (`@ 2.50GHz`), not the boost clock. Chips that hit `data/scores.json` are fine. Chips that miss the table are estimated as `cores * 6 + (GHz * 8)`, clamped from 8 to 100, using that base clock. A new high-core laptop with a low base clock will be scored too low. An old high-clock dual-core that is missing from the table will be scored too high. The estimate is labeled `estimated`. The failure mode is a wrong number, not a silent claim that the model was recognized.

Suffix handling is inconsistent, and both sides were reproduced:

| Detected name | Result |
| --- | --- |
| `Intel Core i7-12700K` | No table match (`null`). Estimator runs. |
| `Intel Core i5-12400F` | No table match. |
| `NVIDIA GeForce GTX 1070 Ti` | Matches `gtx 1070`, because `ti` is a separate word and the longer key is absent. |
| `NVIDIA GeForce RTX 3070 Laptop GPU` | Matches desktop `rtx 3070` (score 82). |

`includesModel` only checks the character after the match. A trailing letter (`K`, `F`, `H`, `U`) blocks the shorter key. A following word (`Ti`, `Super`, `Laptop`, `XT`) does not. Longer keys win only when they exist. Laptop GPUs are often much slower than the desktop part with the same number, so this can mark a laptop as able to run software it cannot.

The same Intel name "UHD Graphics" is used across generations. The table gives every unnumbered UHD a score of 14, while UHD 620 is 9 and UHD 630 is 12. The CPU generation is not used to split them.

### GPU

The script collects three views:

- `Win32_VideoController`, skipping "Microsoft Basic Display".
- Registry `HardwareInformation.qwMemorySize` under the display class key.
- `nvidia-smi` name and memory, when the executable is on `PATH`.

`AdapterRAM` is a 32-bit field and is wrong above 4 GB. The code ignores adapter values at or above 3.5 GB, which avoids treating a 4 GB overflow as a small card. A real 4 GB, 6 GB, or 8 GB card with no `nvidia-smi` and no registry qword is then reported as 0 GB. The verdict leaves VRAM "not reported" instead of failing. That is the safe direction, and it still hides a real number.

Order in `vramGbFor` is nvidia-smi, then registry, then the integrated-GPU exception, then AdapterRAM. The integrated exception never runs once registry bytes exceed 256 MB. The Iris Xe fixture with a 2 GB registry qword was reported as **2 GB dedicated**. Shared apertures must not satisfy a 2 GB or 4 GB dedicated-VRAM requirement.

Primary GPU selection sorts by class score. On the hybrid fixture:

- Intel Iris Xe, known score 20.
- NVIDIA GeForce RTX 4050 Laptop GPU, not in the table, no VRAM, estimated score 16.

Iris Xe became the primary GPU. Any game check would ignore the discrete card. A discrete GPU should win because it is discrete, not because its score happens to be higher. `nvidia-smi` would have saved an NVIDIA card that has VRAM. AMD discrete GPUs and NVIDIA cards missing from `PATH` do not get that rescue.

`namesMatch` for VRAM pairing is a two-way substring check. "Intel UHD Graphics" is contained in "Intel UHD Graphics 620". On a machine that exposes both strings, the wrong memory figure can attach to the wrong adapter.

Multiple controllers are kept on `profile.gpus` and then ignored by `evaluate`, which reads only `profile.gpu`.

### RAM and storage

RAM is `Win32_ComputerSystem.TotalPhysicalMemory` only. There is no speed, DDR generation, channel count, slot map, or module part number. The reference hardware panels show those fields. WMI can supply several of them (`Win32_PhysicalMemory`) and the script does not ask.

`snapRam` maps a value within 8 percent of a standard size onto that size. 15.7 GB to 16 GB is the right call for this laptop. The same rule maps a fixture of exactly 15 GiB to 16 GB and would map 7.5 GB to 8 GB. A requirement of 16 GB or 8 GB can pass on a machine that does not have it.

Storage is `Win32_LogicalDisk` where `DriveType=3`. The profile keeps every drive and then uses the **largest free block** as the number compared with install size. The UI says that. It still means a full `C:` passes when `D:` has room, and an HDD passes an SSD-only requirement. There is no disk model, bus, or SSD/HDD flag (`Win32_DiskDrive` / `MSFT_PhysicalDisk` are unused). Capacity without a drive letter is invisible.

### Windows

Caption, version, and architecture are read. `windowsMajor` parses "Windows 11" from the caption, which is correct: Windows 10 and 11 both use version `10.0`. Build number is stored and never compared, so a title that needs a specific build cannot be checked.

Chassis type is not read. A later upgrade suggestion cannot know whether this is a soldered laptop.

### Browser detection

| Signal | What the page does with it |
| --- | --- |
| `hardwareConcurrency` | Logical cores. The estimator assumes half of them are physical cores and a 2.2 GHz clock. Always `estimated`. |
| WebGL unmasked renderer | Can match `scores.json`. An ANGLE string for an RTX 3070 scored 82 as a known GPU in the fixture. |
| `deviceMemory` | Noted, then discarded. Chrome caps it. It does not affect the verdict. |
| User agent | `Windows NT 10.0` is labeled Windows 10. Windows 11 uses that token too, so the browser path cannot claim Windows 11. |

VRAM is always 0 in the browser profile, so VRAM rows stay unknown and do not fail. The RTX 3070 browser fixture was **Playable** on Cyberpunk rather than blocked on the 6 GB minimum, because the name matched and memory was invisible. Firefox and hardened Chrome often hide the renderer and return a generic string. That path estimates a weak GPU.

A browser profile can still reach **Runs well** when RAM, disk, and OS are unknown, because unknown rows are ignored. The FL Studio fixture did that: GPU requirement is 0, CPU estimate cleared the recommended score, and RAM, disk, and a vague OS did not fail.

The page copy does say this is an estimate. The verdict badge does not. "Runs well" and "Playable" read as answers.

### What this PC demonstrates

This machine is a single-GPU laptop with a known CPU in the table. It does not exercise hybrid graphics, NVIDIA VRAM, AMD, or an unknown CPU. A green result on this laptop is not evidence that those paths work. The fixture runs are the evidence for those paths.

## Compatibility scoring

`evaluate` compares class scores and gigabytes. It does not compare benchmark charts. Keep that.

Row states:

- `rec` — value at or above recommended.
- `min` — value at or above minimum and under recommended.
- `below` — value under minimum.
- `unknown` — missing, or GPU score 0.

Overall status:

- No below-minimum rows and no minimum-only rows: `great`.
- No below-minimum rows, some minimum-only rows: `playable`.
- The only below-minimum row is storage: `space`.
- Any other below-minimum row: `short`.
- Nothing known: `unknown`.

The summary sentence names the weak rows. It does not list unknown rows, so a Cyberpunk result can omit "graphics memory was not detected."

Confirmed scoring bugs:

1. **Unknown GPU does not fail a GPU requirement.** Cyberpunk fixture with GPU score 0 returned `great`, and the GPU and VRAM rows were `unknown`. A failed scan must not look like a pass.
2. **Score is the only GPU identity `evaluate` sees.** Hybrid mis-selection and laptop-GPU mis-match become a confident verdict.
3. **Minimum and recommended are one number in the custom form**, so that form can never land on Playable. `judge` returns `rec` or `below` when the two thresholds are equal.
4. **Class scores are hand-set and not sourced.** They are good enough to order a GTX 1060 under an RTX 3060. They are not good enough to explain an upgrade in percent FPS. The performance-overview mock (87 percent, "boost FPS by 35 percent") would be fabricated if wired to these scores.
5. **One requirement tier pair.** Publishers also ship "ultra" or "high" notes. The schema cannot store them or a citation.

The current tests lock the happy path: Valorant playable, Cyberpunk short, and VS Code great on an Iris Xe laptop fixture; GTA V great when that fixture is given a fake RTX 3060 and a high CPU score. They do not lock any bug in the list above. `assert.notEqual` on the Ryzen 5600H only checks that the score is not 78.

## Catalogue

20 titles: 12 games, 6 creative apps, 2 developer tools. Categories in the UI are hardcoded to All, Games, Creative, and Dev tools. There is no engineering, CAD, productivity, or audio filter. FL Studio is stuffed into Creative.

Each title has an id, name, category, blurb, and minimum/recommended objects (`cpu`, `cpuLabel`, `gpu`, `gpuLabel`, `vram`, `ram`, `storage`, `os`). There is no publisher URL, retrieval date, software version, platform list, or SSD flag. Nothing in the repo shows where a number came from. Several blurbs describe the score choice in prose ("usual published specs") rather than pointing at a page.

That cannot grow to "old and new releases" by appending guessed objects. A scalable catalogue can stay JSON. It needs a record shape that a human can review:

- Software name, version, edition.
- Category.
- Tiers the publisher actually printed, each with CPU, GPU, RAM, VRAM, storage, OS, and notes.
- Source URL and the date it was read.
- A status: draft or checked.

Do not invent the missing requirements while changing the shape. Titles that cannot be cited should be marked unchecked, not deleted in the same breath as a refactor.

Importing the whole file into `App.jsx` is fine at 20 titles. It will not be fine at thousands: the 172 kB bundle already contains the catalogue and the score table. Split data later. A database is not required for that.

Search is a case-insensitive substring on name and blurb. There is no alias ("COD", "CS2" works only because the name contains it), no ranking, and no empty-state beyond one sentence.

## Security

What is already right:

- Listen address is `127.0.0.1`, not `0.0.0.0`.
- The PowerShell file is not chosen by request input.
- API errors returned to the browser are a fixed sentence. stderr is logged on the server only.
- The hosted function does not spawn a shell.
- Hardware is not posted anywhere. The profile lives in React state until refresh.

Gaps:

- **No Host check.** A DNS-rebinding site can resolve to `127.0.0.1` and read `/api/scan` while `npm run dev` is running, because the response has no allowlist and no token. Ordinary cross-origin JavaScript cannot read the response today, since there is no `Access-Control-Allow-Origin`. That is not a substitute for a Host allowlist. This is the one security issue worth fixing in the hardware phase.
- **No shared secret** between the page and the local API. Acceptable after the Host check for a single-user localhost tool. A random token in `sessionStorage` is the next step if the app is ever opened from another local port.
- **Vite `server.host` is unset.** Do not set it to `true` or `0.0.0.0`. That would expose the proxy, and the proxy forwards `/api` to the scanner.
- **`SERVE_STATIC=1` uses `app.get('*')`.** This audit did not start the server in that mode. Express 4.21's wildcard behavior should be checked before anyone relies on `npm start` as the production server. Vercel does not use this route.
- Dependencies are Express, React, React DOM, and Vite. `esbuild` is a Vite dependency and is allowed to run its install script. No telemetry SDK.

## Performance

Nothing here is slow at today's size. `Get-CimInstance` on this PC returned in about three seconds. `evaluate` runs once per visible title per render. Twenty titles are nothing.

The limits are structural:

- One scan request blocks until PowerShell exits. There is no timeout feedback inside the script, only the 25 second `execFile` cap.
- The whole catalogue and score table ship in the JS bundle.
- Re-scoring does not need a server. Keep it in `shared/` so the hosted site and the local app stay on one engine.

## Vercel

The project is ready to import as a static Vite site plus one function. Framework, build, and output are set. No environment variables are required.

The hosted site will not match the local app:

- `/api/scan` is the 501 refusal.
- Visitors get the browser estimate, with the limits above.
- There is no manual PC form, so a visitor who blocks WebGL cannot describe their machine.
- Catalogue updates require a rebuild. That is acceptable.
- `package.json` `"private": true` only blocks accidental npm publish. It does not affect Vercel.

The repo is public at `https://github.com/FavourEffiong/rigmatch`. This audit did not deploy to Vercel and did not sign in to a Vercel account.

## Tests that are missing

Add these to `shared/compat.test.mjs` before changing scoring behavior. They reproduce bugs, so they should be written as the expected correct behavior and will fail until the engine is fixed:

- Unknown GPU on a title with a GPU minimum must not be `great`.
- `RTX 3070 Laptop GPU` must not receive the desktop `rtx 3070` score.
- `GTX 1070 Ti` must not receive the base `gtx 1070` score unless a reviewed decision says they are the same class.
- `i7-12700K` should resolve to the same class as `i7-12700`, or to its own reviewed score, not to the generic estimator.
- Hybrid Iris Xe plus an unrecognized discrete GPU must select the discrete GPU.
- Integrated registry VRAM must stay 0.
- A storage-only miss must be `space` (the current GTA fixture in the audit script already shows the code can do this; the committed test file never asserts it).
- Browser RTX name with 0 VRAM must not clear a VRAM minimum.
- Windows 11 versus a Windows 10 minimum stays passing.
- Empty CPU fields must not become a confident local profile with an invented 2-core estimate. `estimateCpu(0, 0)` currently returns 28 because `cores || 2` and `mhz || 2000` substitute defaults. The empty-CPU fixture came back as name `Unknown`, score 28, confidence `estimated`, source still `local`.

No test covers `scan.ps1`. A fixture of captured JSON fed to `interpretLocal` is the right test. Do not make CI depend on this laptop's hardware.

## UI and the reference images

The current page is one column pair: a sticky "This PC" card and a catalogue with a detail article. It is readable and it is not a product shell. The attached references split into three jobs. Build those later, in this order, and do not copy another product's name, layout pixel-for-pixel, or game artwork.

**1. PC dashboard (IQON-style boards).** A home view with the machine name, a scan time, and separate CPU, GPU, RAM, and storage cards. "View more" opens the spec tables from the component-tab references: full CPU name, cores, threads, clock, and later cache; GPU name, driver, dedicated versus shared memory; RAM modules; disks. The vertical health meter and the temperature arcs need sensors this scanner does not have. Do not draw 44°C or 76 percent health from a class score.

**2. Compatibility report (the requirements-test table).** Rows of requirement, this PC, and pass / minimum / fail / not reported. That is `evaluate().rows`, presented as a table instead of stacked cards. Minimum and recommended can be tabs, matching that reference. The overall badge stays, and unknown rows stay visible in the summary.

**3. Catalogue (tool directory and the search-first "Can I Run It" layout).** Search, category filters, and cards with a verdict. The current list is this, with 20 items and no sidebar. A sidebar for Home, This PC, Catalogue, and Scan belongs with the dashboard, not before detection is trustworthy. A Steam-style cover grid needs licensed art. Names alone are enough until then.

**4. Public marketing plus a phone layout.** The laptop-and-phone reference is a later landing page. The app already collapses to one column under 860 px. A marketing page is not the first milestone.

Manual hardware entry is the gap between those pictures and the hosted site. The pictures all assume the app already knows the PC. On Vercel it does not. A form for CPU, GPU, RAM, VRAM, storage, and Windows, clearly marked "entered by you", is part of the public experience and should feed the same `evaluate` function.

## Recommended architecture

Keep Vite, React, the Express localhost process, `shared/hardware.mjs`, `shared/compat.mjs`, and JSON. One engine, two profiles (`local` and `browser`), plus a third source later: `manual`.

Do not add:

- A database, until the catalogue is too large to edit as reviewed JSON. That is not true at 20 titles and will not be true at a few hundred.
- Accounts. Saved profiles can live in `localStorage` on the machine that scanned them.
- A new UI framework.
- A resident monitoring agent for temperatures and FPS. That is a different product. If it ever exists, it should be a separate local process with its own consent, still bound to localhost.

Detection changes belong in the scanner and `interpretLocal`, so the page keeps receiving a profile and `evaluate` keeps receiving scores. Give the profile a few explicit fields instead of overloading `notes`:

- `chassis`: laptop, desktop, or unknown.
- `gpu.kind`: integrated, discrete, or unknown.
- `gpu.memoryKind`: dedicated, shared, or unreported.
- `cpu.matched`: the table key, or empty when estimated.
- `completeness`: full, partial, or failed. A failed CPU read must not look like a normal local scan.

Upgrade text comes after those fields exist. A laptop with soldered RAM gets "this chassis usually cannot take a new GPU or extra RAM" only when chassis is known. Otherwise the sentence is "this scan cannot tell whether an upgrade will fit."

## Development phases

Each phase should land as its own change, with tests, without pulling the next phase forward.

### Phase 1 — Hardware detection engine

Goal: the profile matches the machine, and a hole in the scan cannot become "Runs well".

Work:

- Select the discrete GPU when both an integrated and a discrete adapter exist, even if the discrete name is missing from the score table.
- Do not assign desktop scores to names that contain Laptop, Max-Q, or Ti/Super/XT unless that exact variant is in the table.
- Map `K`/`F`/`KF` onto the reviewed base entry or give them their own entry. Do not leave them to the clock estimator by accident.
- Ignore registry and AdapterRAM for integrated adapters. Keep dedicated VRAM from `nvidia-smi` and from a qword that belongs to a discrete adapter.
- Narrow RAM snapping so 16 GB modules still display as 16 GB and a true 15 GB value does not.
- Record chassis, disk kind where Windows exposes it, and RAM module summaries from WMI.
- If CPU name, cores, and clock are empty, mark the profile partial and skip the invented 2-core score.
- Reject `/api/scan` unless `Host` is `127.0.0.1` or `localhost`.
- Extend `compat.test.mjs` with the fixtures from this audit.

Files:

- `server/scan.ps1`
- `server/scan.mjs`
- `server/index.mjs`
- `shared/hardware.mjs`
- `shared/compat.mjs`
- `shared/compat.test.mjs`
- `data/scores.json` (only to add reviewed model strings, not to rescore the whole ladder)
- `README.md` (detection limits that changed)

Leave the page layout alone except for a badge when the profile is partial, if the new field would otherwise be invisible. That badge is `src/App.jsx` and only if the phase needs it.

### Phase 2 — Personal PC dashboard

Goal: the scan reads as a PC profile, using the dashboard and spec-table references, without fake sensors.

Work:

- Cards for CPU, GPU, RAM, storage, and Windows.
- Confidence, source (`local` / `browser` / later `manual`), and scan time on each.
- "View more" for driver version, cores, threads, clock, drives, and any module data phase 1 actually collects.
- Rescan, and save the last local profile in `localStorage`.
- No temperature, utilization, FPS, or health percentage.

Files:

- `src/App.jsx` (split only if the file becomes hard to read; splitting is optional)
- `src/styles.css`
- `src/main.jsx` only if a second view needs a mount point
- `shared/hardware.mjs` only if the profile needs a display field that is currently buried in `notes`

### Phase 3 — Universal catalogue

Goal: more software without invented requirements.

Work:

- New record shape with source URL, date, version, and tier list.
- Categories: game, creative, dev, engineering, productivity, audio. Keep current ids working.
- Mark existing 20 titles unchecked until someone opens the publisher page and fills the source.
- Add titles only with a source.
- Load catalogue JSON without pasting thousands of objects into the React module. Static imports of smaller files are enough.

Files:

- `data/catalog.json` and any new files under `data/`
- `shared/compat.mjs` (read the new tier shape, keep the current status names)
- `shared/compat.test.mjs`
- `src/App.jsx` (filters and search only)
- `README.md`

### Phase 4 — Compatibility intelligence

Goal: the report explains the verdict, and upgrade text stays inside what the scan knows.

Work:

- Table layout from the requirements-test reference: requirement, this PC, result.
- Summary that lists passed, failed, and unknown rows.
- Bottleneck sentence from real row states ("graphics is under the published minimum"), not from a made-up FPS gain.
- Upgrade notes that check chassis and memory slots. If those fields are unknown, say so and stop.

Files:

- `shared/compat.mjs`
- `shared/compat.test.mjs`
- `src/App.jsx`
- `src/styles.css`

### Phase 5 — Public product

Goal: the hosted site is useful, and the local scanner stays optional.

Work:

- Manual hardware form that builds a profile with `source: 'manual'`.
- Stronger browser-estimate labeling so "Runs well" cannot appear when RAM, disk, and OS were never seen.
- Short landing explanation of what the hosted site can and cannot see.
- Import the GitHub repo into Vercel and check the 501 scan response in production.
- Phone layout pass against the marketing reference, after the tool itself is trustworthy.

Files:

- `src/App.jsx`
- `src/styles.css`
- `index.html`
- `api/scan.js`
- `vercel.json`
- `README.md`

Still no PowerShell on Vercel.

## Testing strategy

- Keep `npm test` as plain Node. Do not add a test framework unless the file becomes unmanageable.
- Put fixture profiles next to `shared/compat.test.mjs` or inline, the way the current test builds a Latitude-shaped profile.
- One fixture per bug in the "Tests that are missing" list.
- After phase 1, run `scanWindows()` on this PC and confirm the profile still shows the i7-11850H, about 16 GB, Intel UHD, Windows 11, and the `C:` drive. That is a manual check, not a committed assertion of this laptop's free space.
- `npm run build` after UI phases.
- For UI work, open `npm run dev` and exercise scan, search, a heavy game, a light app, and the browser fallback with the API stopped.
- Do not claim a Vercel check until the deployment URL has been opened and `/api/scan` has been requested.

## What not to do next

- Do not rebuild the app.
- Do not start with the dashboard visuals.
- Do not fill the catalogue with uncited requirements.
- Do not draw temperatures, FPS, or "35 percent faster" from class scores.
- Do not open the scanner beyond localhost.

The first code change, when this report is accepted, is phase 1.
