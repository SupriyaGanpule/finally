"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import type { ChatActions, ChatMessage } from "@/lib/types";
import { formatPrice, formatQty } from "@/lib/format";

const ERROR_TEXT: Record<string, string> = {
  INSUFFICIENT_CASH: "insufficient cash",
  INSUFFICIENT_SHARES: "insufficient shares",
  NO_PRICE: "no price available",
  VALIDATION_ERROR: "invalid request",
  ALREADY_EXISTS: "already on watchlist",
  NOT_FOUND: "not on watchlist",
};

function describeError(code: string | null): string {
  if (!code) return "failed";
  return ERROR_TEXT[code] ?? code;
}

export function ActionList({ actions }: { actions: ChatActions | null }) {
  if (!actions) return null;
  const trades = actions.trades ?? [];
  const changes = actions.watchlist_changes ?? [];
  if (!trades.length && !changes.length) return null;
  return (
    <ul className="mt-2 space-y-1">
      {trades.map((t, i) => {
        const ok = t.status === "executed";
        return (
          <li
            key={`t${i}`}
            data-testid="chat-action"
            data-status={t.status}
            className={`flex items-center gap-2 rounded-sm border px-2 py-1 font-mono text-[11px] ${
              ok ? "border-up/40 bg-up/10 text-up" : "border-accent/40 bg-accent/10 text-accent"
            }`}
          >
            <span>{ok ? "✓" : "⚠"}</span>
            <span className="uppercase">{t.side}</span>
            <span>
              {formatQty(t.quantity)} {t.ticker}
            </span>
            <span className="ml-auto">{ok ? `@ ${formatPrice(t.price)}` : describeError(t.error)}</span>
          </li>
        );
      })}
      {changes.map((c, i) => {
        const ok = c.status === "executed";
        return (
          <li
            key={`w${i}`}
            data-testid="chat-action"
            data-status={c.status}
            className={`flex items-center gap-2 rounded-sm border px-2 py-1 font-mono text-[11px] ${
              ok ? "border-primary/40 bg-primary/10 text-primary" : "border-accent/40 bg-accent/10 text-accent"
            }`}
          >
            <span>{ok ? "✓" : "⚠"}</span>
            <span>
              {c.action === "add" ? "Watch" : "Unwatch"} {c.ticker}
            </span>
            <span className="ml-auto">{ok ? "done" : describeError(c.error)}</span>
          </li>
        );
      })}
    </ul>
  );
}

interface Props {
  messages: ChatMessage[];
  loading: boolean;
  onSend: (text: string) => void;
}

export function ChatPanel({ messages, loading, onSend }: Props) {
  const [open, setOpen] = useState(true);
  const [text, setText] = useState("");
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, loading, open]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || loading) return;
    setText("");
    onSend(t);
  };

  return (
    <aside
      data-testid="chat-panel"
      data-open={open ? "true" : "false"}
      className={`panel flex min-h-0 flex-col transition-[width] duration-300 ${open ? "w-[340px]" : "w-[40px]"}`}
    >
      <header className="panel-header">
        {open && (
          <span className="flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent" />
            FinAlly Copilot
          </span>
        )}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? "Collapse chat" : "Expand chat"}
          data-testid="chat-toggle"
          className="text-ink-dim hover:text-accent"
        >
          {open ? "»" : "«"}
        </button>
      </header>
      {open ? (
        <>
          <div ref={scroller} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
            {messages.length === 0 && !loading && (
              <div className="rounded border border-dashed border-line p-3 text-[12px] leading-relaxed text-ink-faint">
                Ask about your portfolio, request analysis, or tell me to trade, e.g.{" "}
                <span className="text-ink-dim">&ldquo;Buy 5 NVDA&rdquo;</span> or{" "}
                <span className="text-ink-dim">&ldquo;Add PYPL to my watchlist&rdquo;</span>.
              </div>
            )}
            {messages.map((m) => (
              <div
                key={m.id}
                data-testid="chat-message"
                data-role={m.role}
                className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
              >
                <span className="mb-0.5 text-[9px] uppercase tracking-widest text-ink-faint">
                  {m.role === "user" ? "You" : "FinAlly"}
                </span>
                <div
                  className={`max-w-[95%] whitespace-pre-wrap rounded px-2.5 py-1.5 text-[12px] leading-relaxed ${
                    m.role === "user"
                      ? "bg-secondary/25 text-ink"
                      : m.isError
                        ? "border border-down/50 bg-down/10 text-down"
                        : "border border-line bg-bg-raised text-ink"
                  }`}
                >
                  {m.content}
                  {m.role === "assistant" && <ActionList actions={m.actions} />}
                </div>
              </div>
            ))}
            {loading && (
              <div data-testid="chat-loading" className="flex items-center gap-2 text-[11px] text-ink-dim">
                <span className="typing-dot" />
                <span className="typing-dot [animation-delay:150ms]" />
                <span className="typing-dot [animation-delay:300ms]" />
                <span className="ml-1">Thinking…</span>
              </div>
            )}
          </div>
          <form onSubmit={submit} className="flex gap-2 border-t border-line p-2">
            <input
              data-testid="chat-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Message FinAlly…"
              className="field flex-1"
              aria-label="Chat message"
            />
            <button data-testid="chat-send" type="submit" disabled={loading || !text.trim()} className="btn btn-submit">
              Send
            </button>
          </form>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex-1 text-[10px] uppercase tracking-widest text-ink-faint [writing-mode:vertical-rl] hover:text-accent"
        >
          AI Copilot
        </button>
      )}
    </aside>
  );
}
