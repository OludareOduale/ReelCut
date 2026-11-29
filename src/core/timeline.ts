/**
 * Pure timeline edit operations. The timeline is a single, gapless track:
 * clip N+1 starts where clip N ends. Every function returns a new array and
 * never mutates its input. Unknown ids / invalid indices return the input unchanged.
 */
import type { Clip } from "./types";

/** Shortest allowed clip: one frame at 60 fps. */
export const MIN_CLIP_SEC = 1 / 60;

export function clipDuration(clip: Clip): number {
  return clip.outSec - clip.inSec;
}

export function timelineDuration(clips: readonly Clip[]): number {
  return clips.reduce((sum, c) => sum + clipDuration(c), 0);
}

/** Timeline start time of each clip, in order. */
export function clipStartTimes(clips: readonly Clip[]): number[] {
  const starts: number[] = [];
  let t = 0;
  for (const c of clips) {
    starts.push(t);
    t += clipDuration(c);
  }
  return starts;
}

export interface Location {
  index: number;
  clip: Clip;
  /** Timeline time at which this clip starts. */
  clipStartSec: number;
  /** Time within the clip's source media. */
  sourceSec: number;
}

/**
 * Find the clip under timeline time `t`. Returns null when `t` is before 0
 * or at/after the end of the timeline (the end is exclusive).
 */
export function locate(clips: readonly Clip[], t: number): Location | null {
  if (!(t >= 0)) return null;
  let start = 0;
  for (let index = 0; index < clips.length; index++) {
    const clip = clips[index];
    const end = start + clipDuration(clip);
    if (t < end) return { index, clip, clipStartSec: start, sourceSec: clip.inSec + (t - start) };
    start = end;
  }
  return null;
}

function replaceAt(clips: readonly Clip[], index: number, ...replacement: Clip[]): Clip[] {
  return [...clips.slice(0, index), ...replacement, ...clips.slice(index + 1)];
}

/** Move a clip's source in point. Clamped to [0, outSec - MIN_CLIP_SEC]. */
export function trimStart(clips: readonly Clip[], clipId: string, newInSec: number): Clip[] {
  const index = clips.findIndex((c) => c.id === clipId);
  if (index < 0 || !Number.isFinite(newInSec)) return [...clips];
  const clip = clips[index];
  const inSec = Math.min(Math.max(newInSec, 0), clip.outSec - MIN_CLIP_SEC);
  return replaceAt(clips, index, { ...clip, inSec });
}

/** Move a clip's source out point. Clamped to [inSec + MIN_CLIP_SEC, assetDurationSec]. */
export function trimEnd(
  clips: readonly Clip[],
  clipId: string,
  newOutSec: number,
  assetDurationSec: number,
): Clip[] {
  const index = clips.findIndex((c) => c.id === clipId);
  if (index < 0 || !Number.isFinite(newOutSec)) return [...clips];
  const clip = clips[index];
  const outSec = Math.max(Math.min(newOutSec, assetDurationSec), clip.inSec + MIN_CLIP_SEC);
  return replaceAt(clips, index, { ...clip, outSec });
}

/**
 * Split the clip under timeline time `t` into two clips. The second half gets
 * `newClipId` and keeps volume, mute and reframe. No-op when `t` is outside the
 * timeline or within MIN_CLIP_SEC of a clip boundary (either half would be too short).
 */
export function split(clips: readonly Clip[], t: number, newClipId: string): Clip[] {
  const loc = locate(clips, t);
  if (!loc) return [...clips];
  const { clip, index, sourceSec } = loc;
  if (sourceSec - clip.inSec < MIN_CLIP_SEC || clip.outSec - sourceSec < MIN_CLIP_SEC) {
    return [...clips];
  }
  const first: Clip = { ...clip, outSec: sourceSec };
  const second: Clip = { ...clip, id: newClipId, inSec: sourceSec, reframe: { ...clip.reframe } };
  return replaceAt(clips, index, first, second);
}

/** Move the clip at `fromIndex` so it ends up at `toIndex`. */
export function reorder(clips: readonly Clip[], fromIndex: number, toIndex: number): Clip[] {
  const n = clips.length;
  const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < n;
  if (!valid(fromIndex) || !valid(toIndex) || fromIndex === toIndex) return [...clips];
  const next = [...clips];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function removeClip(clips: readonly Clip[], clipId: string): Clip[] {
  return clips.filter((c) => c.id !== clipId);
}

/** Shallow-merge non-timing properties (volume, mute, reframe) into a clip. */
export function updateClip(
  clips: readonly Clip[],
  clipId: string,
  patch: Partial<Pick<Clip, "volume" | "muted" | "reframe">>,
): Clip[] {
  const index = clips.findIndex((c) => c.id === clipId);
  if (index < 0) return [...clips];
  const clip = clips[index];
  const volume = patch.volume === undefined ? clip.volume : Math.min(Math.max(patch.volume, 0), 2);
  return replaceAt(clips, index, { ...clip, ...patch, volume });
}

/** Round a time to the nearest frame boundary. */
export function snapToFrame(t: number, fps: number): number {
  return Math.round(t * fps) / fps;
}
