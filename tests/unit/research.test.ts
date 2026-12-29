import { inPool, researchBooks } from "@/features/research/books";
import { afterEach, describe, expect, test, vi } from "vitest";
import { findCandidates, reviewBook } from "@/features/research/agents";
import { buildAvoid, buildBrief, neverShow } from "@/features/research/brief";
import { mergeCandidates, removeAvoided, titleKey } from "@/features/research/filter";
import { findWork } from "@/features/research/open-library";
import { planSearch, rankBooks } from "@/features/research/orchestrator";
import type { Signal } from "@/features/signals/types";

const signal = (field: string, facet: string, value: string, strength: Signal["strength"] = "soft") => ({
  field,
  facet,
  value,
  user_said: "words",
  strength,
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("buildBrief", () => {
  const signals = [
    signal("want_now", "mood", "funny"),
    signal("want_now", "topic", "war stories"),
    signal("format_context", "format", "audiobook"),
    signal("format_context", "situation", "bedtime"),
    signal("liked_item", "title", "Atomic Habits"),
    signal("liked_item", "type", "book"),
    signal("why_tags", "style", "clear_examples"),
    signal("dropped_item", "title", "Sapiens"),
    signal("drop_reason", "taste", "saggy_middle"),
    signal("drop_reason", "expected", "hopeful"),
    signal("drop_reason", "external", "price"),
  ];

  test("builds what the search agents receive, with drop reasons rewritten", () => {
    expect(buildBrief(signals, false)).toEqual({
      choose_freely: false,
      want: { genres: [], topics: ["war stories"], moods: ["funny"], goal: null, audiobook: true },
      liked: { titles: ["Atomic Habits"], types: ["book"], qualities: ["clear examples"] },
      dropped: { titles: ["Sapiens"], wanted: ["keeps momentum throughout", "hopeful"] },
    });
  });

  test("lets Bookworm choose when question 1 was handed over or nothing was said", () => {
    expect(buildBrief(signals, true).choose_freely).toBe(true);
    expect(buildBrief([], false).choose_freely).toBe(true);
  });

  test("lists what must never be shown", () => {
    expect(neverShow(signals)).toEqual(["Atomic Habits", "Sapiens"]);
  });
});

describe("avoid", () => {
  const avoid = buildAvoid([
    signal("avoid", "genre", "horror", "hard"),
    signal("avoid", "content", "violence_gore", "hard"),
    signal("avoid", "mood", "sad"),
    signal("avoid", "other", "war books", "hard"),
  ]);
  const book = (title: string, genre: string, content_tags: string[] = [], mood_tags: string[] = []) => ({
    title,
    genre,
    content_tags,
    mood_tags,
    style_tags: [],
  });

  test("removes books that break a firm avoid, and titles the reader already named", () => {
    const books = [
      book("Keep", "fantasy", [], ["sad"]),
      book("Scary", "horror"),
      book("Bloody", "fantasy", ["violence_gore"]),
      book("Atomic Habits: An Easy Way", "self_help"),
      book("Atomic Habits Workbook", "self_help"),
      book("Sapiens", "history"),
    ];

    const kept = removeAvoided(books, avoid, ["Sapiens", "atomic habits"]);

    expect(kept.map((b) => b.title)).toEqual(["Keep", "Atomic Habits Workbook"]);
  });

  test("cuts unlisted wording to five words, so that no sentence leaves the app", () => {
    const long = "anything about losing a baby like we did last year";
    const cut = buildAvoid([
      signal("avoid", "other", long, "hard"),
      signal("avoid", "other", long),
    ]);

    expect(cut.firmOther).toEqual(["anything about losing a baby"]);
    expect(cut.soft).toEqual(["other: anything about losing a baby"]);
  });

  test("leaves soft and unlisted avoids to the ranker", () => {
    expect(avoid.soft).toEqual(["mood: sad"]);
    expect(avoid.firmOther).toEqual(["war books"]);
  });
});

test("merges a book proposed by two agents, puts it first and keeps at most eight", () => {
  const found = (id: string, agent: string) => ({ ol_work_id: id, agent });
  const list = [...Array.from({ length: 9 }, (_, i) => found(`w${i}`, "want")), found("w8", "liked")];

  const merged = mergeCandidates(list);

  expect(merged).toHaveLength(8);
  expect(merged[0].ol_work_id).toBe("w8");
});

describe("findWork", () => {
  const docs = (...items: object[]) =>
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ docs: items })));
  const doc = {
    key: "/works/OL1W",
    title: "Project Hail Mary",
    author_name: ["Andy Weir"],
    cover_i: 7,
    number_of_pages_median: 476,
    language: ["ger", "eng"],
  };

  test("accepts a match on title, surname and English edition", async () => {
    docs(doc);
    await expect(findWork("Project Hail Mary: A Novel", "A. Weir")).resolves.toEqual({
      ol_work_id: "OL1W",
      title: "Project Hail Mary",
      author: "Andy Weir",
      cover_id: 7,
      pages: 476,
    });
  });

  test("takes the cover of the English edition, not another language's", async () => {
    docs({ ...doc, editions: { docs: [{ cover_i: 99, language: ["eng"] }] } });
    await expect(findWork("Project Hail Mary", "Andy Weir")).resolves.toMatchObject({ cover_id: 99 });
  });

  test.each([
    ["another title", { title: "Artemis" }],
    ["another author", { author_name: ["Jane Roe"] }],
    ["no English edition", { language: ["ger"] }],
  ])("drops a book with %s", async (_, change) => {
    docs({ ...doc, ...change });
    await expect(findWork("Project Hail Mary", "Andy Weir")).resolves.toBeNull();
  });
});

