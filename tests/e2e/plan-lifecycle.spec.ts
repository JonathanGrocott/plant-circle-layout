import { expect, test } from "@playwright/test";

function createMinimalGlbBuffer(): Buffer {
  const json = {
    asset: { version: "2.0" },
    accessors: [
      {
        type: "VEC3",
        min: [-1, -1, -1],
        max: [1, 1, 1],
      },
    ],
  };

  const jsonBytes = Buffer.from(JSON.stringify(json), "utf8");
  const jsonPadding = (4 - (jsonBytes.length % 4)) % 4;
  const paddedJson = Buffer.concat([jsonBytes, Buffer.alloc(jsonPadding, 0x20)]);

  const totalLength = 12 + 8 + paddedJson.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const chunkHeader = Buffer.alloc(8);
  chunkHeader.writeUInt32LE(paddedJson.length, 0);
  chunkHeader.writeUInt32LE(0x4e4f534a, 4);

  return Buffer.concat([header, chunkHeader, paddedJson]);
}

test("plan lifecycle: create, open (GLB served), delete", async ({ page }) => {
  const runId = Date.now().toString();
  const siteName = `Lifecycle Site ${runId}`;
  const fileName = `lifecycle-${runId}.glb`;

  await page.goto("/auth/signin");
  await page.getByPlaceholder("dev@plantcircle.local").fill("admin@plantcircle.local");
  await page.getByRole("button", { name: "Development Login" }).click();
  await page.waitForURL("**/app");

  await page.getByLabel("Site Name").fill(siteName);
  await page.getByLabel("GLB Model").setInputFiles({
    name: fileName,
    mimeType: "model/gltf-binary",
    buffer: createMinimalGlbBuffer(),
  });
  await page.getByRole("button", { name: "Create Plan" }).click();
  await page.waitForURL(/\/plans\/[^/?#]+/);

  const planUrl = new URL(page.url());
  const planId = planUrl.pathname.split("/").at(-1);
  if (!planId) {
    throw new Error("Expected plan id in URL");
  }

  const modelResponse = await page.waitForResponse(
    (response) => response.request().method() === "GET" && response.url().includes("/api/files/"),
    { timeout: 15000 },
  );
  expect(modelResponse.status()).toBe(200);

  page.once("dialog", (dialog) => {
    void dialog.accept();
  });
  await page.getByRole("button", { name: "Delete Plan" }).click();
  await page.waitForURL("**/app");

  const deletedPlanResponse = await page.request.get(`/api/plans/${planId}`);
  expect(deletedPlanResponse.status()).toBe(404);
});
