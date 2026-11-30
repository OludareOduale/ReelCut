# ReelCut

A simple, fast desktop video editor for short-form vertical video: Instagram reels, sermon clips and other talking-head content.
Trim, split and reorder clips, reframe to 9:16 / 1:1 / 16:9, add captions and text, and export a 1080p MP4.
Everything runs on your computer; videos are never uploaded.

## Download & install

Get the latest installer from the **[Releases page](https://github.com/OludareOduale/ReelCut/releases/latest)**:

| Your computer | File |
|---|---|
| Windows 10/11 (64-bit) | `ReelCut-…-windows-x64-setup.exe` |
| Mac with Apple silicon (M1–M4) | `ReelCut-…-mac-arm64.dmg` |
| Mac with Intel processor | `ReelCut-…-mac-x64.dmg` |

The app isn't code-signed yet, so the first launch needs one extra click:

- **Windows:** if SmartScreen says "Windows protected your PC", click **More info → Run anyway**. The installer adds a desktop shortcut.
- **macOS:** open the DMG and drag **ReelCut** into **Applications**. The first time, right-click ReelCut → **Open** → **Open**.
  On macOS 15 or later, if that doesn't offer "Open": try to open it once, then go to **System Settings → Privacy & Security** and click **Open Anyway**.

## Using ReelCut

1. **Import:** drag videos (MP4, MOV, M4V, MKV) onto the window, or click **Import…**. iPhone HEVC/HDR, 4K and MKV files are converted to an editing copy automatically (progress shows on the clip).
2. **Edit on the timeline:**
   - Drag a clip's edges to trim; press **S** to split at the playhead; select a clip and press **Delete** to remove it.
   - Drag a clip to reorder it. **Ctrl/Cmd+Z** undoes, **Ctrl/Cmd+Shift+Z** (or Ctrl+Y) redoes.
   - Ctrl/Cmd+scroll zooms the timeline; **Fit** shows everything.
3. **Frame it:** choose 9:16, 1:1 or 16:9 in the right-hand panel. Select a clip, then drag inside the preview to pan and scroll to zoom (double-click resets). Space that the video doesn't fill shows a blurred copy, or a colour of your choice.
4. **Text & captions:** press **T** (or **Add text**). Type in the panel, pick a font, size and colour, and try the **Outlined** or **Caption box** presets. Drag the text in the preview; drag its bar on the text track to change when it appears. **Safe zone** shows the area Instagram's buttons don't cover.
5. **Audio:** select a clip to change its volume (0–200%) or mute it.
6. **Export:** **Export…** (Ctrl/Cmd+E) writes a 1080p H.264 MP4 at 30 or 60 fps.
7. **Save:** **Ctrl/Cmd+S** saves a `.reelcut` project file (your videos stay where they are). Unsaved work is autosaved every 30 s and offered back after a crash.

| Shortcut | Action |
|---|---|
| Space | Play / pause |
| ← / → | Previous / next frame (Shift: 1 second) |
| Home / End | Go to start / end |
| S | Split at playhead |
| T | Add text |
| Delete | Delete selected clip or text |
| Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z | Undo, redo |
| Ctrl/Cmd+N / O / S / Shift+S | New, open, save, save as |
| Ctrl/Cmd+I / E | Import, export |

## For developers

See [SPEC.md](SPEC.md) for the product specification and [CLAUDE.md](CLAUDE.md) for the exact commands. Quick start:

```bash
npm install
npm run electron:dev
```

Installers are built by GitHub Actions (`.github/workflows/release.yml`) when the `release` branch or a `v*` tag is pushed; the version comes from `package.json`.

Bundled fonts (Inter, Montserrat, Bebas Neue, Merriweather) are under the SIL Open Font License; see `public/fonts`.
ffmpeg/ffprobe binaries come from `ffmpeg-static` / `ffprobe-static` (GPL builds).
