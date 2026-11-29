/**
 * Pure helpers for drawing the timeline: ruler ticks, zoom, thumbnail slots and
 * waveform peaks. Distances are in CSS pixels; times in seconds.
 */

export const MIN_PX_PER_SEC = 2;
export const MAX_PX_PER_SEC = 400;
export const DEFAULT_PX_PER_SEC = 40;

export function clampZoom(pxPerSec: number): number {
  return Math.min(Math.max(pxPerSec, MIN_PX_PER_SEC), MAX_PX_PER_SEC);
}

/** Zoom that fits `durationSec` into `widthPx` (clamped). */
export function fitZoom(durationSec: number, widthPx: number): number {
  if (durationSec <= 0 || widthPx <= 0) return DEFAULT_PX_PER_SEC;
  return clampZoom(widthPx / durationSec);
}

/**
 * Zoom by `factor` keeping the time under `anchorPx` (relative to the viewport's
 * left edge) fixed on screen. Returns the new zoom and scroll position.
 */
export function zoomAround(
  pxPerSec: number,
  factor: number,
  anchorPx: number,
  scrollLeft: number,
): { pxPerSec: number; scrollLeft: number } {
  const next = clampZoom(pxPerSec * factor);
  const anchorSec = (scrollLeft + anchorPx) / pxPerSec;
  return { pxPerSec: next, scrollLeft: Math.max(0, anchorSec * next - anchorPx) };
}

const TICK_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
/** Labelled ticks are at least this far apart. */
export const MIN_MAJOR_SPACING_PX = 80;

export interface RulerTick {
  sec: number;
  major: boolean;
}

/** Ticks for the visible time range. Majors get labels; there are 5 minor steps per major. */
export function rulerTicks(pxPerSec: number, startSec: number, endSec: number): { majorStep: number; ticks: RulerTick[] } {
  const majorStep = TICK_STEPS.find((s) => s * pxPerSec >= MIN_MAJOR_SPACING_PX) ?? TICK_STEPS[TICK_STEPS.length - 1];
  const minorStep = majorStep / 5;
  const ticks: RulerTick[] = [];
  const first = Math.max(0, Math.floor(startSec / minorStep));
  const last = Math.ceil(endSec / minorStep);
  for (let i = first; i <= last; i++) {
    // Work in integer minor-step units to avoid float drift.
    ticks.push({ sec: Math.round(i * minorStep * 1000) / 1000, major: i % 5 === 0 });
  }
  return { majorStep, ticks };
}

/** Label for a ruler tick: "m:ss", or "m:ss.d" for sub-second steps. */
export function formatRulerLabel(sec: number, majorStep: number): string {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  const whole = Math.floor(s + 1e-6);
  const base = `${m}:${String(whole).padStart(2, "0")}`;
  if (majorStep >= 1) return base;
  return `${base}.${Math.round((s - whole) * 10) % 10}`;
}

export interface ThumbnailPlan {
  intervalSec: number;
  count: number;
}

export const MAX_THUMBNAILS = 300;

/**
 * About one thumbnail every 2 s, at most 300 per asset. ffmpeg's fps filter emits
 * frames at t = 0, interval, 2*interval, ... so only floor(duration / interval)
 * frames are guaranteed; asking for more would leave blank tiles in the sprite.
 */
export function thumbnailPlan(durationSec: number): ThumbnailPlan {
  const intervalSec = Math.max(2, durationSec / MAX_THUMBNAILS);
  return { intervalSec, count: Math.max(1, Math.floor(durationSec / intervalSec + 1e-9)) };
}

/**
 * Thumbnail tiles to draw for one clip. `clipX` is the clip's left edge in timeline px,
 * the visible window is [viewStartPx, viewEndPx). Each slot is `tileW` px wide and
 * shows the thumbnail nearest to the source time at the slot's left edge.
 */
export function thumbnailSlots(params: {
  clipX: number;
  clipWidthPx: number;
  inSec: number;
  pxPerSec: number;
  tileW: number;
  intervalSec: number;
  count: number;
  viewStartPx: number;
  viewEndPx: number;
}): { x: number; index: number }[] {
  const { clipX, clipWidthPx, inSec, pxPerSec, tileW, intervalSec, count, viewStartPx, viewEndPx } = params;
  if (tileW <= 0 || count <= 0) return [];
  const from = Math.max(0, Math.floor((viewStartPx - clipX) / tileW));
  const to = Math.min(Math.ceil(clipWidthPx / tileW), Math.ceil((viewEndPx - clipX) / tileW));
  const slots: { x: number; index: number }[] = [];
  for (let k = from; k < to; k++) {
    const x = clipX + k * tileW;
    const sourceSec = inSec + (k * tileW) / pxPerSec;
    const index = Math.min(count - 1, Math.max(0, Math.round(sourceSec / intervalSec)));
    slots.push({ x, index });
  }
  return slots;
}

/** Number of peak buckets per second stored for waveforms. */
export const PEAKS_PER_SEC = 100;

/**
 * Reduce 16-bit mono PCM to interleaved [min, max] pairs (normalised to -1..1),
 * one pair per `sampleRate / peaksPerSec` samples.
 */
export function computePeaks(samples: Int16Array, sampleRate: number, peaksPerSec = PEAKS_PER_SEC): Float32Array {
  const bucket = Math.max(1, Math.round(sampleRate / peaksPerSec));
  const n = Math.ceil(samples.length / bucket);
  const out = new Float32Array(n * 2);
  for (let b = 0; b < n; b++) {
    let min = 0;
    let max = 0;
    const end = Math.min(samples.length, (b + 1) * bucket);
    for (let i = b * bucket; i < end; i++) {
      const v = samples[i];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    out[b * 2] = min / 32768;
    out[b * 2 + 1] = max / 32767;
  }
  return out;
}

/** Min/max of the peaks covering source time [startSec, endSec). Returns zeros outside the data. */
export function peakRange(
  peaks: Float32Array,
  peaksPerSec: number,
  startSec: number,
  endSec: number,
): { min: number; max: number } {
  const buckets = peaks.length / 2;
  const from = Math.max(0, Math.floor(startSec * peaksPerSec));
  const to = Math.min(buckets, Math.max(from + 1, Math.ceil(endSec * peaksPerSec)));
  let min = 0;
  let max = 0;
  for (let b = from; b < to; b++) {
    if (peaks[b * 2] < min) min = peaks[b * 2];
    if (peaks[b * 2 + 1] > max) max = peaks[b * 2 + 1];
  }
  return { min, max };
}

/**
 * Display curve for waveform amplitudes (-1..1): square-root scaling so quiet
 * speech is still visible without loud parts clipping.
 */
export function waveDisplay(v: number): number {
  return Math.sign(v) * Math.sqrt(Math.min(1, Math.abs(v)));
}
