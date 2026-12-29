import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { runSearch, runToShow } from "@/app/(signed-in)/call/search-loop";
import { missingLines } from "@/features/research/transcript";

const genre = (status: string) => ({ name: "fantasy", status, books: 0 });
const reply = (status: string, done: boolean) =>
  Response.json({ ok: true, data: { genres: [genre(status)], done } });
const unplanned = () => Response.json({ ok: true, data: { genres: [], done: false } });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** `replies` answer the requests for steps; `known` answers the first look at the search. */
async function search(
  replies: (Response | Error)[],
  retry = false,
  stopped = () => false,
  known = unplanned(),
) {
  const fetchMock = vi.fn<typeof fetch>(async (_, init) => {
    if (init?.method !== "POST") return known.clone();
    const next = replies.shift();
    if (!next || next instanceof Error) throw next ?? new Error("no more replies");
    return next;
  });
  vi.stubGlobal("fetch", fetchMock);
  const seen: string[] = [];
  const outcome = runSearch("run1", retry, (status) => seen.push(status.genres[0].status), stopped);
  await vi.runAllTimersAsync();
  const bodies = fetchMock.mock.calls
    .filter((call) => call[1]?.method === "POST")
    .map((call) => JSON.parse(String(call[1]?.body)));
  return { outcome: await outcome, seen, bodies };
}

/** A server whose steps end only when the test says so. */
function heldServer(known = unplanned()) {
  const waiting: ((response: Response) => void)[] = [];
  const fetchMock = vi.fn<typeof fetch>((_, init) =>
    init?.method === "POST"
      ? new Promise<Response>((resolve) => waiting.push(resolve))
      : Promise.resolve(known.clone()),
  );
  vi.stubGlobal("fetch", fetchMock);
  const posts = () => fetchMock.mock.calls.filter((call) => call[1]?.method === "POST").length;
  const answer = async (which: number, response: Response) => {
    waiting.splice(which, 1)[0](response);
    await vi.advanceTimersByTimeAsync(0);
  };
  return { waiting, posts, answer };
}

const genres = (...statuses: string[]) =>
  Response.json({
    ok: true,
    data: {
      genres: statuses.map((status, i) => ({
        name: `g${i}`,
        status,
        books: 0,
        canRetry: status === "failed",
      })),
      done: statuses.every((status) => status !== "waiting" && status !== "running"),
    },
  });

const follow = (server: ReturnType<typeof heldServer>) => {
  const outcome = runSearch("run1", false, () => {}, () => false);
  return { outcome, server };
};

