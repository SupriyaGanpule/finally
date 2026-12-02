import { expect, test } from "@playwright/test";
import { apiTrade, ensureWatched, heldQty, openApp, sendChat, tid, userMessages, waitForPrice } from "./helpers";

// Requires the backend to run with LLM_MOCK=true (planning/PLAN.md §9 "LLM Mock Mode").
test.describe("AI chat (mock LLM)", () => {
  test("a plain message gets the mock assistant reply", async ({ page }) => {
    await openApp(page);
    await expect(tid(page, "chat-panel")).toBeVisible();
    const reply = await sendChat(page, "Hello there");
    await expect(reply).toContainText("Mock: I'm FinAlly");
    await expect(userMessages(page).last()).toContainText("Hello there");
  });

  test("buy via chat executes a trade shown inline", async ({ page, request }) => {
    await ensureWatched(request, "AAPL", true);
    await waitForPrice(request, "AAPL");
    const before = await heldQty(request, "AAPL");
    await openApp(page);

    const reply = await sendChat(page, "Please buy some apple stock");
    await expect(reply).toContainText("Mock: buying 1 AAPL");
    await expect(page.locator('[data-testid="chat-action"]').last()).toHaveAttribute("data-status", "executed");

    await expect.poll(() => heldQty(request, "AAPL")).toBeCloseTo(before + 1, 6);
    await expect(tid(page, "position-row-AAPL")).toBeVisible();
  });

  test("sell via chat executes a trade", async ({ page, request }) => {
    await waitForPrice(request, "AAPL");
    if ((await heldQty(request, "AAPL")) < 1) await apiTrade(request, "AAPL", 1, "buy");
    const before = await heldQty(request, "AAPL");
    await openApp(page);

    const reply = await sendChat(page, "sell one please");
    await expect(reply).toContainText("Mock: selling 1 AAPL");
    await expect(page.locator('[data-testid="chat-action"]').last()).toHaveAttribute("data-status", "executed");
    await expect.poll(() => heldQty(request, "AAPL")).toBeCloseTo(before - 1, 6);
  });

  test("add and remove a watchlist ticker via chat", async ({ page, request }) => {
    await ensureWatched(request, "PYPL", false);
    await openApp(page);

    const added = await sendChat(page, "add paypal to my list");
    await expect(added).toContainText("Mock: adding PYPL");
    await expect(page.locator('[data-testid="chat-action"]').last()).toHaveAttribute("data-status", "executed");
    await expect(tid(page, "watchlist-row-PYPL")).toBeVisible();

    const removed = await sendChat(page, "remove paypal");
    await expect(removed).toContainText("Mock: removing PYPL");
    await expect(tid(page, "watchlist-row-PYPL")).toHaveCount(0);
  });

  test("a failed chat action is shown as a warning", async ({ page, request }) => {
    // PYPL already watched -> the mock "add" fails with ALREADY_EXISTS
    await ensureWatched(request, "PYPL", true);
    await openApp(page);
    await sendChat(page, "add paypal again");
    await expect(page.locator('[data-testid="chat-action"]').last()).toHaveAttribute("data-status", "failed");
    await ensureWatched(request, "PYPL", false);
  });
});
