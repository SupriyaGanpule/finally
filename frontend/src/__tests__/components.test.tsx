import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Watchlist, WatchlistRow, FLASH_MS } from "@/components/Watchlist";
import { Heatmap } from "@/components/Heatmap";
import { PositionsTable } from "@/components/PositionsTable";
import { ChatPanel } from "@/components/ChatPanel";
import { Header } from "@/components/Header";
import { TradeBar } from "@/components/TradeBar";
import type { ChatMessage, Position, PriceTick, WatchlistItem } from "@/lib/types";

const item = (ticker: string, price: number | null = 190): WatchlistItem => ({
  ticker,
  price,
  previous_price: price,
  added_at: "2026-11-30T00:00:00Z",
});

const tick = (ticker: string, price: number): PriceTick => ({
  ticker,
  price,
  previous_price: price,
  timestamp: Date.now() / 1000,
  change: 0,
  change_percent: 0,
  direction: "flat",
});

afterEach(() => vi.useRealTimers());

describe("WatchlistRow price flash", () => {
  const renderRow = (price: number) => (
    <WatchlistRow
      item={item("AAPL", 190)}
      tick={tick("AAPL", price)}
      first={190}
      history={[]}
      selected={false}
      onSelect={() => {}}
      onRemove={() => {}}
    />
  );

  it("applies flash-up on uptick and clears it after ~500ms", () => {
    vi.useFakeTimers();
    const { rerender } = render(renderRow(190));
    const cell = screen.getByTestId("price-AAPL");
    expect(cell.className).not.toMatch(/flash-/);
    rerender(renderRow(191));
    expect(cell.className).toContain("flash-up");
    act(() => {
      vi.advanceTimersByTime(FLASH_MS + 10);
    });
    expect(cell.className).not.toMatch(/flash-/);
  });

  it("applies flash-down on downtick", () => {
    const { rerender } = render(renderRow(190));
    rerender(renderRow(189));
    expect(screen.getByTestId("price-AAPL").className).toContain("flash-down");
  });
});

describe("Watchlist", () => {
  it("renders rows, dash for missing prices, and handles select/remove/add", async () => {
    const onSelect = vi.fn();
    const onRemove = vi.fn();
    const onAdd = vi.fn().mockResolvedValue(true);
    render(
      <Watchlist
        items={[item("AAPL"), item("PYPL", null)]}
        prices={{}}
        firstPrices={{}}
        history={{}}
        selected="AAPL"
        error="Ticker already on watchlist"
        onSelect={onSelect}
        onAdd={onAdd}
        onRemove={onRemove}
      />,
    );
    expect(screen.getByTestId("watchlist-row-AAPL")).toBeInTheDocument();
    expect(screen.getByTestId("price-AAPL")).toHaveTextContent("190.00");
    expect(screen.getByTestId("price-PYPL")).toHaveTextContent("—");
    expect(screen.getByTestId("watchlist-error")).toHaveTextContent("already");

    fireEvent.click(screen.getByTestId("watchlist-row-PYPL"));
    expect(onSelect).toHaveBeenCalledWith("PYPL");

    fireEvent.click(screen.getByTestId("watchlist-remove-PYPL"));
    expect(onRemove).toHaveBeenCalledWith("PYPL");
    expect(onSelect).toHaveBeenCalledTimes(1); // remove does not also select

    fireEvent.change(screen.getByTestId("watchlist-add-input"), { target: { value: "nflx" } });
    await act(async () => {
      fireEvent.click(screen.getByTestId("watchlist-add-button"));
    });
    expect(onAdd).toHaveBeenCalledWith("NFLX");
  });
});

const positions: Position[] = [
  { ticker: "AAPL", quantity: 10, avg_cost: 190, current_price: 200, market_value: 2000, unrealized_pnl: 100, pnl_percent: 5.26 },
  { ticker: "TSLA", quantity: 2, avg_cost: 250, current_price: 240, market_value: 480, unrealized_pnl: -20, pnl_percent: -4 },
  { ticker: "V", quantity: 1, avg_cost: 280, current_price: 280, market_value: 280, unrealized_pnl: 0, pnl_percent: 0 },
];

describe("Heatmap", () => {
  it("renders one cell per position with P&L sign", () => {
    render(<Heatmap positions={positions} />);
    expect(screen.getByTestId("heatmap-cell-AAPL")).toHaveAttribute("data-pnl", "positive");
    expect(screen.getByTestId("heatmap-cell-TSLA")).toHaveAttribute("data-pnl", "negative");
    expect(screen.getByTestId("heatmap-cell-V")).toHaveAttribute("data-pnl", "flat");
  });

  it("shows an empty state with no positions", () => {
    render(<Heatmap positions={[]} />);
    expect(screen.getByTestId("heatmap")).toHaveTextContent(/No positions/);
  });
});

