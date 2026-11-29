import { describe, expect, it } from "vitest";
import { PEAKS_SAMPLE_RATE, peaksAudioArgs, spriteLayout, thumbnailArgs } from "./ffmpeg-analysis";

describe("spriteLayout", () => {
  it("lays out landscape thumbnails in rows of up to 20", () => {
    expect(spriteLayout(300, 1920, 1080)).toEqual({ intervalSec: 2, count: 150, columns: 20, rows: 8, tileW: 160, tileH: 90 });
  });

  it("uses narrower tiles for portrait and fewer columns for short clips", () => {
    expect(spriteLayout(6, 1080, 1920)).toEqual({ intervalSec: 2, count: 3, columns: 3, rows: 1, tileW: 50, tileH: 90 });
  });
});

describe("thumbnailArgs", () => {
  it("decodes keyframes only and tiles into one JPEG", () => {
    const args = thumbnailArgs("/in.mp4", "/out.jpg", spriteLayout(300, 1920, 1080));
    const joined = args.join(" ");
    expect(joined).toContain("-skip_frame nokey -i /in.mp4");
    expect(joined).toContain("-vf fps=1/2:eof_action=pass,scale=160:90:flags=fast_bilinear,tile=20x8");
    expect(joined).toContain("-frames:v 1");
    expect(args.at(-1)).toBe("/out.jpg");
  });
});

describe("peaksAudioArgs", () => {
  it("outputs mono s16le PCM to stdout", () => {
    const joined = peaksAudioArgs("/in.mp4").join(" ");
    expect(joined).toContain(`-ac 1 -ar ${PEAKS_SAMPLE_RATE} -f s16le`);
    expect(joined.endsWith("pipe:1")).toBe(true);
  });
});
