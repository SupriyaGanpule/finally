"use client";

import { useEffect, useRef } from "react";
import { BaselineSeries, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import type { Snapshot } from "@/lib/types";
import { chartOptions, toSeconds } from "./chartTheme";

const BASELINE = 10000;

export function PnlChart({ snapshots }: { snapshots: Snapshot[] }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Baseline"> | null>(null);

  useEffect(() => {
    if (!el.current) return;
    const c = createChart(el.current, {
      ...chartOptions,
      timeScale: { ...chartOptions.timeScale, secondsVisible: false },
    });
    series.current = c.addSeries(BaselineSeries, {
      baseValue: { type: "price", price: BASELINE },
      topLineColor: "#26c281",
      topFillColor1: "rgba(38,194,129,0.25)",
      topFillColor2: "rgba(38,194,129,0.02)",
      bottomLineColor: "#ef5350",
      bottomFillColor1: "rgba(239,83,80,0.02)",
      bottomFillColor2: "rgba(239,83,80,0.25)",
      lineWidth: 2,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });
    chart.current = c;
    return () => {
      c.remove();
      chart.current = null;
      series.current = null;
    };
  }, []);

  useEffect(() => {
    const data = toSeconds(
      snapshots.map((s) => ({ time: Date.parse(s.recorded_at) / 1000, value: s.total_value })).filter((p) => Number.isFinite(p.time)),
    );
    series.current?.setData(data.map((d) => ({ time: d.time as UTCTimestamp, value: d.value })));
    chart.current?.timeScale().fitContent();
  }, [snapshots]);

  return (
    <section className="panel flex min-h-0 flex-col">
      <header className="panel-header">
        <span>Portfolio Value</span>
        <span className="text-ink-faint">{snapshots.length} pts</span>
      </header>
      <div data-testid="pnl-chart" data-points={snapshots.length} ref={el} className="relative min-h-0 flex-1" />
    </section>
  );
}
