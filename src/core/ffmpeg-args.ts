/**
 * Pure builders for ffprobe/ffmpeg command lines used by the Electron main process,
 * plus a parser for ffmpeg's `-progress` output. Kept here so they are unit-tested.
 */
import { MAX_DIRECT_LONG_EDGE, effectiveFps, type ProbeInfo } from "./proxy";

export const SUPPORTED_EXTENSIONS = [".mp4", ".mov", ".m4v", ".mkv"] as const;

export function isSupportedMediaPath(path: string): boolean {
  const lower = path.toLowerCase();
  return SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function probeArgs(inputPath: string): string[] {
  return ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", inputPath];
}

/** Target display size for an edit copy: long edge at most 1920, both sides even. */
export function editCopySize(width: number, height: number): { w: number; h: number } {
  const scale = Math.min(1, MAX_DIRECT_LONG_EDGE / Math.max(width, height));
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { w: even(width), h: even(height) };
}

/** ffmpeg frame-rate string, using exact NTSC rationals where they apply. */
export function formatFrameRate(fps: number): string {
  for (const base of [24, 30, 60]) {
    if (Math.abs(fps - (base * 1000) / 1001) < 0.01) return `${base * 1000}/1001`;
  }
  return String(Math.round(fps * 1000) / 1000);
}

const HDR_TRANSFERS = new Set(["smpte2084", "arib-std-b67"]);

export function isHdr(p: ProbeInfo): boolean {
  return p.colorTransfer !== null && HDR_TRANSFERS.has(p.colorTransfer);
}

/**
 * Video filter chain for an edit copy. ffmpeg auto-rotates the input, so the chain
 * works on display-oriented frames. HDR is tone-mapped to SDR BT.709 with zscale when
 * available; otherwise it falls back to a plain 8-bit conversion (colours look flatter).
 */
export function editCopyFilter(p: ProbeInfo, opts: { zscale: boolean }): string {
  const { w, h } = editCopySize(p.width, p.height);
  const steps: string[] = [];
  if (isHdr(p) && opts.zscale) {
    steps.push(
      "zscale=t=linear:npl=100",
      "format=gbrpf32le",
      "zscale=p=bt709",
      "tonemap=tonemap=hable:desat=0",
      "zscale=t=bt709:m=bt709:r=tv",
    );
  }
  steps.push(`scale=${w}:${h}:flags=bicubic`, "format=yuv420p");
  return steps.join(",");
}

export function editCopyArgs(
  p: ProbeInfo,
  inputPath: string,
  outputPath: string,
  opts: { zscale: boolean },
): string[] {
  const fps = effectiveFps(p);
  const args = [
    "-hide_banner",
    "-nostats",
    "-y",
    "-i",
    inputPath,
    "-map",
    "0:v:0",
    "-vf",
    editCopyFilter(p, opts),
    "-fps_mode",
    "cfr",
    "-r",
    formatFrameRate(fps),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "18",
    // Keyframe every second so the preview can seek quickly.
    "-g",
    String(Math.round(fps)),
    "-keyint_min",
    String(Math.round(fps)),
    "-sc_threshold",
    "0",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-colorspace",
    "bt709",
  ];
  if (p.hasAudio) {
    args.push("-map", "0:a:0", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2");
  }
  args.push("-movflags", "+faststart", "-f", "mp4", "-progress", "pipe:1", outputPath);
  return args;
}

export interface ProgressUpdate {
  /** Latest output time in seconds, if reported in this chunk. */
  outTimeSec?: number;
  done: boolean;
}

/** Parse a chunk of `-progress` key=value lines. */
export function parseProgress(chunk: string): ProgressUpdate {
  const update: ProgressUpdate = { done: false };
  for (const line of chunk.split(/\r?\n/)) {
    const [key, value] = line.split("=", 2).map((s) => s?.trim());
    if (key === "out_time_us" || key === "out_time_ms") {
      // Despite its name, out_time_ms is also in microseconds.
      const us = Number(value);
      if (Number.isFinite(us) && us >= 0) update.outTimeSec = us / 1_000_000;
    } else if (key === "progress" && value === "end") {
      update.done = true;
    }
  }
  return update;
}
