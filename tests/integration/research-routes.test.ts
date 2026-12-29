import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { ObjectId } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as END } from "@/app/api/calls/[id]/end/route";
import { POST as LINE } from "@/app/api/calls/[id]/turns/route";
import { POST as START } from "@/app/api/calls/route";
import { POST as NEXT } from "@/app/api/research/[runId]/next/route";
import { GET as STATUS } from "@/app/api/research/[runId]/route";
import { GET as LATEST } from "@/app/api/research/latest/route";
import { createRun } from "@/features/research/runs";
import { closeDb, getDb } from "@/lib/database";

let userId: string | undefined;
vi.mock("@/lib/session", () => ({ getSession: async () => ({ userId }) }));

const background: Promise<unknown>[] = [];
vi.mock("next/server", () => ({
  after: (task: () => unknown) => void background.push(Promise.resolve().then(task)),
}));
const settle = () => Promise.all(background.splice(0));

if (existsSync(".env")) process.loadEnvFile(".env");
const TEST_DB = `bookworm_test_${randomUUID().slice(0, 8)}`;
const THREAD = "https://www.reddit.com/r/books/comments/abc";

/** What the outside services answer; each test may change it. */
type World = {
  signals: { user_said: string }[];
  contentTags: string[];
  searchDown: boolean;
  extractorDown: boolean;
  noPages: boolean;
  transcript: { role: string; content: string }[];
  calls: string[];
  /** A genre's reviews wait for its gate. */
  gates: Record<string, Promise<void>>;
};
let world: World;

const chat = (value: object) =>
  Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] });

function sarvam(body: { messages: { content: string }[] }) {
  const [system, user] = body.messages.map((message) => message.content);
  if (system.startsWith("You lead a team")) {
    return chat({ genres: ["fantasy", "romance", "history"], agents: [] });
  }
  if (system.startsWith("Input: the reader's signals")) {
    const { books } = JSON.parse(user) as { books: { ol_work_id: string }[] };
    const picks = books.map((book, i) => ({
      ol_work_id: book.ol_work_id,
      rank: i + 1,
      why_line: "You asked for funny books",
    }));
    return chat({ picks });
  }
  if (world.extractorDown) return new Response("down", { status: 500 });
  const { reply } = JSON.parse(user) as { reply?: string };
  const signals = world.signals.filter((signal) => (reply ?? user).includes(signal.user_said));
  return chat({ question: 1, signals, answer_state: "answered", language: "en" });
}

const review = () => ({
  pros: ["Warm"],
  cons: ["Slow"],
  content_tags: world.contentTags,
  mood_tags: [],
  style_tags: [],
  genre: "fantasy",
});
const candidates = () => ({
  candidates: ["fantasy", "romance", "history"].map((genre) => ({
    title: `The ${genre} book`,
    author: "Ann Writer",
    genre,
    why_match: "liked",
    source_url: THREAD,
  })),
});

async function openai(body: { input: string; text: { format: { name: string } } }) {
  if (world.searchDown) return new Response("down", { status: 500 });
  const kind = body.text.format.name;
  world.calls.push(kind);
  if (kind === "review") await world.gates[/"The (\w+) book"/.exec(body.input)?.[1] ?? ""];
  const value = kind === "review" ? review() : candidates();
  return Response.json({
    output: [
      { type: "web_search_call", action: { sources: world.noPages ? [] : [{ url: THREAD }] } },
      { type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] },
    ],
  });
}

function openLibrary(url: URL) {
  const genre = /the (\w+) book/.exec(url.searchParams.get("q") ?? "")?.[1];
  const doc = {
    key: `/works/OL-${genre}`,
    title: `The ${genre} book`,
    author_name: ["Ann Writer"],
    language: ["eng"],
  };
  return Response.json({ docs: [doc] });
}

async function outside(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(String(input));
  if (url.hostname === "api.sarvam.ai") return sarvam(JSON.parse(String(init?.body)));
  if (url.hostname === "api.openai.com") return openai(JSON.parse(String(init?.body)));
  if (url.hostname === "openlibrary.org") return openLibrary(url);
  if (url.hostname === "apps.sarvam.ai") return Response.json({ messages: world.transcript });
  throw new Error(`Unexpected request to ${url.hostname}`);
}

