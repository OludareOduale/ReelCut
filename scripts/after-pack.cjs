// electron-builder afterPack hook: drop the ffprobe binary for the other macOS CPU
// architecture (ffprobe-static ships both; each is ~65 MB).
const fs = require("node:fs");
const path = require("node:path");

const ARCH_NAMES = { 1: "x64", 3: "arm64" }; // electron-builder Arch enum

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "darwin") return;
  const arch = ARCH_NAMES[context.arch];
  if (!arch) return;
  const appName = `${context.packager.appInfo.productFilename}.app`;
  const bin = path.join(context.appOutDir, appName, "Contents", "Resources", "app.asar.unpacked", "node_modules", "ffprobe-static", "bin", "darwin");
  for (const dir of ["x64", "arm64"]) {
    if (dir !== arch) fs.rmSync(path.join(bin, dir), { recursive: true, force: true });
  }
};
