import { describe, expect, it } from "vitest";
import {
  MIN_CLIP_SEC,
  clipDuration,
  clipStartTimes,
  locate,
  removeClip,
  reorder,
  snapToFrame,
  split,
  timelineDuration,
  trimEnd,
  trimStart,
  updateClip,
} from "./timeline";
import { makeClip } from "./test-utils/fixtures";

// Three clips: A [0,4) B [4,6) C [6,11) on the timeline.
const A = makeClip("A", 10, 14);
const B = makeClip("B", 0, 2);
const C = makeClip("C", 5, 10);
const clips = [A, B, C];

const ids = (cs: { id: string }[]) => cs.map((c) => c.id);

describe("durations and start times", () => {
  it("computes clip and timeline durations", () => {
    expect(clipDuration(A)).toBe(4);
    expect(timelineDuration(clips)).toBe(11);
    expect(timelineDuration([])).toBe(0);
  });

  it("computes start times", () => {
    expect(clipStartTimes(clips)).toEqual([0, 4, 6]);
    expect(clipStartTimes([])).toEqual([]);
  });
});

describe("locate", () => {
  it("maps timeline time to clip and source time", () => {
    expect(locate(clips, 0)).toMatchObject({ index: 0, sourceSec: 10, clipStartSec: 0 });
    expect(locate(clips, 5)).toMatchObject({ index: 1, sourceSec: 1, clipStartSec: 4 });
    expect(locate(clips, 10.5)).toMatchObject({ index: 2, sourceSec: 9.5 });
  });

  it("treats clip starts as inclusive and ends as exclusive", () => {
    expect(locate(clips, 4)?.clip.id).toBe("B");
    expect(locate(clips, 6)?.clip.id).toBe("C");
  });

  it("returns null outside the timeline", () => {
    expect(locate(clips, -0.01)).toBeNull();
    expect(locate(clips, 11)).toBeNull();
    expect(locate(clips, Number.NaN)).toBeNull();
    expect(locate([], 0)).toBeNull();
  });
});

describe("trimStart", () => {
  it("moves the in point", () => {
    const out = trimStart(clips, "A", 12);
    expect(out[0]).toMatchObject({ inSec: 12, outSec: 14 });
    expect(timelineDuration(out)).toBe(9);
  });

  it("does not mutate the input", () => {
    trimStart(clips, "A", 12);
    expect(A.inSec).toBe(10);
  });

  it("clamps to 0 and to one minimum clip length before the out point", () => {
    expect(trimStart(clips, "A", -5)[0].inSec).toBe(0);
    expect(trimStart(clips, "A", 99)[0].inSec).toBeCloseTo(14 - MIN_CLIP_SEC);
  });

  it("ignores unknown ids and non-finite values", () => {
    expect(trimStart(clips, "nope", 1)).toEqual(clips);
    expect(trimStart(clips, "A", Number.NaN)).toEqual(clips);
  });
});

describe("trimEnd", () => {
  it("moves the out point", () => {
    expect(trimEnd(clips, "B", 1.5, 30)[1]).toMatchObject({ inSec: 0, outSec: 1.5 });
  });

  it("can extend up to the asset duration but not beyond", () => {
    expect(trimEnd(clips, "B", 20, 30)[1].outSec).toBe(20);
    expect(trimEnd(clips, "B", 99, 30)[1].outSec).toBe(30);
  });

  it("keeps at least the minimum clip length", () => {
    expect(trimEnd(clips, "B", -1, 30)[1].outSec).toBeCloseTo(MIN_CLIP_SEC);
  });

  it("ignores unknown ids and non-finite values", () => {
    expect(trimEnd(clips, "nope", 1, 30)).toEqual(clips);
    expect(trimEnd(clips, "B", Number.POSITIVE_INFINITY, 30)).toEqual(clips);
  });
});

