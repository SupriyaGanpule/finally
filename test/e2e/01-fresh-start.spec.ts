import { expect, test } from "@playwright/test";
import { DEFAULT_TICKERS, formatUsd, getPortfolio, openApp, parseMoney, tid } from "./helpers";

test.describe("Fresh start", () => {
  test("health endpoint responds", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  test("default watchlist, $10k cash, and streaming prices", async ({ page, request }) => {
    await openApp(page);

    await expect(tid(page, "watchlist")).toBeVisible();
    for (const t of DEFAULT_TICKERS) {
      await expect(tid(page, `watchlist-row-${t}`)).toBeVisible();
    }

    // $10,000.00 on a fresh DB; if re-run against a used DB, it must at least match the backend.
    const portfolio = await getPortfolio(request);
    const fresh = portfolio.positions.length === 0 && portfolio.cash_balance === 10000;
    await expect(tid(page, "header-cash")).toHaveText(fresh ? "$10,000.00" : formatUsd(portfolio.cash_balance));
    await expect(tid(page, "header-total-value")).toHaveText(/\$[\d,]+\.\d{2}/);

    // Prices stream: AAPL's displayed price is a number and changes over time.
    const price = tid(page, "price-AAPL");
    await expect(price).toHaveText(/\d/);
    const first = (await price.textContent())?.trim();
    await expect
      .poll(async () => (await price.textContent())?.trim(), { timeout: 15_000, message: "AAPL price should update" })
      .not.toBe(first);
    expect(parseMoney(await price.textContent())).toBeGreaterThan(0);
  });

  test("clicking a ticker selects it in the main chart", async ({ page }) => {
    await openApp(page);
    await expect(tid(page, "main-chart")).toBeVisible();
    await tid(page, "watchlist-row-MSFT").click();
    await expect(tid(page, "main-chart")).toHaveAttribute("data-ticker", "MSFT");
    await tid(page, "watchlist-row-NVDA").click();
    await expect(tid(page, "main-chart")).toHaveAttribute("data-ticker", "NVDA");
  });
});
