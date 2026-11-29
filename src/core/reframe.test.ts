import { describe, expect, it } from "vitest";
import {
  MAX_ZOOM_OVER_FILL,
  clampReframe,
  computeDrawRect,
  coversFrame,
  defaultReframe,
  fillZoom,
  outputSize,
  panByPixels,
} from "./reframe";

const landscape = { w: 1920, h: 1080 };
const portrait = { w: 1080, h: 1920 };
const vertical = outputSize("9:16");

describe("outputSize", () => {
  it("returns 1080p sizes for each aspect", () => {
    expect(outputSize("9:16")).toEqual({ w: 1080, h: 1920 });
    expect(outputSize("1:1")).toEqual({ w: 1080, h: 1080 });
    expect(outputSize("16:9")).toEqual({ w: 1920, h: 1080 });
  });
});

describe("fillZoom", () => {
  it("is 1 when aspects match", () => {
    expect(fillZoom(portrait, vertical)).toBeCloseTo(1);
  });

  it("is (16/9)^2 for 16:9 source in a 9:16 frame", () => {
    expect(fillZoom(landscape, vertical)).toBeCloseTo((16 / 9) ** 2);
  });
});

describe("computeDrawRect", () => {
  it("fits the whole source at zoom 1 (letterboxed, centred)", () => {
    const r = computeDrawRect(landscape, vertical, { zoom: 1, offsetX: 0, offsetY: 0 });
    expect(r.dw).toBeCloseTo(1080);
    expect(r.dh).toBeCloseTo(607.5);
    expect(r.dx).toBeCloseTo(0);
    expect(r.dy).toBeCloseTo((1920 - 607.5) / 2);
  });

  it("covers the frame at fill zoom, centred by default", () => {
    const r = computeDrawRect(landscape, vertical, defaultReframe(landscape, vertical));
    expect(r.dh).toBeCloseTo(1920);
    expect(r.dw).toBeCloseTo(3413.33, 1);
    expect(r.dx).toBeCloseTo((1080 - r.dw) / 2);
    expect(r.dy).toBeCloseTo(0);
  });

  it("aligns edges at offsets -1 and 1", () => {
    const z = fillZoom(landscape, vertical);
    const left = computeDrawRect(landscape, vertical, { zoom: z, offsetX: -1, offsetY: 0 });
    const right = computeDrawRect(landscape, vertical, { zoom: z, offsetX: 1, offsetY: 0 });
    expect(left.dx).toBeCloseTo(0);
    expect(right.dx + right.dw).toBeCloseTo(1080);
  });

  it("clamps out-of-range values", () => {
    const huge = computeDrawRect(landscape, vertical, { zoom: 999, offsetX: 5, offsetY: -5 });
    const max = computeDrawRect(landscape, vertical, {
      zoom: MAX_ZOOM_OVER_FILL * fillZoom(landscape, vertical),
      offsetX: 1,
      offsetY: -1,
    });
    expect(huge).toEqual(max);
  });
});

describe("clampReframe", () => {
  it("keeps zoom within [1, 4x fill] and offsets within [-1, 1]", () => {
    expect(clampReframe(landscape, vertical, { zoom: 0.2, offsetX: -3, offsetY: 3 })).toEqual({
      zoom: 1,
      offsetX: -1,
      offsetY: 1,
    });
  });
});

describe("coversFrame", () => {
  it("is false when letterboxed and true at fill", () => {
    expect(coversFrame(landscape, vertical, { zoom: 1, offsetX: 0, offsetY: 0 })).toBe(false);
    expect(coversFrame(landscape, vertical, defaultReframe(landscape, vertical))).toBe(true);
    expect(coversFrame(landscape, vertical, { ...defaultReframe(landscape, vertical), offsetX: 1 })).toBe(true);
  });
});

describe("panByPixels", () => {
  const filled = defaultReframe(landscape, vertical);

  it("moves the image by the dragged amount", () => {
    const before = computeDrawRect(landscape, vertical, filled);
    const after = computeDrawRect(landscape, vertical, panByPixels(landscape, vertical, filled, 100, 0));
    expect(after.dx - before.dx).toBeCloseTo(100);
  });

  it("stops at the edge", () => {
    const r = panByPixels(landscape, vertical, filled, 100_000, 0);
    expect(r.offsetX).toBe(-1);
    expect(computeDrawRect(landscape, vertical, r).dx).toBeCloseTo(0);
  });

  it("leaves an axis unchanged when there is no slack on it", () => {
    const r = panByPixels(landscape, vertical, filled, 0, 300);
    expect(r.offsetY).toBe(0);
  });
});
