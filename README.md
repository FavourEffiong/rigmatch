# RigMatch

RigMatch checks whether a game or app fits the PC you are on. Open the app and it reads the processor, graphics, memory, free storage, and Windows version, then compares them with published minimum and recommended specs.

The project already lives in `C:\Users\LATITUDE 5421\GitHub\rigmatch`.

## Two ways it runs

| | Local app | Hosted site (Vercel) |
| --- | --- | --- |
| What you get | Full hardware read from this Windows PC | A browser estimate only |
| CPU model, RAM, free disk | Yes | Hidden by the browser |
| GPU name | Yes, from Windows | Often yes, from WebGL |
| Verdict quality | Usable for install decisions | A rough preview |

A public website cannot see your CPU model, installed RAM, or free disk space. The accurate scan is a small local server that runs PowerShell on your machine and stays bound to `127.0.0.1`. Vercel only hosts the page. On the hosted site, `/api/scan` answers that a full read has to happen locally, and the page falls back to the browser estimate.

## Windows app

A website cannot read the processor, memory, disk, computer name, or model. The full read is a Windows app. It stays on `127.0.0.1` and only runs `server/scan.ps1`. A Mac build is not part of this yet.

`npm run pack:win` writes `release/RigMatch-Setup.exe`. Running that installer copies the app to the current user's programs folder, adds a Start menu shortcut, and registers it under Settings, Apps. Uninstall from that list. It does not need an administrator account.

The installed app checks `https://favoureffiong.github.io/rigmatch/app-version.json` when it opens. That request sends no hardware. If the published version is newer, the app shows a download link. The user runs the new installer, which replaces the files in the same folder. The app does not download or replace itself in the background.

On a machine with this repo, `npm run app` opens a local window at http://127.0.0.1:8788/ without going through the installer.

## Put a card on another site

A review, blog, or other page can show a RigMatch verdict without hosting the scanner. The card runs in the visitor's browser. It uses the same catalogue and `evaluate()` as this app. It does not post the hardware profile to the parent page, and it does not call `/api/scan`.

Single title:

```html
<script src="https://favoureffiong.github.io/rigmatch/embed.js" data-id="cyberpunk"></script>
```

Several titles, at most 8:

```html
<script src="https://favoureffiong.github.io/rigmatch/embed.js" data-ids="cyberpunk,valorant"></script>
```

Search, when the page should let the visitor pick a title:

```html
<script src="https://favoureffiong.github.io/rigmatch/embed.js"></script>
```

`data-id` is a catalogue id (`valorant`, `premiere`, `obs`, `vscode`, `kicad`, `libreoffice`, and the rest under `data/catalog/`). The card links the publisher page when that title is checked. It says "Not cited" when it is not. Partners cannot submit their own requirement numbers.

The script inserts an iframe served from GitHub Pages. The iframe only reports its height to the parent. A full hardware read is still the Windows installer named in `shared/app-version.json`.

Download the WordPress plugin from https://favoureffiong.github.io/rigmatch/rigmatch-wordpress.zip . In WordPress open Plugins, Add New, Upload Plugin, choose the zip, and activate. Cards turn on for posts. Settings, RigMatch changes the look for those automatic cards and for the block or shortcode: `data-theme` dark or light, `data-tone` lime, blue, amber, or rose, `data-detail` full or compact, and whether the automatic card sits at the start or the end.

To put a card on posts without editing each one on Ghost, Webflow, Squarespace, Shopify, or any footer box, paste one script. Add `data-theme`, `data-tone`, `data-detail`, and `data-place="start"` when you want those same choices:

```html
<script src="https://favoureffiong.github.io/rigmatch/embed.js" data-auto="article" data-theme="dark" data-tone="lime" data-detail="full"></script>
```

That looks for the article and reads the page title. If the title names a catalogue entry, that card is shown. Otherwise the card is a search. A page that already has its own RigMatch script is left alone. The title is sent only as the iframe address so the card can choose a game. It is not a hardware profile.

The plugin does not scan on the server and does not store a profile. A single post can still use `[rigmatch id="cyberpunk" theme="light" detail="compact"]`.

`npm run build` writes `dist/embed.html` and `dist/embed.js` next to the main site. Publish those with the GitHub Pages build (`VITE_BASE=/rigmatch/`). The Vercel site stays the main page; the embed files are part of the same Vite build, and the loader URL used by partners is the Pages URL above.

