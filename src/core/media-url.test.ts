import { describe, expect, it } from "vitest";
import { mediaContentType, mediaUrl, pathFromMediaUrl } from "./media-url";

describe("mediaUrl / pathFromMediaUrl", () => {
  it.each(["/Users/me/Movies/IMG 0001.MOV", "C:\\Users\\me\\Videos\\sermon #3.mp4", "/tmp/ünïcödé?.mp4"])(
    "round-trips %s",
    (p) => {
      const url = mediaUrl(p);
      expect(url.startsWith("media://local/")).toBe(true);
      expect(url.slice("media://local/".length)).not.toMatch(/[/\\?#]/);
      expect(pathFromMediaUrl(url)).toBe(p);
    },
  );

  it("ignores query strings and hashes", () => {
    expect(pathFromMediaUrl(mediaUrl("/a.mp4") + "?t=1#x")).toBe("/a.mp4");
  });

  it("rejects other URLs and malformed encodings", () => {
    expect(pathFromMediaUrl("file:///a.mp4")).toBeNull();
    expect(pathFromMediaUrl("media://local/")).toBeNull();
    expect(pathFromMediaUrl("media://local/%E0%A4%A")).toBeNull();
  });
});

describe("mediaContentType", () => {
  it("maps known extensions", () => {
    expect(mediaContentType("a.MOV")).toBe("video/mp4");
    expect(mediaContentType("a.mp4")).toBe("video/mp4");
    expect(mediaContentType("a.m4v")).toBe("video/mp4");
    expect(mediaContentType("a.mkv")).toBe("video/x-matroska");
    expect(mediaContentType("t.jpg")).toBe("image/jpeg");
    expect(mediaContentType("t.png")).toBe("image/png");
    expect(mediaContentType("x.bin")).toBe("application/octet-stream");
  });
});
