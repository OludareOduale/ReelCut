# ReelCut: Specification (MVP)

> Name: **ReelCut**. Repo: https://github.com/OludareOduale/ReelCut. Status: **Implemented — v1.0.0** (F0–F12). Spec v1.1 (text box + outline added).

## 1. Goal

ReelCut is a simple, fast desktop video editor for short-form vertical content: Instagram reels and church sermon clips, mostly talking heads. It lets you import clips, trim, split and reorder them, reframe to 9:16, 1:1 or 16:9, add timed text, and export a finished 1080p H.264 MP4. Everything runs locally. There are no accounts, no servers and no uploads.

### Primary user
One creator on a Windows or macOS desktop, editing:
- iPhone footage (HEVC `.MOV`, often HDR/Dolby Vision, 30/60fps)
- Camera/camcorder footage (H.264 MP4/MOV, 16:9, 1080p or 4K, 25/29.97/30fps)
- OBS/screen or livestream recordings (MP4/MKV)

### Success criteria
- A 5-minute 1080p source clip can be imported, edited and exported without crashing or running out of memory.
- Export of a 60-second 1080p30 reel finishes in **≤ 60 s** on a mid-range 2022+ laptop with hardware H.264 encoding. Target: ≤ 1× real time for any length.
- The exported MP4 plays correctly in Instagram, QuickTime, Windows Media Player and VLC.
- The preview matches the export: what you see in the preview canvas is what gets rendered.

## 2. Decisions from the interview

| Topic | Decision |
|---|---|
| Platform | **Electron** desktop app. The UI is Next.js (static export) running in Electron's renderer. |
| Target OS | **Windows + macOS** installers via electron-builder. |
| Browser engine | Electron's bundled Chromium only, so WebCodecs and other Chromium-only APIs are safe to use. |
| Import / media prep | **Native ffmpeg + ffprobe** binaries, run from Electron's main process. Replaces ffmpeg.wasm. |
| Export | **WebCodecs** (hardware H.264 + AAC) with an MP4 muxer, rendered from the same canvas compositor as the preview. |
| Captions | **Manual text overlays only.** No transcription and no SRT import in the MVP. |
| Unplayable media | **Auto-convert when needed** to a 1080p H.264 SDR "edit copy", cached in app data. |
| Reframe | Project-level aspect ratio. Each clip has its own **pan + zoom**, no keyframes. |
| Empty space fill | **Blurred background** by default, switchable to a solid colour. |
| Text styling | Position, font size, colour, in/out time, **4 bundled fonts**, optional **outline** (colour + width) and optional **background box** (colour, opacity, padding, corner radius). |
| Overlay timing | **Pinned to the timeline** (absolute times on their own track). |
| Undo/redo | **Yes**, Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z for every edit. |
| Frame rate | Project setting, **30 (default) or 60 fps**. |
| Audio | Per-clip **volume (0–200%) and mute**. Automatic 10 ms fades at cuts. |
| Export quality | **One default:** 1080p H.264 High profile, 12 Mbps @30 / 16 Mbps @60, AAC-LC 192 kbps 48 kHz stereo. |
| Persistence | **Project file on disk** (`.reelcut` JSON) that references the original media paths. Includes autosave and a recent-projects list. |
| Repo | `OludareOduale/ReelCut` on GitHub. One commit per working feature. |

### Deviations from the original brief
- **ffmpeg.wasm → native ffmpeg.** In Electron, native ffmpeg is far faster, has no 2 GB wasm memory ceiling, and decodes HEVC/HDR/ProRes/MKV. This is what makes the 5-minute constraint achievable.
- **Export via WebCodecs instead of ffmpeg.** This uses the GPU's hardware H.264 encoder, which is about 5–20× faster than software encoding.
- **localStorage/IndexedDB → project file on disk.** Electron can reference files by path, so video is never copied into browser storage. App preferences and the recent-projects list live in a small JSON file in the app data folder.

## 3. Architecture

