// End-to-end smoke test of the built desktop app (Electron + Playwright):
// import -> split -> volume/mute/fit -> text overlay -> export -> verify the MP4 with ffprobe.
// Usage: npm run test:e2e   (Linux without a display: xvfb-run -a npm run test:e2e)
//        REELCUT_EXECUTABLE=release/linux-unpacked/reelcut node e2e/smoke.cjs   (test a packaged build)
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { _electron } = require("playwright-core");

const root = path.resolve(__dirname, "..");
const fx = (n) => path.join(root, ".fixtures", n);
const ffprobe = require("ffprobe-static").path;

function probe(file) {
  const r = spawnSync(ffprobe, ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", file], { encoding: "utf8" });
  return JSON.parse(r.stdout);
}

(async () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "reelcut-e2e-")), "smoke.mp4");
  // REELCUT_EXECUTABLE=<path to packaged app binary> tests an installed/packaged build instead of the dev build.
  const packaged = process.env.REELCUT_EXECUTABLE;
  const app = await _electron.launch({
    executablePath: packaged || require("electron"),
    args: [...(packaged ? [] : [root]), ...(process.platform === "linux" ? ["--no-sandbox"] : [])],
  });
  const win = await app.firstWindow();
  const errors = [];
  win.on("pageerror", (e) => errors.push(e.message));
  await win.waitForSelector("text=ReelCut");
  await app.evaluate(({ dialog }, { files, out }) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: files });
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: out });
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false }); // "Don't Save" on close
  }, { files: ["h264-1080p30.mp4", "hevc-hlg-rotated.mov", "h264-720p.mkv", "h264-pcm.mov"].map(fx), out });

  // Import (the HEVC/HDR, MKV and PCM files get edit copies)
  await win.click("text=Import videos…");
  await win.waitForFunction(() => {
    const els = [...document.querySelectorAll("[data-status]")];
    return els.length === 4 && els.every((e) => e.dataset.status === "ready");
  }, null, { timeout: 120000 });

  // Edit: split at 1 s, 150% volume on clip 1, mute + fit on the MKV clip, add a caption
  const clickClip = async (i) => {
    const b = await win.locator("[data-clip-id]").nth(i).boundingBox();
    await win.mouse.click(b.x + b.width / 2, b.y + 50);
  };
  await win.keyboard.press("Shift+ArrowRight");
  await win.keyboard.press("s");
  assert.equal(await win.locator("[data-clip-id]").count(), 5, "split adds a clip");
  await clickClip(0);
  await win.locator('[aria-label="Volume"]').fill("1.5");
  await clickClip(3);
  await win.check('[aria-label="Mute clip"]');
  await win.click('[data-testid=inspector] button:has-text("Fit")');
  await win.keyboard.press("Escape");
  await win.keyboard.press("Home");
  await win.keyboard.press("t");
  await win.fill('[aria-label="Overlay text"]', "Smoke test");
  await win.click('button:has-text("Caption box")');
  await win.keyboard.press("Escape");

  // Export
  const started = Date.now();
  await win.click('button:has-text("Export…")');
  // Poll the dialog (simple and robust) until it reports done or failed.
  let dialogText = "";
  while (Date.now() - started < 300000) {
    dialogText = await win.evaluate(() => document.querySelector("[data-testid=export-dialog]")?.textContent ?? "");
    if (/Export finished|Export failed/.test(dialogText)) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.match(dialogText, /Export finished/, `export did not finish: ${dialogText.slice(0, 200)}`);
  const seconds = (Date.now() - started) / 1000;

  const info = probe(out);
  const v = info.streams.find((s) => s.codec_type === "video");
  const a = info.streams.find((s) => s.codec_type === "audio");
  assert.equal(v.codec_name, "h264");
  assert.equal(`${v.width}x${v.height}`, "1080x1920");
  assert.equal(v.r_frame_rate, "30/1");
  assert.equal(a.codec_name, "aac");
  assert.equal(Number(a.sample_rate), 48000);
  assert.ok(Math.abs(Number(info.format.duration) - 8.03) < 0.1, `duration ${info.format.duration}`);
  assert.deepEqual(errors, [], "no page errors");

  console.log(`✓ smoke test passed: exported 8 s in ${seconds.toFixed(1)} s -> ${out}`);
  // Quitting with unsaved changes goes through the (mocked) "Don't Save" prompt; it must still exit.
  const exited = await Promise.race([app.close().then(() => true), new Promise((r) => setTimeout(() => r(false), 20000))]);
  assert.ok(exited, "app did not quit after the unsaved-changes prompt");
  process.exit(0);
})().catch((err) => {
  console.error("✗ smoke test failed:", err.message);
  process.exit(1);
});
