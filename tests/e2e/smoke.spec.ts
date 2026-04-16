import { expect, test } from "@playwright/test";

test("sign-in screen renders", async ({ page }) => {
  await page.goto("/auth/signin");
  await expect(page.getByText("Plant Circle Layouts")).toBeVisible();
});
