/** Pure builders for the ffmpeg commands that make timeline thumbnails and waveform audio. */
import { thumbnailPlan } from "./timeline-view";

export const THUMB_TILE_H = 90;
export const THUMB_COLUMNS = 20;
/** Waveform analysis sample rate (mono). */
export const PEAKS_SAMPLE_RATE = 8000;

export interface SpriteLayout {
  intervalSec: number;
  count: number;
  columns: number;
  rows: number;
  tileW: number;
  tileH: number;
}

export function spriteLayout(durationSec: number, width: number, height: number): SpriteLayout {
  const { intervalSec, count } = thumbnailPlan(durationSec);
  const tileH = THUMB_TILE_H;
  const tileW = Math.max(2, Math.round((tileH * width) / height / 2) * 2);
  const columns = Math.min(THUMB_COLUMNS, count);
  return { intervalSec, count, columns, rows: Math.ceil(count / columns), tileW, tileH };
}

/**
 * Decode keyframes only (fast; edit copies have a keyframe every second; with sparser
 * keyframes the fps filter repeats the nearest one), sample one
 * frame per interval and tile them into a single JPEG sprite.
 */
export function thumbnailArgs(inputPath: string, outputPath: string, layout: SpriteLayout): string[] {
  const vf = [
    // eof_action=pass: emit the last frame even when the clip has a single keyframe.
    `fps=1/${layout.intervalSec}:eof_action=pass`,
    `scale=${layout.tileW}:${layout.tileH}:flags=fast_bilinear`,
    `tile=${layout.columns}x${layout.rows}`,
  ].join(",");
  return [
    "-hide_banner", "-nostats", "-y",
    "-skip_frame", "nokey",
    "-i", inputPath,
    "-map", "0:v:0", "-an",
    "-vf", vf,
    "-frames:v", "1",
    "-q:v", "5",
    outputPath,
  ];
}

/** Decode the first audio track to mono 16-bit PCM on stdout. */
export function peaksAudioArgs(inputPath: string): string[] {
  return [
    "-hide_banner", "-nostats",
    "-i", inputPath,
    "-map", "0:a:0", "-vn",
    "-ac", "1", "-ar", String(PEAKS_SAMPLE_RATE),
    "-f", "s16le", "-acodec", "pcm_s16le",
    "pipe:1",
  ];
}
