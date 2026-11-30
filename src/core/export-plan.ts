/**
 * Pure planning for export: which output frames come from which clip, the encoder
 * settings, and the ffmpeg audio filter graph + final mux command (audio is mixed by
 * native ffmpeg so it's identical on every platform).
 */
import { CUT_FADE_SEC, clipGain } from "./audio";
import { clipDuration, clipStartTimes } from "./timeline";
import type { Clip, Fps } from "./types";

export const AUDIO_BITRATE = "192k";
export const AUDIO_SAMPLE_RATE = 48000;
export const KEYFRAME_INTERVAL_SEC = 2;

/** H.264 bitrate for 1080p at the given frame rate (bits per second). */
export function videoBitrate(fps: Fps): number {
  return fps === 60 ? 16_000_000 : 12_000_000;
}

export function frameCount(totalSec: number, fps: number): number {
  return Math.max(1, Math.round(totalSec * fps));
}

export interface ClipFrameRange {
  clipIndex: number;
  /** First output frame (inclusive). */
  startFrame: number;
  /** Last output frame (exclusive). */
  endFrame: number;
}

/**
 * Contiguous output-frame ranges for each clip. Boundaries are rounded to the
 * frame grid so every frame belongs to exactly one clip; clips shorter than
 * half a frame get no frames.
 */
export function clipFrameRanges(clips: readonly Clip[], fps: number): ClipFrameRange[] {
  const starts = clipStartTimes(clips);
  const ranges: ClipFrameRange[] = [];
  clips.forEach((clip, clipIndex) => {
    const startFrame = Math.round(starts[clipIndex] * fps);
    const endFrame = Math.round((starts[clipIndex] + clipDuration(clip)) * fps);
    if (endFrame > startFrame) ranges.push({ clipIndex, startFrame, endFrame });
  });
  return ranges;
}

/** Source time to show for output frame `frame` of a clip that starts at output frame `startFrame`. */
export function sourceTimeForFrame(clip: Clip, range: ClipFrameRange, frame: number, fps: number): number {
  const t = clip.inSec + (frame - range.startFrame) / fps;
  // Never ask for a frame at/after the out point.
  return Math.min(t, clip.outSec - 1e-6);
}

export interface AudioSegment {
  /** ffmpeg input index of the media, or null for silence (no audio track). */
  inputIndex: number | null;
  inSec: number;
  outSec: number;
  gain: number;
}

const num = (n: number) => String(Math.round(n * 1e6) / 1e6);

/**
 * Audio part of the final mux: one chain per clip (trim, resample, stereo, volume,
 * 10 ms fades), concatenated into [aout]. Silent clips use generated silence.
 */
export function buildAudioFilter(segments: readonly AudioSegment[]): string {
  if (segments.length === 0) return "";
  const chains = segments.map((seg, i) => {
    const dur = Math.max(0, seg.outSec - seg.inSec);
    const fade = Math.min(CUT_FADE_SEC, dur / 2);
    const format = `aresample=${AUDIO_SAMPLE_RATE},aformat=sample_fmts=fltp:sample_rates=${AUDIO_SAMPLE_RATE}:channel_layouts=stereo`;
    if (seg.inputIndex === null || seg.gain === 0) {
      return `anullsrc=r=${AUDIO_SAMPLE_RATE}:cl=stereo,atrim=duration=${num(dur)},${format}[a${i}]`;
    }
    const fades = fade > 0 ? `,afade=t=in:d=${num(fade)},afade=t=out:st=${num(dur - fade)}:d=${num(fade)}` : "";
    return (
      `[${seg.inputIndex}:a:0]atrim=start=${num(seg.inSec)}:end=${num(seg.outSec)},asetpts=PTS-STARTPTS,` +
      `${format},volume=${num(seg.gain)}${fades}[a${i}]`
    );
  });
  const inputs = segments.map((_, i) => `[a${i}]`).join("");
  return `${chains.join(";\n")};\n${inputs}concat=n=${segments.length}:v=0:a=1,apad[aout]`;
}

export interface MuxPlan {
  /** Distinct media files, in ffmpeg input order after the video (input 0). */
  mediaInputs: string[];
  segments: AudioSegment[];
}

/** Audio segments for the clips. `hasAudio(assetId)` and `editPath(assetId)` come from runtime state. */
export function planAudio(
  clips: readonly Clip[],
  editPathOf: (assetId: string) => string,
  hasAudio: (assetId: string) => boolean,
): MuxPlan {
  const mediaInputs: string[] = [];
  const segments = clips.map((clip) => {
    const gain = clipGain(clip);
    if (!hasAudio(clip.assetId) || gain === 0) {
      return { inputIndex: null, inSec: clip.inSec, outSec: clip.outSec, gain: 0 };
    }
    const p = editPathOf(clip.assetId);
    let idx = mediaInputs.indexOf(p);
    if (idx < 0) idx = mediaInputs.push(p) - 1;
    return { inputIndex: idx + 1, inSec: clip.inSec, outSec: clip.outSec, gain };
  });
  return { mediaInputs, segments };
}

/**
 * Final ffmpeg command: copy the encoded video, mix the audio, AAC encode, and
 * move the index to the front (+faststart) for quick playback/upload.
 */
export function buildMuxArgs(params: {
  videoPath: string;
  mediaInputs: readonly string[];
  filterScriptPath: string | null;
  outputPath: string;
  durationSec: number;
}): string[] {
  const args = ["-hide_banner", "-nostats", "-y", "-i", params.videoPath];
  for (const p of params.mediaInputs) args.push("-i", p);
  if (params.filterScriptPath) {
    args.push("-filter_complex_script", params.filterScriptPath, "-map", "0:v:0", "-map", "[aout]");
    args.push("-c:a", "aac", "-b:a", AUDIO_BITRATE, "-ar", String(AUDIO_SAMPLE_RATE), "-ac", "2");
  } else {
    args.push("-map", "0:v:0");
  }
  args.push(
    "-c:v", "copy",
    "-t", num(params.durationSec),
    "-movflags", "+faststart",
    "-f", "mp4",
    "-progress", "pipe:1",
    params.outputPath,
  );
  return args;
}
