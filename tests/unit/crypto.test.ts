import { describe, expect, it } from "vitest";
import { createRawToken, hashToken } from "@/lib/crypto";

describe("token utilities", () => {
  it("creates random hex token", () => {
    const token = createRawToken(16);
    expect(token).toMatch(/^[a-f0-9]{32}$/);
  });

  it("hashes tokens deterministically", () => {
    const value = "sample-token";
    expect(hashToken(value)).toHaveLength(64);
    expect(hashToken(value)).toBe(hashToken(value));
  });
});
