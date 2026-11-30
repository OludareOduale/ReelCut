/**
 * Project creation, project-level edits and (de)serialisation for `.reelcut` files.
 */
import { DEFAULT_BOX, DEFAULT_OUTLINE } from "./overlays";
import { clampReframe, defaultReframe, fillZoom, outputSize } from "./reframe";
import {
  FONT_FAMILIES,
  type AspectRatio,
  type Clip,
  type FontFamily,
  type MediaAsset,
  type Project,
  type TextOverlay,
} from "./types";

export const CURRENT_SCHEMA_VERSION = 1;

export function createProject(name = "Untitled project"): Project {
  return {
    schemaVersion: 1,
    name,
    aspect: "9:16",
    fps: 30,
    background: { mode: "blur", color: "#000000" },
    assets: [],
    clips: [],
    overlays: [],
  };
}

/**
 * Add an imported asset to the project and append a full-length clip for it,
 * framed to fill the project's aspect ratio.
 */
export function appendMedia(project: Project, asset: MediaAsset, clipId: string): Project {
  const clip: Clip = {
    id: clipId,
    assetId: asset.id,
    inSec: 0,
    outSec: asset.durationSec,
    volume: 1,
    muted: false,
    reframe: defaultReframe({ w: asset.width, h: asset.height }, outputSize(project.aspect)),
  };
  return { ...project, assets: [...project.assets, asset], clips: [...project.clips, clip] };
}

/**
 * Change the project's aspect ratio, keeping each clip's framing relative to "fill":
 * a clip that filled the old frame fills the new one, and pan offsets are kept.
 */
export function setAspect(project: Project, aspect: AspectRatio): Project {
  if (aspect === project.aspect) return project;
  const oldOut = outputSize(project.aspect);
  const newOut = outputSize(aspect);
  const assets = new Map(project.assets.map((a) => [a.id, a]));
  const clips = project.clips.map((clip) => {
    const asset = assets.get(clip.assetId);
    if (!asset) return clip;
    const src = { w: asset.width, h: asset.height };
    const relativeToFill = clip.reframe.zoom / fillZoom(src, oldOut);
    const reframe = clampReframe(src, newOut, { ...clip.reframe, zoom: relativeToFill * fillZoom(src, newOut) });
    return { ...clip, reframe };
  });
  return { ...project, aspect, clips };
}

/** Remove an asset and every clip that uses it. */
export function removeAsset(project: Project, assetId: string): Project {
  return {
    ...project,
    assets: project.assets.filter((a) => a.id !== assetId),
    clips: project.clips.filter((c) => c.assetId !== assetId),
  };
}

export class ProjectParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectParseError";
  }
}

export function serialize(project: Project): string {
  return JSON.stringify(project, null, 2);
}

// ---- validation helpers -------------------------------------------------

type Obj = Record<string, unknown>;

function fail(path: string, expected: string): never {
  throw new ProjectParseError(`Invalid project file: "${path}" should be ${expected}.`);
}
function obj(v: unknown, path: string): Obj {
  if (typeof v !== "object" || v === null || Array.isArray(v)) fail(path, "an object");
  return v as Obj;
}
function arr(v: unknown, path: string): unknown[] {
  if (!Array.isArray(v)) fail(path, "an array");
  return v;
}
function str(v: unknown, path: string): string {
  if (typeof v !== "string") fail(path, "a string");
  return v;
}
function num(v: unknown, path: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) fail(path, "a number");
  return v;
}
function bool(v: unknown, path: string): boolean {
  if (typeof v !== "boolean") fail(path, "true or false");
  return v;
}
function oneOf<T extends string | number>(v: unknown, options: readonly T[], path: string): T {
  if (!options.includes(v as T)) fail(path, `one of ${options.join(", ")}`);
  return v as T;
}

function parseAsset(v: unknown, path: string): MediaAsset {
  const o = obj(v, path);
  return {
    id: str(o.id, `${path}.id`),
    originalPath: str(o.originalPath, `${path}.originalPath`),
    name: str(o.name, `${path}.name`),
    durationSec: num(o.durationSec, `${path}.durationSec`),
    width: num(o.width, `${path}.width`),
    height: num(o.height, `${path}.height`),
    fps: num(o.fps, `${path}.fps`),
    hasAudio: bool(o.hasAudio, `${path}.hasAudio`),
  };
}

