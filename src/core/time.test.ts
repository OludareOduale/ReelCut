import { describe, expect, it } from "vitest";
import { formatTimecode } from "./time";

describe("formatTimecode", () => {
  it("formats zero", () => {
    expect(formatTimecode(0, 30)).toBe("00:00.00");
  });

  it("formats minutes, seconds and frames", () => {
    expect(formatTimecode(65.5, 30)).toBe("01:05.15");
    expect(formatTimecode(65.5, 60)).toBe("01:05.30");
  });

  it("rounds to the nearest frame without overflowing the frame field", () => {
    expect(formatTimecode(0.9999, 30)).toBe("00:01.00");
  });

  it("supports times over an hour as minutes", () => {
    expect(formatTimecode(3725, 30)).toBe("62:05.00");
  });

  it("treats negative and non-finite input as zero", () => {
    expect(formatTimecode(-3, 30)).toBe("00:00.00");
    expect(formatTimecode(Number.NaN, 30)).toBe("00:00.00");
  });
});
