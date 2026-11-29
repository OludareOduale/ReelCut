import { describe, expect, it } from "vitest";
import {
  MIN_OVERLAY_SEC,
  activeOverlays,
  addOverlay,
  applyStylePreset,
  createOverlay,
  moveOverlay,
  removeOverlay,
  setOverlayTiming,
  updateOverlay,
  visibleOverlayRange,
} from "./overlays";

const base = createOverlay("t1", 2, 20);

describe("createOverlay", () => {
  it("creates a 3 s centred white Inter overlay with outline and box off", () => {
    expect(base).toMatchObject({
      id: "t1",
      startSec: 2,
      endSec: 5,
      x: 0.5,
      y: 0.5,
      fontFamily: "Inter",
      fontSizePx: 64,
      color: "#ffffff",
      outline: { enabled: false },
      box: { enabled: false },
    });
  });

  it("is shortened to fit near the end of the timeline", () => {
    expect(createOverlay("t", 19, 20)).toMatchObject({ startSec: 19, endSec: 20 });
  });

  it("gets defaults objects that are not shared between overlays", () => {
    const other = createOverlay("t2", 0, 20);
    expect(other.outline).not.toBe(base.outline);
    expect(other.box).not.toBe(base.box);
  });
});

describe("setOverlayTiming", () => {
  it("clamps to the timeline", () => {
    expect(setOverlayTiming(base, -3, 50, 20)).toMatchObject({ startSec: 0, endSec: 20 });
  });

  it("enforces a minimum length", () => {
    const o = setOverlayTiming(base, 5, 5, 20);
    expect(o.endSec - o.startSec).toBeCloseTo(MIN_OVERLAY_SEC);
  });

  it("keeps the start early enough for the minimum length", () => {
    const o = setOverlayTiming(base, 20, 20, 20);
    expect(o.startSec).toBeCloseTo(20 - MIN_OVERLAY_SEC);
    expect(o.endSec).toBeCloseTo(20);
  });

  it("still gives a minimum length on an empty timeline", () => {
    expect(setOverlayTiming(base, 1, 2, 0)).toMatchObject({ startSec: 0, endSec: MIN_OVERLAY_SEC });
  });
});

describe("moveOverlay", () => {
  it("keeps the length and clamps to the timeline", () => {
    expect(moveOverlay(base, 10, 20)).toMatchObject({ startSec: 10, endSec: 13 });
    expect(moveOverlay(base, 19, 20)).toMatchObject({ startSec: 17, endSec: 20 });
    expect(moveOverlay(base, -4, 20)).toMatchObject({ startSec: 0, endSec: 3 });
  });
});

describe("add / remove / update", () => {
  it("adds and removes", () => {
    const list = addOverlay([], base);
    expect(list).toHaveLength(1);
    expect(removeOverlay(list, "t1")).toHaveLength(0);
    expect(removeOverlay(list, "nope")).toHaveLength(1);
  });

  it("merges outline and box field by field", () => {
    const [o] = updateOverlay([base], "t1", { text: "Hi", outline: { enabled: true }, box: { opacity: 0.3 } });
    expect(o.text).toBe("Hi");
    expect(o.outline).toEqual({ ...base.outline, enabled: true });
    expect(o.box).toEqual({ ...base.box, opacity: 0.3 });
    expect(base.outline.enabled).toBe(false);
  });

  it("clamps position, size and style ranges", () => {
    const [o] = updateOverlay([base], "t1", {
      x: 2,
      y: -1,
      fontSizePx: 9999,
      outline: { widthPx: 50 },
      box: { opacity: 3, paddingPx: -5, radiusPx: 100 },
    });
    expect(o).toMatchObject({ x: 1, y: 0, fontSizePx: 400 });
    expect(o.outline.widthPx).toBe(20);
    expect(o.box).toMatchObject({ opacity: 1, paddingPx: 0, radiusPx: 60 });
  });

  it("leaves other overlays untouched", () => {
    const other = createOverlay("t2", 0, 20);
    const list = updateOverlay([base, other], "t1", { text: "x" });
    expect(list[1]).toBe(other);
  });
});

describe("activeOverlays", () => {
  it("returns overlays with start <= t < end in order", () => {
    const a = { ...base, id: "a", startSec: 0, endSec: 5 };
    const b = { ...base, id: "b", startSec: 3, endSec: 8 };
    expect(activeOverlays([a, b], 0).map((o) => o.id)).toEqual(["a"]);
    expect(activeOverlays([a, b], 4).map((o) => o.id)).toEqual(["a", "b"]);
    expect(activeOverlays([a, b], 5).map((o) => o.id)).toEqual(["b"]);
    expect(activeOverlays([a, b], 8)).toEqual([]);
  });
});

describe("visibleOverlayRange", () => {
  it("clips to the timeline end or returns null when fully past it", () => {
    expect(visibleOverlayRange(base, 20)).toEqual({ startSec: 2, endSec: 5 });
    expect(visibleOverlayRange(base, 4)).toEqual({ startSec: 2, endSec: 4 });
    expect(visibleOverlayRange(base, 2)).toBeNull();
  });
});

describe("applyStylePreset", () => {
  it("plain turns outline and box off", () => {
    const styled = applyStylePreset({ ...base, outline: { ...base.outline, enabled: true } }, "plain");
    expect(styled.outline.enabled).toBe(false);
    expect(styled.box.enabled).toBe(false);
  });

  it("outlined enables a black 6 px outline", () => {
    const styled = applyStylePreset(base, "outlined");
    expect(styled.outline).toEqual({ enabled: true, color: "#000000", widthPx: 6 });
    expect(styled.box.enabled).toBe(false);
  });

  it("captionBox enables a 60% black rounded box", () => {
    const styled = applyStylePreset(base, "captionBox");
    expect(styled.box).toEqual({ enabled: true, color: "#000000", opacity: 0.6, paddingPx: 24, radiusPx: 16 });
    expect(styled.outline.enabled).toBe(false);
    expect(styled.color).toBe("#ffffff");
  });
});
