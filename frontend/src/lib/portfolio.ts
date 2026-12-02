import type { Portfolio, Position } from "./types";

type PriceMap = Record<string, { price: number } | undefined>;

/** Recompute a position's derived values against a live price (falls back to the API's current_price). */
export function livePosition(p: Position, livePrice: number | undefined): Position {
  const price = livePrice ?? p.current_price ?? p.avg_cost;
  const market_value = p.quantity * price;
  const unrealized_pnl = market_value - p.quantity * p.avg_cost;
  const pnl_percent = p.avg_cost > 0 ? ((price - p.avg_cost) / p.avg_cost) * 100 : 0;
  return { ...p, current_price: price, market_value, unrealized_pnl, pnl_percent };
}

export function livePositions(portfolio: Portfolio | null, prices: PriceMap): Position[] {
  if (!portfolio) return [];
  return portfolio.positions.map((p) => livePosition(p, prices[p.ticker]?.price));
}

/** Header total value: cash + Σ(quantity × latest price). */
export function liveTotalValue(portfolio: Portfolio | null, prices: PriceMap): number | null {
  if (!portfolio) return null;
  return livePositions(portfolio, prices).reduce((s, p) => s + p.market_value, portfolio.cash_balance);
}

/** Session change % vs. the first price seen since page load. */
export function sessionChangePct(
  price: number | null | undefined,
  first: number | null | undefined,
): number | null {
  if (price == null || first == null || first === 0) return null;
  return ((price - first) / first) * 100;
}

export function pnlSign(v: number, eps = 0.005): "positive" | "negative" | "flat" {
  return v > eps ? "positive" : v < -eps ? "negative" : "flat";
}
