import { describe, expect, it } from "vitest";
import { applyStylePreset, createOverlay } from "./overlays";
import { ProjectParseError, appendMedia, createProject, removeAsset, setAspect, deserialize, findMissingAssets, serialize } from "./project";
import { makeAsset, makeClip } from "./test-utils/fixtures";
import type { Project } from "./types";

function sampleProject(): Project {
  return {
    ...createProject("Sunday sermon"),
    aspect: "1:1",
    fps: 60,
    background: { mode: "color", color: "#112233" },
    assets: [makeAsset("a1")],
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
  it("round-trips a project exactly", () => {
    const p = sampleProject();
    expect(deserialize(serialize(p))).toEqual(p);
  });

  it("ignores unknown extra fields", () => {
    const json = JSON.parse(serialize(sampleProject()));
    json.assets[0].status = "ready";
    expect(deserialize(JSON.stringify(json)).assets[0]).not.toHaveProperty("status");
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

describe("appendMedia / removeAsset", () => {
  it("appends the asset and a full-length clip that fills the frame", () => {
    const asset = makeAsset("a1", { durationSec: 42, width: 1920, height: 1080 });
    const p = appendMedia(createProject(), asset, "c1");
    expect(p.assets).toEqual([asset]);
    expect(p.clips).toHaveLength(1);
    expect(p.clips[0]).toMatchObject({ id: "c1", assetId: "a1", inSec: 0, outSec: 42, volume: 1, muted: false });
    expect(p.clips[0].reframe.zoom).toBeCloseTo((16 / 9) ** 2);
  });

  it("appends after existing clips", () => {
    let p = appendMedia(createProject(), makeAsset("a1"), "c1");
    p = appendMedia(p, makeAsset("a2"), "c2");
    expect(p.clips.map((c) => c.id)).toEqual(["c1", "c2"]);
  });

  it("removes an asset and all of its clips", () => {
    let p = appendMedia(createProject(), makeAsset("a1"), "c1");
    p = appendMedia(p, makeAsset("a2"), "c2");
    p = { ...p, clips: [...p.clips, { ...p.clips[0], id: "c3" }] };
    const out = removeAsset(p, "a1");
    expect(out.assets.map((a) => a.id)).toEqual(["a2"]);
    expect(out.clips.map((c) => c.id)).toEqual(["c2"]);
  });
});

describe("setAspect", () => {
  it("keeps clips filling the frame and keeps offsets", () => {
    let p = appendMedia(createProject(), makeAsset("a1", { width: 1920, height: 1080 }), "c1");
    p = { ...p, clips: [{ ...p.clips[0], reframe: { ...p.clips[0].reframe, offsetX: 0.5 } }] };
    const square = setAspect(p, "1:1");
    expect(square.aspect).toBe("1:1");
    expect(square.clips[0].reframe.zoom).toBeCloseTo(16 / 9); // fill zoom for 16:9 in 1:1
    expect(square.clips[0].reframe.offsetX).toBe(0.5);
    const wide = setAspect(square, "16:9");
    expect(wide.clips[0].reframe.zoom).toBeCloseTo(1);
  });

  it("keeps a zoomed-out clip relatively zoomed out", () => {
    const p = appendMedia(createProject(), makeAsset("a1", { width: 1920, height: 1080 }), "c1");
    const fitted = { ...p, clips: [{ ...p.clips[0], reframe: { zoom: 1, offsetX: 0, offsetY: 0 } }] };
    // In 9:16, zoom 1 is fill / (16/9)^2; in 1:1 that ratio is clamped to the minimum (fit = 1).
    expect(setAspect(fitted, "1:1").clips[0].reframe.zoom).toBe(1);
  });

  it("returns the same project for the same aspect and skips clips without assets", () => {
    const p = appendMedia(createProject(), makeAsset("a1"), "c1");
    expect(setAspect(p, "9:16")).toBe(p);
    const orphan = { ...p, assets: [] };
    expect(setAspect(orphan, "1:1").clips[0]).toBe(orphan.clips[0]);
  });
});