const request = (body: unknown = {}) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const at = (id: string) => ({ params: Promise.resolve({ id }) });
const run = (runId: string) => ({ params: Promise.resolve({ runId }) });
const collection = async (name: string) => (await getDb()).collection(name);

const funny = {
  field: "want_now",
  facet: "mood",
  value: "funny",
  user_said: "something funny",
  strength: "soft",
};
const noViolence = {
  field: "avoid",
  facet: "content",
  value: "violence_gore",
  user_said: "no violence",
  strength: "hard",
};

/** A call with one spoken answer, then ended. */
async function finishedCall(text = "something funny, no violence", reason = "closing_line") {
  const { data } = await (await START(request())).json();
  await LINE(request({ n: 1, speaker: "user", text }), at(data.callId));
  await settle();
  const connect = (await collection("calls")).updateOne(
    { _id: new ObjectId(data.callId as string) },
    { $addToSet: { sarvam_interaction_ids: "interaction-1" } },
  );
  await connect;
  const ended = await (await END(request({ reason }), at(data.callId))).json();
  await settle();
  return { callId: data.callId as string, ...ended.data } as {
    callId: string;
    runId: string;
    limited: boolean;
  };
}
const next = async (runId: string, body: object = {}) =>
  (await NEXT(request(body), run(runId))).json();
/** Holds back the reviews of these genres until the returned function is called. */
function hold(...genres: string[]) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = () => resolve()));
  for (const genre of genres) world.gates[genre] = gate;
  return () => release();
}
const stored = async (runId: string) => {
  const found = await (await collection("research_runs")).findOne({ _id: new ObjectId(runId) });
  return (found?.genres as { status: string }[]).map((genre) => genre.status);
};
const claimed = (runId: string, statuses: string[]) =>
  vi.waitFor(async () => expect(await stored(runId)).toEqual(statuses), { timeout: 10_000 });
/** Leaves the first genre as a step that never finished would. */
const cutOff = async (runId: string, tries: number, claimedAt?: Date) =>
  (await collection("research_runs")).updateOne(
    { _id: new ObjectId(runId) },
    {
      $set: {
        "genres.0.status": "running",
        "genres.0.tries": tries,
        ...(claimedAt && { "genres.0.claimed_at": claimedAt }),
      },
    },
  );
const LONG_AGO = () => new Date(Date.now() - 301_000);
type Status = { done: boolean; genres: { name: string; status: string; books: number }[] };
async function searchToTheEnd(runId: string): Promise<Status> {
  let status = await next(runId);
  for (let i = 0; i < 4 && !status.data.done; i += 1) status = await next(runId);
  return status.data;
}

