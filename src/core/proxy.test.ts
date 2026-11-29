import { describe, expect, it } from "vitest";
import { ProbeError, effectiveFps, needsEditCopy, parseFfprobe, parseFrameRate } from "./proxy";

/** Minimal ffprobe JSON for a clean 1080p30 H.264 MP4 with AAC audio. */
function probeJson(video: Record<string, unknown> = {}, extra: { audio?: Record<string, unknown> | null; format?: Record<string, unknown> } = {}) {
  const streams: Record<string, unknown>[] = [
    {
      codec_type: "video",
      codec_name: "h264",
      width: 1920,
      height: 1080,
      pix_fmt: "yuv420p",
      color_transfer: "bt709",
      r_frame_rate: "30/1",
      avg_frame_rate: "30/1",
      ...video,
    },
  ];
  if (extra.audio !== null) streams.push({ codec_type: "audio", codec_name: "aac", ...extra.audio });
  return { streams, format: { format_name: "mov,mp4,m4a,3gp,3g2,mj2", duration: "12.5", ...extra.format } };
}

describe("parseFrameRate", () => {
  it("parses fractions and integers", () => {
    expect(parseFrameRate("30000/1001")).toBeCloseTo(29.97, 2);
    expect(parseFrameRate("60")).toBe(60);
  });

  it("returns 0 for unusable values", () => {
    expect(parseFrameRate("0/0")).toBe(0);
    expect(parseFrameRate("abc")).toBe(0);
    expect(parseFrameRate(undefined)).toBe(0);
  });
});

describe("parseFfprobe", () => {
  it("extracts the fields we need", () => {
    expect(parseFfprobe(probeJson())).toEqual({
      container: "mov,mp4,m4a,3gp,3g2,mj2",
      durationSec: 12.5,
      videoCodec: "h264",
      pixFmt: "yuv420p",
      colorTransfer: "bt709",
      codedWidth: 1920,
      codedHeight: 1080,
      width: 1920,
      height: 1080,
      rotation: 0,
      rFrameRate: 30,
      avgFrameRate: 30,
      hasAudio: true,
      audioCodec: "aac",
    });
  });

  it("swaps display size for 90/270 degree rotation (side data or tag)", () => {
    const a = parseFfprobe(probeJson({ side_data_list: [{ side_data_type: "Display Matrix", rotation: -90 }] }));
    expect(a).toMatchObject({ width: 1080, height: 1920, rotation: -90 });
    const b = parseFfprobe(probeJson({ tags: { rotate: "270" } }));
    expect(b).toMatchObject({ width: 1080, height: 1920, rotation: 270 });
    const c = parseFfprobe(probeJson({ tags: { rotate: "180" } }));
    expect(c).toMatchObject({ width: 1920, height: 1080 });
  });

  it("handles files without audio and missing color info", () => {
    const p = parseFfprobe(probeJson({ color_transfer: undefined }, { audio: null }));
    expect(p).toMatchObject({ hasAudio: false, audioCodec: null, colorTransfer: null });
  });

  it("falls back to the stream duration", () => {
    const p = parseFfprobe(probeJson({ duration: "7" }, { format: { duration: undefined } }));
    expect(p.durationSec).toBe(7);
  });

  it("ignores attached cover art", () => {
    const json = probeJson();
    json.streams.unshift({ codec_type: "video", codec_name: "mjpeg", width: 300, height: 300, disposition: { attached_pic: 1 } });
    expect(parseFfprobe(json).videoCodec).toBe("h264");
  });

  it("throws for files without video, size or duration", () => {
    expect(() => parseFfprobe({ streams: [{ codec_type: "audio" }], format: {} })).toThrow(ProbeError);
    expect(() => parseFfprobe(null)).toThrow(/no video track/);
    expect(() => parseFfprobe(probeJson({ width: 0 }))).toThrow(/size/);
    expect(() => parseFfprobe(probeJson({}, { format: { duration: "N/A" } }))).toThrow(/duration/);
  });
});

describe("needsEditCopy", () => {
  const p = (video: Record<string, unknown> = {}, extra = {}) => parseFfprobe(probeJson(video, extra));

  it("is not needed for 1080p H.264 SDR MP4 with AAC", () => {
    expect(needsEditCopy(p())).toEqual({ needed: false, reasons: [] });
  });

  it("allows portrait 1080x1920", () => {
    expect(needsEditCopy(p({ width: 1080, height: 1920 })).needed).toBe(false);
  });

  it("flags iPhone HDR HEVC", () => {
    const r = needsEditCopy(p({ codec_name: "hevc", pix_fmt: "yuv420p10le", color_transfer: "arib-std-b67" }));
    expect(r.needed).toBe(true);
    expect(r.reasons).toEqual(["video codec hevc", "HDR", "high bit depth (yuv420p10le)"]);
  });

  it("flags PQ HDR", () => {
    expect(needsEditCopy(p({ color_transfer: "smpte2084" })).reasons).toContain("HDR");
  });

  it("flags 4K", () => {
    expect(needsEditCopy(p({ width: 3840, height: 2160 })).reasons).toEqual(["resolution 3840x2160"]);
  });

  it("flags MKV containers", () => {
    expect(needsEditCopy(p({}, { format: { format_name: "matroska,webm" } })).reasons).toEqual([
      "container matroska,webm",
    ]);
  });

  it("flags variable frame rate but tolerates tiny differences", () => {
    expect(needsEditCopy(p({ avg_frame_rate: "2500/100" })).reasons).toEqual(["variable frame rate"]);
    expect(needsEditCopy(p({ r_frame_rate: "30000/1001", avg_frame_rate: "2997/100" })).needed).toBe(false);
  });

  it("flags PCM audio (common in camera MOVs)", () => {
    expect(needsEditCopy(p({}, { audio: { codec_name: "pcm_s16le" } })).reasons).toEqual(["audio codec pcm_s16le"]);
  });
});

describe("effectiveFps", () => {
  const p = (video: Record<string, unknown>) => parseFfprobe(probeJson(video));

  it("prefers avg rate, falls back to nominal, then 30, and caps at 60", () => {
    expect(effectiveFps(p({ avg_frame_rate: "30000/1001" }))).toBeCloseTo(29.97, 2);
    expect(effectiveFps(p({ avg_frame_rate: "0/0", r_frame_rate: "25/1" }))).toBe(25);
    expect(effectiveFps(p({ avg_frame_rate: "0/0", r_frame_rate: "0/0" }))).toBe(30);
    expect(effectiveFps(p({ avg_frame_rate: "120/1", r_frame_rate: "120/1" }))).toBe(60);
  });
});
