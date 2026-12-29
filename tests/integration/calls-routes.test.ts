import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { ObjectId } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { PATCH } from "@/app/api/calls/[id]/route";
import { POST as END } from "@/app/api/calls/[id]/end/route";
import { POST as LINE } from "@/app/api/calls/[id]/turns/route";
import { POST as START } from "@/app/api/calls/route";
import { closeDb, getDb } from "@/lib/database";

let userId: string | undefined;
vi.mock("@/lib/session", () => ({ getSession: async () => ({ userId }) }));

const background: Promise<unknown>[] = [];
vi.mock("next/server", () => ({
  after: (task: () => unknown) => void background.push(Promise.resolve().then(task)),
}));
const settle = () => Promise.all(background.splice(0));

/** What the language model is asked to return for a line. */
const answer = (question: number, signals: object[] = [], state = "answered") =>
  Response.json({
    choices: [
      { message: { content: JSON.stringify({ question, signals, answer_state: state, language: "en" }) } },
    ],
  });
const model = vi.fn<typeof fetch>();

if (existsSync(".env")) process.loadEnvFile(".env");
const TEST_DB = `bookworm_test_${randomUUID().slice(0, 8)}`;

const request = (method: string, body: unknown = {}, type = "application/json") =>
  new Request("http://localhost/api/calls", {
    method,
    headers: { "content-type": type },
    body: JSON.stringify(body),
  });
const at = (id: string) => ({ params: Promise.resolve({ id }) });

const start = async () => (await START(request("POST"))).json();
const line = async (id: string, n: number, speaker: string, text: string) => {
  const response = await LINE(request("POST", { n, speaker, text }), at(id));
  await settle();
  return response;
};
const end = async (id: string, reason: string) => {
  const response = await END(request("POST", { reason }), at(id));
  await settle();
  return response;
};
const collection = async (name: string) => (await getDb()).collection(name);
const callDoc = async (id: string) =>
  (await collection("calls")).findOne({ _id: new ObjectId(id) });
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
const liveCalls = async (count: number, minutes: number) =>
  (await collection("calls")).insertMany(
    Array.from({ length: count }, (_, i) => ({
      user_id: `other-${i}`,
      status: "live",
      live_since: minutesAgo(minutes),
    })),
  );

const horror = {
  field: "avoid",
  facet: "genre",
  value: "horror",
  user_said: "no horror",
  strength: "hard",
};

