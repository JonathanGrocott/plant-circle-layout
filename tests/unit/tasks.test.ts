import { addDays } from "date-fns";
import { describe, expect, it } from "vitest";
import { isCadenceDue, roleCanCompleteTask } from "@/lib/tasks";

describe("task cadence", () => {
  it("marks cadence due only when day difference meets threshold", () => {
    const start = new Date("2026-01-01T10:00:00Z");
    expect(isCadenceDue(start, addDays(start, 2), 3)).toBe(false);
    expect(isCadenceDue(start, addDays(start, 3), 3)).toBe(true);
  });

  it("allows completion for care, designer, and admin", () => {
    expect(roleCanCompleteTask("CARE")).toBe(true);
    expect(roleCanCompleteTask("DESIGNER")).toBe(true);
    expect(roleCanCompleteTask("ADMIN")).toBe(true);
  });
});
