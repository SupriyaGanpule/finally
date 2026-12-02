// Shapes from planning/PLAN.md §8 "API Contract".

export interface Position {
  ticker: string;
  quantity: number;
  avg_cost: number;
  current_price: number;
  market_value: number;
  unrealized_pnl: number;
  pnl_percent: number;
}

export interface Portfolio {
  cash_balance: number;
  total_value: number;
  unrealized_pnl: number;
  positions: Position[];
}

export interface Trade {
  id: string;
  ticker: string;
  side: "buy" | "sell";
  quantity: number;
  price: number;
  executed_at: string;
}

export interface TradeResponse {
  trade: Trade;
  portfolio: Portfolio;
}

export interface Snapshot {
  total_value: number;
  recorded_at: string;
}

export interface WatchlistItem {
  ticker: string;
  price: number | null;
  previous_price: number | null;
  added_at: string;
}

export type ActionStatus = "executed" | "failed";

export interface TradeAction {
  ticker: string;
  side: "buy" | "sell";
  quantity: number;
  status: ActionStatus;
  price: number | null;
  error: string | null;
}

export interface WatchlistAction {
  ticker: string;
  action: "add" | "remove";
  status: ActionStatus;
  error: string | null;
}

export interface ChatActions {
  trades: TradeAction[];
  watchlist_changes: WatchlistAction[];
}

export interface ChatResponse {
  message: string;
  actions: ChatActions | null;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions: ChatActions | null;
  created_at: string;
  /** Client-only: the request failed (e.g. LLM_ERROR); rendered as an error bubble. */
  isError?: boolean;
}

export interface PriceTick {
  ticker: string;
  price: number;
  previous_price: number;
  timestamp: number; // Unix seconds (exception to the ISO rule)
  change: number;
  change_percent: number;
  direction: "up" | "down" | "flat";
}

export type ConnectionStatus = "connected" | "reconnecting" | "disconnected";
