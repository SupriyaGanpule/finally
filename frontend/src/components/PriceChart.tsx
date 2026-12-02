"use client";

import { useEffect, useRef } from "react";
import { AreaSeries, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import type { PricePoint } from "@/hooks/usePriceStream";
import type { PriceTick } from "@/lib/types";
import { formatPct, formatPrice, pnlClass } from "@/lib/format";
import { sessionChangePct } from "@/lib/portfolio";
import { chartOptions, toSeconds } from "./chartTheme";

interface Props {
  ticker: string | null;
  points: PricePoint[] | undefined;
  tick: PriceTick | undefined;
  first: number | undefined;
}

export function PriceChart({ ticker, points, tick, first }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Area"> | null>(null);
  const lastTime = useRef<number>(0);
  const loadedTicker = useRef<string | null>(null);

  useEffect(() => {
    if (!el.current) return;
    const c = createChart(el.current, chartOptions);
    series.current = c.addSeries(AreaSeries, {
      lineColor: "#209dd7",
      topColor: "rgba(32,157,215,0.28)",
      bottomColor: "rgba(32,157,215,0.0)",
      lineWidth: 2,
      priceLineColor: "#ecad0a",
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });
    chart.current = c;
    return () => {
      c.remove();
      chart.current = null;
      series.current = null;
      loadedTicker.current = null;
    };
  }, []);

  useEffect(() => {
    const s = series.current;
    if (!s) return;
    const data = toSeconds(points ?? []);
    if (loadedTicker.current !== ticker) {
      // Ticker switched: reload the full accumulated history.
      s.setData(data.map((d) => ({ time: d.time as UTCTimestamp, value: d.value })));
      lastTime.current = data.length ? data[data.length - 1].time : 0;
      loadedTicker.current = ticker;
      chart.current?.timeScale().fitContent();
      return;
    }
    const last = data[data.length - 1];
    if (last && last.time >= lastTime.current) {
      s.update({ time: last.time as UTCTimestamp, value: last.value });
      lastTime.current = last.time;
    }
  }, [ticker, points]);

  const change = sessionChangePct(tick?.price, first);

  return (
    <section className="panel flex min-h-0 flex-col">
      <header className="panel-header">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-[13px] font-bold text-accent">{ticker ?? "—"}</span>
          <span className="font-mono text-[15px] tabular-nums text-ink">{formatPrice(tick?.price)}</span>
          <span className={`font-mono text-[11px] tabular-nums ${pnlClass(change)}`}>{formatPct(change)} session</span>
        </div>
        <span className="text-ink-faint">Live · 1s</span>
      </header>
      <div
        data-testid="main-chart"
        data-ticker={ticker ?? ""}
        ref={el}
        className="relative min-h-0 flex-1"
      />
    </section>
  );
}
