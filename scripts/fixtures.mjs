// Generates short synthetic test videos with the bundled ffmpeg.
// Usage: node scripts/fixtures.mjs [outDir]   (default: .fixtures/)
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const ffmpeg = require("ffmpeg-static");

const LAVFI_AUDIO = ["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000"];

/** name -> ffmpeg args (output path appended). Each clip is 2 s. */
export const FIXTURES = {
  // Plays directly: no edit copy.
  "h264-1080p30.mp4": [
    "-f", "lavfi", "-i", "testsrc2=size=1920x1080:rate=30", ...LAVFI_AUDIO,
    "-t", "2", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
  ],
  // iPhone-like: HEVC 10-bit HLG, 2560x1440, portrait via rotation metadata (added in a 2nd pass).
  "hevc-hlg-rotated.mov": "rotated",
  // OBS-like MKV.
  "h264-720p.mkv": [
    "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30", ...LAVFI_AUDIO,
    "-t", "2", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
  ],
  // Camera-like MOV with PCM audio.
  "h264-pcm.mov": [
    "-f", "lavfi", "-i", "testsrc2=size=1920x1080:rate=25", ...LAVFI_AUDIO,
    "-t", "2", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "pcm_s16le", "-shortest",
  ],
};

function ff(args) {
  const r = spawnSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr}`);
}

export function generateFixtures(outDir) {
  mkdirSync(outDir, { recursive: true });
  for (const [name, args] of Object.entries(FIXTURES)) {
    const out = path.join(outDir, name);
    if (existsSync(out)) continue;
    if (args === "rotated") {
      const tmp = path.join(outDir, "_hevc-landscape.mov");
      ff([
        "-f", "lavfi", "-i", "testsrc2=size=2560x1440:rate=30", ...LAVFI_AUDIO,
        "-t", "2", "-c:v", "libx265", "-preset", "ultrafast", "-pix_fmt", "yuv420p10le",
        "-x265-params", "log-level=error",
        "-color_primaries", "bt2020", "-color_trc", "arib-std-b67", "-colorspace", "bt2020nc",
        "-tag:v", "hvc1", "-c:a", "aac", "-shortest", tmp,
      ]);
      ff(["-display_rotation", "90", "-i", tmp, "-c", "copy", out]);
    } else {
      ff([...args, out]);
    }
  }
  return outDir;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = generateFixtures(path.resolve(process.argv[2] ?? ".fixtures"));
  console.log(`Fixtures in ${dir}`);
}