/** OpenAI's reply: the pages it read, then its JSON answer. */
const openai = (value: object, urls: string[]) =>
  Response.json({
    output: [
      { type: "web_search_call", action: { sources: urls.map((url) => ({ url })) } },
      { type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] },
    ],
  });
const THREAD = "https://www.reddit.com/r/books/comments/abc";

describe("search agents", () => {
  test("search only Reddit and drop links that were not read", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test");
    const dune = { title: "Dune", author: "Frank Herbert", genre: "science_fiction", why_match: "x" };
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      openai({ candidates: [{ ...dune, source_url: "https://www.reddit.com/r/x/comments/zzz" }] }, [THREAD]),
    );
    vi.stubGlobal("fetch", fetchImpl);

    const found = await findCandidates({
      agent: "want",
      part: {},
      genres: ["science_fiction"],
      focus: "f",
      avoid: [],
    });

    expect(found).toEqual([{ ...dune, agent: "want" }]);
    const body = JSON.parse(String(fetchImpl.mock.calls[0][1]?.body));
    expect(body.tools[0].filters.allowed_domains).toEqual(["reddit.com"]);
    expect(body.store).toBe(false);
  });

  test("keep at most three pros and cons, listed tags and Reddit links actually read", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test");
    const answer = {
      pros: ["a", "b", "c", "d"],
      cons: [],
      content_tags: ["violence_gore", "spiders"],
      mood_tags: ["tense"],
      style_tags: [],
      genre: "science_fiction",
    };
    vi.stubGlobal("fetch", vi.fn(async () => openai(answer, [THREAD, "https://example.com/x"])));

    await expect(reviewBook({ title: "Dune", author: "Frank Herbert" }, "fantasy")).resolves.toEqual({
      pros: ["a", "b", "c"],
      cons: [],
      content_tags: ["violence_gore"],
      mood_tags: ["tense"],
      style_tags: [],
      genre: "science_fiction",
      source_urls: [THREAD],
    });
  });

  test("remove the links the model writes inside an opinion", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test");
    const answer = {
      pros: [`Readers praised the humour. ([reddit.com](${THREAD}))`],
      cons: [`Slow (see ${THREAD}) in the middle.`, "Too long [1]."],
      content_tags: [],
      mood_tags: [],
      style_tags: [],
      genre: "fantasy",
    };
    vi.stubGlobal("fetch", vi.fn(async () => openai(answer, [THREAD])));

    await expect(reviewBook({ title: "Dune", author: "F" }, "fantasy")).resolves.toMatchObject({
      pros: ["Readers praised the humour."],
      cons: ["Slow in the middle.", "Too long."],
    });
  });

  test("never name the website the opinions came from", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test");
    const answer = {
      pros: ["Redditors praised the pacing.", "On Reddit, many found it warm."],
      cons: ["Fans on r/books disliked the end.", "Reddit users found it slow."],
      content_tags: [],
      mood_tags: [],
      style_tags: [],
      genre: "fantasy",
    };
    vi.stubGlobal("fetch", vi.fn(async () => openai(answer, [THREAD])));

    await expect(reviewBook({ title: "Dune", author: "F" }, "fantasy")).resolves.toMatchObject({
      pros: ["Readers praised the pacing.", "Many found it warm."],
      cons: ["Fans disliked the end.", "Readers found it slow."],
    });
  });

  test("count only secure Reddit links", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test");
    const answer = { pros: ["a"], cons: [], content_tags: [], mood_tags: [], style_tags: [], genre: "x" };
    vi.stubGlobal("fetch", vi.fn(async () => openai(answer, [THREAD.replace("https", "http")])));

    await expect(reviewBook({ title: "Dune", author: "F" }, "fantasy")).resolves.toMatchObject({
      pros: [],
      source_urls: [],
    });
  });

  test("show no opinions when no Reddit page was read", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test");
    const answer = { pros: ["a"], cons: ["b"], content_tags: [], mood_tags: [], style_tags: [], genre: "x" };
    vi.stubGlobal("fetch", vi.fn(async () => openai(answer, [])));

    await expect(reviewBook({ title: "Dune", author: "F" }, "fantasy")).resolves.toMatchObject({
      pros: [],
      cons: [],
      genre: "fantasy",
    });
  });
});

