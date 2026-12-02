"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { ChatMessage, Portfolio, Snapshot, WatchlistItem } from "@/lib/types";
import { livePositions, liveTotalValue } from "@/lib/portfolio";
import { usePriceStream } from "@/hooks/usePriceStream";
import { Header } from "./Header";
import { Watchlist } from "./Watchlist";
import { PriceChart } from "./PriceChart";
import { Heatmap } from "./Heatmap";
import { PnlChart } from "./PnlChart";
import { PositionsTable } from "./PositionsTable";
import { TradeBar } from "./TradeBar";
import { ChatPanel } from "./ChatPanel";

const HISTORY_POLL_MS = 30_000;

function errMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return e instanceof Error ? e.message : "Unexpected error";
}

export function Terminal() {
  const stream = usePriceStream();
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [watchlistError, setWatchlistError] = useState<string | null>(null);
  const tempId = useRef(0);
  // Bumped on every portfolio write so a slow, older GET can never overwrite newer state
  // (e.g. the initial load resolving after a trade response).
  const portfolioSeq = useRef(0);
  const [selectNonce, setSelectNonce] = useState(0);

  const refreshPortfolio = useCallback(async () => {
    const seq = ++portfolioSeq.current;
    try {
      const p = await api.getPortfolio();
      if (seq === portfolioSeq.current) setPortfolio(p);
    } catch {
      /* keep last known */
    }
  }, []);

  const applyPortfolio = useCallback((p: Portfolio) => {
    ++portfolioSeq.current;
    setPortfolio(p);
  }, []);

  /** User-initiated selection (also pushes the ticker into the trade bar). */
  const selectTicker = useCallback((t: string) => {
    setSelected(t);
    setSelectNonce((n) => n + 1);
  }, []);

  const refreshWatchlist = useCallback(async () => {
    try {
      const { tickers } = await api.getWatchlist();
      setWatchlist(tickers);
      setSelected((cur) => (cur && tickers.some((t) => t.ticker === cur) ? cur : (tickers[0]?.ticker ?? cur)));
    } catch {
      /* keep last known */
    }
  }, []);

  const refreshHistory = useCallback(async () => {
    try {
      setSnapshots((await api.getHistory()).snapshots);
    } catch {
      /* keep last known */
    }
  }, []);

  useEffect(() => {
    void refreshPortfolio();
    void refreshWatchlist();
    void refreshHistory();
    api
      .getChatHistory()
      .then((r) => setMessages(r.messages))
      .catch(() => undefined);
    const t = setInterval(() => void refreshHistory(), HISTORY_POLL_MS);
    return () => clearInterval(t);
  }, [refreshPortfolio, refreshWatchlist, refreshHistory]);

  const positions = useMemo(() => livePositions(portfolio, stream.prices), [portfolio, stream.prices]);
  const totalValue = useMemo(() => liveTotalValue(portfolio, stream.prices), [portfolio, stream.prices]);
  const unrealized = useMemo(
    () => (portfolio ? positions.reduce((s, p) => s + p.unrealized_pnl, 0) : null),
    [portfolio, positions],
  );

  const lastPrice = useCallback(
    (t: string) =>
      stream.prices[t]?.price ??
      watchlist.find((w) => w.ticker === t)?.price ??
      portfolio?.positions.find((p) => p.ticker === t)?.current_price ??
      undefined,
    [stream.prices, watchlist, portfolio],
  );

  const onTrade = useCallback(
    async (ticker: string, quantity: number, side: "buy" | "sell") => {
      try {
        const res = await api.trade(ticker, quantity, side);
        applyPortfolio(res.portfolio); // authoritative; no extra GET needed
        void refreshHistory();
        return null;
      } catch (e) {
        return errMessage(e);
      }
    },
    [refreshHistory, applyPortfolio],
  );

  const onAdd = useCallback(
    async (ticker: string) => {
      setWatchlistError(null);
      try {
        await api.addTicker(ticker);
        await refreshWatchlist();
        return true;
      } catch (e) {
        setWatchlistError(errMessage(e));
        return false;
      }
    },
    [refreshWatchlist],
  );

  const onRemove = useCallback(
    async (ticker: string) => {
      setWatchlistError(null);
      try {
        await api.removeTicker(ticker);
      } catch (e) {
        setWatchlistError(errMessage(e));
      }
      await refreshWatchlist();
    },
    [refreshWatchlist],
  );

  const onSend = useCallback(
    async (text: string) => {
      const now = new Date().toISOString();
      setMessages((m) => [
        ...m,
        { id: `local-${++tempId.current}`, role: "user", content: text, actions: null, created_at: now },
      ]);
      setChatLoading(true);
      try {
        const res = await api.chat(text);
        setMessages((m) => [
          ...m,
          {
            id: `local-${++tempId.current}`,
            role: "assistant",
            content: res.message,
            actions: res.actions,
            created_at: new Date().toISOString(),
          },
        ]);
        const trades = res.actions?.trades ?? [];
        const changes = res.actions?.watchlist_changes ?? [];
        if (trades.length || changes.length) {
          void refreshPortfolio();
          void refreshHistory();
        }
        if (changes.length) void refreshWatchlist();
      } catch (e) {
        const code = e instanceof ApiError ? e.code : "ERROR";
        setMessages((m) => [
          ...m,
          {
            id: `local-${++tempId.current}`,
            role: "assistant",
            content: `⚠ ${code === "LLM_ERROR" ? "The AI assistant is unavailable right now. " : ""}${errMessage(e)}`,
            actions: null,
            created_at: new Date().toISOString(),
            isError: true,
          },
        ]);
      } finally {
        setChatLoading(false);
      }
    },
    [refreshPortfolio, refreshHistory, refreshWatchlist],
  );

  return (
    <div className="flex h-screen min-h-[640px] flex-col bg-bg text-ink">
      <Header
        totalValue={totalValue}
        cash={portfolio?.cash_balance ?? null}
        unrealized={unrealized}
        status={stream.status}
      />
      <main className="flex min-h-0 flex-1 gap-[6px] p-[6px]">
        <div className="flex w-[360px] shrink-0 flex-col">
          <Watchlist
            items={watchlist}
            prices={stream.prices}
            firstPrices={stream.firstPrices}
            history={stream.history}
            selected={selected}
            error={watchlistError}
            onSelect={selectTicker}
            onAdd={onAdd}
            onRemove={onRemove}
          />
        </div>
        <div className="grid min-w-0 flex-1 grid-rows-[minmax(220px,1.25fr)_minmax(180px,1fr)_minmax(120px,0.8fr)_auto] gap-[6px]">
          <PriceChart
            ticker={selected}
            points={selected ? stream.history[selected] : undefined}
            tick={selected ? stream.prices[selected] : undefined}
            first={selected ? stream.firstPrices[selected] : undefined}
          />
          <div className="grid min-h-0 grid-cols-2 gap-[6px]">
            <Heatmap positions={positions} />
            <PnlChart snapshots={snapshots} />
          </div>
          <PositionsTable positions={positions} onSelect={selectTicker} />
          <TradeBar selected={selected} selectNonce={selectNonce} lastPrice={lastPrice} onTrade={onTrade} />
        </div>
        <ChatPanel messages={messages} loading={chatLoading} onSend={onSend} />
      </main>
    </div>
  );
}
