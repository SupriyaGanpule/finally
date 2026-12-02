import type { ConnectionStatus } from "@/lib/types";
import { formatSignedUsd, formatUsd, pnlClass } from "@/lib/format";

const STATUS_STYLE: Record<ConnectionStatus, { color: string; label: string }> = {
  connected: { color: "bg-up shadow-[0_0_6px_#26c281]", label: "Live" },
  reconnecting: { color: "bg-accent shadow-[0_0_6px_#ecad0a] animate-pulse", label: "Reconnecting" },
  disconnected: { color: "bg-down shadow-[0_0_6px_#ef5350]", label: "Disconnected" },
};

interface Props {
  totalValue: number | null;
  cash: number | null;
  unrealized: number | null;
  status: ConnectionStatus;
}

export function Header({ totalValue, cash, unrealized, status }: Props) {
  const s = STATUS_STYLE[status];
  return (
    <header className="flex items-center gap-6 border-b border-line bg-bg-panel px-4 py-2">
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-[17px] font-bold tracking-tight text-accent">
          Fin<span className="text-primary">Ally</span>
        </span>
        <span className="hidden text-[10px] uppercase tracking-[0.2em] text-ink-faint md:inline">AI Trading Workstation</span>
      </div>
      <div className="ml-auto flex items-center gap-6">
        <Stat label="Total Value">
          <span data-testid="header-total-value" className="font-mono text-[15px] font-semibold tabular-nums text-ink">
            {formatUsd(totalValue)}
          </span>
        </Stat>
        <Stat label="Unrealized">
          <span className={`font-mono text-[13px] tabular-nums ${pnlClass(unrealized)}`}>
            {unrealized == null ? "—" : formatSignedUsd(unrealized)}
          </span>
        </Stat>
        <Stat label="Cash">
          <span data-testid="header-cash" className="font-mono text-[13px] tabular-nums text-ink">
            {formatUsd(cash)}
          </span>
        </Stat>
        <div className="flex items-center gap-2 border-l border-line pl-4" title={`Price stream: ${s.label}`}>
          <span
            data-testid="connection-status"
            data-status={status}
            aria-label={`Connection ${status}`}
            className={`inline-block h-2 w-2 rounded-full ${s.color}`}
          />
          <span className="text-[10px] uppercase tracking-wider text-ink-dim">{s.label}</span>
        </div>
      </div>
    </header>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-end leading-tight">
      <span className="text-[9px] uppercase tracking-widest text-ink-faint">{label}</span>
      {children}
    </div>
  );
}
