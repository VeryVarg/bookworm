import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { GET as LIST, POST as MARK } from "@/app/api/library/route";
import { GET as CARDS } from "@/app/api/recommendations/route";
import { closeDb, getDb } from "@/lib/database";

let userId: string | undefined;
vi.mock("@/lib/session", () => ({ getSession: async () => ({ userId }) }));

if (existsSync(".env")) process.loadEnvFile(".env");
const TEST_DB = `bookworm_test_${randomUUID().slice(0, 8)}`;
const collection = async (name: string) => (await getDb()).collection(name);

const cards = async (runId: string) =>
  CARDS(new Request(`http://localhost/api/recommendations?runId=${runId}`));
const library = () => LIST();
const mark = (body: unknown) =>
  MARK(
    new Request("http://localhost/api/library", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
const book = (id: string) => ({
  ol_work_id: id,
  title: `Title ${id}`,
  author: "Ann Writer",
  cover_id: 7,
  pages: 200,
  pros: ["Warm"],
  cons: ["Slow"],
  source_urls: ["https://www.reddit.com/r/books/comments/abc"],
});

/** A finished search for reader-1: two books in "fantasy", one in "romance". */
async function search() {
  const { insertedId } = await (await collection("research_runs")).insertOne({
    user_id: "reader-1",
    call_id: randomUUID(),
    genres: [{ name: "romance" }, { name: "fantasy" }],
    created_at: new Date(),
  });
  const runId = String(insertedId);
  const pick = (genre: string, rank: number, id: string) => ({
    run_id: runId,
    user_id: "reader-1",
    genre,
    rank,
    ol_work_id: id,
    why_line: `Why ${id}`,
  });
  await (await collection("recommendations")).insertMany([
    pick("fantasy", 2, "F2"),
    pick("fantasy", 1, "F1"),
    pick("romance", 1, "R1"),
  ]);
  return runId;
}

describe.skipIf(!process.env.MONGODB_URI)("book routes", () => {
  beforeAll(() => void vi.stubEnv("MONGODB_DB", TEST_DB));

  beforeEach(async () => {
    userId = "reader-1";
    for (const name of ["research_runs", "recommendations", "books", "library", "events"]) {
      await (await collection(name)).deleteMany({});
    }
    await (await collection("books")).insertMany(["F1", "F2", "R1"].map(book));
  });

  afterAll(async () => {
    await (await getDb()).dropDatabase();
    await closeDb();
    vi.unstubAllEnvs();
  });

  test("gives the search's books in genre order, without saying where opinions came from", async () => {
    const { data } = await (await cards(await search())).json();

    expect(data.genres).toEqual(["romance", "fantasy"]);
    expect(data.cards.map((card: { workId: string }) => card.workId)).toEqual(["R1", "F1", "F2"]);
    expect(data.cards[0]).toEqual({
      workId: "R1",
      genre: "romance",
      rank: 1,
      whyLine: "Why R1",
      title: "Title R1",
      author: "Ann Writer",
      coverId: 7,
      pages: 200,
      pros: ["Warm"],
      cons: ["Slow"],
      saved: false,
      notForMe: false,
      status: "none",
    });
    expect(JSON.stringify(data)).not.toMatch(/reddit/i);
  });

  test("shows a book picked under two genres only once, where it ranks best", async () => {
    const runId = await search();
    const again = (genre: string, rank: number, id: string) => ({
      run_id: runId,
      user_id: "reader-1",
      genre,
      rank,
      ol_work_id: id,
      why_line: `Why ${id}`,
    });
    await (await collection("recommendations")).insertMany([
      again("romance", 2, "F1"),
      again("fantasy", 3, "R1"),
    ]);

    const { data } = await (await cards(runId)).json();

    expect(data.cards).toMatchObject([
      { workId: "R1", genre: "romance" },
      { workId: "F1", genre: "fantasy" },
      { workId: "F2", genre: "fantasy" },
    ]);
    expect(data.cards).toHaveLength(3);
  });

  test("keeps books private to the person who searched", async () => {
    const runId = await search();

    userId = "someone-else";
    expect((await cards(runId)).status).toBe(404);
    expect((await mark({ workId: "R1", saved: true })).status).toBe(404);
    userId = undefined;
    expect((await cards(runId)).status).toBe(401);
    expect((await mark({ workId: "R1", saved: true })).status).toBe(401);
  });

  test("remembers a heart, a pass and an already read", async () => {
    const runId = await search();

    await mark({ workId: "R1", saved: true });
    await mark({ workId: "F1", notForMe: true });
    await mark({ workId: "F2", status: "finished" });

    const { data } = await (await cards(runId)).json();
    expect(data.cards).toMatchObject([
      { workId: "R1", saved: true, notForMe: false, status: "none" },
      { workId: "F1", saved: false, notForMe: true, status: "none" },
      { workId: "F2", saved: false, notForMe: false, status: "finished" },
    ]);
    const events = await (await collection("events")).find().sort({ at: 1 }).toArray();
    expect(events.map((event) => [event.name, event.data.work_id])).toEqual([
      ["book_saved", "R1"],
      ["card_swiped", "F1"],
      ["status_changed", "F2"],
    ]);
  });

  test("keeps one record for a book, however often it is marked", async () => {
    await search();

    await mark({ workId: "R1", saved: true });
    await mark({ workId: "R1", status: "started" });

    const entries = await (await collection("library")).find().toArray();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ saved: true, status: "started", not_for_me: false, note: "" });
  });

  test("logs the same action on a book only once", async () => {
    await search();

    await mark({ workId: "R1", saved: true });
    await mark({ workId: "R1", saved: true });
    await mark({ workId: "R1", status: "started" });
    await mark({ workId: "R1", status: "finished" });
    await mark({ workId: "R1", status: "finished" });

    const events = await (await collection("events")).find().sort({ at: 1 }).toArray();
    expect(events.map((event) => [event.name, event.data.status])).toEqual([
      ["book_saved", undefined],
      ["status_changed", "started"],
      ["status_changed", "finished"],
    ]);
  });

  test("lists the reader's books by shelf, newest change first, with their notes", async () => {
    await search();
    await mark({ workId: "R1", saved: true });
    await mark({ workId: "F1", notForMe: true });
    await mark({ workId: "F2", status: "finished" });
    await mark({ workId: "R1", note: "For the beach" });

    const { data } = await (await library()).json();

    expect(data.books).toEqual([
      { workId: "R1", title: "Title R1", author: "Ann Writer", coverId: 7, shelf: "saved", note: "For the beach" },
      { workId: "F2", title: "Title F2", author: "Ann Writer", coverId: 7, shelf: "finished", note: "" },
    ]);
  });

  test("shows a reader only their own books, and only when signed in", async () => {
    await search();
    await mark({ workId: "R1", saved: true });

    userId = "reader-2";
    await expect((await library()).json()).resolves.toMatchObject({ data: { books: [] } });
    userId = undefined;
    expect((await library()).status).toBe(401);
  });

  test("refuses a change it does not understand", async () => {
    await search();

    expect((await mark({ workId: "R1" })).status).toBe(400);
    expect((await mark({ workId: "R1", status: "loved" })).status).toBe(400);
    expect((await mark({ workId: { $ne: null }, saved: true })).status).toBe(400);
  });
});
