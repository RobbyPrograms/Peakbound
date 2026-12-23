import { expect, test } from "@playwright/test";

test("loads the map and sends the climber from a tap", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" && !msg.text().includes("WebSocket")) errors.push(msg.text());
  });

  await page.goto("/");
  await expect(page.getByText("Boulder Foothills")).toBeVisible();
  await expect(page.getByText("© OpenStreetMap contributors")).toBeVisible();
  const canvas = page.locator("canvas.map");
  await expect(canvas).toBeVisible();

  const box = await canvas.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.click(box!.x + box!.width * 0.55, box!.y + box!.height * 0.42);
  await expect(page.getByRole("button", { name: /Wren/ })).toBeVisible();
  expect(errors).toEqual([]);
});
