/**
 * Pure reframe math: how a source video is scaled/positioned into the output frame.
 *
 * zoom = 1 means "fit" (whole source visible). fillZoom() is the zoom at which the
 * source exactly covers the frame. Allowed range: [1, 4 * fillZoom].
 * offsetX/offsetY in [-1, 1] slide the image between its two extreme positions
 * (-1 = left/top edges aligned, 0 = centred, 1 = right/bottom edges aligned), so the
 * image can never be panned past the edge of the frame when it covers it.
 */
import type { AspectRatio, Reframe } from "./types";

export interface Size {
  w: number;
  h: number;
}

export const MAX_ZOOM_OVER_FILL = 4;

export function outputSize(aspect: AspectRatio): Size {
  switch (aspect) {
    case "9:16":
      return { w: 1080, h: 1920 };
    case "1:1":
      return { w: 1080, h: 1080 };
    case "16:9":
      return { w: 1920, h: 1080 };
  }
}

function fitScale(src: Size, out: Size): number {
  return Math.min(out.w / src.w, out.h / src.h);
}

export function fillZoom(src: Size, out: Size): number {
  return Math.max(out.w / src.w, out.h / src.h) / fitScale(src, out);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

export function clampReframe(src: Size, out: Size, r: Reframe): Reframe {
  return {
    zoom: clamp(r.zoom, 1, MAX_ZOOM_OVER_FILL * fillZoom(src, out)),
    offsetX: clamp(r.offsetX, -1, 1),
    offsetY: clamp(r.offsetY, -1, 1),
  };
}

/** Default framing: cover the frame, centred (what talking-head reels want). */
export function defaultReframe(src: Size, out: Size): Reframe {
  return { zoom: fillZoom(src, out), offsetX: 0, offsetY: 0 };
}

export interface DrawRect {
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

export function computeDrawRect(src: Size, out: Size, reframe: Reframe): DrawRect {
  const r = clampReframe(src, out, reframe);
  const scale = fitScale(src, out) * r.zoom;
  const dw = src.w * scale;
  const dh = src.h * scale;
  return {
    dx: ((out.w - dw) / 2) * (1 + r.offsetX),
    dy: ((out.h - dh) / 2) * (1 + r.offsetY),
    dw,
    dh,
  };
}

/** True when the drawn video covers the whole frame (no background visible). */
export function coversFrame(src: Size, out: Size, reframe: Reframe): boolean {
  const { dx, dy, dw, dh } = computeDrawRect(src, out, reframe);
  const eps = 0.5;
  return dx <= eps && dy <= eps && dx + dw >= out.w - eps && dy + dh >= out.h - eps;
}

/** Update offsets so the image moves by (dxPx, dyPx) output pixels, e.g. from a drag. */
export function panByPixels(src: Size, out: Size, reframe: Reframe, dxPx: number, dyPx: number): Reframe {
  const { dw, dh } = computeDrawRect(src, out, reframe);
  const halfSlackX = (out.w - dw) / 2;
  const halfSlackY = (out.h - dh) / 2;
  return clampReframe(src, out, {
    ...reframe,
    offsetX: Math.abs(halfSlackX) < 1e-9 ? reframe.offsetX : reframe.offsetX + dxPx / halfSlackX,
    offsetY: Math.abs(halfSlackY) < 1e-9 ? reframe.offsetY : reframe.offsetY + dyPx / halfSlackY,
  });
}
