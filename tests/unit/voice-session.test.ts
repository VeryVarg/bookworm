import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { startVoiceCall } from "@/app/(signed-in)/call/voice-session";

/** A stand-in for the voice library that behaves as its source code does. */
const sdk = vi.hoisted(() => {
  class RateLimitError extends Error {}
  const state = { micOn: false, openMic: async () => {}, startError: null as Error | null };
  let options: Record<string, never> | any;
  let closeLine = () => {};

  class BrowserAudioInterface {
    async start() {
      await state.openMic();
      state.micOn = true;
    }
    async stop() {
      state.micOn = false;
    }
  }
  class ConversationAgent {
    constructor(given: unknown) {
      options = given;
    }
    async start() {
      if (state.startError) throw state.startError;
      // The library opens the mic once the line is up, without waiting for it here.
      void options.audioInterface.start();
    }
    async waitForConnect() {
      return true; // True as soon as the line is not closed, even while still connecting.
    }
    waitForDisconnect() {
      return new Promise<void>((resolve) => (closeLine = resolve));
    }
    async stop() {
      await options.audioInterface.stop();
      closeLine();
    }
    getInteractionId() {}
    mute() {}
    unmute() {}
  }
  const report = (value: string) => options.stateCallback(value);
  return { RateLimitError, state, report, BrowserAudioInterface, ConversationAgent };
});

vi.mock("@sarvam/voice-agents-sdk/browser", () => ({
  BrowserAudioInterface: sdk.BrowserAudioInterface,
  ConversationAgent: sdk.ConversationAgent,
  RateLimitError: sdk.RateLimitError,
  InteractionType: { CALL: "call" },
}));

const ids = { orgId: "o", workspaceId: "w", appId: "a", userId: "u" };
const listener = () => ({ connected: vi.fn(), speech: vi.fn(), found: vi.fn() });
const newCall = { ok: true, data: { callId: "c1", startQuestion: 1, nextN: 1 } };
const settle = () => vi.advanceTimersByTimeAsync(10);

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(sdk.state, { micOn: false, openMic: async () => {}, startError: null });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(newCall)));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("startVoiceCall", () => {
  test("counts as connected only when the library reports it", async () => {
    const heard = listener();
    startVoiceCall(ids, heard);
    await settle();
    expect(heard.connected).not.toHaveBeenCalled();

    sdk.report("listening");
    await settle();
    expect(heard.connected).toHaveBeenCalledOnce();
  });

  test("gives up on a line that has not connected after ten seconds", async () => {
    const call = startVoiceCall(ids, listener());
    await vi.advanceTimersByTimeAsync(11_000);
    await expect(call.outcome).resolves.toBe("failed");
  });

  test("leaves the mic off when it opens after the user has ended the call", async () => {
    let open = () => {};
    sdk.state.openMic = () => new Promise<void>((resolve) => (open = resolve));
    const call = startVoiceCall(ids, listener());
    await settle();

    call.end();
    await settle();
    open();
    await settle();

    expect(sdk.state.micOn).toBe(false);
  });

  test("says busy when the voice service has no free line", async () => {
    sdk.state.startError = new sdk.RateLimitError("full");
    const call = startVoiceCall(ids, listener());
    await settle();
    await expect(call.outcome).resolves.toBe("busy");
  });

  test("passes on the search that the ended call started", async () => {
    const search = { runId: "r1", limited: false };
    vi.mocked(fetch).mockImplementation(async (url) =>
      Response.json(String(url).endsWith("/end") ? { ok: true, data: search } : newCall),
    );
    const heard = listener();
    const call = startVoiceCall(ids, heard);
    await settle();
    sdk.report("listening");
    await settle();

    call.end();
    await settle();

    await expect(call.outcome).resolves.toBeDefined();
    expect(heard.found).toHaveBeenCalledWith(search);
  });
});
