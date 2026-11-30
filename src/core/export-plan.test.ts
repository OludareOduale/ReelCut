import { describe, expect, it } from "vitest";
import {
  buildAudioFilter,
  buildMuxArgs,
  clipFrameRanges,
  frameCount,
  planAudio,
  sourceTimeForFrame,
  videoBitrate,
} from "./export-plan";
import { makeClip } from "./test-utils/fixtures";

describe("frames", () => {
  it("bitrates and frame counts", () => {
    expect(videoBitrate(30)).toBe(12_000_000);
    expect(videoBitrate(60)).toBe(16_000_000);
    expect(frameCount(10, 30)).toBe(300);
    expect(frameCount(0.001, 30)).toBe(1);
  });

  it("assigns every output frame to exactly one clip", () => {
    const clips = [makeClip("A", 0, 1.01), makeClip("B", 5, 6), makeClip("C", 0, 0.01), makeClip("D", 2, 3.5)];
    const ranges = clipFrameRanges(clips, 30);
    expect(ranges).toEqual([
      { clipIndex: 0, startFrame: 0, endFrame: 30 }, // 0 .. 1.01 s
      { clipIndex: 1, startFrame: 30, endFrame: 60 }, // 1.01 .. 2.01 s
      { clipIndex: 2, startFrame: 60, endFrame: 61 }, // 2.01 .. 2.02 s straddles frame 60.5
      { clipIndex: 3, startFrame: 61, endFrame: 106 },
    ]);
    // contiguous
    for (let i = 1; i < ranges.length; i++) expect(ranges[i].startFrame).toBe(ranges[i - 1].endFrame);
  });

  it("skips clips that round to zero frames", () => {
    const ranges = clipFrameRanges([makeClip("A", 0, 1), makeClip("B", 0, 0.01), makeClip("C", 0, 1)], 30);
    expect(ranges.map((r) => r.clipIndex)).toEqual([0, 2]);
    expect(ranges[1]).toEqual({ clipIndex: 2, startFrame: 30, endFrame: 60 });
  });

  it("maps output frames to source times within the clip", () => {
    const clip = makeClip("B", 5, 6);
    const range = { clipIndex: 1, startFrame: 30, endFrame: 60 };
    expect(sourceTimeForFrame(clip, range, 30, 30)).toBe(5);
    expect(sourceTimeForFrame(clip, range, 45, 30)).toBeCloseTo(5.5);
    expect(sourceTimeForFrame(clip, range, 90, 30)).toBeLessThan(6);
  });
});

describe("planAudio", () => {
  it("dedupes media inputs, uses silence for muted/silent clips", () => {
    const clips = [
      makeClip("A", 0, 1, { assetId: "x" }),
      makeClip("B", 2, 3, { assetId: "y", muted: true }),
      makeClip("C", 4, 5, { assetId: "x", volume: 1.5 }),
      makeClip("D", 0, 1, { assetId: "z" }),
    ];
    const plan = planAudio(clips, (id) => `/m/${id}.mp4`, (id) => id !== "z");
    expect(plan.mediaInputs).toEqual(["/m/x.mp4"]);
    expect(plan.segments).toEqual([
      { inputIndex: 1, inSec: 0, outSec: 1, gain: 1 },
      { inputIndex: null, inSec: 2, outSec: 3, gain: 0 },
      { inputIndex: 1, inSec: 4, outSec: 5, gain: 1.5 },
      { inputIndex: null, inSec: 0, outSec: 1, gain: 0 },
    ]);
  });
});

describe("buildAudioFilter", () => {
  it("trims, formats, applies volume and fades, and concatenates", () => {
    const f = buildAudioFilter([
      { inputIndex: 1, inSec: 1.5, outSec: 3, gain: 0.5 },
      { inputIndex: null, inSec: 0, outSec: 2, gain: 0 },
    ]);
    expect(f).toContain("[1:a:0]atrim=start=1.5:end=3,asetpts=PTS-STARTPTS,aresample=48000");
    expect(f).toContain("channel_layouts=stereo,volume=0.5,afade=t=in:d=0.01,afade=t=out:st=1.49:d=0.01[a0]");
    expect(f).toContain("anullsrc=r=48000:cl=stereo,atrim=duration=2,");
    expect(f.endsWith("[a0][a1]concat=n=2:v=0:a=1,apad[aout]")).toBe(true);
  });

  it("shortens fades for tiny clips and handles empty input", () => {
    expect(buildAudioFilter([{ inputIndex: 1, inSec: 0, outSec: 0.004, gain: 1 }])).toContain("afade=t=in:d=0.002");
    expect(buildAudioFilter([])).toBe("");
  });
});

describe("buildMuxArgs", () => {
  it("copies video, mixes audio from a script and moves the index to the front", () => {
    const args = buildMuxArgs({ videoPath: "/v.mp4", mediaInputs: ["/a.mp4", "/b.mp4"], filterScriptPath: "/f.txt", outputPath: "/out.mp4", durationSec: 12.5 });
    const j = args.join(" ");
    expect(j).toContain("-i /v.mp4 -i /a.mp4 -i /b.mp4");
    expect(j).toContain("-filter_complex_script /f.txt -map 0:v:0 -map [aout]");
    expect(j).toContain("-c:a aac -b:a 192k -ar 48000 -ac 2");
    expect(j).toContain("-c:v copy -t 12.5 -movflags +faststart -f mp4");
    expect(args.at(-1)).toBe("/out.mp4");
  });

  it("works without audio", () => {
    const j = buildMuxArgs({ videoPath: "/v.mp4", mediaInputs: [], filterScriptPath: null, outputPath: "/o.mp4", durationSec: 1 }).join(" ");
    expect(j).not.toContain("aac");
    expect(j).toContain("-map 0:v:0 -c:v copy");
  });
});
