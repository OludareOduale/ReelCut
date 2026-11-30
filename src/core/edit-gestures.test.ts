import { describe, expect, it } from "vitest";
import { insertionMarkerSec, reorderTarget, snapTargets, snapTime, trimTarget } from "./edit-gestures";
import { MIN_CLIP_SEC } from "./timeline";
import { makeClip } from "./test-utils/fixtures";

// A [0,4) B [4,6) C [6,11)
const clips = [makeClip("A", 10, 14), makeClip("B", 0, 2), makeClip("C", 5, 10)];

describe("snapTime", () => {
  it("snaps to the nearest target within the threshold", () => {
    expect(snapTime(4.05, [0, 4, 6], 0.1)).toEqual({ t: 4, snapped: 4 });
    expect(snapTime(5.2, [0, 4, 6], 0.1)).toEqual({ t: 5.2, snapped: null });
    expect(snapTime(5.06, [5, 5.1], 0.1)).toEqual({ t: 5.1, snapped: 5.1 });
  });
});

describe("snapTargets", () => {
  it("includes 0, the playhead and the other clips' edges", () => {
    expect(snapTargets(clips, 1, 2.5).sort((a, b) => a - b)).toEqual([0, 0, 2.5, 4, 6, 11]);
  });
});

describe("trimTarget", () => {
  const base = { clip: clips[1], clipStartSec: 4, assetDurationSec: 30, snapTo: [], snapThresholdSec: 0.1 };

  it("dragging the start edge right trims the head", () => {
    expect(trimTarget({ ...base, edge: "start", pointerSec: 4.5 })).toMatchObject({ inSec: 0.5, outSec: 2 });
  });

  it("dragging the start edge left reveals earlier source, but not before 0", () => {
    const c = { ...base, clip: clips[2], clipStartSec: 6 };
    expect(trimTarget({ ...c, edge: "start", pointerSec: 4 })).toMatchObject({ inSec: 3 });
    expect(trimTarget({ ...c, edge: "start", pointerSec: -10 })).toMatchObject({ inSec: 0 });
  });

  it("dragging the end edge sets the out point, within the asset", () => {
    expect(trimTarget({ ...base, edge: "end", pointerSec: 5 })).toMatchObject({ inSec: 0, outSec: 1 });
    expect(trimTarget({ ...base, edge: "end", pointerSec: 100 })).toMatchObject({ outSec: 30 });
  });

  it("keeps at least the minimum length", () => {
    expect(trimTarget({ ...base, edge: "start", pointerSec: 99 }).inSec).toBeCloseTo(2 - MIN_CLIP_SEC);
    expect(trimTarget({ ...base, edge: "end", pointerSec: 0 }).outSec).toBeCloseTo(MIN_CLIP_SEC);
  });

  it("snaps to the playhead and reports it", () => {
    const r = trimTarget({ ...base, edge: "end", pointerSec: 5.04, snapTo: [5.1] });
    expect(r.outSec).toBeCloseTo(1.1);
    expect(r.snapped).toBe(5.1);
  });

  it("does not report a snap that was clamped away", () => {
    const r = trimTarget({ ...base, edge: "end", pointerSec: 3.95, snapTo: [4] });
    expect(r.snapped).toBeNull();
  });
});

describe("reorderTarget", () => {
  it("moves right past the midpoints of later clips", () => {
    expect(reorderTarget(clips, 0, 1)).toBe(0); // still before B's midpoint
    expect(reorderTarget(clips, 0, 5.5)).toBe(1); // past B's midpoint (5)
    expect(reorderTarget(clips, 0, 10)).toBe(2); // past C's midpoint (8.5)
  });

  it("moves left past the midpoints of earlier clips", () => {
    expect(reorderTarget(clips, 2, 7)).toBe(2);
    expect(reorderTarget(clips, 2, 4.5)).toBe(1);
    expect(reorderTarget(clips, 2, 0.5)).toBe(0);
  });

  it("clamps outside the timeline", () => {
    expect(reorderTarget(clips, 1, -5)).toBe(0);
    expect(reorderTarget(clips, 1, 99)).toBe(2);
  });
});

describe("insertionMarkerSec", () => {
  it("is the start of the target clip when moving left, its end when moving right", () => {
    expect(insertionMarkerSec(clips, 2, 0)).toBe(0);
    expect(insertionMarkerSec(clips, 2, 1)).toBe(4);
    expect(insertionMarkerSec(clips, 0, 1)).toBe(6);
    expect(insertionMarkerSec(clips, 0, 2)).toBe(11);
    expect(insertionMarkerSec(clips, 1, 1)).toBe(4);
  });
});
