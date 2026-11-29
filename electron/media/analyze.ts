/**
 * Timeline analysis: a thumbnail sprite and waveform peaks per media file, cached
 * in `<cacheDir>` next to the edit copies. Plain Node (no Electron imports).
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { PEAKS_SAMPLE_RATE, peaksAudioArgs, spriteLayout, thumbnailArgs } from "../../src/core/ffmpeg-analysis";
import { PEAKS_PER_SEC, computePeaks } from "../../src/core/timeline-view";
import type { PeaksFile, ThumbnailSprite } from "../../src/core/types";
import { ffmpegPath } from "./binaries";
import { cacheKey } from "./edit-copy";
import { lastErrorLine, run, runBinary } from "./run";

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function generateThumbnails(
  inputPath: string,
  info: { durationSec: number; width: number; height: number },
  cacheDir: string,
  signal?: AbortSignal,
): Promise<ThumbnailSprite> {
  const layout = spriteLayout(info.durationSec, info.width, info.height);
  await fs.mkdir(cacheDir, { recursive: true });
  const out = path.join(cacheDir, `${await cacheKey(inputPath, "thumbs-v2")}.jpg`);
  const sprite: ThumbnailSprite = {
    path: out,
    intervalSec: layout.intervalSec,
    count: layout.count,
    columns: layout.columns,
    tileW: layout.tileW,
    tileH: layout.tileH,
  };
  if (await exists(out)) return sprite;
  const partial = `${out}.part.jpg`;
  try {
    const r = await run(ffmpegPath(), thumbnailArgs(inputPath, partial, layout), { signal });
    if (r.code !== 0) throw new Error(`Thumbnails failed (${lastErrorLine(r.stderr)}).`);
    await fs.rename(partial, out);
    return sprite;
  } catch (err) {
    await fs.rm(partial, { force: true });
    throw err;
  }
}

/** Writes interleaved Float32 [min,max] peaks. Returns null when the file has no audio. */
export async function generatePeaks(
  inputPath: string,
  hasAudio: boolean,
  cacheDir: string,
  signal?: AbortSignal,
): Promise<PeaksFile | null> {
  if (!hasAudio) return null;
  await fs.mkdir(cacheDir, { recursive: true });
  const out = path.join(cacheDir, `${await cacheKey(inputPath, "peaks-v1")}.f32`);
  const result: PeaksFile = { path: out, peaksPerSec: PEAKS_PER_SEC };
  if (await exists(out)) return result;
  const r = await runBinary(ffmpegPath(), peaksAudioArgs(inputPath), { signal });
  if (r.code !== 0) throw new Error(`Waveform failed (${lastErrorLine(r.stderr)}).`);
  // Copy into a fresh, 2-byte-aligned buffer (Node Buffers can start at odd offsets).
  const usable = r.stdout.byteLength - (r.stdout.byteLength % 2);
  const aligned = new ArrayBuffer(usable);
  new Uint8Array(aligned).set(r.stdout.subarray(0, usable));
  const samples = new Int16Array(aligned); // s16le; all supported platforms are little-endian
  const peaks = computePeaks(samples, PEAKS_SAMPLE_RATE, PEAKS_PER_SEC);
  const partial = `${out}.part`;
  await fs.writeFile(partial, Buffer.from(peaks.buffer, peaks.byteOffset, peaks.byteLength));
  await fs.rename(partial, out);
  return result;
}
