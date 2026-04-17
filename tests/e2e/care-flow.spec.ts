import { expect, test } from "@playwright/test";

function createTriangleGlbBuffer(): Buffer {
  const positions = new Float32Array([
    0, 0, 0, //
    2, 0, 0, //
    0, 2, 0,
  ]);
  const indices = new Uint16Array([0, 1, 2]);

  const positionBytes = Buffer.from(positions.buffer);
  const indexBytes = Buffer.from(indices.buffer);
  const binPayload = Buffer.concat([positionBytes, indexBytes]);
  const binPadding = (4 - (binPayload.length % 4)) % 4;
  const paddedBin = Buffer.concat([binPayload, Buffer.alloc(binPadding, 0)]);

  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    buffers: [{ byteLength: paddedBin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positionBytes.length, target: 34962 },
      { buffer: 0, byteOffset: positionBytes.length, byteLength: indexBytes.length, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: "VEC3",
        min: [0, 0, 0],
        max: [2, 2, 0],
      },
      {
        bufferView: 1,
        componentType: 5123,
        count: 3,
        type: "SCALAR",
        min: [0],
        max: [2],
      },
    ],
  };

  const jsonBytes = Buffer.from(JSON.stringify(gltf), "utf8");
  const jsonPadding = (4 - (jsonBytes.length % 4)) % 4;
  const paddedJson = Buffer.concat([jsonBytes, Buffer.alloc(jsonPadding, 0x20)]);

  const totalLength = 12 + 8 + paddedJson.length + 8 + paddedBin.length;

  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonChunkHeader = Buffer.alloc(8);
  jsonChunkHeader.writeUInt32LE(paddedJson.length, 0);
  jsonChunkHeader.writeUInt32LE(0x4e4f534a, 4);

  const binChunkHeader = Buffer.alloc(8);
  binChunkHeader.writeUInt32LE(paddedBin.length, 0);
  binChunkHeader.writeUInt32LE(0x004e4942, 4);

  return Buffer.concat([header, jsonChunkHeader, paddedJson, binChunkHeader, paddedBin]);
}

test("care workflow: upload GLB, open exact plant, complete task, reflect in workspace", async ({ page }) => {
  const runId = Date.now().toString();
  const loginEmail = `e2e-${runId}@plantcircle.local`;
  const siteName = `E2E Site ${runId}`;
  const species = `Monstera E2E ${runId}`;

  const csrfResponse = await page.request.get("/api/auth/csrf");
  expect(csrfResponse.ok()).toBeTruthy();
  const csrfPayload = (await csrfResponse.json()) as { csrfToken: string };

  const loginResponse = await page.request.post("/api/auth/callback/credentials", {
    form: {
      csrfToken: csrfPayload.csrfToken,
      email: loginEmail,
      callbackUrl: "/app",
      json: "true",
    },
  });
  expect(loginResponse.ok()).toBeTruthy();

  await page.goto("/app");
  await expect(page.getByText("Import New Floor Plan (.glb / .gltf)")).toBeVisible();

  await page.getByLabel("Site Name").fill(siteName);
  await page.getByLabel("3D Model").setInputFiles({
    name: `e2e-${runId}.glb`,
    mimeType: "model/gltf-binary",
    buffer: createTriangleGlbBuffer(),
  });
  await page.getByRole("button", { name: "Create Plan" }).click();
  await page.waitForURL(/\/plans\/[^/?#]+/);

  const planUrl = new URL(page.url());
  const planId = planUrl.pathname.split("/").at(-1);
  if (!planId) {
    throw new Error("Expected plan id in URL");
  }

  const planResponse = await page.request.get(`/api/plans/${planId}`);
  expect(planResponse.ok()).toBeTruthy();
  const planPayload = (await planResponse.json()) as {
    plan: { revisions: Array<{ id: string }> };
  };
  const revisionId = planPayload.plan.revisions[0]?.id;
  expect(revisionId).toBeTruthy();

  const markerResponse = await page.request.post(`/api/plans/${planId}/markers`, {
    data: {
      revisionId,
      position: [0.5, 0.5, 0],
      normal: [0, 1, 0],
      species,
      notes: "E2E marker",
      wateringCadenceDays: 7,
      photos: ["/brand/plantcircle-calatheas.jpg"],
    },
  });
  expect(markerResponse.ok()).toBeTruthy();
  const markerPayload = (await markerResponse.json()) as { marker: { id: string } };
  const markerId = markerPayload.marker.id;

  const patchResponse = await page.request.patch(`/api/markers/${markerId}`, {
    data: {
      status: "INSTALLED",
      wateringCadenceDays: 7,
    },
  });
  expect(patchResponse.ok()).toBeTruthy();

  const publishResponse = await page.request.post(`/api/plans/${planId}/shares`, {
    data: {
      revisionId,
      expiresInDays: 14,
    },
  });
  expect(publishResponse.ok()).toBeTruthy();

  const recurrenceResponse = await page.request.post("/api/cron/recurrence", {
    data: {},
    headers: {
      "x-cron-secret": process.env.CRON_SECRET ?? "replace-with-cron-secret",
    },
  });
  expect(recurrenceResponse.ok()).toBeTruthy();

  const tasksResponse = await page.request.get(
    `/api/tasks?markerId=${encodeURIComponent(markerId)}&status=OPEN&dateWindow=all&planId=${encodeURIComponent(planId)}`,
  );
  expect(tasksResponse.ok()).toBeTruthy();
  const tasksPayload = (await tasksResponse.json()) as {
    tasks: Array<{ id: string }>;
  };
  expect(tasksPayload.tasks.length).toBeGreaterThan(0);
  const taskId = tasksPayload.tasks[0].id;

  await page.goto("/tasks");
  const taskCard = page.locator("article").filter({ hasText: species }).first();
  await expect(taskCard).toBeVisible();
  await expect(taskCard).toContainText("OPEN");
  await taskCard.getByRole("link", { name: "Open Plant in 3D" }).click();

  await page.waitForURL(/\/plans\/[^/?#]+/);
  const workspaceUrl = new URL(page.url());
  expect(workspaceUrl.searchParams.get("markerId")).toBe(markerId);
  expect(workspaceUrl.searchParams.get("taskId")).toBe(taskId);

  const carePanel = page.locator("section").filter({ hasText: "Care Checklist" }).first();
  await expect(carePanel).toContainText(species);
  await carePanel.getByRole("button", { name: "Complete Task" }).first().click();

  await expect(page.getByText("Care task completed.")).toBeVisible();
  await expect(carePanel).toContainText("No open care tasks for this marker.");

  await page.goto("/tasks");
  const doneCard = page.locator("article").filter({ hasText: species }).first();
  await expect(doneCard).toBeVisible();
  await expect(doneCard).toContainText("DONE");
});
