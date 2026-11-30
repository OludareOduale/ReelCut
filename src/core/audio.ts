/** Pure audio helpers shared by the preview and export. */
import type { Clip } from "./types";

/** Fade length at every cut, to avoid clicks. */
export const CUT_FADE_SEC = 0.01;
export const MAX_VOLUME = 2;

/** Effective linear gain for a clip (mute wins). */
export function clipGain(clip: Pick<Clip, "volume" | "muted">): number {
  return clip.muted ? 0 : Math.min(Math.max(clip.volume, 0), MAX_VOLUME);
}

/**
 * Gain multiplier at `t` seconds into a clip of length `durSec`, with short
 * linear fades at both ends (shortened for clips under two fade lengths).
 */
export function cutFadeAt(t: number, durSec: number, fadeSec = CUT_FADE_SEC): number {
  if (t < 0 || t > durSec) return 0;
  const f = Math.min(fadeSec, durSec / 2);
  if (f <= 0) return 1;
  return Math.min(1, t / f, (durSec - t) / f);
}

/** "150%" style label for a volume. */
export function formatVolume(clip: Pick<Clip, "volume" | "muted">): string {
  return clip.muted ? "Muted" : `${Math.round(clip.volume * 100)}%`;
}
