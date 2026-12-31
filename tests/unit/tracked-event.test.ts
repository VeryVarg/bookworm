import { describe, expect, test } from "vitest";
import { isBeforeSignIn, trackedEvent } from "@/features/events/tracked-event";

const visitorId = "3f1c2b7e-9a44-4c1e-8d0a-5b6f7a8c9d0e";
const runId = "a".repeat(24);
const onCard = { workId: "OL1W", runId };

describe("what the phone may report", () => {
  test.each([
    [{ name: "email_screen_shown", visitorId }],
    [{ name: "email_typing_started", visitorId }],
    [{ name: "email_entered", visitorId }],
    [{ name: "signed_in", visitorId }],
    [{ name: "card_shown", ...onCard, position: 1 }],
    [{ name: "card_action", ...onCard, action: "already_read", via: "swipe" }],
    [{ name: "details_action", ...onCard, action: "back" }],
    [{ name: "call_not_started", reason: "mic_blocked" }],
  ])("accepts %j", (event) => {
    expect(trackedEvent.safeParse(event).success).toBe(true);
  });

  test.each([
    ["an email sent along with a step", { name: "email_entered", visitorId, email: "a@b.com" }],
    ["an unknown name", { name: "page_viewed", visitorId }],
    ["a visitor ID that is not an ID", { name: "email_entered", visitorId: "reader@example.com" }],
    ["an unknown card action", { name: "card_action", ...onCard, action: "buy", via: "button" }],
    ["a search ID of the wrong shape", { name: "card_shown", workId: "OL1W", runId: "1", position: 1 }],
  ])("refuses %s", (_, event) => {
    expect(trackedEvent.safeParse(event).success).toBe(false);
  });

  test("only the email steps may come from someone who has not signed in", () => {
    const step = (name: string) => trackedEvent.parse({ name, visitorId });

    expect(isBeforeSignIn(step("email_screen_shown"))).toBe(true);
    expect(isBeforeSignIn(step("email_entered"))).toBe(true);
    expect(isBeforeSignIn(step("signed_in"))).toBe(false);
  });
});
