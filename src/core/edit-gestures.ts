/**
 * Pure maths for timeline mouse gestures: trimming with snapping, and the
 * insertion index for drag-to-reorder. Times are timeline seconds unless noted.
 */
import { MIN_CLIP_SEC, clipDuration, clipStartTimes } from "./timeline";
import type { Clip } from "./types";

/** Snap distance in CSS pixels. */
export const SNAP_PX = 8;

/** Snap `t` to the nearest target within `thresholdSec`; returns `t` unchanged otherwise. */
export function snapTime(t: number, targets: readonly number[], thresholdSec: number): { t: number; snapped: number | null } {
  let best: number | null = null;
  let bestDist = thresholdSec;
  for (const target of targets) {
    const d = Math.abs(target - t);
    if (d <= bestDist) {
      best = target;
      bestDist = d;
    }
  }
  return best === null ? { t, snapped: null } : { t: best, snapped: best };
}

/** Snap targets for a gesture on clip `index`: timeline start, playhead and other clips' edges. */
export function snapTargets(clips: readonly Clip[], index: number, playheadSec: number): number[] {
  const starts = clipStartTimes(clips);
  const targets = [0, playheadSec];
  clips.forEach((c, i) => {
    if (i === index) return;
    targets.push(starts[i], starts[i] + clipDuration(c));
  });
  return targets;
}

export type TrimEdge = "start" | "end";

/**
 * New source in/out point for dragging a clip's edge to timeline time `pointerSec`.
 * The clip's timeline start stays fixed (later clips ripple), so dragging the start
 * edge to time T removes the content between the clip start and T, and dragging the
 * end edge to T makes the clip end at T. `snapTo` are timeline times (e.g. playhead).
 */
export function trimTarget(params: {
  edge: TrimEdge;
  clip: Clip;
  clipStartSec: number;
  /** Timeline time where the dragged edge would be without snapping. */
  pointerSec: number;
  assetDurationSec: number;
  snapTo: readonly number[];
  snapThresholdSec: number;
}): { inSec: number; outSec: number; snapped: number | null } {
  const { edge, clip, clipStartSec, assetDurationSec } = params;
  const { t, snapped } = snapTime(params.pointerSec, params.snapTo, params.snapThresholdSec);
  if (edge === "start") {
    // Offset from the clip's (fixed) start becomes the new head trim.
    const inSec = clip.inSec + (t - clipStartSec);
    const clamped = Math.min(Math.max(inSec, 0), clip.outSec - MIN_CLIP_SEC);
    return { inSec: clamped, outSec: clip.outSec, snapped: clamped === inSec ? snapped : null };
  }
  const outSec = clip.inSec + (t - clipStartSec);
  const clamped = Math.max(Math.min(outSec, assetDurationSec), clip.inSec + MIN_CLIP_SEC);
  return { inSec: clip.inSec, outSec: clamped, snapped: clamped === outSec ? snapped : null };
}

/**
 * Where a dragged clip would land: the index it should end up at (for `reorder`)
 * when the pointer is at timeline time `pointerSec`. Compares against the midpoints
 * of the other clips.
 */
export function reorderTarget(clips: readonly Clip[], fromIndex: number, pointerSec: number): number {
  const starts = clipStartTimes(clips);
  let slot = 0; // insertion slot among all clips (0..n)
  for (let i = 0; i < clips.length; i++) {
    const mid = starts[i] + clipDuration(clips[i]) / 2;
    if (pointerSec > mid) slot = i + 1;
  }
  // Removing the dragged clip shifts later slots left by one.
  const to = slot > fromIndex ? slot - 1 : slot;
  return Math.min(Math.max(to, 0), clips.length - 1);
}

/** Timeline time of the insertion marker for a reorder slot (before clip `to` after the move). */
export function insertionMarkerSec(clips: readonly Clip[], fromIndex: number, toIndex: number): number {
  const starts = clipStartTimes(clips);
  if (toIndex <= fromIndex) return starts[toIndex];
  const last = clips[toIndex];
  return starts[toIndex] + clipDuration(last);
}
