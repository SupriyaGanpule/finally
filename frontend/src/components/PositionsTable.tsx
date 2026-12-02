import type { Position } from "@/lib/types";
import { formatPct, formatPrice, formatQty, formatSignedUsd, pnlClass } from "@/lib/format";

interface Props {
  positions: Position[];
  onSelect?: (t: string) => void;
}

export function PositionsTable({ positions, onSelect }: Props) {
  return (
    <section className="panel flex min-h-0 flex-col">
      <header className="panel-header">
        <span>Positions</span>
        <span className="text-ink-faint">{positions.length}</span>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">
        <table data-testid="positions-table" className="w-full border-collapse text-[12px]">
          <thead className="sticky top-0 bg-bg-panel text-[10px] uppercase tracking-wider text-ink-faint">
            <tr className="border-b border-line">
              <th className="px-3 py-1 text-left font-normal">Sym</th>
              <th className="px-3 py-1 text-right font-normal">Qty</th>
              <th className="px-3 py-1 text-right font-normal">Avg Cost</th>
              <th className="px-3 py-1 text-right font-normal">Last</th>
              <th className="px-3 py-1 text-right font-normal">Unrl P&amp;L</th>
              <th className="px-3 py-1 text-right font-normal">%</th>
            </tr>
          </thead>
          <tbody className="font-mono tabular-nums">
            {positions.map((p) => (
              <tr
                key={p.ticker}
                data-testid={`position-row-${p.ticker}`}
                onClick={() => onSelect?.(p.ticker)}
                className="cursor-pointer border-b border-line-soft hover:bg-bg-hover"
              >
                <td className="px-3 py-[5px] text-left font-semibold text-ink">{p.ticker}</td>
                <td data-testid={`position-qty-${p.ticker}`} className="px-3 text-right text-ink">
                  {formatQty(p.quantity)}
                </td>
                <td className="px-3 text-right text-ink-dim">{formatPrice(p.avg_cost)}</td>
                <td className="px-3 text-right text-ink">{formatPrice(p.current_price)}</td>
                <td className={`px-3 text-right ${pnlClass(p.unrealized_pnl)}`}>{formatSignedUsd(p.unrealized_pnl)}</td>
                <td className={`px-3 text-right ${pnlClass(p.pnl_percent)}`}>{formatPct(p.pnl_percent)}</td>
              </tr>
            ))}
            {positions.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-4 text-center font-sans text-ink-faint">
                  No open positions. 100% cash.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
