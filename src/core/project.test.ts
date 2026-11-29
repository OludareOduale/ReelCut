import { describe, expect, it } from "vitest";
import { applyStylePreset, createOverlay } from "./overlays";
import { ProjectParseError, createProject, deserialize, findMissingAssets, serialize } from "./project";
import { makeAsset, makeClip } from "./test-utils/fixtures";
import type { Project } from "./types";

function sampleProject(): Project {
  return {
    ...createProject("Sunday sermon"),
    aspect: "1:1",
    fps: 60,
    background: { mode: "color", color: "#112233" },
    assets: [makeAsset("a1", { editPath: "/cache/abc.mp4", status: "converting", convertProgress: 0.4 })],
    clips: [makeClip("c1", 1, 5, { volume: 1.2, reframe: { zoom: 2, offsetX: 0.5, offsetY: 0 } })],
    overlays: [applyStylePreset(createOverlay("o1", 0, 4), "captionBox")],
  };
}

describe("createProject", () => {
  it("defaults to an empty 9:16 30 fps project with blurred background", () => {
    expect(createProject()).toEqual({
      schemaVersion: 1,
      name: "Untitled project",
      aspect: "9:16",
      fps: 30,
      background: { mode: "blur", color: "#000000" },
      assets: [],
      clips: [],
      overlays: [],
    });
  });
});

describe("serialize / deserialize", () => {
  it("round-trips everything except runtime asset state", () => {
    const p = sampleProject();
    const back = deserialize(serialize(p));
    expect(back.clips).toEqual(p.clips);
    expect(back.overlays).toEqual(p.overlays);
    expect(back.aspect).toBe("1:1");
    expect(back.fps).toBe(60);
    expect(back.background).toEqual(p.background);
    expect(back.assets[0]).toEqual({
      ...p.assets[0],
      editPath: p.assets[0].originalPath,
      status: "probing",
      convertProgress: undefined,
    });
  });

  it("does not write runtime asset fields to disk", () => {
    const json = JSON.parse(serialize(sampleProject()));
    expect(json.assets[0]).not.toHaveProperty("editPath");
    expect(json.assets[0]).not.toHaveProperty("status");
    expect(json.assets[0]).not.toHaveProperty("convertProgress");
  });

  it("fills in default outline/box when they are missing", () => {
    const json = JSON.parse(serialize(sampleProject()));
    delete json.overlays[0].outline;
    delete json.overlays[0].box;
    const back = deserialize(JSON.stringify(json));
    expect(back.overlays[0].outline.enabled).toBe(false);
    expect(back.overlays[0].box).toMatchObject({ enabled: false, opacity: 0.6 });
  });

  it("rejects invalid JSON", () => {
    expect(() => deserialize("{nope")).toThrow(ProjectParseError);
  });

  it("rejects a non-object root", () => {
    expect(() => deserialize("[]")).toThrow(/\(root\)/);
  });

  it("reports the path of an invalid field", () => {
    const json = JSON.parse(serialize(sampleProject()));
    json.clips[0].inSec = "1";
    expect(() => deserialize(JSON.stringify(json))).toThrow(/clips\[0\]\.inSec/);
  });

  it.each([
    ["aspect", (j: Record<string, unknown>) => (j.aspect = "4:3"), /aspect/],
    ["fps", (j: Record<string, unknown>) => (j.fps = 24), /fps/],
    ["assets", (j: Record<string, unknown>) => (j.assets = {}), /assets/],
    ["name", (j: Record<string, unknown>) => (j.name = 5), /name/],
    ["background", (j: Record<string, unknown>) => (j.background = null), /background/],
  ])("rejects invalid %s", (_label, mutate, pattern) => {
    const json = JSON.parse(serialize(sampleProject()));
    mutate(json);
    expect(() => deserialize(JSON.stringify(json))).toThrow(pattern);
  });

  it("rejects invalid nested overlay and asset fields", () => {
    const a = JSON.parse(serialize(sampleProject()));
    a.overlays[0].fontFamily = "Comic Sans";
    expect(() => deserialize(JSON.stringify(a))).toThrow(/overlays\[0\]\.fontFamily/);
    const b = JSON.parse(serialize(sampleProject()));
    b.overlays[0].box.opacity = "high";
    expect(() => deserialize(JSON.stringify(b))).toThrow(/overlays\[0\]\.box\.opacity/);
    const c = JSON.parse(serialize(sampleProject()));
    c.assets[0].hasAudio = "yes";
    expect(() => deserialize(JSON.stringify(c))).toThrow(/assets\[0\]\.hasAudio/);
    const d = JSON.parse(serialize(sampleProject()));
    d.clips[0].reframe.zoom = Number.NaN;
    expect(() => deserialize(JSON.stringify(d))).toThrow(/clips\[0\]\.reframe\.zoom/);
  });

  it("rejects clips that reference unknown assets", () => {
    const json = JSON.parse(serialize(sampleProject()));
    json.clips[0].assetId = "ghost";
    expect(() => deserialize(JSON.stringify(json))).toThrow(/clips\[0\]\.assetId/);
  });

  it("rejects files from a newer app version with a helpful message", () => {
    const json = JSON.parse(serialize(sampleProject()));
    json.schemaVersion = 2;
    expect(() => deserialize(JSON.stringify(json))).toThrow(/newer version/);
  });

  it("rejects unknown older versions", () => {
    const json = JSON.parse(serialize(sampleProject()));
    json.schemaVersion = 0;
    expect(() => deserialize(JSON.stringify(json))).toThrow(/schemaVersion/);
  });
});

describe("findMissingAssets", () => {
  it("returns assets whose original file is missing", () => {
    const p = { ...sampleProject(), assets: [makeAsset("a1"), makeAsset("a2")] };
    const missing = findMissingAssets(p, (path) => path.includes("a1"));
    expect(missing.map((a) => a.id)).toEqual(["a2"]);
  });
});
