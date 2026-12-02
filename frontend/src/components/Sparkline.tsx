import type { PricePoint } from "@/hooks/usePriceStream";

interface Props {
  points: PricePoint[] | undefined;
  width?: number;
  height?: number;
  maxPoints?: number;
}

/** Tiny inline SVG polyline; colored by direction since the first visible point. */
export function Sparkline({ points, width = 80, height = 22, maxPoints = 120 }: Props) {
  const pts = (points ?? []).slice(-maxPoints);
  if (pts.length < 2) {
    return <svg width={width} height={height} aria-hidden data-testid="sparkline" />;
  }
  const values = pts.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const step = width / (pts.length - 1);
  const coords = values
    .map((v, i) => `${(i * step).toFixed(1)},${(height - 1 - ((v - min) / range) * (height - 2)).toFixed(1)}`)
    .join(" ");
  const up = values[values.length - 1] >= values[0];
  return (
    <svg width={width} height={height} aria-hidden data-testid="sparkline" className="overflow-visible">
      <polyline
        points={coords}
        fill="none"
        stroke={up ? "#26c281" : "#ef5350"}
        strokeWidth={1.25}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
