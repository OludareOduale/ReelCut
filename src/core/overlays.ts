/** Pure text-overlay operations. Overlays use absolute timeline times. */
import type { TextBox, TextOutline, TextOverlay } from "./types";

export const MIN_OVERLAY_SEC = 0.1;
export const DEFAULT_OVERLAY_SEC = 3;

export const DEFAULT_OUTLINE: TextOutline = { enabled: false, color: "#000000", widthPx: 6 };
export const DEFAULT_BOX: TextBox = {
  enabled: false,
  color: "#000000",
  opacity: 0.6,
  paddingPx: 24,
  radiusPx: 16,
};

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** A new overlay at `startSec`, 3 s long (shortened to fit the timeline when possible). */
export function createOverlay(id: string, startSec: number, timelineDurSec: number): TextOverlay {
  const base: TextOverlay = {
    id,
    text: "Your text",
    startSec: 0,
    endSec: 0,
    x: 0.5,
    y: 0.5,
    fontFamily: "Inter",
    fontSizePx: 64,
    color: "#ffffff",
    outline: { ...DEFAULT_OUTLINE },
    box: { ...DEFAULT_BOX },
  };
  return setOverlayTiming(base, startSec, startSec + DEFAULT_OVERLAY_SEC, timelineDurSec);
}

/**
 * Clamp an overlay's timing to [0, timelineDur] with a minimum length.
 * If the timeline is shorter than MIN_OVERLAY_SEC the overlay still gets the minimum length.
 */
export function setOverlayTiming(
  overlay: TextOverlay,
  startSec: number,
  endSec: number,
  timelineDurSec: number,
): TextOverlay {
  const dur = Math.max(timelineDurSec, 0);
  const start = clamp(startSec, 0, Math.max(0, dur - MIN_OVERLAY_SEC));
  const end = clamp(endSec, start + MIN_OVERLAY_SEC, Math.max(start + MIN_OVERLAY_SEC, dur));
  return { ...overlay, startSec: start, endSec: end };
}

/** Move an overlay in time without changing its length (clamped to the timeline). */
export function moveOverlay(overlay: TextOverlay, newStartSec: number, timelineDurSec: number): TextOverlay {
  const len = overlay.endSec - overlay.startSec;
  const start = clamp(newStartSec, 0, Math.max(0, timelineDurSec - len));
  return { ...overlay, startSec: start, endSec: start + len };
}

export function addOverlay(overlays: readonly TextOverlay[], overlay: TextOverlay): TextOverlay[] {
  return [...overlays, overlay];
}

export function removeOverlay(overlays: readonly TextOverlay[], id: string): TextOverlay[] {
  return overlays.filter((o) => o.id !== id);
}

export type OverlayPatch = Partial<Omit<TextOverlay, "id" | "outline" | "box">> & {
  outline?: Partial<TextOutline>;
  box?: Partial<TextBox>;
};

/** Merge a patch into an overlay (outline/box are merged field by field) and clamp ranges. */
export function updateOverlay(overlays: readonly TextOverlay[], id: string, patch: OverlayPatch): TextOverlay[] {
  return overlays.map((o) => {
    if (o.id !== id) return o;
    const outline = { ...o.outline, ...patch.outline };
    const box = { ...o.box, ...patch.box };
    const next: TextOverlay = { ...o, ...patch, outline, box };
    next.x = clamp(next.x, 0, 1);
    next.y = clamp(next.y, 0, 1);
    next.fontSizePx = clamp(next.fontSizePx, 8, 400);
    next.outline.widthPx = clamp(next.outline.widthPx, 0, 20);
    next.box.opacity = clamp(next.box.opacity, 0, 1);
    next.box.paddingPx = clamp(next.box.paddingPx, 0, 80);
    next.box.radiusPx = clamp(next.box.radiusPx, 0, 60);
    return next;
  });
}

/** Overlays visible at timeline time `t` (start inclusive, end exclusive), in draw order. */
export function activeOverlays(overlays: readonly TextOverlay[], t: number): TextOverlay[] {
  return overlays.filter((o) => o.startSec <= t && t < o.endSec);
}

/**
 * The part of an overlay that falls inside the timeline, or null if it starts at/after
 * the end (e.g. after clips were trimmed). Such overlays are kept but flagged in the UI.
 */
export function visibleOverlayRange(
  overlay: TextOverlay,
  timelineDurSec: number,
): { startSec: number; endSec: number } | null {
  if (overlay.startSec >= timelineDurSec) return null;
  return { startSec: overlay.startSec, endSec: Math.min(overlay.endSec, timelineDurSec) };
}

export type StylePreset = "plain" | "outlined" | "captionBox";

/** Apply a quick style preset; the resulting fields stay individually editable. */
export function applyStylePreset(overlay: TextOverlay, preset: StylePreset): TextOverlay {
  switch (preset) {
    case "plain":
      return {
        ...overlay,
        color: "#ffffff",
        outline: { ...overlay.outline, enabled: false },
        box: { ...overlay.box, enabled: false },
      };
    case "outlined":
      return {
        ...overlay,
        color: "#ffffff",
        outline: { enabled: true, color: "#000000", widthPx: 6 },
        box: { ...overlay.box, enabled: false },
      };
    case "captionBox":
      return {
        ...overlay,
        color: "#ffffff",
        outline: { ...overlay.outline, enabled: false },
        box: { enabled: true, color: "#000000", opacity: 0.6, paddingPx: 24, radiusPx: 16 },
      };
  }
}
