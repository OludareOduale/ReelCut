"use client";
/**
 * Renders the timeline to an MP4.
 *
 * Video: for each clip, frames are decoded in order with mediabunny (WebCodecs), drawn
 * with the same compositor as the preview onto an OffscreenCanvas at the output size,
 * and encoded to H.264 through mediabunny's CanvasSource (which applies encoder
 * backpressure). The MP4 bytes stream to the main process; nothing is held in memory.
 * Audio: mixed and AAC-encoded by native ffmpeg in the final mux step.
 */
import { buildAudioFilter, clipFrameRanges, frameCount, KEYFRAME_INTERVAL_SEC, planAudio, sourceTimeForFrame, videoBitrate } from "@/core/export-plan";
import { mediaUrl } from "@/core/media-url";
import { activeOverlays } from "@/core/overlays";
import { outputSize } from "@/core/reframe";
import { timelineDuration } from "@/core/timeline";
import type { MediaRuntime, Project } from "@/core/types";
import { drawFrame } from "./compositor";
import { ensureFontsLoaded } from "./fonts";

export interface ExportProgress {
  phase: "video" | "audio";
  /** 0..1 over the whole export. */
  fraction: number;
  framesDone: number;
  framesTotal: number;
}

export interface ExportOptions {
  project: Project;
  media: Record<string, MediaRuntime>;
  outputPath: string;
  signal: AbortSignal;
  onProgress: (p: ExportProgress) => void;
  /** Called once if hardware encoding isn't available. */
  onSoftwareFallback?: () => void;
}

export class ExportCancelled extends Error {
  constructor() {
    super("Export cancelled");
    this.name = "ExportCancelled";
  }
}

/** Share of the progress bar used by video encoding (the audio mux is the rest). */
const VIDEO_SHARE = 0.95;

type Mediabunny = typeof import("mediabunny");
type VideoSample = import("mediabunny").VideoSample;

/** Walks a clip's decoded frames forward, returning the frame shown at a source time. */
class FrameCursor {
  private current: VideoSample | null = null;
  private lookahead: VideoSample | null = null;
  private done = false;
  constructor(private readonly it: AsyncGenerator<VideoSample, void, unknown>) {}

  private async pull(): Promise<VideoSample | null> {
    if (this.done) return null;
    const r = await this.it.next();
    if (r.done) {
      this.done = true;
      return null;
    }
    return r.value;
  }

  async at(t: number): Promise<VideoSample | null> {
    if (!this.lookahead) this.lookahead = await this.pull();
    while (this.lookahead && this.lookahead.timestamp <= t + 1e-6) {
      this.current?.close();
      this.current = this.lookahead;
      this.lookahead = await this.pull();
    }
    return this.current ?? this.lookahead;
  }

  async close(): Promise<void> {
    this.current?.close();
    this.lookahead?.close();
    this.current = this.lookahead = null;
    await this.it.return(undefined).catch(() => undefined);
  }
}

async function pickHardwareAcceleration(w: number, h: number, fps: number): Promise<"prefer-hardware" | "prefer-software"> {
  const base = { codec: "avc1.640028", width: w, height: h, bitrate: videoBitrate(fps === 60 ? 60 : 30), framerate: fps };
  try {
    const hw = await VideoEncoder.isConfigSupported({ ...base, hardwareAcceleration: "prefer-hardware" });
    if (hw.supported) return "prefer-hardware";
  } catch {
    // fall through
  }
  return "prefer-software";
}

