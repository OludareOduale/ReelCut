/** Shapes of values passed between the Electron main process and the renderer. */
import type { ProbeInfo } from "./proxy";
import type { PeaksFile, ThumbnailSprite } from "./types";

export type ProbeResult =
  | { ok: true; probe: ProbeInfo; editCopy: { needed: boolean; reasons: string[] } }
  | { ok: false; error: string };

export type PrepareResult =
  | { ok: true; editPath: string }
  | { ok: false; error: string; cancelled: boolean };

export type AnalyzeResult =
  | { ok: true; thumbnails: ThumbnailSprite; peaks: PeaksFile | null }
  | { ok: false; error: string };
