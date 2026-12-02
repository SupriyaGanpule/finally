"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Position } from "@/lib/types";
import { formatPct, formatUsd } from "@/lib/format";
import { pnlSign } from "@/lib/portfolio";
import { squarify } from "@/lib/treemap";

/** Background color by P&L %: saturates at ±5%. */
export function heatColor(pct: number): string {
  const t = Math.min(Math.abs(pct) / 5, 1);
  const alpha = 0.18 + t * 0.62;
  if (pct > 0.005) return `rgba(38,194,129,${alpha.toFixed(3)})`;
  if (pct < -0.005) return `rgba(239,83,80,${alpha.toFixed(3)})`;
  return "rgba(91,102,118,0.35)";
}

export function Heatmap({ positions }: { positions: Position[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [aspect, setAspect] = useState(2); // width / height

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setAspect(width / height);
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const rects = useMemo(() => {
    const W = 100 * aspect;
    const H = 100;
    return squarify(
      positions.map((p) => ({ value: Math.max(p.market_value, 0), data: p })),
      W,
      H,
    ).map((r) => ({ ...r, left: (r.x / W) * 100, top: (r.y / H) * 100, width: (r.w / W) * 100, height: (r.h / H) * 100 }));
  }, [positions, aspect]);

  return (
    <section className="panel flex min-h-0 flex-col">
      <header className="panel-header">
        <span>Heatmap</span>
        <span className="text-ink-faint">size = weight · color = P&amp;L</span>
      </header>
      <div data-testid="heatmap" ref={ref} className="relative m-2 min-h-0 flex-1 overflow-hidden">
        {rects.length === 0 && (
          <div className="absolute inset-0 grid place-items-center text-[12px] text-ink-faint">
            No positions yet. Buy something to populate the map.
          </div>
        )}
        {rects.map((r) => {
          const p = r.data;
          const small = r.width < 12 || r.height < 18;
          return (
            <div
              key={p.ticker}
              data-testid={`heatmap-cell-${p.ticker}`}
              data-pnl={pnlSign(p.pnl_percent)}
              title={`${p.ticker} · ${formatUsd(p.market_value)} · ${formatPct(p.pnl_percent)}`}
              className="absolute flex flex-col items-center justify-center overflow-hidden border border-bg text-center transition-[background-color] duration-500"
              style={{
                left: `${r.left}%`,
                top: `${r.top}%`,
                width: `${r.width}%`,
                height: `${r.height}%`,
                backgroundColor: heatColor(p.pnl_percent),
              }}
            >
              <span className="font-mono text-[12px] font-bold text-ink">{p.ticker}</span>
              {!small && (
                <span className="font-mono text-[10px] tabular-nums text-ink/80">{formatPct(p.pnl_percent)}</span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