/** Sarvam's reply. */
const sarvam = (value: object) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] })),
  );

describe("orchestrator", () => {
  const brief = buildBrief([signal("want_now", "genre", "fantasy")], false);

  test("always plans three allowed genres, the asked one first", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test");
    sarvam({ genres: ["horror", "romance", "made_up"], agents: [{ name: "want_agent", focus: "f" }] });

    const plan = await planSearch(brief, buildAvoid([signal("avoid", "genre", "horror", "hard")]));

    expect(plan.genres).toHaveLength(3);
    expect(plan.genres.slice(0, 2)).toEqual(["fantasy", "romance"]);
    expect(plan.genres).not.toContain("horror");
    expect(plan.agents).toEqual([{ name: "want", focus: "f" }]);
  });

  test("starts the agents that have something to search for, whatever the model names", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test");
    sarvam({ genres: [], agents: [] });
    expect((await planSearch(brief, buildAvoid([]))).agents).toEqual([{ name: "want", focus: "" }]);
  });

  test("keeps a slightly long reason whole, and marks one it has to cut", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test");
    const words = (count: number) => Array.from({ length: count }, (_, i) => `w${i}`).join(" ");
    sarvam({
      picks: [
        { ol_work_id: "a", rank: 1, why_line: `${words(26)}.` },
        { ol_work_id: "b", rank: 2, why_line: words(50) },
      ],
    });
    const books = ["a", "b"].map((id) => ({
      ol_work_id: id,
      title: id,
      genre: "fantasy",
      pages: 1,
      pros: [],
      cons: [],
      content_tags: [],
      mood_tags: [],
      style_tags: [],
    }));

    const [kept, cut] = await rankBooks([], books);

    expect(kept.why_line).toBe(`${words(26)}.`);
    expect(cut.why_line).toBe(`${words(35)}…`);
  });

  test("ranks only the books it was given, at most six, numbered from one", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test");
    sarvam({
      picks: [
        { ol_work_id: "b", rank: 2, why_line: "You asked for it" },
        { ol_work_id: "ghost", rank: 1, why_line: "x" },
        { ol_work_id: "a", rank: 9, why_line: "Short" },
        { ol_work_id: "b", rank: 5, why_line: "again" },
      ],
    });
    const books = ["a", "b"].map((id) => ({
      ol_work_id: id,
      title: id,
      genre: "fantasy",
      pages: 1,
      pros: [],
      cons: [],
      content_tags: [],
      mood_tags: [],
      style_tags: [],
    }));

    await expect(rankBooks([], books)).resolves.toEqual([
      { ol_work_id: "b", rank: 1, why_line: "You asked for it" },
      { ol_work_id: "a", rank: 2, why_line: "Short" },
    ]);
  });
});

