// Runs the Next.js dev server and an Electron window pointed at it.
// Usage: npm run electron:dev
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PORT = process.env.PORT ?? "3000";
const DEV_URL = `http://localhost:${PORT}`;
const children = [];

function run(cmd, args, env = {}) {
  const child = spawn(cmd, args, { stdio: "inherit", env: { ...process.env, ...env } });
  children.push(child);
  return child;
}

function shutdown(code = 0) {
  for (const c of children) if (!c.killed) c.kill();
  process.exit(code);
}
process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

const tsc = spawnSync(process.execPath, [require.resolve("typescript/bin/tsc"), "-p", "tsconfig.electron.json"], { stdio: "inherit" });
if (tsc.status !== 0) process.exit(tsc.status ?? 1);

run(process.execPath, [require.resolve("next/dist/bin/next"), "dev", "-p", PORT]);

async function waitForServer(url, timeoutMs = 60_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

await waitForServer(DEV_URL);
const electronBin = require("electron");
const electron = run(electronBin, ["."], { ELECTRON_DEV_URL: DEV_URL });
electron.on("exit", (code) => shutdown(code ?? 0));