describe("PositionsTable", () => {
  it("renders positions with quantity and P&L", () => {
    render(<PositionsTable positions={positions} />);
    expect(screen.getByTestId("positions-table")).toBeInTheDocument();
    expect(screen.getByTestId("position-qty-AAPL")).toHaveTextContent("10");
    expect(screen.getByTestId("position-row-TSLA")).toHaveTextContent("-$20.00");
  });
});

describe("Header", () => {
  it("shows formatted values and connection status", () => {
    render(<Header totalValue={10000} cash={10000} unrealized={0} status="reconnecting" />);
    expect(screen.getByTestId("header-total-value")).toHaveTextContent("$10,000.00");
    expect(screen.getByTestId("header-cash")).toHaveTextContent("$10,000.00");
    expect(screen.getByTestId("connection-status")).toHaveAttribute("data-status", "reconnecting");
  });
});

describe("TradeBar", () => {
  it("validates quantity and shows API errors", async () => {
    const onTrade = vi.fn().mockResolvedValue("Need $1,900.00, have $500.00");
    render(<TradeBar selected="AAPL" lastPrice={() => 190} onTrade={onTrade} />);
    expect(screen.getByTestId("trade-ticker")).toHaveValue("AAPL");

    await act(async () => {
      fireEvent.click(screen.getByTestId("trade-buy"));
    });
    expect(screen.getByTestId("trade-error")).toHaveTextContent(/positive/);
    expect(onTrade).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("trade-quantity"), { target: { value: "10" } });
    await act(async () => {
      fireEvent.click(screen.getByTestId("trade-buy"));
    });
    expect(onTrade).toHaveBeenCalledWith("AAPL", 10, "buy");
    expect(screen.getByTestId("trade-error")).toHaveTextContent("Need $1,900.00");
  });
});

describe("TradeBar selection sync", () => {
  it("late auto-selection does not overwrite a typed ticker; a user click does", () => {
    const props = { lastPrice: () => undefined, onTrade: vi.fn() };
    const { rerender } = render(<TradeBar selected={null} selectNonce={0} {...props} />);
    fireEvent.change(screen.getByTestId("trade-ticker"), { target: { value: "MSFT" } });
    rerender(<TradeBar selected="AAPL" selectNonce={0} {...props} />); // watchlist loaded late
    expect(screen.getByTestId("trade-ticker")).toHaveValue("MSFT");
    rerender(<TradeBar selected="NVDA" selectNonce={1} {...props} />); // user clicked NVDA
    expect(screen.getByTestId("trade-ticker")).toHaveValue("NVDA");
  });
});

describe("ChatPanel", () => {
  const messages: ChatMessage[] = [
    { id: "1", role: "user", content: "Buy 5 AAPL", actions: null, created_at: "" },
    {
      id: "2",
      role: "assistant",
      content: "Done.",
      actions: {
        trades: [
          { ticker: "AAPL", side: "buy", quantity: 5, status: "executed", price: 190.12, error: null },
          { ticker: "TSLA", side: "buy", quantity: 500, status: "failed", price: null, error: "INSUFFICIENT_CASH" },
        ],
        watchlist_changes: [{ ticker: "PYPL", action: "add", status: "failed", error: "ALREADY_EXISTS" }],
      },
      created_at: "",
    },
  ];

  it("renders messages with roles and inline actions", () => {
    render(<ChatPanel messages={messages} loading={false} onSend={() => {}} />);
    const msgs = screen.getAllByTestId("chat-message");
    expect(msgs.map((m) => m.getAttribute("data-role"))).toEqual(["user", "assistant"]);
    const actions = screen.getAllByTestId("chat-action");
    expect(actions.map((a) => a.getAttribute("data-status"))).toEqual(["executed", "failed", "failed"]);
    expect(actions[1]).toHaveTextContent("insufficient cash");
    expect(screen.queryByTestId("chat-loading")).toBeNull();
  });

  it("shows loading indicator and sends trimmed input", () => {
    const onSend = vi.fn();
    const { rerender } = render(<ChatPanel messages={[]} loading={false} onSend={onSend} />);
    fireEvent.change(screen.getByTestId("chat-input"), { target: { value: "  hello  " } });
    fireEvent.click(screen.getByTestId("chat-send"));
    expect(onSend).toHaveBeenCalledWith("hello");
    expect(screen.getByTestId("chat-input")).toHaveValue("");
    rerender(<ChatPanel messages={[]} loading onSend={onSend} />);
    expect(screen.getByTestId("chat-loading")).toBeInTheDocument();
  });
});
