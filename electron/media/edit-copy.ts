/**
 * Creates cached H.264 SDR "edit copies" for files Chromium can't play well.
 * Copies live in `<cacheDir>/<key>.mp4`; the key depends on path, size and mtime,
 * so re-importing an unchanged file reuses its copy.
 */
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { editCopyArgs, parseProgress } from "../../src/core/ffmpeg-args";
import type { ProbeInfo } from "../../src/core/proxy";
import { ffmpegPath } from "./binaries";
import { lastErrorLine, run } from "./run";

let zscaleAvailable: Promise<boolean> | null = null;

/** Whether the bundled ffmpeg has the zscale filter (needed for good HDR tone-mapping). */
export function hasZscale(): Promise<boolean> {
  zscaleAvailable ??= run(ffmpegPath(), ["-hide_banner", "-filters"])
    .then((r) => /\bzscale\b/.test(r.stdout))
    .catch(() => false);
  return zscaleAvailable;
}

/** Cache key for files derived from `inputPath`; changes when the file changes. */
export async function cacheKey(inputPath: string, kind: string): Promise<string> {
  const stat = await fs.stat(inputPath);
  return createHash("sha1")
    .update(`${path.resolve(inputPath)}|${stat.size}|${stat.mtimeMs}|${kind}`)
    .digest("hex");
}

export async function createEditCopy(
  inputPath: string,
  probe: ProbeInfo,
  cacheDir: string,
  opts: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
): Promise<string> {
  await fs.mkdir(cacheDir, { recursive: true });
  const output = path.join(cacheDir, `${await cacheKey(inputPath, "edit-copy-v1")}.mp4`);
  try {
    await fs.access(output);
    opts.onProgress?.(1);
    return output; // cache hit
  } catch {
    // not cached yet
  }

  // Write to a temporary name and rename when done so a cancelled or crashed
  // conversion never leaves a broken file that looks like a cache hit.
  const partial = `${output}.part`;
  const args = editCopyArgs(probe, inputPath, partial, { zscale: await hasZscale() });
  try {
    const result = await run(ffmpegPath(), args, {
      signal: opts.signal,
      onStdout: (chunk) => {
        const { outTimeSec, done } = parseProgress(chunk);
        if (outTimeSec !== undefined) opts.onProgress?.(Math.min(outTimeSec / probe.durationSec, 0.999));
        if (done) opts.onProgress?.(1);
      },
    });
    if (result.code !== 0) throw new Error(`Conversion failed (${lastErrorLine(result.stderr)}).`);
    await fs.rename(partial, output);
    return output;
  } catch (err) {
    await fs.rm(partial, { force: true });
    throw err;
  }
}
