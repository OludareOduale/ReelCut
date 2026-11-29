/** Core data model. See SPEC.md §4. All times are seconds. */

export type AspectRatio = "9:16" | "1:1" | "16:9";
export type Fps = 30 | 60;

export type AssetStatus = "probing" | "converting" | "ready" | "error";

export interface MediaAsset {
  id: string;
  /** The user's file. Never modified. */
  originalPath: string;
  /** Path actually used for playback/export: originalPath or a cached edit copy. */
  editPath: string;
  name: string;
  durationSec: number;
  /** Display size (after rotation metadata). */
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  status: AssetStatus;
  /** 0..1 while converting. */
  convertProgress?: number;
  error?: string;
  thumbnails?: { path: string; intervalSec: number; count: number };
  peaks?: { path: string; samplesPerSec: number };
}

export interface Reframe {
  /** 1 = fit (whole source visible). See reframe.ts for the allowed range. */
  zoom: number;
  /** -1 (left edge) .. 1 (right edge). */
  offsetX: number;
  /** -1 (top edge) .. 1 (bottom edge). */
  offsetY: number;
}

export interface Clip {
  id: string;
  assetId: string;
  /** Source in point (inclusive). */
  inSec: number;
  /** Source out point (exclusive). Duration = outSec - inSec. */
  outSec: number;
  /** 0..2, default 1. */
  volume: number;
  muted: boolean;
  reframe: Reframe;
}

export const FONT_FAMILIES = ["Inter", "Montserrat", "Bebas Neue", "Merriweather"] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];

export interface TextOutline {
  enabled: boolean;
  color: string;
  /** 0..20, in output pixels. */
  widthPx: number;
}

export interface TextBox {
  enabled: boolean;
  color: string;
  /** 0..1 */
  opacity: number;
  /** 0..80, in output pixels. */
  paddingPx: number;
  /** 0..60, in output pixels. */
  radiusPx: number;
}

export interface TextOverlay {
  id: string;
  /** May contain newlines. */
  text: string;
  /** Absolute timeline times. */
  startSec: number;
  endSec: number;
  /** Normalised 0..1 centre of the text block within the output frame. */
  x: number;
  y: number;
  fontFamily: FontFamily;
  /** In output pixels (every output size has a 1080 px short side). */
  fontSizePx: number;
  color: string;
  outline: TextOutline;
  box: TextBox;
}

export interface Project {
  schemaVersion: 1;
  name: string;
  aspect: AspectRatio;
  fps: Fps;
  background: { mode: "blur" | "color"; color: string };
  assets: MediaAsset[];
  /** Order = timeline order. A single gapless video track. */
  clips: Clip[];
  overlays: TextOverlay[];
}
