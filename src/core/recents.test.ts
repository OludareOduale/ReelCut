import { describe, expect, it } from "vitest";
import { MAX_RECENTS, addRecent, parseRecents, projectNameFromPath, removeRecent, safeFileName, withProjectExtension } from "./recents";

const r = (path: string, openedAt = 1) => ({ path, name: path, openedAt });

describe("recents", () => {
  it("adds to the top without duplicates and caps the length", () => {
    let list = addRecent([], r("a"));
    list = addRecent(list, r("b"));
    list = addRecent(list, r("a", 2));
    expect(list.map((x) => x.path)).toEqual(["a", "b"]);
    expect(list[0].openedAt).toBe(2);
    for (let i = 0; i < 20; i++) list = addRecent(list, r(`p${i}`));
    expect(list).toHaveLength(MAX_RECENTS);
    expect(list[0].path).toBe("p19");
  });

  it("removes", () => {
    expect(removeRecent([r("a"), r("b")], "a").map((x) => x.path)).toEqual(["b"]);
  });

  it("parses and drops malformed entries", () => {
    expect(parseRecents([r("a"), { path: 1 }, null, "x", r("b")]).map((x) => x.path)).toEqual(["a", "b"]);
    expect(parseRecents({})).toEqual([]);
  });
});

describe("file names", () => {
  it("derives a project name from a path", () => {
    expect(projectNameFromPath("/a/Sunday Sermon.reelcut")).toBe("Sunday Sermon");
    expect(projectNameFromPath("C:\\x\\Reel.REELCUT")).toBe("Reel");
    expect(projectNameFromPath("/a/other.json")).toBe("other.json");
  });

  it("adds the extension when missing", () => {
    expect(withProjectExtension("/a/b")).toBe("/a/b.reelcut");
    expect(withProjectExtension("/a/b.reelcut")).toBe("/a/b.reelcut");
  });

  it("makes safe file names", () => {
    expect(safeFileName('Sermon: "Faith" / Part 1?')).toBe("Sermon Faith  Part 1");
    expect(safeFileName("   ")).toBe("Untitled project");
  });
});
