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
npm run lint             # ESLint + type-check of the UI (tsconfig.json) and Electron code (tsconfig.electron.json)
npm run build            # next build (static export to out/) + tsc Electron code to dist-electron/
npm start                # run the production build in Electron (run `npm run build` first)
```

Before every commit: `npm run lint && npm test && npm run build` must all pass.

Running Electron inside a headless Linux container (e.g. cloud sessions) as root needs a virtual display and no Chromium sandbox:
`xvfb-run -a npx electron . --no-sandbox`

## Layout

- `electron/` — main process (`main.ts`) and preload (`preload.ts`). Compiled to `dist-electron/` as CommonJS.
  - Production UI is served from `out/` via the `app://reelcut/` protocol; dev uses `ELECTRON_DEV_URL`.
  - Security: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The renderer only sees `window.reelcut` (typed in `src/types/reelcut-api.d.ts`). Keep that API narrow.
- `src/app/` — Next.js App Router (single page). Must stay compatible with `output: "export"` (no server features).
- `src/components/` — React UI.
- `src/core/` — PURE logic (no React, DOM or Electron imports). Every module has a `*.test.ts` beside it.
- `scripts/dev.mjs` — dev launcher used by `npm run electron:dev`.

## Rules

- Keep dependencies minimal. Justify any new dependency (and update SPEC.md §8) before adding it.
- Timeline edit logic (trim, split, reorder, etc.) lives in `src/core` as pure, unit-tested functions.
- One commit per working feature, with a conventional message (`feat(scope): …`).
- Next.js in this repo is newer than most training data: check `node_modules/next/dist/docs/` before using Next APIs.
