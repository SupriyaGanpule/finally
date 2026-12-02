import { APIRequestContext, Locator, Page, expect } from "@playwright/test";

export type Position = {
  ticker: string;
  quantity: number;
  avg_cost: number;
  current_price: number;
  market_value: number;
  unrealized_pnl: number;
  pnl_percent: number;
};

export type Portfolio = {
  cash_balance: number;
  total_value: number;
  unrealized_pnl: number;
  positions: Position[];
};

export const DEFAULT_TICKERS = ["AAPL", "GOOGL", "MSFT", "AMZN", "TSLA", "NVDA", "META", "JPM", "V", "NFLX"];

export const tid = (page: Page, id: string): Locator => page.getByTestId(id);

/** Parse "$10,000.00", "-$12.50", "1,234.5" etc. into a number. */
export function parseMoney(text: string | null): number {
  const cleaned = (text ?? "").replace(/[^0-9.\-]/g, "");
  const n = Number.parseFloat(cleaned);
  if (Number.isNaN(n)) throw new Error(`Not a number: ${JSON.stringify(text)}`);
  return n;
}

export function formatUsd(n: number): string {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export async function getPortfolio(request: APIRequestContext): Promise<Portfolio> {
  const res = await request.get("/api/portfolio");
  expect(res.status()).toBe(200);
  return res.json();
}

export async function heldQty(request: APIRequestContext, ticker: string): Promise<number> {
  const p = await getPortfolio(request);
  return p.positions.find((x) => x.ticker === ticker)?.quantity ?? 0;
}

export async function watchlistTickers(request: APIRequestContext): Promise<string[]> {
  const res = await request.get("/api/watchlist");
  expect(res.status()).toBe(200);
  const body = await res.json();
  return body.tickers.map((t: { ticker: string }) => t.ticker);
}

/** Make sure a ticker is (or is not) on the watchlist, via the API. */
export async function ensureWatched(request: APIRequestContext, ticker: string, watched: boolean) {
  const list = await watchlistTickers(request);
  if (watched && !list.includes(ticker)) {
    const r = await request.post("/api/watchlist", { data: { ticker } });
    expect([201, 409]).toContain(r.status());
  }
  if (!watched && list.includes(ticker)) {
    const r = await request.delete(`/api/watchlist/${ticker}`);
    expect([204, 404]).toContain(r.status());
  }
}

/** Wait until the backend has a cached price for the ticker (needed before trading). */
export async function waitForPrice(request: APIRequestContext, ticker: string) {
  await expect
    .poll(
      async () => {
        const res = await request.get("/api/watchlist");
        const body = await res.json();
        const row = body.tickers.find((t: { ticker: string; price: number | null }) => t.ticker === ticker);
        return row?.price ?? null;
      },
      { timeout: 15_000, message: `waiting for a cached price for ${ticker}` },
    )
    .not.toBeNull();
}

/** Buy via the API (test setup), asserting success. */
export async function apiTrade(request: APIRequestContext, ticker: string, quantity: number, side: "buy" | "sell") {
  const r = await request.post("/api/portfolio/trade", { data: { ticker, quantity, side } });
  expect(r.status(), await r.text()).toBe(200);
}

/** Open the app and wait until the SSE stream is connected. */
export async function openApp(page: Page) {
  await page.goto("/");
  await expect(tid(page, "connection-status")).toHaveAttribute("data-status", "connected", { timeout: 15_000 });
}

/** Place a market order through the trade bar. */
export async function tradeViaUi(page: Page, ticker: string, quantity: number, side: "buy" | "sell") {
  await tid(page, "trade-ticker").fill(ticker);
  await tid(page, "trade-quantity").fill(String(quantity));
  await tid(page, side === "buy" ? "trade-buy" : "trade-sell").click();
}

export const assistantMessages = (page: Page) => page.locator('[data-testid="chat-message"][data-role="assistant"]');
export const userMessages = (page: Page) => page.locator('[data-testid="chat-message"][data-role="user"]');

/** Send a chat message and wait for the assistant's reply. Returns the reply locator. */
export async function sendChat(page: Page, text: string): Promise<Locator> {
  const assistant = assistantMessages(page);
  const before = await assistant.count();
  await tid(page, "chat-input").fill(text);
  await tid(page, "chat-send").click();
  await expect(assistant).toHaveCount(before + 1, { timeout: 20_000 });
  await expect(tid(page, "chat-loading")).toHaveCount(0);
  return assistant.nth(before);
}
