"use client";
/** Makes sure the bundled overlay fonts are loaded before anything is drawn with them. */
import { cssFont } from "@/core/text-layout";
import { FONT_FAMILIES } from "@/core/types";

let ready: Promise<void> | null = null;

export function ensureFontsLoaded(): Promise<void> {
  ready ??= Promise.all(FONT_FAMILIES.map((f) => document.fonts.load(cssFont(f, 48), "Aa")))
    .then(() => undefined)
    .catch((err) => console.warn("Font loading failed:", err));
  return ready;
}
