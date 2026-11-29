import type { Clip, MediaAsset } from "../types";

export function makeClip(id: string, inSec: number, outSec: number, extra: Partial<Clip> = {}): Clip {
  return {
    id,
    assetId: "a1",
    inSec,
    outSec,
    volume: 1,
    muted: false,
    reframe: { zoom: 1, offsetX: 0, offsetY: 0 },
    ...extra,
  };
}

export function makeAsset(id: string, extra: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id,
    originalPath: `/videos/${id}.mp4`,
    editPath: `/videos/${id}.mp4`,
    name: `${id}.mp4`,
    durationSec: 60,
    width: 1920,
    height: 1080,
    fps: 30,
    hasAudio: true,
    status: "ready",
    ...extra,
  };
}
