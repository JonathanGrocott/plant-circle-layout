import { describe, expect, it } from "vitest";
import { canEditPlans, canManageTasks, canPublish, hasRole } from "@/lib/permissions";

describe("permission matrix", () => {
  it("enforces role ordering", () => {
    expect(hasRole("ADMIN", "DESIGNER")).toBe(true);
    expect(hasRole("DESIGNER", "CARE")).toBe(true);
    expect(hasRole("CARE", "ADMIN")).toBe(false);
  });

  it("supports plan editing only for designer/admin", () => {
    expect(canEditPlans("CARE")).toBe(false);
    expect(canEditPlans("DESIGNER")).toBe(true);
    expect(canEditPlans("ADMIN")).toBe(true);
  });

  it("publishing requires designer/admin", () => {
    expect(canPublish("CARE")).toBe(false);
    expect(canPublish("DESIGNER")).toBe(true);
  });

  it("task management is available to all defined roles", () => {
    expect(canManageTasks("CARE")).toBe(true);
    expect(canManageTasks("DESIGNER")).toBe(true);
    expect(canManageTasks("ADMIN")).toBe(true);
  });
});
