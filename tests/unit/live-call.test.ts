import { describe, expect, test, vi } from "vitest";
import { createLineSender } from "@/features/call/line-sender";
import {
  CLOSING_LINE,
  endReason,
  isSpeech,
  resumeGreeting,
  saysClosingLine,
  timeLeft,
} from "@/features/call/live-call";

const audio = (...samples: number[]) =>
  Buffer.from(new Int16Array(samples).buffer).toString("base64");

describe("saysClosingLine", () => {
  test("matches the closing line, with either kind of apostrophe", () => {
    expect(saysClosingLine(CLOSING_LINE)).toBe(true);
    expect(saysClosingLine("Great, I’m finding your books now. They’ll show up on your screen.")).toBe(true);
  });

  test("does not match ordinary talk about books", () => {
    expect(saysClosingLine("Great, what books are you finding time for?")).toBe(false);
  });
});

describe("endReason", () => {
  const base = { closingSaid: false, userEnded: false, seconds: 100 };

  test("puts the closing line first", () => {
    expect(endReason({ ...base, closingSaid: true, userEnded: true })).toBe("closing_line");
  });

  test("knows when the user ended the call", () => {
    expect(endReason({ ...base, userEnded: true })).toBe("user_end");
  });

  test("knows when ten minutes are up", () => {
    expect(endReason({ ...base, seconds: 600 })).toBe("time_limit");
  });

  test("allows a few seconds for the two clocks to differ at ten minutes", () => {
    expect(endReason({ ...base, seconds: 596 })).toBe("time_limit");
  });

  test("treats any other ending as a lost connection, which can be resumed", () => {
    expect(endReason(base)).toBe("connection_lost");
  });
});

describe("isSpeech", () => {
  test("hears a voice", () => {
    expect(isSpeech(audio(0, 12000, -9000))).toBe(true);
  });

  test("ignores faint background noise and silence", () => {
    expect(isSpeech(audio(300, -1700, 900))).toBe(false);
    expect(isSpeech("")).toBe(false);
  });
});

describe("timeLeft", () => {
  test("shows nothing until the last minute", () => {
    expect(timeLeft(539)).toBeNull();
  });

  test("counts down the last minute", () => {
    expect(timeLeft(540)).toBe("60 seconds left");
    expect(timeLeft(599)).toBe("1 second left");
  });
});

describe("resumeGreeting", () => {
  test("is not used for a new call", () => {
    expect(resumeGreeting(1)).toBeNull();
  });

  test("welcomes the user back with the next question", () => {
    expect(resumeGreeting(3)).toBe(
      "Welcome back. Was there a book you were excited about but ended up putting down?",
    );
  });
});

describe("createLineSender", () => {
  test("numbers lines and sends them one at a time, in order", async () => {
    const sent: number[] = [];
    const post = vi.fn(async ({ n }: { n: number }) => {
      // The first line is the slow one.
      await new Promise((resolve) => setTimeout(resolve, n === 3 ? 20 : 0));
      sent.push(n);
    });
    const sender = createLineSender(3, post);

    sender.send("bot", "first");
    sender.send("user", "second");
    await sender.done();

    expect(sent).toEqual([3, 4]);
    expect(post).toHaveBeenLastCalledWith({ n: 4, speaker: "user", text: "second" });
  });

  test("tries a failed line once more, then carries on", async () => {
    const post = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined);
    const sender = createLineSender(1, post);

    sender.send("user", "lost");
    sender.send("user", "kept");
    await sender.done();

    expect(post).toHaveBeenCalledTimes(3);
  });

  test("skips empty lines", async () => {
    const post = vi.fn(async () => {});
    const sender = createLineSender(1, post);

    sender.send("user", "  ");
    await sender.done();

    expect(post).not.toHaveBeenCalled();
  });

  test("waits a moment before the second try, so a short drop can pass", async () => {
    vi.useFakeTimers();
    const post = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(null);
    const sender = createLineSender(1, post);

    sender.send("user", "hello");
    await vi.advanceTimersByTimeAsync(500);
    expect(post).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1500);
    expect(post).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
