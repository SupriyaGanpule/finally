"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import type { PricePoint } from "@/hooks/usePriceStream";
import type { PriceTick, WatchlistItem } from "@/lib/types";
import { formatPct, formatPrice, pnlClass } from "@/lib/format";
import { sessionChangePct } from "@/lib/portfolio";
import { Sparkline } from "./Sparkline";

export const FLASH_MS = 500;

/** Returns a flash class for ~500ms whenever `price` moves up or down. */
export function usePriceFlash(price: number | null | undefined): string {
  const prev = useRef<number | null | undefined>(price);
  const [flash, setFlash] = useState("");
  useEffect(() => {
    const before = prev.current;
    prev.current = price;
    if (price == null || before == null || price === before) return;
    setFlash(price > before ? "flash-up" : "flash-down");
    const t = setTimeout(() => setFlash(""), FLASH_MS);
    return () => clearTimeout(t);
  }, [price]);
  return flash;
}

interface RowProps {
  item: WatchlistItem;
  tick: PriceTick | undefined;
  first: number | undefined;
  history: PricePoint[] | undefined;
  selected: boolean;
  onSelect: (t: string) => void;
  onRemove: (t: string) => void;
}

export function WatchlistRow({ item, tick, first, history, selected, onSelect, onRemove }: RowProps) {
  const price = tick?.price ?? item.price;
  const baseline = first ?? item.price ?? undefined;
  const change = sessionChangePct(price, baseline);
  const flash = usePriceFlash(price);
  const t = item.ticker;
  return (
    <div
      role="row"
      data-testid={`watchlist-row-${t}`}
      data-selected={selected ? "true" : "false"}
      onClick={() => onSelect(t)}
      className={`group grid cursor-pointer grid-cols-[64px_1fr_64px_84px_20px] items-center gap-2 border-b border-line-soft px-3 py-[7px] text-[12px] transition-colors hover:bg-bg-hover ${
        selected ? "bg-bg-raised shadow-[inset_2px_0_0_#ecad0a]" : ""
      }`}
    >
      <span className={`font-mono font-semibold tracking-wide ${selected ? "text-accent" : "text-ink"}`}>{t}</span>
      <span
        data-testid={`price-${t}`}
        className={`price-cell justify-self-end rounded-sm px-1 font-mono tabular-nums text-ink ${flash}`}
      >
        {formatPrice(price)}
      </span>
      <span className={`justify-self-end font-mono tabular-nums text-[11px] ${pnlClass(change)}`}>
        {formatPct(change)}
      </span>
      <span className="justify-self-end">
        <Sparkline points={history} />
      </span>
      <button
        type="button"
        data-testid={`watchlist-remove-${t}`}
        aria-label={`Remove ${t}`}
        title={`Remove ${t}`}
        onClick={(e) => {
          e.stopPropagation();
          onRemove(t);
        }}
        className="justify-self-end text-ink-faint opacity-40 transition hover:text-down group-hover:opacity-100"
      >
        ×
      </button>
    </div>
  );
}

interface Props {
  items: WatchlistItem[];
  prices: Record<string, PriceTick>;
  firstPrices: Record<string, number>;
  history: Record<string, PricePoint[]>;
  selected: string | null;
  error: string | null;
  onSelect: (t: string) => void;
  onAdd: (t: string) => Promise<boolean>;
  onRemove: (t: string) => void;
}

export function Watchlist({ items, prices, firstPrices, history, selected, error, onSelect, onAdd, onRemove }: Props) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = value.trim().toUpperCase();
    if (!t || busy) return;
    setBusy(true);
    const ok = await onAdd(t);
    setBusy(false);
    if (ok) setValue("");
  };

  return (
    <section data-testid="watchlist" className="panel flex min-h-0 flex-1 flex-col">
      <header className="panel-header">
        <span>Watchlist</span>
        <span className="text-ink-faint">{items.length}</span>
      </header>
      <div className="grid grid-cols-[64px_1fr_64px_84px_20px] gap-2 border-b border-line px-3 py-1 text-[10px] uppercase tracking-wider text-ink-faint">
        <span>Sym</span>
        <span className="justify-self-end">Last</span>
        <span className="justify-self-end">Sess %</span>
        <span className="justify-self-end">Trend</span>
        <span />
      </div>
      <div role="table" className="min-h-0 flex-1 overflow-y-auto">
        {items.map((it) => (
          <WatchlistRow
            key={it.ticker}
            item={it}
            tick={prices[it.ticker]}
            first={firstPrices[it.ticker]}
            history={history[it.ticker]}
            selected={selected === it.ticker}
            onSelect={onSelect}
            onRemove={onRemove}
          />
        ))}
        {items.length === 0 && <p className="px-3 py-4 text-[12px] text-ink-faint">No tickers. Add one below.</p>}
      </div>
      <form onSubmit={submit} className="flex gap-2 border-t border-line p-2">
        <input
          data-testid="watchlist-add-input"
          value={value}
          onChange={(e) => setValue(e.target.value.toUpperCase())}
          placeholder="Add ticker"
          maxLength={8}
          className="field flex-1 uppercase"
        />
        <button data-testid="watchlist-add-button" type="submit" disabled={busy} className="btn btn-primary">
          Add
        </button>
      </form>
      {error && (
        <p data-testid="watchlist-error" className="px-3 pb-2 text-[11px] text-down">
          {error}
        </p>
      )}
    </section>
  );
}
