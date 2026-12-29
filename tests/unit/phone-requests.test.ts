import { afterEach, describe, expect, test, vi } from "vitest";
import { createCall, endCall, postLine, saveInteraction } from "@/app/(signed-in)/call/call-api";
import { fetchCards, fetchLibrary, saveMark } from "@/app/(signed-in)/call/deck-api";

/** Each request takes the next answer in the list; an Error stands for a broken connection. */
function answers(...replies: (Response | Error)[]) {
  const fetchMock = vi.fn<typeof fetch>(async () => {
    const next = replies.shift();
    if (!next || next instanceof Error) throw next ?? new Error("offline");
    return next;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const json = (body: unknown, status = 200) => Response.json(body, { status });
const good = (data: unknown) => json({ ok: true, data });
const bad = (status = 500) => json({ ok: false, error: "x" }, status);
const line = { n: 1, speaker: "user" as const, text: "Something light" };

afterEach(() => vi.unstubAllGlobals());

describe("starting a call", () => {
  test("is ready with the question to start from", async () => {
    answers(good({ callId: "c1", startQuestion: 1, nextN: 1 }));

    expect(await createCall()).toEqual({ kind: "ready", callId: "c1", startQuestion: 1, nextN: 1 });
  });

  test("goes straight to the search when every question is answered", async () => {
    answers(good({ searchReady: true, runId: "r1", limited: false }));

    expect(await createCall()).toEqual({ kind: "answered", runId: "r1", limited: false });
  });

  test("says when Bookworm is busy, and when the start failed", async () => {
    answers(bad(429), bad(), new Error("offline"));

    expect((await createCall()).kind).toBe("busy");
    expect((await createCall()).kind).toBe("failed");
    expect((await createCall()).kind).toBe("failed");
  });
});

describe("saving during a call", () => {
  test("a line that the server could not save is reported, to be sent again", async () => {
    answers(bad(), good({}));

    await expect(postLine("c1")(line)).rejects.toThrow("Line not saved");
    await expect(postLine("c1")(line)).resolves.toBeUndefined();
  });

  test("the call's reference is tried twice, then let go", async () => {
    const requests = answers(bad(), bad());

    await saveInteraction("c1", "sarvam-1");

    expect(requests).toHaveBeenCalledTimes(2);
  });

  test("ending is tried twice before the search is given up", async () => {
    answers(new Error("offline"), good({ runId: "r1", limited: false }));
    expect(await endCall("c1", "user_end")).toEqual({ runId: "r1", limited: false });

    answers(new Error("offline"), new Error("offline"));
    expect(await endCall("c1", "user_end")).toBeNull();

    answers(bad());
    expect(await endCall("c1", "user_end")).toBeNull();
  });
});

describe("cards", () => {
  const books = { genres: ["romance"], cards: [] };

  test("loads a search's books, or nothing when it cannot", async () => {
    const requests = answers(good(books), bad(), new Error("offline"));

    expect(await fetchCards("r 1")).toEqual(books);
    expect(await fetchCards("r1")).toBeNull();
    expect(await fetchCards("r1")).toBeNull();
    expect(requests.mock.calls[0][0]).toBe("/api/recommendations?runId=r%201");
  });

  test("says whether a mark on a book was saved", async () => {
    const requests = answers(good({}), bad(), new Error("offline"));

    expect(await saveMark("W1", { saved: true })).toBe(true);
    expect(await saveMark("W1", { saved: true })).toBe(false);
    expect(await saveMark("W1", { saved: true })).toBe(false);
    expect(JSON.parse(String(requests.mock.calls[0][1]?.body))).toEqual({
      workId: "W1",
      saved: true,
    });
  });
});

/** Saves stay on their way until told to land; reading the list answers at once. */
function slowSaves() {
  const sent: string[] = [];
  let land = (_: Response) => {};
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>((_, init) => {
      sent.push(init?.method ?? "GET");
      if (init?.method !== "POST") return Promise.resolve(good({ books: [] }));
      return new Promise<Response>((resolve) => (land = resolve));
    }),
  );
  return { sent, land: (reply: Response) => land(reply) };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("opening My books", () => {
  test("waits for a save that is still on its way", async () => {
    const network = slowSaves();

    const save = saveMark("W1", { saved: true });
    const list = fetchLibrary();
    await settle();
    expect(network.sent).toEqual(["POST"]);

    network.land(good({}));
    expect(await list).toEqual([]);
    expect(network.sent).toEqual(["POST", "GET"]);
    expect(await save).toBe(true);
  });

  test("still loads when that save fails", async () => {
    const network = slowSaves();

    const save = saveMark("W1", { saved: true });
    const list = fetchLibrary();
    network.land(bad());

    expect(await list).toEqual([]);
    expect(await save).toBe(false);
  });
});
