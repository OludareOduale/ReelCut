/**
 * Pure text layout for overlays, shared by the preview and export compositor.
 * Text measurement is injected so this can be unit-tested without a canvas.
 * All coordinates are in output pixels.
 */
import type { FontFamily, TextOverlay } from "./types";

/** Returns the rendered width of `text` in the given CSS font. */
export type MeasureText = (text: string, font: string) => number;

export const LINE_HEIGHT = 1.2;
/** Text wraps at this fraction of the output width. */
export const MAX_WIDTH_FRACTION = 0.9;

const FONT_WEIGHT: Record<FontFamily, number> = {
  Inter: 700,
  Montserrat: 700,
  "Bebas Neue": 400,
  Merriweather: 700,
};

export function cssFont(family: FontFamily, sizePx: number): string {
  return `${FONT_WEIGHT[family]} ${sizePx}px "${family}"`;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextLayout {
  font: string;
  /** Each line is drawn centred on `cx`, with textBaseline "middle" at `cy`. */
  lines: { text: string; cx: number; cy: number; width: number }[];
  lineHeightPx: number;
  textRect: Rect;
  /** Background box (text rect plus padding), or null when the box is off. */
  boxRect: Rect | null;
}

/** Break one paragraph into lines no wider than maxWidth (long words are broken by character). */
export function wrapParagraph(paragraph: string, maxWidth: number, font: string, measure: MeasureText): string[] {
  const words = paragraph.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate, font) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    // The word alone may still be too wide: break it by characters.
    if (measure(word, font) > maxWidth) {
      let piece = "";
      for (const ch of word) {
        if (piece && measure(piece + ch, font) > maxWidth) {
          lines.push(piece);
          piece = ch;
        } else {
          piece += ch;
        }
      }
      current = piece;
    } else {
      current = word;
    }
  }
  lines.push(current);
  return lines;
}

export function layoutText(
  overlay: TextOverlay,
  outW: number,
  outH: number,
  measure: MeasureText,
): TextLayout {
  const font = cssFont(overlay.fontFamily, overlay.fontSizePx);
  const pad = overlay.box.enabled ? overlay.box.paddingPx : 0;
  const maxWidth = Math.max(1, outW * MAX_WIDTH_FRACTION - 2 * pad);
  const texts = overlay.text.split("\n").flatMap((p) => wrapParagraph(p, maxWidth, font, measure));

  const lineHeightPx = overlay.fontSizePx * LINE_HEIGHT;
  const widths = texts.map((t) => measure(t, font));
  const blockW = Math.max(0, ...widths);
  const blockH = texts.length * lineHeightPx;
  const cx = overlay.x * outW;
  const cy = overlay.y * outH;
  const top = cy - blockH / 2;

  const lines = texts.map((text, i) => ({
    text,
    cx,
    cy: top + lineHeightPx * (i + 0.5),
    width: widths[i],
  }));
  const textRect: Rect = { x: cx - blockW / 2, y: top, w: blockW, h: blockH };
  const boxRect: Rect | null = overlay.box.enabled
    ? { x: textRect.x - pad, y: textRect.y - pad, w: blockW + 2 * pad, h: blockH + 2 * pad }
    : null;
  return { font, lines, lineHeightPx, textRect, boxRect };
}