function parseClip(v: unknown, path: string): Clip {
  const o = obj(v, path);
  const r = obj(o.reframe, `${path}.reframe`);
  return {
    id: str(o.id, `${path}.id`),
    assetId: str(o.assetId, `${path}.assetId`),
    inSec: num(o.inSec, `${path}.inSec`),
    outSec: num(o.outSec, `${path}.outSec`),
    volume: num(o.volume, `${path}.volume`),
    muted: bool(o.muted, `${path}.muted`),
    reframe: {
      zoom: num(r.zoom, `${path}.reframe.zoom`),
      offsetX: num(r.offsetX, `${path}.reframe.offsetX`),
      offsetY: num(r.offsetY, `${path}.reframe.offsetY`),
    },
  };
}

function parseOverlay(v: unknown, path: string): TextOverlay {
  const o = obj(v, path);
  // outline/box are optional in the file so older or hand-edited files still open.
  const ol = o.outline === undefined ? {} : obj(o.outline, `${path}.outline`);
  const bx = o.box === undefined ? {} : obj(o.box, `${path}.box`);
  const orDefault = <T>(value: unknown, fallback: T, parse: (x: unknown, p: string) => T, p: string): T =>
    value === undefined ? fallback : parse(value, p);
  return {
    id: str(o.id, `${path}.id`),
    text: str(o.text, `${path}.text`),
    startSec: num(o.startSec, `${path}.startSec`),
    endSec: num(o.endSec, `${path}.endSec`),
    x: num(o.x, `${path}.x`),
    y: num(o.y, `${path}.y`),
    fontFamily: oneOf<FontFamily>(o.fontFamily, FONT_FAMILIES, `${path}.fontFamily`),
    fontSizePx: num(o.fontSizePx, `${path}.fontSizePx`),
    color: str(o.color, `${path}.color`),
    outline: {
      enabled: orDefault(ol.enabled, DEFAULT_OUTLINE.enabled, bool, `${path}.outline.enabled`),
      color: orDefault(ol.color, DEFAULT_OUTLINE.color, str, `${path}.outline.color`),
      widthPx: orDefault(ol.widthPx, DEFAULT_OUTLINE.widthPx, num, `${path}.outline.widthPx`),
    },
    box: {
      enabled: orDefault(bx.enabled, DEFAULT_BOX.enabled, bool, `${path}.box.enabled`),
      color: orDefault(bx.color, DEFAULT_BOX.color, str, `${path}.box.color`),
      opacity: orDefault(bx.opacity, DEFAULT_BOX.opacity, num, `${path}.box.opacity`),
      paddingPx: orDefault(bx.paddingPx, DEFAULT_BOX.paddingPx, num, `${path}.box.paddingPx`),
      radiusPx: orDefault(bx.radiusPx, DEFAULT_BOX.radiusPx, num, `${path}.box.radiusPx`),
    },
  };
}

/** Upgrade older file formats to the current schema. Only v1 exists so far. */
function migrate(raw: Obj): Obj {
  const version = num(raw.schemaVersion, "schemaVersion");
  if (version > CURRENT_SCHEMA_VERSION) {
    throw new ProjectParseError(
      `This project was saved by a newer version of ReelCut (format v${version}). Please update the app.`,
    );
  }
  if (version !== 1) fail("schemaVersion", "1");
  return raw;
}

export function deserialize(json: string): Project {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new ProjectParseError("Invalid project file: not valid JSON.");
  }
  const raw = migrate(obj(parsed, "(root)"));
  const bg = obj(raw.background, "background");
  const project: Project = {
    schemaVersion: 1,
    name: str(raw.name, "name"),
    aspect: oneOf<AspectRatio>(raw.aspect, ["9:16", "1:1", "16:9"], "aspect"),
    fps: oneOf<30 | 60>(raw.fps, [30, 60], "fps"),
    background: {
      mode: oneOf(bg.mode, ["blur", "color"] as const, "background.mode"),
      color: str(bg.color, "background.color"),
    },
    assets: arr(raw.assets, "assets").map((a, i) => parseAsset(a, `assets[${i}]`)),
    clips: arr(raw.clips, "clips").map((c, i) => parseClip(c, `clips[${i}]`)),
    overlays: arr(raw.overlays, "overlays").map((o, i) => parseOverlay(o, `overlays[${i}]`)),
  };
  const assetIds = new Set(project.assets.map((a) => a.id));
  project.clips.forEach((c, i) => {
    if (!assetIds.has(c.assetId)) fail(`clips[${i}].assetId`, "the id of an asset in this project");
  });
  return project;
}

/** Assets whose original file no longer exists (so the UI can offer "Relink…"). */
export function findMissingAssets(project: Project, exists: (path: string) => boolean): MediaAsset[] {
  return project.assets.filter((a) => !exists(a.originalPath));
}