export async function exportProject(opts: ExportOptions): Promise<string> {
  const api = window.reelcut;
  if (!api) throw new Error("Export needs the desktop app.");
  const { project, media, signal } = opts;
  const clips = project.clips;
  const total = timelineDuration(clips);
  if (total <= 0) throw new Error("The timeline is empty.");
  for (const clip of clips) {
    const rt = media[clip.assetId];
    if (rt?.status !== "ready" || !rt.editPath) throw new Error("Wait until all clips have finished importing.");
  }
  const editPath = (assetId: string) => media[assetId]!.editPath!;
  const assetById = new Map(project.assets.map((a) => [a.id, a]));

  await ensureFontsLoaded();
  const mb: Mediabunny = await import("mediabunny");
  const out = outputSize(project.aspect);
  const fps = project.fps;
  const framesTotal = frameCount(total, fps);
  const accel = await pickHardwareAcceleration(out.w, out.h, fps);
  if (accel === "prefer-software") opts.onSoftwareFallback?.();

  const canvas = new OffscreenCanvas(out.w, out.h);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas 2D is not available");

  const jobId = await api.beginExport();
  let finished = false;
  const inputs = new Map<string, InstanceType<Mediabunny["Input"]>>();
  try {
    // Stream the muxer's output to the main process (awaiting each write = backpressure).
    const writable = new WritableStream<{ type: "write"; data: Uint8Array; position: number }>({
      write: (chunk) => api.writeExportChunk(jobId, chunk.position, chunk.data),
    });
    const output = new mb.Output({
      format: new mb.Mp4OutputFormat(),
      target: new mb.StreamTarget(writable, { chunked: true, chunkSize: 4 * 1024 * 1024 }),
    });
    const videoSource = new mb.CanvasSource(canvas, {
      codec: "avc",
      bitrate: videoBitrate(fps),
      keyFrameInterval: KEYFRAME_INTERVAL_SEC,
      hardwareAcceleration: accel,
      latencyMode: "quality",
    });
    output.addVideoTrack(videoSource, { frameRate: fps });
    await output.start();

    const inputFor = (p: string) => {
      let input = inputs.get(p);
      if (!input) {
        input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.UrlSource(mediaUrl(p)) });
        inputs.set(p, input);
      }
      return input;
    };

    let framesDone = 0;
    const report = () =>
      opts.onProgress({ phase: "video", fraction: (framesDone / framesTotal) * VIDEO_SHARE, framesDone, framesTotal });

    for (const range of clipFrameRanges(clips, fps)) {
      const clip = clips[range.clipIndex];
      const track = await inputFor(editPath(clip.assetId)).getPrimaryVideoTrack();
      if (!track) throw new Error(`No video track in ${assetById.get(clip.assetId)?.name ?? "a clip"}`);
      const sink = new mb.VideoSampleSink(track);
      const cursor = new FrameCursor(sink.samples(clip.inSec, clip.outSec + 0.5));
      try {
        for (let f = range.startFrame; f < range.endFrame; f++) {
          if (signal.aborted) throw new ExportCancelled();
          const t = f / fps;
          const sample = await cursor.at(sourceTimeForFrame(clip, range, f, fps));
          drawFrame(ctx, {
            out,
            background: project.background,
            video: sample
              ? {
                  reframe: clip.reframe,
                  // toCanvasImageSource() applies rotation; the VideoFrame it returns is only valid
                  // until the next microtask, and drawFrame is synchronous.
                  frame: { image: sample.toCanvasImageSource(), width: sample.displayWidth, height: sample.displayHeight },
                }
              : null,
            overlays: activeOverlays(project.overlays, t),
          });
          await videoSource.add(t, 1 / fps);
          framesDone++;
          if (framesDone % 5 === 0) report();
        }
      } finally {
        await cursor.close();
      }
    }
    if (signal.aborted) throw new ExportCancelled();
    await output.finalize();
    report();

    // Audio + final mux in the main process.
    const audio = planAudio(clips, editPath, (id) => assetById.get(id)?.hasAudio ?? false);
    const unsubscribe = api.onMuxProgress((id, fraction) => {
      if (id === jobId) opts.onProgress({ phase: "audio", fraction: VIDEO_SHARE + fraction * (1 - VIDEO_SHARE), framesDone, framesTotal });
    });
    const onAbort = () => void api.abortExport(jobId);
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      const result = await api.finishExport(jobId, {
        outputPath: opts.outputPath,
        mediaInputs: audio.mediaInputs,
        audioFilter: buildAudioFilter(audio.segments),
        durationSec: framesTotal / fps,
      });
      finished = true;
      if (!result.ok) throw result.cancelled ? new ExportCancelled() : new Error(result.error);
      opts.onProgress({ phase: "audio", fraction: 1, framesDone, framesTotal });
      return result.outputPath;
    } finally {
      unsubscribe();
      signal.removeEventListener("abort", onAbort);
    }
  } finally {
    for (const input of inputs.values()) input.dispose();
    if (!finished) await api.abortExport(jobId);
  }
}