describe("runSearch, two genres at once", () => {
  test("plans with one request, then keeps two going", async () => {
    const { outcome, server } = follow(heldServer());
    await vi.advanceTimersByTimeAsync(0);
    expect(server.posts()).toBe(1);

    await server.answer(0, genres("waiting", "waiting", "waiting"));
    expect(server.posts()).toBe(3);

    await server.answer(0, genres("ready", "running", "waiting"));
    expect(server.posts()).toBe(4);
    await server.answer(0, genres("ready", "ready", "running"));
    expect(server.posts()).toBe(4);
    await server.answer(0, genres("ready", "ready", "ready"));

    expect(await outcome).toBe("done");
  });

  test("starts two at once for a search that is already planned", async () => {
    const known = genres("ready", "waiting", "waiting");
    const { server } = follow(heldServer(known));
    await vi.advanceTimersByTimeAsync(0);

    expect(server.posts()).toBe(2);
  });

  test("carries on with one request when the other breaks", async () => {
    const { outcome, server } = follow(heldServer(genres("waiting", "waiting", "waiting")));
    await vi.advanceTimersByTimeAsync(0);

    await server.answer(0, Response.json({ ok: false, error: "x" }, { status: 500 }));
    await server.answer(0, genres("running", "ready", "waiting"));
    await server.answer(0, genres("ready", "ready", "ready"));

    expect(await outcome).toBe("done");
  });

  test("looks at the search when refused, so that finished books are not hidden", async () => {
    let finished = "waiting";
    const fetchMock = vi.fn<typeof fetch>(async (_, init) => {
      if (init?.method !== "POST") return genres(finished, "running", "running");
      if (finished === "ready") return new Promise<Response>(() => {});
      finished = "ready";
      return Response.json({ ok: false, error: "Still searching" }, { status: 409 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const seen: string[] = [];

    void runSearch("run1", false, (status) => seen.push(status.genres[0].status), () => false);
    await vi.advanceTimersByTimeAsync(6_000);

    expect(seen.at(-1)).toBe("ready");
  });

  test("ignores an answer that is older than the one it has", async () => {
    const server = heldServer(genres("waiting", "waiting", "waiting"));
    const seen: string[] = [];
    void runSearch("run1", false, (status) => seen.push(status.genres[1].status), () => false);
    await vi.advanceTimersByTimeAsync(0);

    await server.answer(1, genres("ready", "ready", "waiting"));
    await server.answer(0, genres("ready", "running", "waiting"));

    expect(seen.at(-1)).toBe("ready");
  });

  test("retries what failed when a refusal is what shows the search has ended", async () => {
    const busy = () => Response.json({ ok: false, error: "Still searching" }, { status: 409 });
    let looks = 0;
    const waiting: ((response: Response) => void)[] = [];
    const fetchMock = vi.fn<typeof fetch>((_, init) => {
      if (init?.method === "POST") return new Promise<Response>((resolve) => waiting.push(resolve));
      looks += 1;
      return Promise.resolve(
        looks === 1 ? genres("waiting", "waiting", "waiting") : genres("ready", "ready", "failed"),
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const posts = () => fetchMock.mock.calls.filter((call) => call[1]?.method === "POST").length;

    void runSearch("run1", false, () => {}, () => false);
    await vi.advanceTimersByTimeAsync(0);
    waiting[0](busy());
    await vi.advanceTimersByTimeAsync(0);

    expect(posts()).toBeGreaterThan(2);
  });

  test("asks both requests to retry what failed", async () => {
    const known = genres("failed", "failed", "ready");
    const server = heldServer(known);
    const outcome = runSearch("run1", true, () => {}, () => false);
    await vi.advanceTimersByTimeAsync(0);
    const calls = vi.mocked(fetch).mock.calls.filter((call) => call[1]?.method === "POST");

    expect(calls.map((call) => JSON.parse(String(call[1]?.body)))).toEqual([
      { retry: true },
      { retry: true },
    ]);
    await server.answer(0, genres("ready", "running", "ready"));
    await server.answer(0, genres("ready", "ready", "ready"));
    expect(await outcome).toBe("done");
  });
});

describe("runSearch", () => {
  test("asks for one step after another until nothing is left", async () => {
    const result = await search([reply("running", false), reply("ready", true)]);

    expect(result).toMatchObject({ outcome: "done", seen: ["running", "ready"] });
  });

  test("waits while another step is still running", async () => {
    const busy = Response.json({ ok: false, error: "Still searching" }, { status: 409 });

    const result = await search([busy, reply("ready", true)]);

    expect(result.outcome).toBe("done");
  });

  test("asks for failed genres again only on the first step", async () => {
    const running = reply("running", false);
    const result = await search([running, reply("ready", true)], true);

    expect(result.bodies).toEqual([{ retry: true }, { retry: false }]);
  });

  test("reports a step that could not be run", async () => {
    const broken = Response.json({ ok: false, error: "x" }, { status: 500 });

    expect((await search([broken])).outcome).toBe("failed");
    expect((await search([new Error("offline")])).outcome).toBe("failed");
  });

  test("tries a failed genre once more by itself, and only once", async () => {
    const failed = () =>
      Response.json({
        ok: true,
        data: { genres: [{ ...genre("failed"), canRetry: true }], done: true },
      });

    const result = await search([failed(), failed()]);

    expect(result.outcome).toBe("done");
    expect(result.bodies).toEqual([{ retry: false }, { retry: true }]);
  });

  test("stops asking once the screen is left", async () => {
    const result = await search([reply("waiting", false)], false, () => true);

    expect(result.bodies).toHaveLength(0);
  });
});

/** A page that can be put away and brought back, as a phone does when it locks. */
function fakePage() {
  const listeners = new Set<() => void>();
  const page = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: (_: string, listener: unknown) => void listeners.add(listener as () => void),
    removeEventListener: (_: string, listener: unknown) =>
      void listeners.delete(listener as () => void),
    turn(state: DocumentVisibilityState) {
      page.visibilityState = state;
      listeners.forEach((listener) => listener());
    },
  };
  return page;
}

/** The first request breaks after `meanwhile` has happened; the next one finishes the search. */
function breakOnce(meanwhile: () => void) {
  const steps = vi.fn(async () => {
    if (steps.mock.calls.length > 1) return reply("ready", true);
    meanwhile();
    throw new Error("connection lost");
  });
  vi.stubGlobal("fetch", async (_: unknown, init?: RequestInit) =>
    init?.method === "POST" ? steps() : unplanned(),
  );
  return steps;
}

const run = (page: ReturnType<typeof fakePage>) =>
  runSearch("run1", false, () => {}, () => false, page);

describe("runSearch and a locked phone", () => {
  test("waits until the phone is back, then carries on by itself", async () => {
    const page = fakePage();
    const requests = breakOnce(() => page.turn("hidden"));

    const outcome = run(page);
    await vi.runAllTimersAsync();
    expect(requests).toHaveBeenCalledTimes(1);

    page.turn("visible");
    expect(await outcome).toBe("done");
    expect(requests).toHaveBeenCalledTimes(2);
  });

  test("carries on when the break shows only after the phone is unlocked", async () => {
    const page = fakePage();
    breakOnce(() => {
      page.turn("hidden");
      page.turn("visible");
    });

    expect(await run(page)).toBe("done");
  });

  test("reports a request that broke with the screen in view", async () => {
    const page = fakePage();
    breakOnce(() => {});

    expect(await run(page)).toBe("failed");
  });
});

describe("runToShow", () => {
  const none = { found: undefined, unfinished: null, dismissed: null };

  test("picks up an unfinished search only while no call has been made", () => {
    expect(runToShow({ ...none, idle: true, unfinished: "old" })).toBe("old");
    expect(runToShow({ ...none, idle: false, unfinished: "old" })).toBeNull();
  });

  test("shows the search the last call started", () => {
    expect(runToShow({ ...none, idle: false, unfinished: "old", found: "new" })).toBe("new");
  });

  test("never brings back a search the user has left", () => {
    expect(runToShow({ ...none, idle: true, unfinished: "old", dismissed: "old" })).toBeNull();
  });
});

describe("missingLines", () => {
  const turn = (n: number, text: string) => ({
    call_id: "c",
    n,
    speaker: "user" as const,
    text,
    signals: [],
    extracted: true,
  });

  test("matches whole words, so a short answer is not lost inside another word", () => {
    const found = missingLines([{ role: "user", content: "No" }], [turn(1, "I know it")]);
    expect(found.map((line) => line.text)).toEqual(["No"]);
  });

  test("never reuses a line number", () => {
    const found = missingLines([{ role: "user", content: "Second" }], [turn(0.001, "First")]);
    expect(found).toEqual([{ n: 0.002, text: "Second" }]);
  });
});
