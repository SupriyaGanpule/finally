import { ColorType, type DeepPartial, type ChartOptions } from "lightweight-charts";

export const chartOptions: DeepPartial<ChartOptions> = {
  autoSize: true,
  layout: {
    background: { type: ColorType.Solid, color: "transparent" },
    textColor: "#8b97a7",
    fontFamily: "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace",
    fontSize: 10,
    attributionLogo: false,
  },
  grid: {
    vertLines: { color: "rgba(38,48,64,0.45)" },
    horzLines: { color: "rgba(38,48,64,0.45)" },
  },
  rightPriceScale: { borderColor: "#263040" },
  timeScale: { borderColor: "#263040", timeVisible: true, secondsVisible: true },
  crosshair: {
    vertLine: { color: "#5b6676", labelBackgroundColor: "#18202c" },
    horzLine: { color: "#5b6676", labelBackgroundColor: "#18202c" },
  },
};

/** Collapse points into strictly ascending integer-second buckets (last value wins). */
export function toSeconds<T extends { time: number; value: number }>(points: T[]): { time: number; value: number }[] {
  const out: { time: number; value: number }[] = [];
  for (const p of points) {
    const t = Math.floor(p.time);
    const last = out[out.length - 1];
    if (last && t < last.time) continue;
    if (last && t === last.time) last.value = p.value;
    else out.push({ time: t, value: p.value });
  }
  return out;
}
