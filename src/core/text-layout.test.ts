import { describe, expect, it } from "vitest";
import { createOverlay } from "./overlays";
import { LINE_HEIGHT, cssFont, layoutText, wrapParagraph, type MeasureText } from "./text-layout";
import type { TextOverlay } from "./types";

// Deterministic fake measurer: every character is 10 px wide.
const measure: MeasureText = (text) => text.length * 10;

const overlay = (patch: Partial<TextOverlay>): TextOverlay => ({ ...createOverlay("t", 0, 10), ...patch });

describe("cssFont", () => {
  it("uses the family's weight", () => {
    expect(cssFont("Inter", 64)).toBe('700 64px "Inter"');
    expect(cssFont("Bebas Neue", 80)).toBe('400 80px "Bebas Neue"');
  });
});

describe("wrapParagraph", () => {
  it("keeps short text on one line", () => {
    expect(wrapParagraph("hello world", 200, "", measure)).toEqual(["hello world"]);
  });

  it("wraps at word boundaries", () => {
    expect(wrapParagraph("aaa bbb ccc", 70, "", measure)).toEqual(["aaa bbb", "ccc"]);
  });

  it("breaks words longer than the line by character", () => {
    expect(wrapParagraph("abcdefghij", 40, "", measure)).toEqual(["abcd", "efgh", "ij"]);
    expect(wrapParagraph("hi abcdefghij", 40, "", measure)).toEqual(["hi", "abcd", "efgh", "ij"]);
  });

  it("returns one empty line for blank input and collapses whitespace", () => {
    expect(wrapParagraph("   ", 100, "", measure)).toEqual([""]);
    expect(wrapParagraph("a    b", 100, "", measure)).toEqual(["a b"]);
  });
});

describe("layoutText", () => {
  it("centres a single line on the overlay position", () => {
    const l = layoutText(overlay({ text: "Hello", x: 0.5, y: 0.25, fontSizePx: 50 }), 1080, 1920, measure);
    expect(l.font).toBe('700 50px "Inter"');
    expect(l.lines).toEqual([{ text: "Hello", cx: 540, cy: 480, width: 50 }]);
    expect(l.lineHeightPx).toBe(50 * LINE_HEIGHT);
    expect(l.textRect).toEqual({ x: 515, y: 480 - 30, w: 50, h: 60 });
    expect(l.boxRect).toBeNull();
  });

  it("honours explicit newlines and stacks lines around the centre", () => {
    const l = layoutText(overlay({ text: "ab\ncdef", fontSizePx: 10 }), 1000, 1000, measure);
    expect(l.lines.map((x) => x.text)).toEqual(["ab", "cdef"]);
    expect(l.lines[0].cy).toBeCloseTo(500 - 6);
    expect(l.lines[1].cy).toBeCloseTo(500 + 6);
    expect(l.textRect.w).toBe(40);
  });

  it("wraps at 90% of the output width", () => {
    // 100 px wide output -> 90 px max -> 9 chars per line.
    const l = layoutText(overlay({ text: "aaaa bbbb cccc" }), 100, 100, measure);
    expect(l.lines.map((x) => x.text)).toEqual(["aaaa bbbb", "cccc"]);
  });

  it("adds padding around the text for the background box and wraps narrower", () => {
    const o = overlay({ text: "aaaa bbbb", box: { enabled: true, color: "#000000", opacity: 0.6, paddingPx: 10, radiusPx: 4 } });
    const l = layoutText(o, 110, 100, measure); // 99 - 20 = 79 px -> "aaaa bbbb" (90) no longer fits
    expect(l.lines.map((x) => x.text)).toEqual(["aaaa", "bbbb"]);
    expect(l.boxRect).toEqual({ x: l.textRect.x - 10, y: l.textRect.y - 10, w: l.textRect.w + 20, h: l.textRect.h + 20 });
  });
});