## Run the dev page on this PC

```powershell
cd "C:\Users\LATITUDE 5421\GitHub\rigmatch"
npm install
npm run dev
```

Open http://localhost:5173/. The page scans on load. **Scan again** repeats the read.

- `npm test` checks the scoring and verdict logic.
- `npm run build` creates the static site in `dist`.
- `npm start` runs only the scanner API on http://127.0.0.1:8787.

## What the page does

- Shows this PC: model, processor, graphics, RAM, free space per drive, and Windows.
- Lists games, creative apps, audio tools, dev tools, engineering tools, and productivity apps with a verdict: **Runs well**, **Playable**, **Needs disk space**, **Below minimum**, or **Needs a scan**.
- Opens a breakdown for processor, graphics, graphics memory, RAM, free storage, and Windows. Each row is marked against the minimum and the recommended example.
- Search and category filters narrow the list.
- **Enter this PC** takes a processor class, graphics class, memory, free space, and Windows version that you type. Those specs are marked entered by you.
- **Check your own requirements** compares this PC with specs you type in, for software that is not in the list.

Verdicts follow usual published requirements. Meeting those numbers means the hardware clears the published line. Some games still open below that line on low settings. Ray tracing sits above most recommended GPUs.

## How a verdict is decided

Each title under `data/catalog/` stores a version, a source URL and the date it was read, a status (`checked` or `unchecked`), and a tier list. The minimum and recommended tiers store a class score plus a human label for the CPU and GPU, along with RAM, VRAM, install size, and Windows version. A missing number means the publisher page did not state it, so that row is left out of the verdict.

`shared/hardware.mjs` turns a scan into scores:

- Known chips in `data/scores.json` get a fixed class score. The longest model name wins, so `RTX 3060 Ti` does not get scored as a plain `RTX 3060`.
- Unknown chips are estimated from core count and clock, or from the GPU name and VRAM. The page says when a score is estimated.
- Integrated graphics (Intel UHD, Iris, AMD Vega) do not use the fake 1–2 GB value Windows often reports. Dedicated memory stays "not reported" unless the registry or `nvidia-smi` gives a real figure.
- RAM is snapped to common sizes, so 15.8 GB is shown as 16 GB.
- Free storage is the largest free block on a fixed drive.

`shared/compat.mjs` compares your scores with the title:

- At or above recommended: meets recommended.
- At or above minimum, under recommended: meets minimum.
- Under minimum: below minimum.
- Unknown memory, free storage, or Windows blocks **Runs well**. The row stays "not reported" and the verdict stays unfinished.
- Unknown dedicated memory blocks a pass only for a discrete GPU. Integrated graphics leave that row unreported and can still pass.
- If the only miss is free disk space, the status is **Needs disk space**.

## Game and app library

`GET /api/library?q=elden` searches the hand-checked catalogue, including apps and Windows 10 and 11, then Windows games and apps from public store listings. Matching names are folded into one list, ordered by the search. Each hit includes the store logo. `GET /api/library?appid=1245620`, `?gog=slug`, and `?ms=productId` read that store page and return minimum and recommended lines. Memory, storage, and Windows come from the page text. A processor or graphics chip gets a class score only when its name is already in `data/scores.json`. A named chip that is not in that ladder stays unscored and the verdict stays unfinished. The Check page calls this API. On the public site the browser uses `https://rigmatch-pearl.vercel.app/api/library`. Locally and in the Windows app it uses `/api/library` on the RigMatch server.

## Project map

```
api/scan.js            Vercel answer when a deep scan is requested on the hosted site
api/library.js         Vercel search of the catalogue and public Windows stores
shared/library.mjs     Turns a store requirement page into a title
data/catalog/          Games and apps, split by category, with cited tiers
data/scores.json       CPU and GPU model names mapped to class scores
server/scan.ps1        Windows hardware read (CPU, RAM, GPU, disks)
server/scan.mjs        Runs the PowerShell script and parses JSON
server/index.mjs       Local API on 127.0.0.1:8787
server/desktop.mjs     Windows app: page plus scan on 127.0.0.1:8788
server/dev.mjs         Starts the API and Vite together
scripts/pack-windows.mjs  Builds release/RigMatch-windows.zip
public/embed.js        Loader a partner page includes
embed.html             Iframe page for one card
src/embed.jsx          Card UI, reuses evaluate()
shared/embed.mjs       Id checks for the card
integrations/wordpress/rigmatch  WordPress block and shortcode
shared/hardware.mjs    Turns a raw scan or browser hints into a profile
shared/compat.mjs      Compares a profile with a title
shared/compat.test.mjs Tests for matching and verdicts
src/App.jsx            The page
src/styles.css         Layout and color
vercel.json            Vercel build settings
```

