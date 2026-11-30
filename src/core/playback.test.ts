import { describe, expect, it } from "vitest";
import { CUT_EPSILON, clampToTimeline, displayTime, reachedOut, shouldPreroll, stepFrames, timelineTimeOf } from "./playback";
import { makeClip } from "./test-utils/fixtures";

const clips = [makeClip("A", 10, 14), makeClip("B", 0, 2)];

describe("timelineTimeOf", () => {
  it("maps a clip's video time to timeline time", () => {
    expect(timelineTimeOf(clips, "A", 11)).toBe(1);
    expect(timelineTimeOf(clips, "B", 1.5)).toBe(5.5);
  });

  it("clamps to the clip's range", () => {
    expect(timelineTimeOf(clips, "A", 5)).toBe(0);
    expect(timelineTimeOf(clips, "A", 99)).toBe(4);
  });

  it("returns null for a removed clip", () => {
    expect(timelineTimeOf(clips, "gone", 1)).toBeNull();
  });
});

describe("reachedOut / shouldPreroll", () => {
  it("detects the out point within epsilon or on ended", () => {
    expect(reachedOut(clips[0], 13.9)).toBe(false);
    expect(reachedOut(clips[0], 14 - CUT_EPSILON / 2)).toBe(true);
    expect(reachedOut(clips[0], 12, true)).toBe(true);
  });

  it("pre-rolls in the last second", () => {
    expect(shouldPreroll(clips[0], 12.9)).toBe(false);
    expect(shouldPreroll(clips[0], 13)).toBe(true);
  });
});

describe("stepFrames", () => {
  it("steps by frames on the frame grid", () => {
    expect(stepFrames(1, 1, 30, 10)).toBeCloseTo(1 + 1 / 30);
    expect(stepFrames(1.01, -1, 30, 10)).toBeCloseTo(29 / 30);
    expect(stepFrames(2, 30, 30, 10)).toBeCloseTo(3);
  });

  it("stays within the timeline", () => {
    expect(stepFrames(0, -5, 30, 10)).toBe(0);
    expect(stepFrames(9.99, 30, 30, 10)).toBe(10);
  });
});

describe("clampToTimeline / displayTime", () => {
  it("clamps", () => {
    expect(clampToTimeline(-1, 5)).toBe(0);
    expect(clampToTimeline(7, 5)).toBe(5);
    expect(clampToTimeline(1, -1)).toBe(0);
  });

  it("shows the last frame at the end of the timeline", () => {
    expect(displayTime(6, clips, 30)).toBeCloseTo(6 - 1 / 60);
    expect(displayTime(2, clips, 30)).toBe(2);
    expect(displayTime(-1, clips, 30)).toBe(0);
    expect(displayTime(3, [], 30)).toBe(0);
  });
});
