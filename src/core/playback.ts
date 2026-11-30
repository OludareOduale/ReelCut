/** Pure playback helpers used by the preview engine. */
import { clipDuration, clipStartTimes, timelineDuration } from "./timeline";
import type { Clip } from "./types";

/** Within this many seconds of a clip's out point, playback moves to the next clip. */
export const CUT_EPSILON = 1 / 120;
/** Start loading the next clip this long before the cut. */
export const PREROLL_SEC = 1;

/** Timeline time for a clip that is playing at `videoTime` (source seconds). Null if the clip is gone. */
export function timelineTimeOf(clips: readonly Clip[], clipId: string, videoTime: number): number | null {
  const index = clips.findIndex((c) => c.id === clipId);
  if (index < 0) return null;
  const clip = clips[index];
  const start = clipStartTimes(clips)[index];
  const within = Math.min(Math.max(videoTime - clip.inSec, 0), clipDuration(clip));
  return start + within;
}

/** True when a clip playing at `videoTime` has reached its out point. */
export function reachedOut(clip: Clip, videoTime: number, ended = false): boolean {
  return ended || videoTime >= clip.outSec - CUT_EPSILON;
}

/** True when it's time to pre-roll the clip after `clip`. */
export function shouldPreroll(clip: Clip, videoTime: number): boolean {
  return clip.outSec - videoTime <= PREROLL_SEC;
}

/** Move by whole frames, snapping to the frame grid and staying within [0, end]. */
export function stepFrames(t: number, frames: number, fps: number, totalSec: number): number {
  const frame = Math.round(t * fps) + frames;
  return clampToTimeline(frame / fps, totalSec);
}

export function clampToTimeline(t: number, totalSec: number): number {
  return Math.min(Math.max(t, 0), Math.max(0, totalSec));
}

/**
 * Time to display for a playhead position: the end of the timeline (exclusive)
 * shows the last frame instead of nothing.
 */
export function displayTime(t: number, clips: readonly Clip[], fps: number): number {
  const total = timelineDuration(clips);
  if (total <= 0) return 0;
  return Math.min(Math.max(t, 0), Math.max(0, total - 1 / (2 * fps)));
}
