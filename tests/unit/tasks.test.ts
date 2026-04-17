import { vi } from "vitest";
import { addDays } from "date-fns";
import { beforeEach, describe, expect, it } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    plantMarker: {
      findMany: vi.fn(),
    },
    careTask: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

import {
  generateRecurringTasksForDate,
  isCadenceDue,
  roleCanCompleteTask,
  taskCompletionPayload,
} from "@/lib/tasks";

describe("generateRecurringTasksForDate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates first task immediately when marker has cadence and no prior tasks", async () => {
    mockPrisma.plantMarker.findMany.mockResolvedValueOnce([
      {
        id: "marker-1",
        wateringCadenceDays: 7,
        tasks: [],
      },
    ]);
    mockPrisma.careTask.findFirst.mockResolvedValueOnce(null);
    mockPrisma.careTask.create.mockResolvedValueOnce({});

    const result = await generateRecurringTasksForDate({
      organizationId: "org-1",
      date: new Date("2026-01-10T11:00:00Z"),
    });

    expect(result).toEqual({ created: 1, scannedMarkers: 1 });
    expect(mockPrisma.careTask.create).toHaveBeenCalledTimes(1);
  });

  it("does not create duplicate task when one already exists today", async () => {
    mockPrisma.plantMarker.findMany.mockResolvedValueOnce([
      {
        id: "marker-2",
        wateringCadenceDays: 3,
        tasks: [],
      },
    ]);
    mockPrisma.careTask.findFirst.mockResolvedValueOnce({ id: "task-today" });

    const result = await generateRecurringTasksForDate({
      organizationId: "org-1",
      date: new Date("2026-01-10T11:00:00Z"),
    });

    expect(result).toEqual({ created: 0, scannedMarkers: 1 });
    expect(mockPrisma.careTask.create).not.toHaveBeenCalled();
  });

  it("creates recurring task when cadence threshold is met from last task", async () => {
    const dueDate = new Date("2026-01-10T00:00:00Z");
    mockPrisma.plantMarker.findMany.mockResolvedValueOnce([
      {
        id: "marker-3",
        wateringCadenceDays: 3,
        tasks: [{ dueAt: new Date("2026-01-06T00:00:00Z") }],
      },
    ]);
    mockPrisma.careTask.findFirst.mockResolvedValueOnce(null);
    mockPrisma.careTask.create.mockResolvedValueOnce({});

    const result = await generateRecurringTasksForDate({
      organizationId: "org-1",
      date: dueDate,
    });

    expect(result).toEqual({ created: 1, scannedMarkers: 1 });
    expect(mockPrisma.careTask.create).toHaveBeenCalledOnce();
  });

  it("skips markers with invalid cadence values", async () => {
    mockPrisma.plantMarker.findMany.mockResolvedValueOnce([
      {
        id: "marker-4",
        wateringCadenceDays: 0,
        tasks: [],
      },
      {
        id: "marker-5",
        wateringCadenceDays: null,
        tasks: [],
      },
    ]);
    mockPrisma.careTask.findFirst.mockResolvedValue(null);

    const result = await generateRecurringTasksForDate({
      organizationId: "org-1",
      date: new Date("2026-01-10T00:00:00Z"),
    });

    expect(result).toEqual({ created: 0, scannedMarkers: 2 });
    expect(mockPrisma.careTask.create).not.toHaveBeenCalled();
  });
});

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

  it("builds completion payload with optional proof photos", () => {
    const withoutPhotos = taskCompletionPayload({
      completedById: "user-1",
    });
    expect(withoutPhotos.status).toBe("DONE");
    expect(withoutPhotos.completedBy).toEqual({ connect: { id: "user-1" } });
    expect(withoutPhotos.proofPhotos).toBeUndefined();
    expect(withoutPhotos.completedAt).toBeInstanceOf(Date);

    const withPhotos = taskCompletionPayload({
      completedById: "user-2",
      proofPhotos: ["/api/images/a", "/api/images/b"],
    });
    expect(withPhotos.proofPhotos).toBe("[\"/api/images/a\",\"/api/images/b\"]");
  });
});
