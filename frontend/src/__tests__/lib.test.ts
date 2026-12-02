import { describe, expect, it } from "vitest";
import { squarify } from "@/lib/treemap";
import { liveTotalValue, livePosition, sessionChangePct, pnlSign } from "@/lib/portfolio";
import { formatPct, formatPrice, formatUsd } from "@/lib/format";
import { applyPriceEvent } from "@/hooks/usePriceStream";
import { toSeconds } from "@/components/chartTheme";
import type { Portfolio, PriceTick } from "@/lib/types";

describe("squarify", () => {
  it("fills the container exactly with no overlaps", () => {
    const items = [6, 6, 4, 3, 2, 2, 1].map((v, i) => ({ value: v, data: `T${i}` }));
    const rects = squarify(items, 600, 400);
    expect(rects).toHaveLength(7);
    const area = rects.reduce((s, r) => s + r.w * r.h, 0);
    expect(area).toBeCloseTo(600 * 400, 3);
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(-1e-6);
      expect(r.y).toBeGreaterThanOrEqual(-1e-6);
      expect(r.x + r.w).toBeLessThanOrEqual(600 + 1e-6);
      expect(r.y + r.h).toBeLessThanOrEqual(400 + 1e-6);
    }
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        expect(ox > 1e-6 && oy > 1e-6).toBe(false);
      }
    }
  });

  it("sizes rectangles proportionally to value", () => {
    const rects = squarify(
      [
        { value: 3, data: "A" },
        { value: 1, data: "B" },
      ],
      100,
      100,
    );
    const a = rects.find((r) => r.data === "A")!;
    const b = rects.find((r) => r.data === "B")!;
    expect((a.w * a.h) / (b.w * b.h)).toBeCloseTo(3, 5);
  });

  it("ignores non-positive values and empty containers", () => {
    expect(squarify([{ value: 0, data: 1 }], 100, 100)).toEqual([]);
    expect(squarify([{ value: 5, data: 1 }], 0, 100)).toEqual([]);
    const single = squarify([{ value: 5, data: 1 }], 200, 100);
    expect(single[0]).toMatchObject({ x: 0, y: 0, w: 200, h: 100 });
  });
});

describe("portfolio calculations", () => {
  const portfolio: Portfolio = {
    cash_balance: 8100,
    total_value: 10050,
    unrealized_pnl: 50,
    positions: [
      { ticker: "AAPL", quantity: 10, avg_cost: 190, current_price: 195, market_value: 1950, unrealized_pnl: 50, pnl_percent: 2.63 },
    ],
  };

  it("computes live total as cash + Σ qty × latest price", () => {
    expect(liveTotalValue(portfolio, {})).toBeCloseTo(10050);
    expect(liveTotalValue(portfolio, { AAPL: { price: 200 } })).toBeCloseTo(10100);
    expect(liveTotalValue(null, {})).toBeNull();
  });

  it("recomputes position P&L against a live price", () => {
    const p = livePosition(portfolio.positions[0], 180);
    expect(p.market_value).toBeCloseTo(1800);
    expect(p.unrealized_pnl).toBeCloseTo(-100);
    expect(p.pnl_percent).toBeCloseTo(-5.263, 2);
  });

  it("session change % vs first seen price", () => {
    expect(sessionChangePct(110, 100)).toBeCloseTo(10);
    expect(sessionChangePct(null, 100)).toBeNull();
    expect(sessionChangePct(100, undefined)).toBeNull();
  });

  it("classifies P&L sign", () => {
    expect(pnlSign(1.2)).toBe("positive");
    expect(pnlSign(-0.5)).toBe("negative");
    expect(pnlSign(0)).toBe("flat");
  });
});

describe("format", () => {
  it("formats dollars and percents", () => {
    expect(formatUsd(10000)).toBe("$10,000.00");
    expect(formatUsd(null)).toBe("—");
    expect(formatPrice(null)).toBe("—");
    expect(formatPct(2.5)).toBe("+2.50%");
    expect(formatPct(-1)).toBe("-1.00%");
  });
});

describe("price stream reducer", () => {
  const tick = (price: number, ts: number): PriceTick => ({
    ticker: "AAPL",
    price,
    previous_price: price,
    timestamp: ts,
    change: 0,
    change_percent: 0,
    direction: "flat",
  });

  it("keeps first price, latest price, and appends history", () => {
    let s = { prices: {}, firstPrices: {}, history: {} };
    s = applyPriceEvent(s, { AAPL: tick(100, 1) });
    s = applyPriceEvent(s, { AAPL: tick(101, 2) });
    s = applyPriceEvent(s, { AAPL: tick(101, 2) }); // duplicate is not re-appended
    expect(s.firstPrices).toEqual({ AAPL: 100 });
    expect((s.prices as Record<string, PriceTick>).AAPL.price).toBe(101);
    expect((s.history as Record<string, unknown[]>).AAPL).toHaveLength(2);
  });

  it("buckets chart points into ascending whole seconds", () => {
    expect(
      toSeconds([
        { time: 10.2, value: 1 },
        { time: 10.7, value: 2 },
        { time: 11.1, value: 3 },
      ]),
    ).toEqual([
      { time: 10, value: 2 },
      { time: 11, value: 3 },
    ]);
  });
});
