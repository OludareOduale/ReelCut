import { describe, expect, it } from "vitest";
import { CUT_FADE_SEC, clipGain, cutFadeAt, formatVolume } from "./audio";

describe("clipGain", () => {
  it("applies mute and clamps", () => {
    expect(clipGain({ volume: 1.5, muted: false })).toBe(1.5);
    expect(clipGain({ volume: 1.5, muted: true })).toBe(0);
    expect(clipGain({ volume: 5, muted: false })).toBe(2);
    expect(clipGain({ volume: -1, muted: false })).toBe(0);
  });
});

describe("cutFadeAt", () => {
  it("fades in and out over CUT_FADE_SEC", () => {
    expect(cutFadeAt(0, 2)).toBe(0);
    expect(cutFadeAt(CUT_FADE_SEC / 2, 2)).toBeCloseTo(0.5);
    expect(cutFadeAt(1, 2)).toBe(1);
    expect(cutFadeAt(2 - CUT_FADE_SEC / 2, 2)).toBeCloseTo(0.5);
    expect(cutFadeAt(2, 2)).toBe(0);
  });

  it("is silent outside the clip and shortens fades for tiny clips", () => {
    expect(cutFadeAt(-1, 2)).toBe(0);
    expect(cutFadeAt(3, 2)).toBe(0);
    expect(cutFadeAt(0.005, 0.01)).toBeCloseTo(1);
    expect(cutFadeAt(0, 0)).toBe(1);
  });
});

describe("formatVolume", () => {
  it("formats", () => {
    expect(formatVolume({ volume: 1.5, muted: false })).toBe("150%");
    expect(formatVolume({ volume: 1, muted: true })).toBe("Muted");
  });
});
