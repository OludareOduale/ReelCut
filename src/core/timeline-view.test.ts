import { describe, expect, it } from "vitest";
import {
  DEFAULT_PX_PER_SEC,
  MAX_PX_PER_SEC,
  MIN_MAJOR_SPACING_PX,
  MIN_PX_PER_SEC,
  clampZoom,
  computePeaks,
  fitZoom,
  formatRulerLabel,
  peakRange,
  rulerTicks,
  thumbnailPlan,
  thumbnailSlots,
  waveDisplay,
  zoomAround,
} from "./timeline-view";

describe("zoom", () => {
  it("clamps", () => {
    expect(clampZoom(0.1)).toBe(MIN_PX_PER_SEC);
    expect(clampZoom(1e6)).toBe(MAX_PX_PER_SEC);
    expect(clampZoom(50)).toBe(50);
  });

  it("fits a duration into a width", () => {
    expect(fitZoom(10, 1000)).toBe(100);
    expect(fitZoom(3600, 1000)).toBe(MIN_PX_PER_SEC);
    expect(fitZoom(0, 1000)).toBe(DEFAULT_PX_PER_SEC);
    expect(fitZoom(10, 0)).toBe(DEFAULT_PX_PER_SEC);
  });

  it("keeps the time under the cursor fixed", () => {
    // At 10 px/s, scrolled 100 px, cursor at 50 px -> 15 s under the cursor.
    const r = zoomAround(10, 2, 50, 100);
    expect(r.pxPerSec).toBe(20);
    expect((r.scrollLeft + 50) / r.pxPerSec).toBeCloseTo(15);
  });

  it("never scrolls negative and respects zoom limits", () => {
    expect(zoomAround(10, 0.5, 300, 0).scrollLeft).toBe(0);
    expect(zoomAround(MAX_PX_PER_SEC, 4, 0, 0).pxPerSec).toBe(MAX_PX_PER_SEC);
  });
});

describe("rulerTicks", () => {
  it("picks a major step at least MIN_MAJOR_SPACING_PX apart", () => {
    for (const pps of [2, 7, 40, 100, 400]) {
      const { majorStep } = rulerTicks(pps, 0, 10);
      expect(majorStep * pps).toBeGreaterThanOrEqual(MIN_MAJOR_SPACING_PX);
    }
    expect(rulerTicks(40, 0, 10).majorStep).toBe(2);
    expect(rulerTicks(400, 0, 1).majorStep).toBe(0.2);
  });

  it("falls back to the largest step at extreme zoom-out", () => {
    expect(rulerTicks(0.01, 0, 10).majorStep).toBe(600);
  });

  it("emits 5 minor steps per major covering the range", () => {
    const { ticks } = rulerTicks(40, 0, 4);
    expect(ticks.map((t) => t.sec)).toEqual([0, 0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8, 3.2, 3.6, 4]);
    expect(ticks.filter((t) => t.major).map((t) => t.sec)).toEqual([0, 2, 4]);
  });

  it("starts near the visible range and never before 0", () => {
    const { ticks } = rulerTicks(40, 10.1, 11);
    expect(ticks[0].sec).toBe(10);
    expect(rulerTicks(40, -5, 0).ticks[0].sec).toBe(0);
  });
});

describe("formatRulerLabel", () => {
  it("formats minutes and seconds, with tenths for sub-second steps", () => {
    expect(formatRulerLabel(0, 1)).toBe("0:00");
    expect(formatRulerLabel(75, 5)).toBe("1:15");
    expect(formatRulerLabel(1.2, 0.2)).toBe("0:01.2");
    expect(formatRulerLabel(61.5, 0.5)).toBe("1:01.5");
  });
});

describe("thumbnailPlan", () => {
  it("uses one per 2 s, capped at 300", () => {
    expect(thumbnailPlan(10)).toEqual({ intervalSec: 2, count: 5 });
    expect(thumbnailPlan(300)).toEqual({ intervalSec: 2, count: 150 });
    expect(thumbnailPlan(1200)).toEqual({ intervalSec: 4, count: 300 });
    expect(thumbnailPlan(0.5)).toEqual({ intervalSec: 2, count: 1 });
  });

  it("never asks for a frame past the last interval boundary", () => {
    expect(thumbnailPlan(2.03)).toEqual({ intervalSec: 2, count: 1 });
    expect(thumbnailPlan(5.9)).toEqual({ intervalSec: 2, count: 2 });
    expect(thumbnailPlan(1201).count).toBe(300);
  });
});

describe("thumbnailSlots", () => {
  const base = { clipX: 100, clipWidthPx: 400, inSec: 0, pxPerSec: 20, tileW: 100, intervalSec: 2, count: 50, viewStartPx: 0, viewEndPx: 10_000 };

  it("tiles the clip and maps each slot to the nearest thumbnail", () => {
    expect(thumbnailSlots(base)).toEqual([
      { x: 100, index: 0 },
      { x: 200, index: 3 }, // 5 s -> 2.5 -> round 3
      { x: 300, index: 5 },
      { x: 400, index: 8 }, // 15 s -> 7.5 -> 8
    ]);
  });

  it("only returns slots that intersect the view", () => {
    const slots = thumbnailSlots({ ...base, viewStartPx: 250, viewEndPx: 320 });
    expect(slots.map((s) => s.x)).toEqual([200, 300]);
  });

  it("offsets by the clip's in point and clamps to the last thumbnail", () => {
    expect(thumbnailSlots({ ...base, inSec: 10, clipWidthPx: 100 })[0].index).toBe(5);
    expect(thumbnailSlots({ ...base, inSec: 1000, clipWidthPx: 100 })[0].index).toBe(49);
  });

  it("returns nothing for empty input", () => {
    expect(thumbnailSlots({ ...base, tileW: 0 })).toEqual([]);
    expect(thumbnailSlots({ ...base, count: 0 })).toEqual([]);
  });
});

describe("peaks", () => {
  it("computes min/max per bucket, normalised", () => {
    const samples = Int16Array.from([0, 16384, -32768, 100, 32767, -100]);
    const peaks = computePeaks(samples, 300, 100); // bucket = 3 samples
    expect(Array.from(peaks)).toEqual([-1, 0.5000152587890625, -0.0030517578125, 1]);
  });

  it("handles a partial last bucket and silence", () => {
    const peaks = computePeaks(new Int16Array(5), 300, 100);
    expect(peaks.length).toBe(4);
    expect(Array.from(peaks).every((v) => v === 0)).toBe(true);
  });

  it("peakRange combines the buckets for a time range", () => {
    const peaks = Float32Array.from([-0.1, 0.2, -0.5, 0.1, -0.2, 0.9]); // 3 buckets at 10/s
    expect(peakRange(peaks, 10, 0, 0.2)).toEqual({ min: expect.closeTo(-0.5), max: expect.closeTo(0.2) });
    expect(peakRange(peaks, 10, 0.2, 0.3)).toEqual({ min: expect.closeTo(-0.2), max: expect.closeTo(0.9) });
    // Ranges thinner than a bucket still read one bucket.
    expect(peakRange(peaks, 10, 0.05, 0.051).max).toBeCloseTo(0.2);
    expect(peakRange(peaks, 10, 5, 6)).toEqual({ min: 0, max: 0 });
  });
});

describe("waveDisplay", () => {
  it("uses square-root scaling, keeps sign and clamps", () => {
    expect(waveDisplay(0)).toBe(0);
    expect(waveDisplay(0.25)).toBe(0.5);
    expect(waveDisplay(-0.25)).toBe(-0.5);
    expect(waveDisplay(4)).toBe(1);
  });
});
