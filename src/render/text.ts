/** Canvas drawing for text overlays, using the pure layout from core/text-layout. */
import { layoutText, type MeasureText, type Rect, type TextLayout } from "@/core/text-layout";
import type { TextOverlay } from "@/core/types";

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function measurerFor(ctx: Ctx2D): MeasureText {
  return (text, font) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  };
}

let measureCtx: Ctx2D | null = null;

/** A measurer backed by a private canvas (for hit-testing outside of drawing). */
export function sharedMeasurer(): MeasureText {
  if (!measureCtx) {
    const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(1, 1) : document.createElement("canvas");
    measureCtx = c.getContext("2d") as Ctx2D;
  }
  return measurerFor(measureCtx);
}

function hexToRgba(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const n = m ? parseInt(m[1], 16) : 0;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function roundedRect(ctx: Ctx2D, r: Rect, radius: number) {
  const rad = Math.max(0, Math.min(radius, r.w / 2, r.h / 2));
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, rad);
}

export function drawOverlay(ctx: Ctx2D, overlay: TextOverlay, out: { w: number; h: number }): TextLayout {
  const layout = layoutText(overlay, out.w, out.h, measurerFor(ctx));
  ctx.save();
  if (layout.boxRect) {
    ctx.fillStyle = hexToRgba(overlay.box.color, overlay.box.opacity);
    roundedRect(ctx, layout.boxRect, overlay.box.radiusPx);
    ctx.fill();
  }
  ctx.font = layout.font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (overlay.outline.enabled && overlay.outline.widthPx > 0) {
    // The stroke is centred on the glyph edge, so double the width; round joins keep letters smooth.
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    ctx.lineWidth = overlay.outline.widthPx * 2;
    ctx.strokeStyle = overlay.outline.color;
    for (const line of layout.lines) ctx.strokeText(line.text, line.cx, line.cy);
  }
  ctx.fillStyle = overlay.color;
  for (const line of layout.lines) ctx.fillText(line.text, line.cx, line.cy);
  ctx.restore();
  return layout;
}

/** Bounding rectangle used for selecting/dragging an overlay in the preview. */
export function overlayHitRect(overlay: TextOverlay, out: { w: number; h: number }): Rect {
  const layout = layoutText(overlay, out.w, out.h, sharedMeasurer());
  const r = layout.boxRect ?? layout.textRect;
  const pad = overlay.outline.enabled ? overlay.outline.widthPx : 0;
  return { x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad };
}