describe.skipIf(!process.env.MONGODB_URI)("call routes", () => {
  beforeAll(() => {
    vi.stubEnv("MONGODB_DB", TEST_DB);
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    vi.stubGlobal("fetch", model);
  });
  beforeEach(async () => {
    userId = "reader-1";
    model.mockReset();
    model.mockImplementation(async () => answer(1));
    await (await collection("calls")).deleteMany({});
    await (await collection("turns")).deleteMany({});
    await (await collection("events")).deleteMany({});
    await (await collection("research_runs")).deleteMany({});
  });
  afterAll(async () => {
    await (await getDb()).dropDatabase();
    await closeDb();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  test("turns away anyone who is not signed in", async () => {
    userId = undefined;
    expect((await START(request("POST"))).status).toBe(401);
  });

  test("turns away a request that is not JSON", async () => {
    expect((await START(request("POST", {}, "text/plain"))).status).toBe(415);
  });

  test("starts a new call at question 1", async () => {
    const { data } = await start();

    expect(data).toMatchObject({ startQuestion: 1, nextN: 1 });
    expect(await callDoc(data.callId)).toMatchObject({ user_id: "reader-1", status: "live" });
  });

  test("keeps Sarvam's interaction id with the call", async () => {
    const { data } = await start();
    const response = await PATCH(
      request("PATCH", { sarvamInteractionId: "20261229/abc" }),
      at(data.callId),
    );

    expect(response.status).toBe(200);
    expect((await callDoc(data.callId))?.sarvam_interaction_ids).toEqual(["20261229/abc"]);
  });

  test("saves each line and reads signals from the user's lines only", async () => {
    const { data } = await start();
    model.mockImplementation(async () =>
      answer(4, [horror, { ...horror, value: "romance", user_said: "never said this" }]),
    );

    await line(data.callId, 1, "bot", "Anything to steer clear of?");
    await line(data.callId, 2, "user", "Please, no horror.");

    const turns = await (await collection("turns")).find({}).sort({ n: 1 }).toArray();
    expect(turns).toHaveLength(2);
    expect(turns[0]).toMatchObject({ speaker: "bot", signals: [] });
    expect(turns[1]).toMatchObject({ question: 4, answer_state: "answered", extracted: true });
    expect(turns[1].signals).toEqual([{ ...horror, question: 4, turn: 2 }]);
    expect(model).toHaveBeenCalledOnce();
    expect(String(model.mock.calls[0][1]?.body)).toContain("Anything to steer clear of?");
  });

  test("assumes the greeting's question for an answer with no line before it", async () => {
    const { data } = await start();
    await line(data.callId, 1, "user", "Something funny");

    expect(String(model.mock.calls[0][1]?.body)).toContain("What would you enjoy reading next?");
  });

  test("ignores a line number it already has", async () => {
    const { data } = await start();
    await line(data.callId, 1, "user", "first");

    expect((await line(data.callId, 1, "user", "again")).status).toBe(409);
    expect(await (await collection("turns")).countDocuments()).toBe(1);
  });

  test("rejects a line with no words", async () => {
    const { data } = await start();
    expect((await line(data.callId, 1, "user", "  ")).status).toBe(400);
  });

  test("lets nobody touch another user's call", async () => {
    const { data } = await start();
    userId = "reader-2";

    const patch = await PATCH(request("PATCH", { sarvamInteractionId: "x" }), at(data.callId));
    expect(patch.status).toBe(403);
    expect((await line(data.callId, 1, "user", "hello")).status).toBe(403);
    expect((await end(data.callId, "user_end")).status).toBe(404);
    expect((await end("not-an-id", "user_end")).status).toBe(404);
  });

  test("keeps a line the extractor failed on and reads it again when the call ends", async () => {
    const { data } = await start();
    model.mockResolvedValueOnce(new Response("down", { status: 500 }));
    await line(data.callId, 1, "user", "no horror");
    const turns = await collection("turns");
    expect(await turns.findOne({ n: 1 })).toMatchObject({ extracted: false, text: "no horror" });

    model.mockImplementation(async () => answer(4, [horror]));
    const response = await end(data.callId, "user_end");

    expect((await response.json()).data).toEqual({ runId: expect.any(String), limited: false });
    expect(await turns.findOne({ n: 1 })).toMatchObject({ extracted: true, question: 4 });
    expect(await callDoc(data.callId)).toMatchObject({ status: "ended" });
  });

  test("resumes a dropped call at the next question", async () => {
    const first = (await start()).data;
    await line(first.callId, 1, "bot", "What would you enjoy reading next?");
    await line(first.callId, 2, "user", "Something funny");
    await end(first.callId, "connection_lost");

    const { data } = await start();

    expect(data).toEqual({ callId: first.callId, startQuestion: 2, nextN: 3 });
    expect(await callDoc(first.callId)).toMatchObject({ status: "live" });
  });

  test("treats a call left open in a closed tab as dropped", async () => {
    const first = (await start()).data;
    await line(first.callId, 1, "user", "Something funny");

    const { data } = await start();

    expect(data).toMatchObject({ callId: first.callId, startQuestion: 2 });
  });

  test("starts afresh when the drop was over 30 minutes ago", async () => {
    const first = (await start()).data;
    await end(first.callId, "connection_lost");
    await (await collection("calls")).updateOne({}, { $set: { ended_at: minutesAgo(31) } });

    expect((await start()).data.callId).not.toBe(first.callId);
  });

  test("starts afresh after a call the user ended", async () => {
    const first = (await start()).data;
    await end(first.callId, "user_end");

    expect((await start()).data.callId).not.toBe(first.callId);
  });

  test("does not call again when question 4 was answered before the drop", async () => {
    const first = (await start()).data;
    model.mockImplementation(async () => answer(4));
    await line(first.callId, 1, "user", "Nothing to avoid");
    await end(first.callId, "connection_lost");

    expect((await start()).data).toEqual({
      searchReady: true,
      runId: expect.any(String),
      limited: false,
    });
    expect(await callDoc(first.callId)).toMatchObject({ status: "ended" });
  });

  test("says busy when four other calls are live", async () => {
    await liveCalls(4, 1);
    const response = await START(request("POST"));

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({
      ok: false,
      error: "Bookworm is busy, try again in a minute",
    });
  });

  test("does not count calls older than 11 minutes as live", async () => {
    await liveCalls(4, 12);
    expect((await START(request("POST"))).status).toBe(200);
  });

  test("reads answers not yet read before choosing where to resume", async () => {
    const { data } = await start();
    model.mockImplementation(async () => new Response("down", { status: 500 }));
    await line(data.callId, 1, "user", "Something funny");
    await end(data.callId, "connection_lost");
    model.mockImplementation(async () => answer(1));

    expect((await start()).data).toMatchObject({ callId: data.callId, startQuestion: 2 });
  });

  test("takes no more lines once a call is over", async () => {
    const { data } = await start();
    await end(data.callId, "user_end");

    expect((await line(data.callId, 1, "user", "one more thing")).status).toBe(409);
    expect(model).not.toHaveBeenCalled();
  });

  test("does not read lines again when a call is ended a second time", async () => {
    const { data } = await start();
    model.mockImplementation(async () => new Response("down", { status: 500 }));
    await line(data.callId, 1, "user", "Something funny");
    await end(data.callId, "user_end");
    model.mockClear();

    await end(data.callId, "user_end");

    expect(model).not.toHaveBeenCalled();
  });

  const saved = async (callId: string) =>
    (await collection("turns")).find({ call_id: callId }).sort({ n: 1 }).toArray();

  test("replaces an answer with the longer copy sent when the user carried on", async () => {
    const { data } = await start();
    await line(data.callId, 1, "bot", "What's a book you've enjoyed lately?");
    await line(data.callId, 2, "user", "I stopped reading Sapiens. It dragged.");
    await line(data.callId, 3, "bot", "Where did it lose");
    await line(data.callId, 4, "user", "I stopped reading Sapiens; it dragged. No horror, please.");

    expect((await saved(data.callId)).map((turn) => turn.n)).toEqual([1, 4]);
  });

  test("keeps two answers that only begin alike", async () => {
    const { data } = await start();
    await line(data.callId, 1, "user", "I really liked Dune a lot");
    await line(data.callId, 2, "user", "I really liked Emma too");

    expect(await saved(data.callId)).toHaveLength(2);
  });

  test("gives up on a line after three failed tries", async () => {
    const { data } = await start();
    model.mockImplementation(async () => new Response("down", { status: 500 }));
    await line(data.callId, 1, "user", "Something funny");
    await end(data.callId, "connection_lost");
    await start();
    model.mockClear();

    await end(data.callId, "connection_lost");
    await start();

    expect(model).not.toHaveBeenCalled();
  });

  const events = async () =>
    (await collection("events")).find({}, { projection: { _id: 0, at: 0 } }).sort({ at: 1 }).toArray();
  const names = async () => (await events()).map((event) => event.name);
  const connect = (id: string, sarvamInteractionId: string) =>
    PATCH(request("PATCH", { sarvamInteractionId }), at(id));
  const closing = "Great, I'm finding your books now. They'll show up on your screen.";

  test("records a call as started when it connects, once even if it is resumed", async () => {
    const { data } = await start();
    expect(await names()).toEqual([]);

    await connect(data.callId, "first");
    await end(data.callId, "connection_lost");
    await start();
    await connect(data.callId, "second");

    expect(await events()).toEqual([
      { user_id: "reader-1", name: "call_started", data: { call_id: data.callId } },
    ]);
  });

  test("keeps why a call ended, and clears it when the call is picked up again", async () => {
    const { data } = await start();
    await end(data.callId, "connection_lost");
    expect((await callDoc(data.callId))?.end_reason).toBe("connection_lost");

    await start();
    expect((await callDoc(data.callId))?.end_reason).toBeNull();

    await end(data.callId, "time_limit");
    expect((await callDoc(data.callId))?.end_reason).toBe("time_limit");
  });

  test("marks an abandoned open call as a lost connection", async () => {
    const { data } = await start();
    await (await collection("calls")).updateOne(
      { _id: new ObjectId(data.callId) },
      { $set: { live_since: minutesAgo(40) } },
    );
    await start();
    expect((await callDoc(data.callId))?.end_reason).toBe("connection_lost");
  });

  test("records a completed call once when the closing line is said", async () => {
    const { data } = await start();
    await line(data.callId, 1, "bot", closing);
    await end(data.callId, "closing_line");

    expect(await names()).toEqual(["call_completed"]);
  });

  test("records a completed call even if the phone closes before the end is sent", async () => {
    const { data } = await start();
    await line(data.callId, 1, "bot", closing);

    expect(await names()).toEqual(["call_completed"]);
  });

  test("does not count a call the user ended early as completed", async () => {
    const { data } = await start();
    await line(data.callId, 1, "user", closing);
    await end(data.callId, "user_end");

    expect(await names()).toEqual([]);
  });

  test("indexes calls by user and events by name and time", async () => {
    const { data } = await start();
    await connect(data.callId, "first");
    const keys = async (name: string) =>
      (await (await collection(name)).indexes()).map((index) => Object.keys(index.key).join("+"));

    expect(await keys("calls")).toContain("user_id");
    expect(await keys("events")).toContain("name+at");
  });

  test("keeps a call completed when the phone closes after the closing line", async () => {
    const { data } = await start();
    await line(data.callId, 1, "bot", closing);
    await start();

    expect(await callDoc(data.callId)).toMatchObject({ status: "ended", end_reason: "closing_line" });
  });
});
