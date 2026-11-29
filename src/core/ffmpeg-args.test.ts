import { describe, expect, it } from "vitest";
import {
  editCopyArgs,
  editCopyFilter,
  editCopySize,
  formatFrameRate,
  isHdr,
  isSupportedMediaPath,
  parseProgress,
  probeArgs,
} from "./ffmpeg-args";
import type { ProbeInfo } from "./proxy";

const base: ProbeInfo = {
  container: "mov,mp4,m4a,3gp,3g2,mj2",
  durationSec: 10,
  videoCodec: "hevc",
  pixFmt: "yuv420p10le",
  colorTransfer: "arib-std-b67",
  codedWidth: 3840,
  codedHeight: 2160,
  width: 2160,
  height: 3840,
  rotation: -90,
  rFrameRate: 30,
  avgFrameRate: 30,
  hasAudio: true,
  audioCodec: "aac",
};

describe("isSupportedMediaPath", () => {
  it("accepts video extensions case-insensitively", () => {
    expect(isSupportedMediaPath("/a/IMG_0001.MOV")).toBe(true);
    expect(isSupportedMediaPath("C:\\v\\clip.mp4")).toBe(true);
    expect(isSupportedMediaPath("x.m4v")).toBe(true);
    expect(isSupportedMediaPath("obs.mkv")).toBe(true);
    expect(isSupportedMediaPath("notes.txt")).toBe(false);
    expect(isSupportedMediaPath("mp4")).toBe(false);
  });
});

describe("probeArgs", () => {
  it("requests JSON format and streams", () => {
    expect(probeArgs("/v.mp4")).toEqual(["-v", "error", "-print_format", "json", "-show_format", "-show_streams", "/v.mp4"]);
  });
});

describe("editCopySize", () => {
  it("scales the long edge down to 1920 keeping orientation and even sizes", () => {
    expect(editCopySize(3840, 2160)).toEqual({ w: 1920, h: 1080 });
    expect(editCopySize(2160, 3840)).toEqual({ w: 1080, h: 1920 });
    expect(editCopySize(1920, 1080)).toEqual({ w: 1920, h: 1080 });
    expect(editCopySize(1281, 721)).toEqual({ w: 1282, h: 722 });
    expect(editCopySize(4096, 2160)).toEqual({ w: 1920, h: 1012 });
  });
});

describe("formatFrameRate", () => {
  it("uses NTSC rationals and otherwise a rounded decimal", () => {
    expect(formatFrameRate(30000 / 1001)).toBe("30000/1001");
    expect(formatFrameRate(59.94)).toBe("60000/1001");
    expect(formatFrameRate(23.976)).toBe("24000/1001");
    expect(formatFrameRate(25)).toBe("25");
    expect(formatFrameRate(30)).toBe("30");
    expect(formatFrameRate(12.3456)).toBe("12.346");
  });
});

describe("editCopyFilter", () => {
  it("tone-maps HDR with zscale when available, then scales", () => {
    expect(isHdr(base)).toBe(true);
    const f = editCopyFilter(base, { zscale: true });
    expect(f).toMatch(/^zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,/);
    expect(f.endsWith("scale=1080:1920:flags=bicubic,format=yuv420p")).toBe(true);
  });

  it("falls back to scale + 8-bit without zscale", () => {
    expect(editCopyFilter(base, { zscale: false })).toBe("scale=1080:1920:flags=bicubic,format=yuv420p");
  });

  it("does not tone-map SDR", () => {
    const sdr = { ...base, colorTransfer: "bt709" };
    expect(isHdr(sdr)).toBe(false);
    expect(editCopyFilter(sdr, { zscale: true })).not.toContain("tonemap");
    expect(isHdr({ ...base, colorTransfer: null })).toBe(false);
  });
});

describe("editCopyArgs", () => {
  it("builds an H.264 + AAC CFR command with 1 s keyframes and progress output", () => {
    const args = editCopyArgs({ ...base, avgFrameRate: 30000 / 1001 }, "/in.mov", "/out.mp4", { zscale: true });
    const joined = args.join(" ");
    expect(args[args.indexOf("-i") + 1]).toBe("/in.mov");
    expect(args.at(-1)).toBe("/out.mp4");
    expect(joined).toContain("-fps_mode cfr -r 30000/1001");
    expect(joined).toContain("-c:v libx264 -preset veryfast -crf 18");
    expect(joined).toContain("-g 30 -keyint_min 30");
    expect(joined).toContain("-map 0:a:0 -c:a aac -b:a 192k -ar 48000 -ac 2");
    expect(joined).toContain("-movflags +faststart -f mp4 -progress pipe:1");
  });

  it("omits audio options when there is no audio", () => {
    const args = editCopyArgs({ ...base, hasAudio: false, audioCodec: null }, "/in.mov", "/out.mp4", { zscale: true });
    expect(args).not.toContain("-c:a");
    expect(args).not.toContain("0:a:0");
  });
});

describe("parseProgress", () => {
  it("reads out_time_us and the end marker", () => {
    expect(parseProgress("frame=10\nout_time_us=2500000\nprogress=continue\n")).toEqual({ outTimeSec: 2.5, done: false });
    expect(parseProgress("out_time_ms=1000000\r\nprogress=end\r\n")).toEqual({ outTimeSec: 1, done: true });
  });

  it("ignores missing or invalid values", () => {
    expect(parseProgress("out_time_us=N/A\nbitrate=1k")).toEqual({ done: false });
    expect(parseProgress("")).toEqual({ done: false });
  });
});
