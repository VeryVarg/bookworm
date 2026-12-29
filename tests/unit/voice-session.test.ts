import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openMicrophone } from "@/app/(signed-in)/call/microphone";
import { startVoiceCall } from "@/app/(signed-in)/call/voice-session";

/** A stand-in for the voice library that behaves as its source code does. */
const sdk = vi.hoisted(() => {
  class RateLimitError extends Error {}
  const state = {
    micOn: false,
    openMic: async () => {},
    startError: null as Error | null,
    /** Mics the library opened for itself, and the one it ended up using. */
    opened: 0,
    used: null as any,
  };
  let options: Record<string, never> | any;
  let closeLine = () => {};

  class BrowserAudioInterface {
    private stream: any;
    async getMicStreamWithFallback() {
      state.opened += 1;
      const track = { readyState: "live", stop: () => void (track.readyState = "ended") };
      return { getTracks: () => [track], getAudioTracks: () => [track] };
    }
    async start() {
      await state.openMic();
      this.stream = await this.getMicStreamWithFallback();
      state.used = this.stream;
      state.micOn = true;
    }
    async stop() {
      this.stream?.getTracks().forEach((track: any) => track.stop());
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

/** The mic the screen opened when the user tapped. */
function openMic() {
  const track = { readyState: "live", stop: () => void (track.readyState = "ended") };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  return { track, stream: stream as unknown as MediaStream };
}
const start = (heard = listener(), mic = openMic()) => startVoiceCall(ids, mic.stream, heard);

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(sdk.state, { micOn: false, openMic: async () => {}, startError: null });
  Object.assign(sdk.state, { opened: 0, used: null });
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
    start(heard);
    await settle();
    expect(heard.connected).not.toHaveBeenCalled();

    sdk.report("listening");
    await settle();
    expect(heard.connected).toHaveBeenCalledOnce();
  });

  test("gives up on a line that has not connected after ten seconds", async () => {
    const call = start();
    await vi.advanceTimersByTimeAsync(11_000);
    await expect(call.outcome).resolves.toBe("failed");
  });

  test("leaves the mic off when it opens after the user has ended the call", async () => {
    let open = () => {};
    sdk.state.openMic = () => new Promise<void>((resolve) => (open = resolve));
    const call = start();
    await settle();

    call.end();
    await settle();
    open();
    await settle();

    expect(sdk.state.micOn).toBe(false);
  });

  test("says busy when the voice service has no free line", async () => {
    sdk.state.startError = new sdk.RateLimitError("full");
    const call = start();
    await settle();
    await expect(call.outcome).resolves.toBe("busy");
  });

  test("passes on the search that the ended call started", async () => {
    const search = { runId: "r1", limited: false };
    vi.mocked(fetch).mockImplementation(async (url) =>
      Response.json(String(url).endsWith("/end") ? { ok: true, data: search } : newCall),
    );
    const heard = listener();
    const call = start(heard);
    await settle();
    sdk.report("listening");
    await settle();

    call.end();
    await settle();

    await expect(call.outcome).resolves.toBeDefined();
    expect(heard.found).toHaveBeenCalledWith(search);
  });

  test("uses the mic that is already open, so it is not opened twice", async () => {
    const mic = openMic();
    start(listener(), mic);
    await settle();

    expect(sdk.state.used).toBe(mic.stream);
    expect(sdk.state.opened).toBe(0);
  });

  test("opens a new mic if the one it was given has stopped working", async () => {
    const mic = openMic();
    mic.track.stop();
    start(listener(), mic);
    await settle();

    expect(sdk.state.opened).toBe(1);
  });

  test.each([
    ["the answers are already in", { searchReady: true, runId: "r1", limited: false }],
    ["the call cannot be made", null],
  ])("switches the mic off when %s", async (_, data) => {
    vi.mocked(fetch).mockImplementation(async () => Response.json({ ok: data !== null, data }));
    const mic = openMic();
    const call = start(listener(), mic);
    await settle();

    await call.outcome;
    expect(mic.track.readyState).toBe("ended");
  });

  test("switches the mic off at once when the user ends before the line is up", async () => {
    vi.mocked(fetch).mockImplementation(() => new Promise<Response>(() => {}));
    const mic = openMic();
    const call = start(listener(), mic);

    call.end();
    expect(mic.track.readyState).toBe("ended");
  });
});

describe("openMicrophone", () => {
  const stream = {} as MediaStream;
  const failure = (name: string) => Object.assign(new Error("no mic"), { name });
  const browser = (...answers: (MediaStream | Error)[]) => {
    const ask = vi.fn(async (_: MediaStreamConstraints) => {
      const answer = answers.shift()!;
      if (answer instanceof Error) throw answer;
      return answer;
    });
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: ask } });
    return ask;
  };

  test("asks once, with echo and noise handling", async () => {
    const ask = browser(stream);

    expect(await openMicrophone()).toBe(stream);
    expect(ask).toHaveBeenCalledOnce();
    expect(ask.mock.calls[0][0].audio).toMatchObject({ echoCancellation: true, noiseSuppression: true });
  });

  test("settles for a plain mic when the phone refuses those settings", async () => {
    const ask = browser(failure("OverconstrainedError"), stream);

    expect(await openMicrophone()).toBe(stream);
    expect(ask.mock.calls[1][0]).toEqual({ audio: true });
  });

  test("answers null, without asking again, when the user says no", async () => {
    const ask = browser(failure("NotAllowedError"));

    expect(await openMicrophone()).toBeNull();
    expect(ask).toHaveBeenCalledOnce();
  });

  test("passes on a mic that cannot be opened at all", async () => {
    browser(failure("NotReadableError"), failure("NotReadableError"));

    await expect(openMicrophone()).rejects.toThrow("no mic");
  });
});