## Add a game or app

Add an object to the category file under `data/catalog/` (`games.json`, `creative.json`, `audio.json`, `dev.json`, `engineering.json`, or `productivity.json`). Set `status` to `checked` only after opening the publisher page. Leave `cpu`, `ram`, or `storage` as `null` when that page does not give a number.

```json
{
  "id": "example",
  "name": "Example Game",
  "version": "1.0",
  "edition": "",
  "category": "game",
  "blurb": "One sentence on what matters for this title.",
  "status": "checked",
  "source": { "url": "https://example.com/requirements", "retrieved": "2026-12-12" },
  "aliases": ["example"],
  "note": "",
  "tiers": [
    {
      "id": "minimum",
      "label": "Minimum",
      "cpu": 52,
      "cpuLabel": "Core i5-8400",
      "gpu": 42,
      "gpuLabel": "GTX 1060 6GB",
      "vram": 6,
      "ram": 12,
      "storage": 70,
      "os": 10,
      "notes": ""
    },
    {
      "id": "recommended",
      "label": "Recommended",
      "cpu": 74,
      "cpuLabel": "Core i5-12400",
      "gpu": 68,
      "gpuLabel": "RTX 3060",
      "vram": 8,
      "ram": 16,
      "storage": 70,
      "os": 10,
      "notes": ""
    }
  ]
}
```

`category` is `game`, `creative`, `audio`, `dev`, `engineering`, or `productivity`. Set `gpu` and `vram` to `0` when the software does not need a GPU. The numeric scores must match the labels, using `data/scores.json` as the scale. A GTX 1060 label belongs with score `42`, because that is the score stored for `gtx 1060`. A publisher line like "any 64-bit CPU" uses score `1` with that sentence as the label. It is not a benchmark.

To recognize a new chip, add `{ "match": "rtx 5070", "score": 90 }` to the right list in `data/scores.json`. Match strings are lowercase. Put the more specific name in the list too (`rtx 3060 ti` as well as `rtx 3060`).

## Deploy on Vercel

The site is a static Vite build plus one small function.

1. Push this repo to GitHub.
2. In Vercel, import the repo.
3. Framework preset: **Vite**. Build command: `npm run build`. Output directory: `dist`. No environment variables.
4. Deploy.

`vercel.json` already sets the framework, build command, and output directory. `api/scan.js` is the hosted stand-in for the local scanner. Do not point the hosted site at a person's PowerShell scanner. The scanner is local and only listens on localhost.

After deploy, open the site and request `/api/scan`. The function answers HTTP 501 and does not read hardware. The page then offers the browser estimate and the **Type a PC** form. A full read is the Windows app (`npm run app` or the zip from `npm run pack:win`).

## Limits

- The scanner is Windows-only. It reads the processor, memory modules, chassis type, graphics adapters, physical disks, and free space on fixed drives. `nvidia-smi` is used when NVIDIA is present.
- A discrete GPU is preferred when an integrated adapter is also present. Integrated graphics never use the fake dedicated-memory value Windows often reports.
- `Ti`, `Super`, `XT`, and `Laptop` do not inherit the shorter desktop score. Add the full name to `data/scores.json` when that variant has been reviewed. Intel `K`, `F`, and `KF` chips use the base model already in the table.
- A missing processor or graphics adapter stays unfinished. It does not become "Runs well".
- The local API answers only when the request `Host` is localhost or `127.0.0.1`.
- Class scores are a rough ladder so a laptop can be compared with a published example like "GTX 1060". They are not 3DMark or PassMark numbers.
- The catalog is curated. It is not a live feed from Steam or the publishers. Titles marked unchecked still use the original class scores and have no source URL. Checked titles name the page and the date it was read.
- The local API does not accept commands from the browser. It only runs the fixed scan script.
