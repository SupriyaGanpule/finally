"use client";

import { useEffect, useRef, useState } from "react";
import type { ConnectionStatus, PriceTick } from "@/lib/types";

export interface PricePoint {
  time: number; // Unix seconds
  value: number;
}

export interface PriceStreamState {
  prices: Record<string, PriceTick>;
  /** First price seen per ticker since page load (session-change baseline). */
  firstPrices: Record<string, number>;
  /** Accumulated price history per ticker since page load. */
  history: Record<string, PricePoint[]>;
  status: ConnectionStatus;
}

const MAX_POINTS = 1200;
const STALE_MS = 5000;

/** Merge one SSE payload (object keyed by ticker) into the stream state. Pure, exported for tests. */
export function applyPriceEvent(
  state: Omit<PriceStreamState, "status">,
  payload: Record<string, PriceTick>,
): Omit<PriceStreamState, "status"> {
  const prices = { ...state.prices };
  const firstPrices = { ...state.firstPrices };
  const history = { ...state.history };
  for (const [ticker, tick] of Object.entries(payload)) {
    if (!tick || typeof tick.price !== "number") continue;
    const prev = prices[ticker];
    prices[ticker] = tick;
    if (firstPrices[ticker] == null) firstPrices[ticker] = tick.price;
    // Only append when the tick is new (the stream may resend unchanged snapshots).
    if (!prev || prev.timestamp !== tick.timestamp || prev.price !== tick.price) {
      const arr = history[ticker] ? history[ticker].slice(-(MAX_POINTS - 1)) : [];
      arr.push({ time: tick.timestamp, value: tick.price });
      history[ticker] = arr;
    }
  }
  return { prices, firstPrices, history };
}

/** Subscribes to /api/stream/prices via EventSource and tracks connection status. */
export function usePriceStream(url = "/api/stream/prices"): PriceStreamState {
  const [data, setData] = useState<Omit<PriceStreamState, "status">>({
    prices: {},
    firstPrices: {},
    history: {},
  });
  const [status, setStatus] = useState<ConnectionStatus>("reconnecting");
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof EventSource === "undefined") {
      setStatus("disconnected");
      return;
    }
    let es: EventSource | null = null;
    let disposed = false;
    let lastMessage = Date.now();

    const close = () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
      retryTimer.current = null;
      es?.close();
      es = null;
    };

    const scheduleRetry = (ms: number) => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
      retryTimer.current = setTimeout(connect, ms);
    };

    function connect() {
      if (disposed) return;
      close();
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setStatus("disconnected");
        return; // the "online" listener reconnects
      }
      lastMessage = Date.now();
      const source = new EventSource(url);
      es = source;
      source.onopen = () => {
        if (es === source) setStatus("connected");
      };
      source.onmessage = (ev) => {
        if (es !== source) return;
        lastMessage = Date.now();
        try {
          const payload = JSON.parse(ev.data) as Record<string, PriceTick>;
          setStatus("connected");
          setData((s) => applyPriceEvent(s, payload));
        } catch {
          /* ignore malformed event */
        }
      };
      source.onerror = () => {
        if (es !== source) return;
        if (source.readyState === EventSource.CLOSED) {
          // Browser gave up; retry manually with a delay.
          setStatus("disconnected");
          source.close();
          scheduleRetry(3000);
        } else {
          setStatus("reconnecting"); // EventSource retries on its own
        }
      };
    }

    connect();

    // Watchdog: the server pushes every ~500ms, so a silent stream is a dead stream.
    const watchdog = setInterval(() => {
      if (!es || disposed) return;
      if (Date.now() - lastMessage > STALE_MS) {
        setStatus("reconnecting");
        connect();
      }
    }, 1000);

    const onOffline = () => {
      close();
      setStatus("disconnected");
    };
    const onOnline = () => {
      setStatus("reconnecting");
      connect();
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      disposed = true;
      clearInterval(watchdog);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      close();
    };
  }, [url]);

  return { ...data, status };
}
