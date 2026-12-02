"use client";

import { useEffect, useState } from "react";
import { formatPrice } from "@/lib/format";

interface Props {
  selected: string | null;
  /** Increments on each user-initiated selection; only then is the ticker field overwritten. */
  selectNonce?: number;
  lastPrice: (ticker: string) => number | undefined;
  onTrade: (ticker: string, quantity: number, side: "buy" | "sell") => Promise<string | null>;
}

/** Market-order ticket. `onTrade` resolves to an error message, or null on success. */
export function TradeBar({ selected, selectNonce = 0, lastPrice, onTrade }: Props) {
  const [ticker, setTicker] = useState(selected ?? "");
  const [qty, setQty] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // A user click on a row always fills the field.
  useEffect(() => {
    if (selectNonce > 0 && selected) setTicker(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectNonce]);

  // The automatic initial selection (after the watchlist loads) only fills an empty field,
  // so it never clobbers a ticker the user already typed.
  useEffect(() => {
    if (selected) setTicker((cur) => cur || selected);
  }, [selected]);

  const submit = async (side: "buy" | "sell") => {
    setError(null);
    setNotice(null);
    const t = ticker.trim().toUpperCase();
    const q = Number(qty);
    if (!t) return setError("Enter a ticker");
    if (!qty || !Number.isFinite(q) || q <= 0) return setError("Quantity must be a positive number");
    setBusy(true);
    const err = await onTrade(t, q, side);
    setBusy(false);
    if (err) setError(err);
    else setNotice(`${side === "buy" ? "Bought" : "Sold"} ${q} ${t}`);
  };

  const px = ticker ? lastPrice(ticker.trim().toUpperCase()) : undefined;
  const est = px != null && Number(qty) > 0 ? px * Number(qty) : null;

  return (
    <section className="panel">
      <form
        className="flex flex-wrap items-center gap-2 px-3 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit("buy");
        }}
      >
        <span className="mr-1 text-[10px] uppercase tracking-wider text-ink-faint">Order</span>
        <input
          data-testid="trade-ticker"
          value={ticker}
          onChange={(e) => setTicker(e.target.value.toUpperCase())}
          placeholder="TICKER"
          maxLength={8}
          className="field w-24 uppercase"
          aria-label="Ticker"
        />
        <input
          data-testid="trade-quantity"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          placeholder="Qty"
          inputMode="decimal"
          className="field w-24"
          aria-label="Quantity"
        />
        <button
          type="button"
          data-testid="trade-buy"
          disabled={busy}
          onClick={() => submit("buy")}
          className="btn bg-up/90 text-bg hover:bg-up"
        >
          Buy
        </button>
        <button
          type="button"
          data-testid="trade-sell"
          disabled={busy}
          onClick={() => submit("sell")}
          className="btn bg-down/90 text-white hover:bg-down"
        >
          Sell
        </button>
        <span className="ml-2 font-mono text-[11px] text-ink-faint">
          {px != null ? `@ ${formatPrice(px)}` : ""}
          {est != null ? ` · est ${formatPrice(est)}` : ""}
        </span>
        <span className="ml-auto text-[11px]">
          {error && (
            <span data-testid="trade-error" className="text-down">
              {error}
            </span>
          )}
          {notice && !error && <span className="text-up">{notice}</span>}
        </span>
      </form>
    </section>
  );
}