describe("comparing titles", () => {
  test("a leading article does not make it a different book", () => {
    expect(titleKey("The Alchemist")).toBe(titleKey("Alchemist"));
    expect(titleKey("A Little Life: A Novel")).toBe("little life");
    expect(titleKey("An Echo in the Bone")).toBe("echo in the bone");
    expect(titleKey("The")).toBe("the");
  });
});

describe("inPool", () => {
  /** Work that ends only when the test says so. */
  function held() {
    const started: number[] = [];
    const finish = new Map<number, (ok?: boolean) => void>();
    const work = (item: number) =>
      new Promise<string>((resolve, reject) => {
        started.push(item);
        finish.set(item, (ok = true) => (ok ? resolve(`done ${item}`) : reject(new Error("no"))));
      });
    return { started, finish, work };
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve));

  test("starts the next as soon as one ends, not when the whole batch has", async () => {
    const { started, finish, work } = held();
    const results = inPool([1, 2, 3, 4], 2, work);
    await tick();
    expect(started).toEqual([1, 2]);

    finish.get(2)?.();
    await tick();
    expect(started).toEqual([1, 2, 3]);

    finish.get(3)?.();
    await tick();
    expect(started).toEqual([1, 2, 3, 4]);
    finish.get(1)?.();
    finish.get(4)?.();
    await results;
  });

  test("answers in the order asked, and one failure does not stop the rest", async () => {
    const { finish, work } = held();
    const results = inPool([1, 2, 3], 2, work);
    await tick();
    finish.get(2)?.(false);
    await tick();
    finish.get(3)?.();
    finish.get(1)?.();

    expect(await results).toMatchObject([
      { status: "fulfilled", value: "done 1" },
      { status: "rejected" },
      { status: "fulfilled", value: "done 3" },
    ]);
  });

  test("does nothing for an empty list", async () => {
    expect(await inPool([], 4, async (item) => item)).toEqual([]);
  });
});

describe("two genres searched together", () => {
  const candidate = { title: "Shared Book", author: "Ann Writer", genre: "fantasy", why_match: "", agent: "want" as const };
  const doc = { key: "/works/OL-shared", title: "Shared Book", author_name: ["Ann Writer"], language: ["eng"] };
  const noneSaved = {
    databaseName: "none",
    collection: () => ({ createIndex: async () => "", findOne: async () => null, replaceOne: async () => ({}) }),
  } as unknown as Parameters<typeof researchBooks>[0];
  const answer = { output: [{ type: "message", content: [{ type: "output_text", text: "{}" }] }] };

  test("pay for one review of a book they both propose", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    let reviews = 0;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      if (String(input).includes("openlibrary")) return Response.json({ docs: [doc] });
      reviews += 1;
      return Response.json(answer);
    });

    const [first, second] = await Promise.all(
      ["fantasy", "history"].map((genre) => researchBooks(noneSaved, [candidate], genre, new Set())),
    );

    expect(reviews).toBe(1);
    expect(second).toEqual(first);
  });

  test("asks Open Library once more when it says to slow down", async () => {
    vi.useFakeTimers();
    const answers = [new Response("slow down", { status: 429 }), Response.json({ docs: [doc] })];
    vi.stubGlobal("fetch", async () => answers.shift());

    const found = findWork("Shared Book", "Ann Writer");
    const settled = expect(found).resolves.toMatchObject({ ol_work_id: "OL-shared" });
    await vi.advanceTimersByTimeAsync(2_000);
    await settled;
    vi.useRealTimers();
  });
});
