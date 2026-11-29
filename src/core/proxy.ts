/**
 * Parsing of `ffprobe -print_format json -show_format -show_streams` output and the
 * decision whether a file needs an H.264 SDR "edit copy" before Chromium can use it.
 */

export interface ProbeInfo {
  /** ffprobe format_name, e.g. "mov,mp4,m4a,3gp,3g2,mj2" or "matroska,webm". */
  container: string;
  durationSec: number;
  videoCodec: string;
  pixFmt: string;
  colorTransfer: string | null;
  /** Coded size. */
  codedWidth: number;
  codedHeight: number;
  /** Display size after applying rotation metadata. */
  width: number;
  height: number;
  rotation: number;
  /** r_frame_rate (nominal) and avg_frame_rate, in fps. */
  rFrameRate: number;
  avgFrameRate: number;
  hasAudio: boolean;
  audioCodec: string | null;
}

export class ProbeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProbeError";
  }
}

/** Parse an ffprobe rate such as "30000/1001" or "30". Returns 0 for "0/0" or garbage. */
export function parseFrameRate(rate: unknown): number {
  if (typeof rate !== "string") return 0;
  const [n, d = "1"] = rate.split("/");
  const value = Number(n) / Number(d);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

type Stream = Record<string, unknown>;

function rotationOf(stream: Stream): number {
  const sideData = Array.isArray(stream.side_data_list) ? (stream.side_data_list as Stream[]) : [];
  for (const sd of sideData) {
    if (typeof sd.rotation === "number") return sd.rotation;
  }
  const tags = (stream.tags ?? {}) as Record<string, unknown>;
  const rotate = Number(tags.rotate);
  return Number.isFinite(rotate) ? rotate : 0;
}

export function parseFfprobe(json: unknown): ProbeInfo {
  const root = (json ?? {}) as { streams?: Stream[]; format?: Stream };
  const streams = Array.isArray(root.streams) ? root.streams : [];
  // Ignore cover art / attached pictures, which ffprobe reports as video streams.
  const video = streams.find(
    (s) => s.codec_type === "video" && !((s.disposition as Stream | undefined)?.attached_pic === 1),
  );
  if (!video) throw new ProbeError("This file has no video track.");
  const audio = streams.find((s) => s.codec_type === "audio");
  const format = root.format ?? {};

  const codedWidth = Number(video.width) || 0;
  const codedHeight = Number(video.height) || 0;
  if (!codedWidth || !codedHeight) throw new ProbeError("Could not read the video size.");
  const rotation = rotationOf(video);
  const quarterTurn = Math.abs(Math.round(rotation / 90)) % 2 === 1;

  const durationSec = Number(format.duration ?? video.duration);
  if (!Number.isFinite(durationSec) || durationSec <= 0) throw new ProbeError("Could not read the video duration.");

  return {
    container: String(format.format_name ?? ""),
    durationSec,
    videoCodec: String(video.codec_name ?? ""),
    pixFmt: String(video.pix_fmt ?? ""),
    colorTransfer: typeof video.color_transfer === "string" ? video.color_transfer : null,
    codedWidth,
    codedHeight,
    width: quarterTurn ? codedHeight : codedWidth,
    height: quarterTurn ? codedWidth : codedHeight,
    rotation,
    rFrameRate: parseFrameRate(video.r_frame_rate),
    avgFrameRate: parseFrameRate(video.avg_frame_rate),
    hasAudio: Boolean(audio),
    audioCodec: audio ? String(audio.codec_name ?? "") : null,
  };
}

const HDR_TRANSFERS = new Set(["smpte2084", "arib-std-b67"]);
const PLAYABLE_AUDIO = new Set(["aac", "mp3", "opus"]);
/** Long edge limit for direct editing; larger files get a 1080p edit copy. */
export const MAX_DIRECT_LONG_EDGE = 1920;

export function needsEditCopy(p: ProbeInfo): { needed: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const containers = p.container.split(",");
  if (!containers.includes("mp4") && !containers.includes("mov")) reasons.push(`container ${p.container}`);
  if (p.videoCodec !== "h264") reasons.push(`video codec ${p.videoCodec}`);
  if (p.colorTransfer && HDR_TRANSFERS.has(p.colorTransfer)) reasons.push("HDR");
  if (/p(10|12)/.test(p.pixFmt)) reasons.push(`high bit depth (${p.pixFmt})`);
  if (Math.max(p.width, p.height) > MAX_DIRECT_LONG_EDGE) reasons.push(`resolution ${p.width}x${p.height}`);
  if (p.rFrameRate > 0 && p.avgFrameRate > 0 && Math.abs(p.rFrameRate - p.avgFrameRate) / p.rFrameRate > 0.01) {
    reasons.push("variable frame rate");
  }
  if (p.audioCodec && !PLAYABLE_AUDIO.has(p.audioCodec)) reasons.push(`audio codec ${p.audioCodec}`);
  return { needed: reasons.length > 0, reasons };
}

/** Frame rate to use for an asset: the average rate, falling back to nominal, capped at 60. */
export function effectiveFps(p: ProbeInfo): number {
  const fps = p.avgFrameRate || p.rFrameRate || 30;
  return Math.min(fps, 60);
}
