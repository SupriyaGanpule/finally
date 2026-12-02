import { expect, test } from "@playwright/test";
import { openApp, tid } from "./helpers";

test("connection status reacts to going offline and recovers", async ({ page, context }) => {
  await openApp(page);
  const status = tid(page, "connection-status");

  await context.setOffline(true);
  await expect(status).toHaveAttribute("data-status", /^(reconnecting|disconnected)$/, { timeout: 20_000 });

  await context.setOffline(false);
  await expect(status).toHaveAttribute("data-status", "connected", { timeout: 30_000 });

  // Prices resume updating
  const price = tid(page, "price-AAPL");
  const first = (await price.textContent())?.trim();
  await expect.poll(async () => (await price.textContent())?.trim(), { timeout: 15_000 }).not.toBe(first);
});
