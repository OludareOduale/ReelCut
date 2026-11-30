/**
 * Draws one output frame. Shared by the preview (now) and export (F11) so they match.
 * All coordinates are in output pixels (e.g. 1080x1920); callers scale the context
 * for smaller canvases.
 */
import { computeDrawRect, coversFrame, type Size } from "@/core/reframe";
import type { Project, Reframe, TextOverlay } from "@/core/types";
import { drawOverlay } from "./text";

export interface FrameSource {
  image: CanvasImageSource;
  width: number;
  height: number;
}

export interface FrameInput {
  out: Size;
  background: Project["background"];
  /** The clip's reframe and its current video frame; null when nothing is under the playhead. */
  video: { reframe: Reframe; frame: FrameSource } | null;
  /** Shown centred when there is no frame yet (e.g. "Converting…"). */
  placeholder?: string;
  /** Text overlays visible at this time, in draw order. */
  overlays?: readonly TextOverlay[];
}

/** Downscale factor for the blurred background: blur a tiny copy, then upscale it. */
const BG_DOWNSCALE = 16;
let bgCanvas: OffscreenCanvas | HTMLCanvasElement | null = null;

function scratchCanvas(w: number, h: number): OffscreenCanvas | HTMLCanvasElement {
  if (!bgCanvas) {
    bgCanvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : document.createElement("canvas");
  }
  if (bgCanvas.width !== w || bgCanvas.height !== h) {
    bgCanvas.width = w;
    bgCanvas.height = h;
  }
  return bgCanvas;
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function drawBlurredBackground(ctx: Ctx2D, out: Size, frame: FrameSource) {
  const w = Math.max(2, Math.round(out.w / BG_DOWNSCALE));
  const h = Math.max(2, Math.round(out.h / BG_DOWNSCALE));
  const small = scratchCanvas(w, h);
  const sctx = small.getContext("2d") as Ctx2D | null;
  if (!sctx) return;
  // Cover-fit the frame into the small canvas, slightly blurred.
  const cover = Math.max(w / frame.width, h / frame.height) * 1.1;
  const dw = frame.width * cover;
  const dh = frame.height * cover;
  sctx.filter = "blur(1.5px)";
  sctx.drawImage(frame.image, (w - dw) / 2, (h - dh) / 2, dw, dh);
  sctx.filter = "none";
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(small, 0, 0, out.w, out.h);
  ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
  ctx.fillRect(0, 0, out.w, out.h);
}

export function drawFrame(ctx: Ctx2D, input: FrameInput): void {
  const { out, background, video } = input;
  ctx.fillStyle = background.mode === "color" ? background.color : "#000000";
  ctx.fillRect(0, 0, out.w, out.h);

  if (video) {
    const src = { w: video.frame.width, h: video.frame.height };
    if (src.w > 0 && src.h > 0) {
      if (background.mode === "blur" && !coversFrame(src, out, video.reframe)) {
        drawBlurredBackground(ctx, out, video.frame);
      }
      const r = computeDrawRect(src, out, video.reframe);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(video.frame.image, r.dx, r.dy, r.dw, r.dh);
    }
  } else if (input.placeholder) {
    ctx.fillStyle = "#8b8b9a";
    ctx.font = `${Math.round(out.w / 24)}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(input.placeholder, out.w / 2, out.h / 2);
  }

  for (const overlay of input.overlays ?? []) drawOverlay(ctx, overlay, out);
}
