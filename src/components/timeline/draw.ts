"use client";
/**
 * Draws the visible part of the timeline (ruler, thumbnails, waveforms) onto a
 * viewport-sized canvas. Clip borders, labels and controls are DOM on top of it.
 */
import { formatRulerLabel, peakRange, rulerTicks, thumbnailSlots, waveDisplay } from "@/core/timeline-view";
import type { Clip, MediaAsset, MediaRuntime } from "@/core/types";
import { getPeaks, getSprite } from "./assets-cache";
import { RULER_H, THUMB_H, VIDEO_TOP, WAVE_H } from "./layout";

export interface DrawInput {
  width: number;
  height: number;
  scrollLeft: number;
  pxPerSec: number;
  clips: readonly Clip[];
  starts: readonly number[];
  assets: ReadonlyMap<string, MediaAsset>;
  media: Readonly<Record<string, MediaRuntime>>;
}

const COLORS = {
  ruler: "#15151c",
  tick: "#3a3a48",
  label: "#8b8b9a",
  clipBg: "#241f3d",
  waveBg: "#1a1730",
  wave: "#9b85ff",
};

export function drawTimeline(ctx: CanvasRenderingContext2D, input: DrawInput): void {
  const { width, height, scrollLeft, pxPerSec } = input;
  ctx.clearRect(0, 0, width, height);
  drawRuler(ctx, input);

  const viewStart = scrollLeft;
  const viewEnd = scrollLeft + width;
  input.clips.forEach((clip, i) => {
    const clipX = input.starts[i] * pxPerSec;
    const clipW = (clip.outSec - clip.inSec) * pxPerSec;
    if (clipX + clipW < viewStart || clipX > viewEnd) return;
    const runtime = input.media[clip.assetId];

    // Clip both drawing passes to this clip's rectangle.
    ctx.save();
    ctx.beginPath();
    ctx.rect(clipX - scrollLeft, VIDEO_TOP, clipW, THUMB_H + WAVE_H);
    ctx.clip();
    ctx.fillStyle = COLORS.clipBg;
    ctx.fillRect(clipX - scrollLeft, VIDEO_TOP, clipW, THUMB_H);
    ctx.fillStyle = COLORS.waveBg;
    ctx.fillRect(clipX - scrollLeft, VIDEO_TOP + THUMB_H, clipW, WAVE_H);
    if (runtime?.thumbnails) drawThumbnails(ctx, input, clip, clipX, clipW, runtime);
    if (runtime?.peaks) drawWaveform(ctx, input, clip, clipX, clipW, runtime);
    ctx.restore();
  });
}

function drawRuler(ctx: CanvasRenderingContext2D, { width, scrollLeft, pxPerSec }: DrawInput) {
  ctx.fillStyle = COLORS.ruler;
  ctx.fillRect(0, 0, width, RULER_H);
  const { majorStep, ticks } = rulerTicks(pxPerSec, scrollLeft / pxPerSec, (scrollLeft + width) / pxPerSec);
  ctx.fillStyle = COLORS.tick;
  for (const t of ticks) {
    const x = Math.round(t.sec * pxPerSec - scrollLeft) + 0.5;
    const h = t.major ? 10 : 5;
    ctx.fillRect(x, RULER_H - h, 1, h);
  }
  ctx.fillStyle = COLORS.label;
  ctx.font = "10px ui-monospace, Menlo, Consolas, monospace";
  ctx.textBaseline = "top";
  for (const t of ticks) {
    if (t.major) ctx.fillText(formatRulerLabel(t.sec, majorStep), Math.round(t.sec * pxPerSec - scrollLeft) + 4, 4);
  }
}

function drawThumbnails(
  ctx: CanvasRenderingContext2D,
  { scrollLeft, width, pxPerSec }: DrawInput,
  clip: Clip,
  clipX: number,
  clipW: number,
  runtime: MediaRuntime,
) {
  const sprite = runtime.thumbnails!;
  const img = getSprite(sprite.path);
  if (!img) return;
  const tileW = (sprite.tileW * THUMB_H) / sprite.tileH;
  const slots = thumbnailSlots({
    clipX,
    clipWidthPx: clipW,
    inSec: clip.inSec,
    pxPerSec,
    tileW,
    intervalSec: sprite.intervalSec,
    count: sprite.count,
    viewStartPx: scrollLeft,
    viewEndPx: scrollLeft + width,
  });
  for (const { x, index } of slots) {
    const sx = (index % sprite.columns) * sprite.tileW;
    const sy = Math.floor(index / sprite.columns) * sprite.tileH;
    ctx.drawImage(img, sx, sy, sprite.tileW, sprite.tileH, x - scrollLeft, VIDEO_TOP, tileW, THUMB_H);
  }
}

function drawWaveform(
  ctx: CanvasRenderingContext2D,
  { scrollLeft, width, pxPerSec }: DrawInput,
  clip: Clip,
  clipX: number,
  clipW: number,
  runtime: MediaRuntime,
) {
  const file = runtime.peaks!;
  const data = getPeaks(file.path);
  if (!data) return;
  const mid = VIDEO_TOP + THUMB_H + WAVE_H / 2;
  const half = WAVE_H / 2 - 2;
  const from = Math.max(0, Math.floor(scrollLeft - clipX));
  const to = Math.min(Math.ceil(clipW), Math.ceil(scrollLeft + width - clipX));
  ctx.fillStyle = COLORS.wave;
  const gain = clip.muted ? 0 : clip.volume;
  for (let px = from; px < to; px++) {
    const s0 = clip.inSec + px / pxPerSec;
    const { min, max } = peakRange(data, file.peaksPerSec, s0, s0 + 1 / pxPerSec);
    const top = mid - waveDisplay(max * gain) * half;
    const bottom = mid - waveDisplay(min * gain) * half;
    ctx.fillRect(clipX + px - scrollLeft, top, 1, Math.max(1, bottom - top));
  }
}
