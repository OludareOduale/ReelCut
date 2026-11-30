# ReelCut — agent guide

@AGENTS.md

Local desktop video editor for short-form vertical video. Electron shell + Next.js (static export) UI.
The full product spec is in `SPEC.md`; implement features in the order listed there (F0–F12).

## Commands (exact)

```bash
npm install              # install dependencies (also downloads the Electron binary)
npm run dev              # Next.js dev server only, UI in a browser at http://localhost:3000 (no Electron APIs: window.reelcut is undefined)
npm run electron:dev     # compile electron/*.ts, start Next dev server, open the Electron window pointed at it
npm test                 # Vitest unit tests, run once
npm run test:watch       # Vitest watch mode
npm run test:coverage    # Vitest with v8 coverage for src/core (fails below 95% lines)
npm run test:media       # integration test of the ffprobe/ffmpeg import pipeline on generated fixtures (no Electron needed)
npm run fixtures         # generate the synthetic test videos into .fixtures/ (also done by test:media)
npm run lint             # ESLint + type-check of the UI (tsconfig.json) and Electron code (tsconfig.electron.json)
npm run build            # next build (static export to out/) + tsc Electron code to dist-electron/
npm start                # run the production build in Electron (run `npm run build` first)
npm run dist             # build + installer for the current OS into release/ (Windows .exe, macOS .dmg, Linux AppImage)
npm run dist:dir         # build + unpacked app in release/<os>-unpacked (fast packaging check)
npm run test:e2e         # end-to-end smoke test of the built app (on headless Linux: xvfb-run -a npm run test:e2e)
```

Before every commit: `npm run lint && npm test && npm run build` must all pass.
For changes touching `electron/media/` or `src/core/ffmpeg-args.ts`, also run `npm run test:media`.

Running Electron inside a headless Linux container (e.g. cloud sessions) as root needs a virtual display and no Chromium sandbox:
`xvfb-run -a npx electron . --no-sandbox`

## Layout

- `electron/` — main process (`main.ts`, `ipc.ts`, `protocols.ts`) and preload (`preload.ts`). Compiled with the
  `src/core` modules it imports to `dist-electron/` as CommonJS (entry: `dist-electron/electron/main.js`).
  - `electron/media/` — ffprobe/ffmpeg wrappers (probe, edit copies, thumbnail sprites + waveform peaks in `analyze.ts`). Plain Node, no Electron imports, so
    `scripts/test-media.mjs` can run them directly.
  - `media://local/<encoded path>` serves imported files (and their cached edit copies) with Range support.
    Only paths in `allowedMediaPaths` are served. Edit copies, thumbnail sprites and peaks are cached in
    `<userData>/cache/{edit-copies,thumbnails,peaks}/`. Bump the cache-key version string when an output format changes.
  - Production UI is served from `out/` via the `app://reelcut/` protocol; dev uses `ELECTRON_DEV_URL`.
  - Security: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The renderer only sees `window.reelcut` (typed in `src/types/reelcut-api.d.ts`). Keep that API narrow.
- `src/app/` — Next.js App Router (single page). Must stay compatible with `output: "export"` (no server features).
- `src/components/` — React UI.
  - `timeline/` — the timeline: one viewport-sized canvas (`draw.ts`: ruler, thumbnails, waveforms; redrawn on
    scroll/zoom) under DOM clip boxes (`ClipBox.tsx`). Sprites/peaks are loaded once in `assets-cache.ts`.
    Vertical sizes live in `layout.ts`. Never size a canvas to the full timeline width (5-min clips at max zoom
    exceed browser canvas limits).
- `src/render/` — `compositor.ts` (`drawFrame`: background, reframed video; shared by preview and export, works in
  output pixels) and `preview-engine.ts` (two `<video>` decks A/B; the active video is the clock; the standby
  deck pre-rolls the next clip 1 s before a cut; audio via WebAudio gain nodes).
  - User seeks go through the store's `seek()` (bumps `seekVersion`); playback updates use `setPlayhead()`.
    Never call `seek()` from playback code, or the engine will restart itself every frame.
  - `window.__reelcutPreview` exposes the engine (with `stats.cutGapsMs` / `stats.frameRenderMs`) for e2e checks.
- `src/render/text.ts` draws overlays (box → outline → fill) using `core/text-layout.ts`; `fonts.ts` waits for the
  bundled fonts (`public/fonts`, declared in `globals.css`) before drawing. Keep font weights in sync with
  `FONT_WEIGHT` in `core/text-layout.ts`.
- `src/components/inspector/` — right-hand panel: project settings, clip framing/audio, text overlay styling.
- `src/render/export-engine.ts` — export: mediabunny decodes each clip's frames in order (VideoSampleSink), the
  shared compositor draws each output frame on an OffscreenCanvas, mediabunny's CanvasSource encodes H.264
  (WebCodecs; hardware preferred, software fallback) and the MP4 bytes stream to `electron/export.ts`, which then
  runs one ffmpeg pass: copy video + mix audio (`core/export-plan.ts` builds the filter graph) + AAC + faststart.
  Audio is mixed by ffmpeg because Chromium can't encode AAC on every OS (not on Linux).
- `src/components/useShortcuts.ts` — global keyboard shortcuts (ignored while typing in inputs).
- `src/store/editor.ts` — Zustand store: the `Project` inside an undo `History`, plus runtime media state and
  toasts kept OUTSIDE the history. All project edits go through `edit(fn, coalesceKey?)`.
- `src/lib/` — renderer-side flows that talk to `window.reelcut` (e.g. `import-media.ts`).
- `src/core/` — PURE logic (no React, DOM or Electron imports). Every module has a `*.test.ts` beside it.
- `scripts/dev.mjs` — dev launcher used by `npm run electron:dev`.
- `scripts/fixtures.mjs`, `scripts/test-media.mjs` — synthetic test videos and the media pipeline integration test.

## Releases

- `electron-builder.yml` configures installers; `scripts/after-pack.cjs` drops the unused macOS ffprobe arch.
  Only `ffmpeg-static`/`ffprobe-static` are runtime `dependencies`; everything the UI needs is bundled into `out/`
  by `next build`, so UI libraries belong in `devDependencies` (keeps installers small).
- `.github/workflows/release.yml`: on a push to the `release` branch (`git push origin main:release`) or a `v*` tag it tests on Linux, builds Windows x64 + macOS arm64/x64
  installers and publishes a GitHub Release. Bump `version` in package.json first.
- Apps are not code-signed (macOS ad-hoc only); README explains the first-launch step.

## Rules

- The preload script runs sandboxed: it may only `import type` from project files, never runtime imports.
- Keep dependencies minimal. Justify any new dependency (and update SPEC.md §8) before adding it.
- Timeline edit logic (trim, split, reorder, etc.) lives in `src/core` as pure, unit-tested functions.
- One commit per working feature, with a conventional message (`feat(scope): …`).
- Next.js in this repo is newer than most training data: check `node_modules/next/dist/docs/` before using Next APIs.
