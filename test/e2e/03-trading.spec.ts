import { expect, test } from "@playwright/test";
import {
  apiTrade,
  ensureWatched,
  getPortfolio,
  heldQty,
  openApp,
  parseMoney,
  tid,
  tradeViaUi,
  waitForPrice,
} from "./helpers";

const TICKER = "AAPL";

test.describe("Trading", () => {
  test.beforeEach(async ({ request }) => {
    await ensureWatched(request, TICKER, true);
    await waitForPrice(request, TICKER);
  });

  test("buy shares: cash decreases and position appears", async ({ page, request }) => {
    await openApp(page);
    const before = await getPortfolio(request);
    const qtyBefore = before.positions.find((p) => p.ticker === TICKER)?.quantity ?? 0;

    await tradeViaUi(page, TICKER, 2, "buy");

    await expect.poll(() => heldQty(request, TICKER)).toBeCloseTo(qtyBefore + 2, 6);
    const after = await getPortfolio(request);
    expect(after.cash_balance).toBeLessThan(before.cash_balance);

    await expect(tid(page, "positions-table")).toBeVisible();
    await expect(tid(page, `position-row-${TICKER}`)).toBeVisible();
    await expect
      .poll(async () => parseMoney(await tid(page, `position-qty-${TICKER}`).textContent()))
      .toBeCloseTo(qtyBefore + 2, 4);
    await expect
      .poll(async () => parseMoney(await tid(page, "header-cash").textContent()))
      .toBeCloseTo(after.cash_balance, 1);
    await expect(tid(page, "trade-error")).toHaveCount(0);
  });

  test("sell shares: cash increases and position updates", async ({ page, request }) => {
    if ((await heldQty(request, TICKER)) < 2) await apiTrade(request, TICKER, 2, "buy");
    await openApp(page);
    const before = await getPortfolio(request);
    const qtyBefore = before.positions.find((p) => p.ticker === TICKER)!.quantity;

    await tradeViaUi(page, TICKER, 1, "sell");

    await expect.poll(() => heldQty(request, TICKER)).toBeCloseTo(qtyBefore - 1, 6);
    const after = await getPortfolio(request);
    expect(after.cash_balance).toBeGreaterThan(before.cash_balance);
    await expect
      .poll(async () => parseMoney(await tid(page, "header-cash").textContent()))
      .toBeCloseTo(after.cash_balance, 1);
    await expect
      .poll(async () => parseMoney(await tid(page, `position-qty-${TICKER}`).textContent()))
      .toBeCloseTo(qtyBefore - 1, 4);
  });

  test("selling the whole position removes it", async ({ page, request }) => {
    const ticker = "MSFT";
    await ensureWatched(request, ticker, true);
    await waitForPrice(request, ticker);
    await apiTrade(request, ticker, 1, "buy");
    const qty = await heldQty(request, ticker);

    await openApp(page);
    await expect(tid(page, `position-row-${ticker}`)).toBeVisible();
    await tradeViaUi(page, ticker, qty, "sell");
    await expect(tid(page, `position-row-${ticker}`)).toHaveCount(0);
    expect(await heldQty(request, ticker)).toBe(0);
  });

  test("selling more than held shows an error and changes nothing", async ({ page, request }) => {
    await openApp(page);
    const before = await getPortfolio(request);
    await tradeViaUi(page, TICKER, 1_000_000, "sell");
    await expect(tid(page, "trade-error")).toBeVisible();
    const after = await getPortfolio(request);
    expect(after.cash_balance).toBeCloseTo(before.cash_balance, 6);
  });

  test("buying more than cash allows shows an error", async ({ page, request }) => {
    await openApp(page);
    const before = await getPortfolio(request);
    await tradeViaUi(page, TICKER, 1_000_000, "buy");
    await expect(tid(page, "trade-error")).toBeVisible();
    const after = await getPortfolio(request);
    expect(after.cash_balance).toBeCloseTo(before.cash_balance, 6);
  });
});
