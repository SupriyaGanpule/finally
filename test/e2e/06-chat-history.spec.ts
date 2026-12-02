import { expect, test } from "@playwright/test";
import { assistantMessages, openApp, sendChat, userMessages } from "./helpers";

test("chat history is restored after reload", async ({ page }) => {
  await openApp(page);
  const marker = `history check ${Date.now()}`; // contains no mock keywords (buy/sell/add/remove)
  await sendChat(page, marker);

  await page.reload();
  await expect(userMessages(page).filter({ hasText: marker })).toBeVisible();
  await expect(assistantMessages(page).last()).toContainText("Mock:");
});
