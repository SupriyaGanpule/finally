import { expect, test } from "@playwright/test";
import { ensureWatched, openApp, tid, watchlistTickers } from "./helpers";

const TICKER = "IBM";

test.describe("Watchlist", () => {
  test("add and remove a ticker", async ({ page, request }) => {
    await ensureWatched(request, TICKER, false);
    await openApp(page);
    await expect(tid(page, `watchlist-row-${TICKER}`)).toHaveCount(0);

    // Lowercase input should be uppercased
    await tid(page, "watchlist-add-input").fill(TICKER.toLowerCase());
    await tid(page, "watchlist-add-button").click();
    await expect(tid(page, `watchlist-row-${TICKER}`)).toBeVisible();
    // The simulator prices any valid symbol, so a price should arrive via SSE
    await expect(tid(page, `price-${TICKER}`)).toHaveText(/\d/, { timeout: 15_000 });
    expect(await watchlistTickers(request)).toContain(TICKER);

    // Persisted across reload
    await page.reload();
    await expect(tid(page, `watchlist-row-${TICKER}`)).toBeVisible();

    await tid(page, `watchlist-remove-${TICKER}`).click();
    await expect(tid(page, `watchlist-row-${TICKER}`)).toHaveCount(0);
    expect(await watchlistTickers(request)).not.toContain(TICKER);
  });

  test("adding a duplicate ticker shows an error", async ({ page, request }) => {
    await ensureWatched(request, "AAPL", true);
    await openApp(page);
    await tid(page, "watchlist-add-input").fill("AAPL");
    await tid(page, "watchlist-add-button").click();
    await expect(tid(page, "watchlist-error")).toBeVisible();
    await expect(tid(page, "watchlist-row-AAPL")).toHaveCount(1);
  });

  test("adding an invalid ticker shows an error", async ({ page, request }) => {
    await openApp(page);
    await tid(page, "watchlist-add-input").fill("TOOLONGX");
    await tid(page, "watchlist-add-button").click();
    await expect(tid(page, "watchlist-error")).toBeVisible();
    expect(await watchlistTickers(request)).not.toContain("TOOLONGX");
  });
});
