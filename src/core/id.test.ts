import { describe, expect, it } from "vitest";
import { createId } from "./id";

describe("createId", () => {
  it("returns unique UUIDs", () => {
    const a = createId();
    expect(a).toMatch(/^[0-9a-f-]{36}$/);
    expect(createId()).not.toBe(a);
  });
});