describe("split", () => {
  it("splits the clip under the playhead into two", () => {
    const out = split(clips, 5, "B2");
    expect(ids(out)).toEqual(["A", "B", "B2", "C"]);
    expect(out[1]).toMatchObject({ inSec: 0, outSec: 1 });
    expect(out[2]).toMatchObject({ id: "B2", inSec: 1, outSec: 2 });
    expect(timelineDuration(out)).toBe(timelineDuration(clips));
  });

  it("keeps volume, mute and reframe on both halves, without sharing the reframe object", () => {
    const styled = [makeClip("X", 0, 10, { volume: 1.5, muted: true, reframe: { zoom: 2, offsetX: 0.3, offsetY: -0.2 } })];
    const [first, second] = split(styled, 4, "Y");
    for (const half of [first, second]) {
      expect(half).toMatchObject({ volume: 1.5, muted: true, reframe: { zoom: 2, offsetX: 0.3, offsetY: -0.2 } });
    }
    expect(second.reframe).not.toBe(first.reframe);
  });

  it("is a no-op at or within one minimum length of a clip boundary", () => {
    expect(split(clips, 4, "x")).toEqual(clips);
    expect(split(clips, 0, "x")).toEqual(clips);
    expect(split(clips, 4 + MIN_CLIP_SEC / 2, "x")).toEqual(clips);
    expect(split(clips, 6 - MIN_CLIP_SEC / 2, "x")).toEqual(clips);
  });

  it("is a no-op outside the timeline or on an empty timeline", () => {
    expect(split(clips, 11, "x")).toEqual(clips);
    expect(split(clips, -1, "x")).toEqual(clips);
    expect(split([], 0, "x")).toEqual([]);
  });

  it("works with frame-snapped times that are not exactly representable", () => {
    const t = snapToFrame(4 + 1 / 30, 30);
    const out = split(clips, t, "B2");
    expect(out).toHaveLength(4);
    expect(out[1].outSec).toBeCloseTo(1 / 30);
  });
});

describe("reorder", () => {
  it("moves a clip forward and backward", () => {
    expect(ids(reorder(clips, 0, 2))).toEqual(["B", "C", "A"]);
    expect(ids(reorder(clips, 2, 0))).toEqual(["C", "A", "B"]);
    expect(ids(reorder(clips, 1, 2))).toEqual(["A", "C", "B"]);
  });

  it("keeps the total duration", () => {
    expect(timelineDuration(reorder(clips, 0, 2))).toBe(11);
  });

  it("is a no-op for the same index or out-of-range / non-integer indices", () => {
    expect(ids(reorder(clips, 1, 1))).toEqual(["A", "B", "C"]);
    expect(ids(reorder(clips, -1, 1))).toEqual(["A", "B", "C"]);
    expect(ids(reorder(clips, 0, 3))).toEqual(["A", "B", "C"]);
    expect(ids(reorder(clips, 0.5, 1))).toEqual(["A", "B", "C"]);
    expect(reorder([], 0, 0)).toEqual([]);
  });

  it("does not mutate the input", () => {
    reorder(clips, 0, 2);
    expect(ids(clips)).toEqual(["A", "B", "C"]);
  });
});

describe("removeClip and updateClip", () => {
  it("removes a clip by id", () => {
    expect(ids(removeClip(clips, "B"))).toEqual(["A", "C"]);
    expect(ids(removeClip(clips, "nope"))).toEqual(["A", "B", "C"]);
  });

  it("updates volume, mute and reframe, clamping volume to 0..2", () => {
    expect(updateClip(clips, "A", { muted: true })[0].muted).toBe(true);
    expect(updateClip(clips, "A", { volume: 5 })[0].volume).toBe(2);
    expect(updateClip(clips, "A", { volume: -1 })[0].volume).toBe(0);
    expect(updateClip(clips, "A", { reframe: { zoom: 2, offsetX: 1, offsetY: 0 } })[0].reframe.zoom).toBe(2);
    expect(updateClip(clips, "nope", { muted: true })).toEqual(clips);
  });
});

describe("snapToFrame", () => {
  it("rounds to the nearest frame", () => {
    expect(snapToFrame(1.01, 30)).toBeCloseTo(1);
    expect(snapToFrame(1.02, 30)).toBeCloseTo(1 + 1 / 30);
    expect(snapToFrame(0.5, 60)).toBe(0.5);
  });
});
