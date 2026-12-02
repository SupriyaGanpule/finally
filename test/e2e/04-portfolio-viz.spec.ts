import { expect, test } from "@playwright/test";
import { apiTrade, ensureWatched, heldQty, openApp, tid, waitForPrice } from "./helpers";

const HELD = ["AAPL", "NVDA"];

test.describe("Portfolio visualization", () => {
  test.beforeAll(async ({ request }) => {
    for (const t of HELD) {
      await ensureWatched(request, t, true);
      await waitForPrice(request, t);
      if ((await heldQty(request, t)) < 1) await apiTrade(request, t, 1, "buy");
    }
  });

  test("heatmap renders a cell per position, coloured by P&L", async ({ page }) => {
    await openApp(page);
    await expect(tid(page, "heatmap")).toBeVisible();
    for (const t of HELD) {
      const cell = tid(page, `heatmap-cell-${t}`);
      await expect(cell).toBeVisible();
      await expect(cell).toHaveAttribute("data-pnl", /^(positive|negative|flat)$/);
      const box = await cell.boundingBox();
      expect(box && box.width > 0 && box.height > 0).toBeTruthy();
    }

    // Colour agrees with the data-pnl sign (green-ish for profit, red-ish for loss)
    for (const t of HELD) {
      const cell = tid(page, `heatmap-cell-${t}`);
      const pnl = await cell.getAttribute("data-pnl");
      const bg = await cell.evaluate((el) => getComputedStyle(el).backgroundColor);
      const [r, g] = (bg.match(/\d+(\.\d+)?/g) ?? []).map(Number);
      if (pnl === "positive") expect(g, `${t} bg ${bg}`).toBeGreaterThan(r);
      if (pnl === "negative") expect(r, `${t} bg ${bg}`).toBeGreaterThan(g);
    }
  });

  test("P&L chart has data points", async ({ page, request }) => {
    // Seed snapshot + one per trade
    const hist = await (await request.get("/api/portfolio/history")).json();
    expect(hist.snapshots.length).toBeGreaterThanOrEqual(2);

    await openApp(page);
    const chart = tid(page, "pnl-chart");
    await expect(chart).toBeVisible();
    await expect.poll(async () => Number(await chart.getAttribute("data-points"))).toBeGreaterThanOrEqual(1);
  });
});
