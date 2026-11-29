// Integration test for the main-process media pipeline (no Electron needed):
// generate fixtures -> ffprobe -> edit-copy decision -> edit copy -> verify output.
// Usage: npm run test:media   (runs `tsc -p tsconfig.electron.json` first)
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { generateFixtures } from "./fixtures.mjs";

const require = createRequire(import.meta.url);
const { probeFile } = require("../dist-electron/electron/media/probe.js");
const { createEditCopy } = require("../dist-electron/electron/media/edit-copy.js");
const { needsEditCopy } = require("../dist-electron/src/core/proxy.js");

const fixtures = generateFixtures(path.resolve(".fixtures"));
const cacheDir = mkdtempSync(path.join(os.tmpdir(), "reelcut-cache-"));

const expectations = {
  "h264-1080p30.mp4": { needed: false, size: [1920, 1080] },
  "hevc-hlg-rotated.mov": { needed: true, size: [1440, 2560], copySize: [1080, 1920] },
  "h264-720p.mkv": { needed: true, size: [1280, 720], copySize: [1280, 720] },
  "h264-pcm.mov": { needed: true, size: [1920, 1080], copySize: [1920, 1080] },
};

let failures = 0;
for (const [name, exp] of Object.entries(expectations)) {
  const input = path.join(fixtures, name);
  try {
    const probe = await probeFile(input);
    const decision = needsEditCopy(probe);
    assert.deepEqual([probe.width, probe.height], exp.size, "display size");
    assert.equal(decision.needed, exp.needed, `edit copy needed (${decision.reasons.join(", ")})`);
    let detail = "plays directly";
    if (decision.needed) {
      let lastProgress = 0;
      const started = Date.now();
      const out = await createEditCopy(input, probe, cacheDir, { onProgress: (f) => (lastProgress = f) });
      const copy = await probeFile(out);
      assert.equal(copy.videoCodec, "h264");
      assert.equal(copy.pixFmt, "yuv420p");
      assert.equal(copy.colorTransfer, "bt709");
      assert.deepEqual([copy.width, copy.height], exp.copySize, "edit copy size");
      assert.equal(copy.audioCodec, "aac");
      assert.ok(Math.abs(copy.durationSec - probe.durationSec) < 0.1, "duration preserved");
      assert.equal(needsEditCopy(copy).needed, false, `edit copy still needs a copy: ${needsEditCopy(copy).reasons}`);
      assert.equal(lastProgress, 1, "progress reached 100%");
      // Second call is a cache hit.
      const t = Date.now();
      assert.equal(await createEditCopy(input, probe, cacheDir), out);
      assert.ok(Date.now() - t < 1000, "cache hit is fast");
      detail = `edit copy in ${Date.now() - started} ms (${decision.reasons.join(", ")})`;
    }
    console.log(`  ✓ ${name}: ${detail}`);
  } catch (err) {
    failures++;
    console.error(`  ✗ ${name}: ${err.message}`);
  }
}

// Cancellation leaves no partial file behind.
try {
  const input = path.join(fixtures, "hevc-hlg-rotated.mov");
  const probe = await probeFile(input);
  const cancelDir = mkdtempSync(path.join(os.tmpdir(), "reelcut-cancel-"));
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 50);
  await assert.rejects(createEditCopy(input, probe, cancelDir, { signal: controller.signal }), { name: "CancelledError" });
  const { readdirSync } = await import("node:fs");
  assert.deepEqual(readdirSync(cancelDir), [], "no files left after cancel");
  rmSync(cancelDir, { recursive: true, force: true });
  console.log("  ✓ cancel removes partial output");
} catch (err) {
  failures++;
  console.error(`  ✗ cancel: ${err.message}`);
}

// Unreadable file gives a ProbeError.
try {
  await assert.rejects(probeFile(path.resolve("package.json")), { name: "ProbeError" });
  console.log("  ✓ non-video file is rejected");
} catch (err) {
  failures++;
  console.error(`  ✗ non-video: ${err.message}`);
}

rmSync(cacheDir, { recursive: true, force: true });
if (failures) {
  console.error(`${failures} media test(s) failed`);
  process.exit(1);
}
console.log("All media tests passed");