describe.skipIf(!process.env.MONGODB_URI)("research routes", () => {
  beforeAll(() => {
    vi.stubEnv("MONGODB_DB", TEST_DB);
    for (const name of ["SARVAM_API_KEY", "SARVAM_VOICE_API_KEY", "OPENAI_API_KEY"]) {
      vi.stubEnv(name, "test-key");
    }
    vi.stubEnv("SARVAM_ORG_ID", "org");
    vi.stubEnv("SARVAM_WORKSPACE_ID", "ws");
    vi.stubEnv("SARVAM_APP_ID", "app");
    vi.stubGlobal("fetch", vi.fn(outside));
  });

  beforeEach(async () => {
    userId = "reader-1";
    world = { signals: [funny], contentTags: [], searchDown: false, extractorDown: false, noPages: false, transcript: [], calls: [], gates: {} };
    for (const name of ["calls", "turns", "events", "research_runs", "books", "recommendations", "library"]) {
      await (await collection(name)).deleteMany({});
    }
  });

  afterAll(async () => {
    await (await getDb()).dropDatabase();
    await closeDb();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  test("searches three genres one step at a time and saves why each book fits", async () => {
    const { runId } = await finishedCall();

    const planned: Status = (await next(runId)).data;
    expect(planned.genres.map((genre) => genre.status)).toEqual(["waiting", "waiting", "waiting"]);
    const result = await searchToTheEnd(runId);

    expect(result.genres).toMatchObject([
      { name: "fantasy", status: "ready", books: 1 },
      { name: "romance", status: "ready", books: 1 },
      { name: "history", status: "ready", books: 1 },
    ]);
    const pick = await (await collection("recommendations")).findOne({ genre: "fantasy" });
    expect(pick).toMatchObject({ run_id: runId, rank: 1, why_line: "You asked for funny books" });
    const book = await (await collection("books")).findOne({ ol_work_id: "OL-fantasy" });
    expect(book).toMatchObject({ pros: ["Warm"], cons: ["Slow"], source_urls: [THREAD] });
    expect((await (await LATEST()).json()).data).toEqual({ runId });
  }, 30_000);

  test("adds a line that only Sarvam's transcript has, and reads it", async () => {
    world.signals = [funny, noViolence];
    world.transcript = [
      { role: "assistant", content: "Hi" },
      { role: "user", content: "Something funny." },
      { role: "user", content: "And no violence" },
    ];
    const { callId, runId } = await finishedCall("something funny");

    await next(runId);

    const turns = await (await collection("turns")).find({ call_id: callId }).sort({ n: 1 }).toArray();
    expect(turns.map((turn) => turn.text)).toEqual(["something funny", "And no violence"]);
    expect(turns[1].signals).toHaveLength(1);
  });

  test("reuses a book researched for an earlier search", async () => {
    await searchToTheEnd((await finishedCall()).runId);
    world.calls = [];

    await searchToTheEnd((await finishedCall()).runId);

    expect(world.calls).not.toContain("review");
  }, 30_000);

  test("shows nothing that breaks a firm avoid, after trying a second time", async () => {
    world.signals = [funny, noViolence];
    world.contentTags = ["violence_gore"];
    const { runId } = await finishedCall();
    await next(runId);
    world.calls = [];

    const status: Status = (await next(runId)).data;

    expect(status.genres[0]).toMatchObject({ name: "fantasy", status: "empty", books: 0 });
    expect(world.calls.filter((kind) => kind === "candidates")).toHaveLength(1);
  });

  test("marks a genre failed when the search is down, and retries it when asked", async () => {
    const { runId } = await finishedCall();
    await next(runId);
    world.searchDown = true;
    const failed: Status = (await next(runId)).data;
    expect(failed.genres[0].status).toBe("failed");

    world.searchDown = false;
    const retried: Status = (await next(runId, { retry: true })).data;

    expect(retried.genres[0].status).toBe("ready");
  }, 30_000);

  test("does not search for a dropped call, or one where nothing was said", async () => {
    expect((await finishedCall("something funny", "connection_lost")).runId).toBeNull();

    userId = "reader-2";
    const { data } = await (await START(request())).json();
    const ended = await (await END(request({ reason: "user_end" }), at(data.callId))).json();
    expect(ended.data).toEqual({ runId: null, limited: false });
  });

  test("allows three searches a day for each person", async () => {
    for (let i = 0; i < 3; i += 1) expect((await finishedCall()).runId).not.toBeNull();

    expect(await finishedCall()).toMatchObject({ runId: null, limited: true });

    await (await collection("research_runs")).updateMany(
      {},
      { $set: { created_at: new Date(Date.now() - 25 * 3_600_000) } },
    );
    expect((await finishedCall()).runId).not.toBeNull();
  }, 30_000);

  test("does not bring back a book the reader has already marked", async () => {
    await (await collection("library")).insertOne({
      user_id: "reader-1",
      ol_work_id: "OL-fantasy",
      saved: false,
      not_for_me: true,
      status: "none",
    });

    await searchToTheEnd((await finishedCall()).runId);

    const picks = await (await collection("recommendations")).find().toArray();
    expect(picks.map((pick) => pick.ol_work_id).sort()).toEqual(["OL-history", "OL-romance"]);
  }, 30_000);

  test("holds the daily limit when many requests arrive together", async () => {
    const ids = Array.from({ length: 8 }, (_, i) => `call-${i}`);
    await (await collection("turns")).insertMany(
      ids.map((call_id) => ({ call_id, n: 1, speaker: "user", text: "funny", extracted: false })),
    );
    const db = await getDb();

    const made = await Promise.all(ids.map((id) => createRun(db, "reader-1", id, new Date())));

    expect(made.filter((run) => run.runId).length).toBeLessThanOrEqual(3);
    expect(await (await collection("research_runs")).countDocuments()).toBeLessThanOrEqual(3);
  });

  test("stops offering a retry after three tries at a genre", async () => {
    const { runId } = await finishedCall();
    await next(runId);
    world.searchDown = true;
    let status = (await next(runId)).data;
    expect(status.genres[0]).toMatchObject({ status: "failed", canRetry: true });
    for (let i = 0; i < 8; i += 1) status = (await next(runId, { retry: true })).data;

    world.searchDown = false;
    status = (await next(runId, { retry: true })).data;

    expect(status.genres.map((genre: { status: string }) => genre.status)).toEqual([
      "failed",
      "failed",
      "failed",
    ]);
    expect(status.genres.every((genre: { canRetry: boolean }) => !genre.canRetry)).toBe(true);
  }, 90_000);

  test("makes the search when the closing line arrives, in case the end never does", async () => {
    const { data } = await (await START(request())).json();
    await LINE(request({ n: 1, speaker: "user", text: "something funny" }), at(data.callId));
    const closing = "Great, I'm finding your books now. They'll show up on your screen.";
    await LINE(request({ n: 2, speaker: "bot", text: closing }), at(data.callId));
    await settle();

    const searches = await (await collection("research_runs")).find().toArray();
    expect(searches.map((search) => search.call_id)).toEqual([data.callId]);
  });

  test("does not plan while an answer is still unread", async () => {
    world.signals = [funny, noViolence];
    world.extractorDown = true;
    const { runId } = await finishedCall();
    expect((await NEXT(request(), run(runId))).status).toBe(500);

    world.extractorDown = false;
    await next(runId, { retry: true });

    const search = await (await collection("research_runs")).findOne();
    expect(search?.brief.want.moods).toEqual(["funny"]);
  });

  test("looks a book up again when no page was behind the last answer", async () => {
    world.noPages = true;
    await searchToTheEnd((await finishedCall()).runId);
    world.noPages = false;
    world.calls = [];

    await searchToTheEnd((await finishedCall()).runId);

    expect(world.calls).toContain("review");
  }, 30_000);

  test("keeps a search private and runs one step at a time", async () => {
    const { runId } = await finishedCall();

    userId = "someone-else";
    expect((await NEXT(request(), run(runId))).status).toBe(404);
    expect((await STATUS(new Request("http://localhost"), run(runId))).status).toBe(404);
    expect((await (await LATEST()).json()).data).toEqual({ runId: null });
    userId = undefined;
    expect((await NEXT(request(), run(runId))).status).toBe(401);

    userId = "reader-1";
    await (await collection("research_runs")).updateOne(
      { _id: new ObjectId(runId) },
      { $set: { lock_at: new Date() } },
    );
    expect((await NEXT(request(), run(runId))).status).toBe(409);
  });

  test("works on two genres at once, and holds the third back", async () => {
    const { runId } = await finishedCall();
    await next(runId);
    const release = hold("fantasy", "romance", "history");

    const steps = [next(runId), next(runId)];
    await claimed(runId, ["running", "running", "waiting"]);
    expect((await NEXT(request(), run(runId))).status).toBe(409);

    release();
    await Promise.all(steps);
    const status: Status = (await next(runId)).data;
    expect(status.genres.map((genre) => genre.status)).toEqual(["ready", "ready", "ready"]);
  }, 60_000);

  test("reports one genre ready while another is still being searched", async () => {
    const { runId } = await finishedCall();
    await next(runId);
    const release = hold("fantasy");

    const slow = next(runId);
    await claimed(runId, ["running", "waiting", "waiting"]);
    const quick: Status = (await next(runId)).data;

    expect(quick.genres).toMatchObject([
      { name: "fantasy", status: "running", books: 0 },
      { name: "romance", status: "ready", books: 1 },
      { name: "history", status: "waiting", books: 0 },
    ]);
    expect(quick.done).toBe(false);
    release();
    await slow;
  }, 60_000);

  test.each([
    ["long ago", LONG_AGO],
    ["at a time nobody noted", () => undefined],
  ])("takes over a genre whose step started %s", async (_, startedAt) => {
    const { runId } = await finishedCall();
    await next(runId);
    await cutOff(runId, 1, startedAt());

    const status: Status = (await next(runId)).data;

    expect(status.genres[0].status).toBe("ready");
  }, 30_000);

  test("gives up on a genre cut off three times, and goes on to the next", async () => {
    const { runId } = await finishedCall();
    await next(runId);
    await cutOff(runId, 3, LONG_AGO());

    const status: Status = (await next(runId)).data;

    expect(status.genres.map((genre) => genre.status)).toEqual(["failed", "ready", "waiting"]);
  }, 30_000);
});