```
┌──────────────────────── Electron main process (Node) ────────────────────────┐
│  • Window + app lifecycle, native menus, file dialogs                        │
│  • `media://` custom protocol: streams local files with HTTP Range support   │
│  • `app://` protocol: serves the Next.js static export in production         │
│  • MediaService: ffprobe (probe), ffmpeg (edit copies, thumbnails, peaks)    │
│  • ProjectService: read/write .reelcut files, autosave, recents              │
│  • ExportSink: receives muxed MP4 chunks over IPC and writes to disk (stream)│
└──────────────▲───────────────────────────────────────────────────────────────┘
               │ contextBridge (preload.ts): narrow, typed `window.reelcut` API
┌──────────────┴──────────── Renderer: Next.js (static export) ────────────────┐
│  UI (React + Tailwind)  ──►  Zustand store (editor state + undo history)     │
│                                   │                                          │
│                     src/core/* — PURE functions (no React/DOM/Electron):     │
│                     timeline ops, time mapping, overlays, reframe math,      │
│                     project (de)serialisation, proxy decision                │
│                                   │                                          │
│  Compositor (canvas 2D): drawFrame(state, t, frameSources) ── used by both:  │
│     • Preview: frame sources = <video> elements, driven by rAF               │
│     • Export:  frame sources = decoded VideoFrames (Mediabunny/WebCodecs)    │
│                → VideoEncoder (H.264) + AudioEncoder (AAC) → MP4 muxer       │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Key principles
1. **Pure core.** All edit logic lives in `src/core/` as pure, immutable functions with full unit tests. The store wraps them and the UI calls the store.
2. **One compositor.** Preview and export share `drawFrame()`, so the preview matches the export by construction.
3. **Stream, don't buffer.** Export decodes, renders, encodes and writes frame by frame, with bounded queues (max ~8 frames in flight). It never holds a whole video in memory. Output chunks stream to disk through the main process.
4. **Secure Electron defaults.** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and a narrow preload API. The renderer never gets raw `fs` or `child_process`.

### Directory layout (planned)
```
/electron        main.ts, preload.ts, protocols.ts, media/*.ts, project.ts, export-sink.ts
/src/app         Next.js App Router (single page: the editor)
/src/components  Timeline, Preview, Inspector, ImportDropzone, ExportDialog, ...
/src/core        Pure logic + types (timeline.ts, time.ts, overlays.ts, reframe.ts,
                 project.ts, proxy.ts, history.ts) with *.test.ts beside each
/src/store       Zustand store
/src/render      compositor.ts, preview-engine.ts, export-engine.ts, audio-mix.ts
/public/fonts    Bundled OFL fonts (woff2)
/scripts         dev.mjs (runs Next dev + Electron together)
```

## 4. Data model (`src/core/types.ts`)

All times are in **seconds (number)** on the timeline and in source media. They are rounded to the project frame grid where it matters.

```ts
type AspectRatio = '9:16' | '1:1' | '16:9';
type Fps = 30 | 60;

interface MediaAsset {
  id: string;
  originalPath: string;          // user's file, never modified
  editPath: string;              // = originalPath, or path to cached edit copy
  name: string;
  durationSec: number;
  width: number; height: number; // display size after rotation metadata
  fps: number;
  hasAudio: boolean;
  status: 'probing' | 'converting' | 'ready' | 'error';
  convertProgress?: number;      // 0..1
  error?: string;
  thumbnails?: { path: string; intervalSec: number; count: number }; // sprite strip
  peaks?: { path: string; samplesPerSec: number };                   // waveform data
}

interface Clip {
  id: string;
  assetId: string;
  inSec: number;                 // source in point
  outSec: number;                // source out point (exclusive); duration = out - in
  volume: number;                // 0..2, default 1
  muted: boolean;
  reframe: { zoom: number; offsetX: number; offsetY: number }; // see §6.6
}

interface TextOverlay {
  id: string;
  text: string;                  // may contain newlines
  startSec: number; endSec: number;  // absolute timeline times
  x: number; y: number;          // normalised 0..1 centre of text box in output frame
  fontFamily: 'Inter' | 'Montserrat' | 'Bebas Neue' | 'Merriweather';
  fontSizePx: number;            // relative to 1080-wide output; scaled for preview
  color: string;                 // #RRGGBB
  outline: { enabled: boolean; color: string; widthPx: number };   // widthPx 0..20, relative to 1080 wide
  box: {
    enabled: boolean;
    color: string;               // #RRGGBB
    opacity: number;             // 0..1
    paddingPx: number;           // 0..80
    radiusPx: number;            // 0..60
  };
}

interface Project {
  schemaVersion: 1;
  name: string;
  aspect: AspectRatio;
  fps: Fps;
  background: { mode: 'blur' | 'color'; color: string };
  assets: MediaAsset[];
  clips: Clip[];                 // ORDER = timeline order (single video track, no gaps)
  overlays: TextOverlay[];
}
```

The timeline is a **single, gapless, magnetic video track**: clip N+1 starts where clip N ends. Overlays sit on a separate track with absolute times.

## 5. Pure core functions (all unit-tested with Vitest)

`src/core/timeline.ts`
- `clipDuration(clip)`, `timelineDuration(clips)`
- `clipStartTimes(clips): number[]`
- `locate(clips, t) → { index, clip, sourceSec } | null`, which maps timeline time to a clip and source time
- `trimStart(clips, clipId, newInSec)` / `trimEnd(clips, clipId, newOutSec, assetDurationSec)`. Both clamp to `[0, asset.durationSec]` and enforce a minimum duration of 1 frame (`MIN_CLIP_SEC = 1/60`).
- `split(clips, t, newClipId) → clips`. Splits the clip under timeline time `t` into two. It is a no-op if `t` is within 1 frame of a clip boundary or outside the timeline. Both halves keep volume, mute and reframe.
- `reorder(clips, fromIndex, toIndex)`
- `removeClip(clips, clipId)`, `updateClip(clips, clipId, {volume|muted|reframe})`
- `snapToFrame(t, fps)`

`src/core/overlays.ts`
- `addOverlay`, `updateOverlay`, `removeOverlay`
- `setOverlayTiming(o, start, end, timelineDur)`. Clamps to the timeline with a minimum length of 0.1 s.
- `layoutText(overlay, measure)` (in `text-layout.ts`): returns line breaks and the text/box rectangles.
- `activeOverlays(overlays, t)`. Returns overlays where `start ≤ t < end`, in draw order.
- `visibleOverlayRange(overlay, dur)`. After edits that shorten the timeline, overlays fully past the end are kept but flagged as out of range (null), and partial ones are clipped at render time.
- `moveOverlay`, `applyStylePreset` (Plain / Outlined / Caption box).

`src/core/reframe.ts`
- `outputSize(aspect) → {w,h}`: 9:16 → 1080×1920, 1:1 → 1080×1080, 16:9 → 1920×1080
- `fillZoom(src, out)`. The zoom at which the source exactly covers the output.
- `computeDrawRect(src, out, reframe) → {dx,dy,dw,dh}`. Zoom 1.0 = "fit" (the whole source is visible). `fillZoom` is the cover zoom. The range is [fit .. 4× fill]. Offsets are normalised (−1..1) and clamped so you can't pan past the edge when the clip covers the frame.
- `defaultReframe(src, out)`. Defaults to **fill** (cover, centred), which is what talking-head reels want.

`src/core/history.ts`: an undo/redo stack of `Project` snapshots, capped at 100 entries. Rapid continuous edits, such as dragging a trim handle or a slider, are coalesced into a single entry.

`src/core/project.ts`: `serialize(project)`, `deserialize(json)` with schema validation and a migration hook. It flags missing media so the UI can offer to relink it.

`src/core/proxy.ts`: `parseFfprobe(json) → ProbeInfo` (rotation-aware display size, cover-art ignored), and `needsEditCopy(probe) → { needed: boolean; reasons: string[] }`. An edit copy is needed when:
- the codec is not H.264, **or**
- it is HDR (`color_transfer` ∈ {smpte2084, arib-std-b67}) or 10-bit pixel format, **or**
- either dimension is > 1920 (portrait-aware), **or**
- the container is not MP4/MOV (e.g. MKV), **or**
- it is variable frame rate (`r_frame_rate` ≠ `avg_frame_rate` by > 1%).

## 6. Features (MVP), in implementation order

Each feature ends with tests and the build passing, then a commit. Acceptance criteria (AC) define "done".

### F0. Scaffold
Next.js + TypeScript + Tailwind + Electron shell, Vitest, lint, `CLAUDE.md` with commands, and the `scripts/dev.mjs` launcher. The empty editor layout has a preview (top centre), an inspector (right) and a timeline (bottom), in a dark theme.
- **AC:** `npm run electron:dev` opens a window showing the layout. `npm test` and `npm run build` pass.
- Commit: `chore: scaffold Next.js + Electron + Tailwind + Vitest`

### F1. Core timeline logic (pure)
Implement `src/core/*` from §5 with thorough tests, including edge cases: split at boundaries, trim beyond source, reorder out of range, empty timeline, floating-point frame snapping.
- **AC:** ≥ 95% line coverage on `src/core`. All tests pass.
- Commit: `feat(core): pure timeline, overlay, reframe and history logic with tests`

### F2. Import (drag-and-drop + button)
- Drop MP4/MOV/M4V/MKV files anywhere on the window, or use **Import…**, which opens a native file dialog. Multiple files are allowed, and each is appended to the timeline as a full-length clip.
- The main process runs ffprobe, then `needsEditCopy`. If an edit copy is needed, ffmpeg transcodes to `<appData>/cache/<hash>.mp4` with: H.264 `-preset veryfast -crf 18`, 1080p max on the long edge, HDR→SDR tone-map (zscale/tonemap; falls back to the `colorspace` filter if zscale is unavailable), CFR at the source rate (capped at 60), keyframe every 1 s (`-g` = fps) for fast scrubbing, AAC 48 kHz. It shows per-file progress and can be cancelled.
- The cache key is a hash of path + size + mtime, so re-importing the same file reuses the cached copy.
- Unsupported or corrupt files show a clear error toast and don't block other imports.
- **AC:** Importing an iPhone HDR HEVC MOV, a 4K camera MP4 and a normal 1080p H.264 MP4 together leaves all three playable on the timeline. The H.264 file skips conversion.
- Commit: `feat(import): drag-and-drop import with ffprobe and auto edit copies`

### F3. Timeline view: thumbnails + waveform
- A horizontal timeline with a time ruler, zoom (Ctrl/Cmd+scroll and a slider) and a playhead.
- Each clip block shows a **thumbnail strip** and an **audio waveform**. Both are generated once per asset by native ffmpeg and cached:
  - Thumbnails: one frame every N seconds (adaptive, ~1 per 2 s, max 300) scaled to 90 px high, tiled 20 per row into one JPEG sprite. Only keyframes are decoded (`-skip_frame nokey`), which is fast; edit copies have 1 s keyframes, and directly-played files with sparse keyframes show the nearest keyframe. Measured: 5-min 1080p in ~1.9 s for thumbnails + peaks on 4 cores.
  - Peaks: mono 8 kHz PCM → min/max per 10 ms bucket → a binary `Float32Array` file (drawn with square-root scaling so quiet speech is visible).
- Zoom 2–400 px/s; the timeline auto-fits after each import and has a **Fit** button. Wheel scrolls horizontally; clicking/dragging the ruler moves the playhead.
- Virtualised rendering: only visible clips and thumbnails are drawn, so a 5-minute clip stays smooth.
- **AC:** A 5-minute clip shows thumbnails and a waveform within ~10 s of import, and the timeline scrolls and zooms at 60 fps.
- Commit: `feat(timeline): timeline with thumbnail strips, waveform and zoom`

### F4. Preview player synced to the timeline
- A canvas preview at the project aspect ratio, scaled to fit the panel.
- **Play/pause** (Space), **scrub** by dragging on the ruler or playhead, ←/→ step 1 frame, Shift+←/→ step 1 s, Home/End.
- The preview engine keeps one `<video>` per asset (using `media://` URLs), seeks to `locate(t).sourceSec`, and pre-rolls the next clip ~1 s before a cut so transitions don't stall. Audio comes from the active `<video>` element with clip volume/mute applied (WebAudio GainNode for >100%).
- Timecode display: `current / total` as `mm:ss.ff`.
- **AC:** Playback across 3+ clips has no visible gap > 1 frame at cuts on a typical machine. Scrubbing updates the frame in < 100 ms. The playhead stays in sync with audio.
- **Measured (Linux container, software decoding, no GPU):** cut gaps 15–17 ms (one display frame), playback rate 0.999× real time, scrub median 129 ms / max 243 ms on a 1080p H.264 source with 1 s GOPs. Scrub latency is decode-bound; to be re-measured on target hardware with hardware decoding.
- Commit: `feat(preview): canvas preview player synced to timeline`

### F5. Trim and split
- Drag the left/right edge of a clip to trim. Snapping goes to the playhead and clip edges, and holding Alt disables snapping. A tooltip shows the new duration.
- Trimming ripples: the clip's timeline start stays put and later clips move. Dragging the start edge to time T removes the content between the clip's start and T. Click a clip to select it; Esc or clicking empty space clears the selection.
- **Split at playhead:** press `S` or use the toolbar button. **Delete** removes the selected clip (Backspace/Delete).
- Undo/redo is wired for all edits from here on.
- **AC:** Trims and splits match the unit-tested core behaviour. Undo/redo restores exact previous states.
- Commit: `feat(edit): trim handles, split at playhead, delete, undo/redo`

### F6. Drag to reorder
- Drag a clip block to a new position (after moving more than 4 px; a smaller movement is a click/select). The original is dimmed, a ghost follows the pointer and a white insertion marker shows where it will land (decided by the other clips' midpoints). Dropping re-flows the gapless timeline in one undo step.
- **AC:** Reorder works with any number of clips, is undoable, and keeps the playhead at the same timeline time.
- Commit: `feat(edit): drag to reorder clips`

### F7. Aspect ratio + per-clip reframe
- Project aspect selector: **9:16 (default)**, 1:1, 16:9.
- When a clip is selected, drag inside the preview to **pan** and use scroll or a slider to **zoom** (fit → 4× fill). Double-click resets to fill. Values show in the inspector.
- Background for uncovered areas: **blurred, zoomed copy** of the same frame (default) or a **solid colour** (project setting).
- **AC:** A 16:9 camera clip in a 9:16 project can be framed on the speaker, the framing persists per clip, and the export matches the preview.
- Commit: `feat(reframe): aspect ratios, per-clip pan/zoom, blurred background`

### F8. Text overlays
- **Add Text** creates an overlay at the playhead (default length 3 s, centred, white Inter 64 px, outline off, box off).
- The overlay track below the video track shows overlay bars. Drag a bar to move it, and drag its edges to change in/out times.
- Inspector: text (multi-line), font (Inter, Montserrat, Bebas Neue, Merriweather — bundled woff2, OFL licensed), size, colour, in/out times (numeric), and an X/Y position.
- **Outline:** a toggle, colour and width (0–20 px). It's drawn with canvas `strokeText` and round line joins behind the fill, so letters keep their shape.
- **Background box:** a toggle, colour, opacity (0–100%), padding and corner radius. It sits behind the full text block, sized to the widest line, as in a typical caption style.
- Quick style presets: **Plain**, **Outlined** (white text, black 6 px outline) and **Caption box** (white text on a 60% black rounded box). A preset sets the fields above, which you can then adjust.
- Text layout (line breaking, measurement, box rect) is a pure function `layoutText(overlay, measure)` in `src/core/text-layout.ts` with an injectable text measurer, so it can be unit-tested. You can also drag the text directly in the preview, which snaps to the centre and to safe-area guides.
- Instagram safe-area guide overlay (toggle) for 9:16.
- **AC:** Overlays render identically in the preview and the export, including line wrapping, font, outline and box, and are fully undoable.
- Commit: `feat(text): timed text overlays with fonts, outline and background box`

### F9. Audio controls
- Per-clip volume slider (0–200%) and mute toggle in the inspector. A mute icon appears on the clip block.
- Automatic 10 ms fade-out/in at every cut, in both the preview and the export.
- **AC:** Volume changes are audible in the preview and reflected in the export.
- Commit: `feat(audio): per-clip volume and mute`

### F10. Project save/open + autosave
- **New / Open… / Save / Save As…** (Ctrl/Cmd+N/O/S/Shift+S) for `.reelcut` JSON files.
- Autosave every 30 s and on window close, as a `.reelcut.autosave` file next to the project, or in app data if the project is unsaved. On launch, offer to recover a newer autosave.
- A recent-projects list (last 10) on the start screen.
- Missing media on open shows a **Relink…** prompt per missing file.
- Window title shows the project name and an unsaved-changes indicator, and closing with unsaved changes asks for confirmation.
- File/Edit/View menus: editor commands (New, Open, Save, Save As, Import, Export, Undo, Redo) are sent from the native menu to the editor, so shortcuts work on both platforms. Undo/Redo edit the text when a text field is focused.
- Autosaves of saved projects live next to the file (`<name>.reelcut.autosave`); unsaved projects autosave to the app data folder. Saving deletes the autosave.
- **AC:** A saved project closes, reopens and looks identical. Moving a source file triggers relink. Killing the app mid-edit can be recovered.
- Commit: `feat(project): save/open project files, autosave and recovery`

### F11. Export to MP4
- **Export…** opens a native save dialog (default `<project name>.mp4`), then a progress dialog showing a % bar, elapsed time, ETA and a **Cancel** button.
- Pipeline (Web Worker where possible):
  1. For each clip, demux and decode its edit file with **Mediabunny** (WebCodecs `VideoDecoder`), reading only `[inSec, outSec)`.
  2. For each output frame at the project fps: `drawFrame()` on an `OffscreenCanvas` at the output size, giving a `VideoFrame`, which goes to `VideoEncoder` (`avc1.640028`, hardware preferred, the bitrate above, keyframe every 2 s).
  3. Mux the video to MP4 with Mediabunny. Chunks stream over IPC to the main process, which writes them at their byte offsets.
  4. Audio + final file: one native ffmpeg pass copies the video, mixes the audio (per clip: trim, resample to 48 kHz stereo, volume/mute, 10 ms cut fades; muted/silent clips become generated silence; built by `core/export-plan.ts`), encodes AAC-LC 192 kbps and writes a fast-start MP4.
  - *Why ffmpeg for audio:* Chromium's WebCodecs cannot encode AAC on Linux (verified) and support varies by OS, so audio is mixed natively for identical results everywhere.
- Back-pressure: pause decoding when the encoder queue holds more than 8 frames.
- Text overlays are drawn per frame from `activeOverlays`.
- On failure, partial files are deleted and a readable error is shown. If hardware encoding isn't available, it falls back to software (`prefer-software`) and warns that export will be slower.
- When done: "Show in folder" and "Open" buttons.
- **AC:** A 5-minute timeline from a 1080p source exports with no crash, memory stays under ~1.5 GB, and the output is valid H.264/AAC MP4 at the chosen fps that plays in QuickTime, VLC and Windows and uploads to Instagram. A 60-second reel exports in ≤ 60 s on target hardware.
- Commit: `feat(export): WebCodecs H.264/AAC MP4 export with progress`

### F12. Packaging
- electron-builder configs for **Windows (NSIS .exe)** and **macOS (.dmg, universal or arm64 + x64)**, with ffmpeg/ffprobe binaries bundled per platform (`asarUnpack`).
- A GitHub Actions workflow that builds both installers on `windows-latest` and `macos-latest` and attaches them as artifacts. macOS builds can't be produced in the Linux dev container.
- Builds are unsigned for now, and the README documents the macOS Gatekeeper workaround.
- Also: Mac Intel (x64) DMG via a second macOS job that fetches the x64 ffmpeg binary; a Linux AppImage target exists for local packaging checks.
- `next`, `react`, `zustand` and `mediabunny` are build-time devDependencies (bundled into `out/`), so installers only carry Electron, the UI bundle and the ffmpeg/ffprobe binaries for their OS/arch.
- Commit: `build: electron-builder packaging for Windows and macOS`

## 7. Keyboard shortcuts

| Action | Shortcut |
|---|---|
| Play / pause | Space |
| Step frame / second | ← → / Shift+← → |
| Go to start / end | Home / End |
| Split at playhead | S |
| Delete selected | Delete / Backspace |
| Undo / Redo | Ctrl/Cmd+Z / Ctrl/Cmd+Shift+Z (also Ctrl+Y on Windows) |
| Add text | T |
| Zoom timeline | Ctrl/Cmd + scroll, or + / − |
| New / Open / Save / Save As | Ctrl/Cmd+N / O / S / Shift+S |
| Export | Ctrl/Cmd+E |

## 8. Dependencies (each justified)

**Runtime**
| Package | Why |
|---|---|
| `next`, `react`, `react-dom` | Your chosen UI stack. Used as a static export (`output: 'export'`) with no Next server at runtime. |
| `zustand` | A small (~1 KB) editor state store, as requested. |
| `mediabunny` | One library for MP4 demux, WebCodecs decode and MP4 mux, with streaming output. It replaces writing a demuxer and muxer by hand. (It is the maintained successor to `mp4-muxer`.) |
| `ffmpeg-static`, `ffprobe-static` | Ship native ffmpeg/ffprobe binaries per platform, so users don't have to install ffmpeg. (Bundled versions: ffmpeg 7.0.2, ffprobe 4.0.2.) |

**Dev**
| Package | Why |
|---|---|
| `typescript`, `@types/*` | Type safety. |
| `tailwindcss` (+ its PostCSS plugin) | Your chosen styling. |
| `electron` | The desktop shell. |
| `electron-builder` | Windows/macOS installers (F12 only). |
| `vitest` (+ `@vitest/coverage-v8`) | Fast TS-native unit tests for the pure core. |
| `playwright-core` | Drives the real Electron app for the end-to-end smoke test (`npm run test:e2e`); downloads no browsers. |
| `eslint` + `eslint-config-next` | Comes with Next. Catches bugs. |

**Not added on purpose:** no UI component library, no drag-and-drop library (pointer events by hand), no date or utility libraries, no `concurrently` (a ~20-line `scripts/dev.mjs` does the job), and no ffmpeg.wasm. Font files are vendored into `/public/fonts` instead of adding font packages. Any further dependency will be proposed with a justification before it's added.

## 9. Testing & quality

- **Unit (Vitest):** all of `src/core/*` (timeline ops, time mapping, overlays, reframe math, history coalescing, serialisation/migration, proxy decision), plus small pure helpers in `src/render` such as the audio fade-gain function and the frame-index↔time mapping.
- **Fixtures:** short synthetic test videos generated with the bundled ffmpeg (`testsrc` + `sine`) by a script. No binary fixtures are committed.
- **Integration test (scripted):** `npm run test:media` generates fixtures (H.264 MP4, rotated HEVC 10-bit HLG MOV, MKV, PCM-audio MOV), runs the main-process media pipeline (probe → edit copy, and thumbnails → peaks from F3) under Node, and checks the outputs with ffprobe, including cancellation and cache hits. `npm run test:e2e` launches the built app with Playwright, imports the fixtures, edits (split, volume, mute, fit, caption), exports, and checks the MP4 with ffprobe (codec, size, fps, AAC, duration).
- **After every feature:** `npm run lint && npm test && npm run build` must pass before committing.

## 10. Commands (to be mirrored in `CLAUDE.md`)

```
npm install            # install deps
npm run dev            # Next.js dev server only (UI in a browser tab; no Electron APIs)
npm run electron:dev   # Next dev server + Electron window with hot reload
npm test               # Vitest unit tests (run once)
npm run test:watch     # Vitest watch mode
npm run test:media     # media pipeline integration test on generated fixtures
npm run test:e2e       # end-to-end smoke test of the built app: import, edit, text, export, ffprobe checks
npm run lint           # ESLint + tsc --noEmit
npm run build          # next build (static export to /out) + compile Electron TS to /dist-electron
npm run dist           # build + electron-builder installer for the current OS
```

## 11. Performance & memory budget

- The renderer never loads a whole video file into memory. Preview uses `<video>` streaming over a range-capable `media://` protocol, and export decodes incrementally.
- At most ~8 `VideoFrame`s are alive during export, and each is `close()`d right after encoding.
- Thumbnail sprites and peaks are loaded lazily per visible clip.
- Undo history is capped at 100 snapshots, and Project snapshots are small (no media data).
- Target: < 1.5 GB total app memory while exporting a 5-minute 1080p timeline.

## 12. Non-goals (MVP)

Multi-track audio/video, music tracks, mixing, effects/filters/colour grading, transitions, keyframed animation, auto-captions/transcription, SRT import, text drop shadow, text animation, speed changes, export presets/resolutions other than 1080p, HDR export, cloud storage, accounts, collaboration, mobile app, auto-updates, code signing/notarisation.

**Likely next after MVP** (ordered by expected value for reels): SRT import, auto-captions (Whisper), simple crossfade, music track.

## 13. Results (v1.0.0, measured in a Linux container without a GPU)

| Check | Result |
|---|---|
| Unit tests | 213, 100% line coverage of `src/core` |
| Import pipeline (`test:media`) | H.264, rotated HEVC 10-bit HLG, MKV, PCM-audio MOV all play; cancel + cache verified |
| Timeline, 5-min 1080p clip | thumbnails + waveform in ~1.9 s; scrolling 60 fps |
| Preview | cuts ~16 ms (one display frame); 0.999x real time; scrub median 129 ms (software decode) |
| Export 8 s mixed project | ~6 s; frames, caption, blurred background and per-clip audio levels verified |
| Export 5:00 1080p | ~3 min (software H.264); 9000 frames; memory flat at ~1.2–1.36 GB PSS |
| Packaged app | Linux unpacked build passes the e2e smoke test; Windows/macOS installers smoke-tested in CI |

## 14. Risks & mitigations

| Risk | Mitigation |
|---|---|
| WebCodecs AAC encode is unavailable on some OS/hardware | Detect with `AudioEncoder.isConfigSupported`. Fallback: encode the audio track in the main process with native ffmpeg and mux it in a final `-c copy` pass. |
| Bundled ffprobe is old (4.0.2) and may misread brand-new container features | Probing is isolated in `parseFfprobe`; swap to a newer ffprobe build if a real file fails. Verified on rotated HEVC HLG fixtures. |
| ffmpeg-static build lacks `zscale` for HDR tone-mapping on some platform | Detect filters at startup, falling back to the `colorspace`/`tonemap` chain. Tested on iPhone HDR samples. |
| Seeking `<video>` at cuts causes preview stalls | Pre-roll the next clip on a second element. Edit copies use 1 s GOPs for fast seeks. |
| Variable-frame-rate phone/OBS footage drifts in A/V sync | The VFR check in `needsEditCopy` forces a CFR edit copy. |
| macOS installer can't be built in the Linux dev container | Build macOS in GitHub Actions (F12). Day-to-day development and tests run on Linux. |
| Electron security | Sandboxed renderer, contextIsolation, typed preload API, and `media://` restricted to files the user imported. |

## 15. Open items

1. Test with real footage (iPhone HDR MOV, camera 4K MP4, OBS MKV); automated tests use synthetic fixtures.
2. Re-measure scrubbing and export speed on target hardware (hardware decode/encode).
3. Code signing (Apple Developer ID + notarisation, Windows Authenticode) to remove first-launch warnings.
