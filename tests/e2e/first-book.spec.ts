/**
 * Welcome, call, cards, save: the whole path on a phone-sized screen. The call itself is
 * faked, and the search it would have run is put in the database, so nothing is paid for.
 */
import { expect, test, type Page } from "@playwright/test";
import { MongoClient, type Db } from "mongodb";

const DATABASE = "bookworm_e2e";
const BOOKS = [
  { id: "E2E-R1", genre: "romance", rank: 1, title: "The Romance Pick" },
  { id: "E2E-F1", genre: "fantasy", rank: 1, title: "The Fantasy Pick" },
  { id: "E2E-F2", genre: "fantasy", rank: 2, title: "The Second Fantasy" },
  { id: "E2E-H1", genre: "history", rank: 1, title: "The History Pick" },
];

const client = new MongoClient(process.env.MONGODB_URI ?? "");
const database = () => client.db(DATABASE);

const picksFor = (runId: string, userId: string, genre?: string) =>
  BOOKS.filter((book) => (genre ? book.genre === genre : book.genre !== "history")).map(({ id, genre, rank }) => ({
    run_id: runId,
    user_id: userId,
    genre,
    rank,
    ol_work_id: id,
    why_line: "Because you asked for something light.",
  }));

/** What a finished call would have left behind. `ready` keeps only that genre's picks. */
async function seedSearch(db: Db, userId: string, ready?: string) {
  const genres = ["romance", "fantasy"].map((name) => ({ name, status: "ready", tries: 1 }));
  const { insertedId } = await db.collection("research_runs").insertOne({
    user_id: userId,
    call_id: `e2e-${userId}`,
    brief: {},
    genres,
    agents: [],
    candidates: [],
    lock_at: null,
    created_at: new Date(),
  });
  const runId = String(insertedId);
  await db.collection("books").deleteMany({});
  await db.collection("books").insertMany(
    BOOKS.map(({ id, title }) => ({
      ol_work_id: id,
      title,
      author: "Test Author",
      cover_id: null,
      pages: 240,
      pros: ["Warm and quick"],
      cons: ["Slow start"],
      source_urls: [],
    })),
  );
  await db.collection("recommendations").insertMany(picksFor(runId, userId, ready));
  return runId;
}

async function signUp(page: Page, email: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Find my book" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("button", { name: /talk/i })).toBeVisible();
}

/** A real drag with the pointer, far enough to count as a swipe. */
async function swipeLeft(page: Page) {
  const box = await page.locator(".book-card").boundingBox();
  if (!box) throw new Error("No card to swipe");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 180, y + 10, { steps: 8 });
  await page.mouse.up();
}

/** The steps counted for one reader, including those before sign-in, one line each. */
async function journey(userId: string) {
  const events = database().collection("events");
  const signedIn = await events.findOne({ name: "signed_in", user_id: userId });
  const visitor = signedIn?.data.visitor_id;
  const found = await events
    .find({ $or: [{ user_id: userId }, { "data.visitor_id": visitor }] })
    .toArray();
  return found
    .filter(({ name }) => /^(email_|signed_in|card_(shown|action)|details_|call_not)/.test(name))
    .map(({ name, data }) =>
      [name, data.action, data.via, data.position, data.reason, data.work_id]
        .filter((part) => part !== undefined)
        .join(" "),
    )
    .sort();
}

test.beforeAll(async () => {
  await client.connect();
  await database().dropDatabase();
});

test.afterAll(async () => {
  await database().dropDatabase();
  await client.close();
});

test("a new reader goes from the welcome screen to a saved book", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const email = "e2e-reader@example.com";
  const card = page.locator(".book-card h2");

  await signUp(page, email);
  const user = await database().collection("users").findOne({ email });
  const runId = await seedSearch(database(), String(user?._id));

  // The server answers as it does when every question has already been answered.
  await page.route("**/api/calls", (route) =>
    route.fulfill({ json: { ok: true, data: { searchReady: true, runId, limited: false } } }),
  );
  await page.getByRole("button", { name: /talk/i }).click();

  await expect(card).toHaveText("The Romance Pick");
  const fits = await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight);
  expect(fits, "the card and its buttons fit without scrolling").toBe(true);

  await swipeLeft(page);
  await expect(card).toHaveText("The Fantasy Pick");

  await page.getByRole("button", { name: "Save" }).click();
  await expect(card).toHaveText("The Second Fantasy");

  await page.getByRole("button", { name: "Details" }).click();
  await expect(page.getByText("Readers liked")).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(card).toHaveText("The Second Fantasy");

  const userId = String(user?._id);
  await expect.poll(() => journey(userId)).toEqual([
    "card_action details button E2E-F2",
    "card_action not_for_me swipe E2E-R1",
    "card_action save button E2E-F1",
    "card_shown 1 E2E-R1",
    "card_shown 2 E2E-F1",
    "card_shown 3 E2E-F2",
    "details_action back E2E-F2",
    "email_entered",
    "email_screen_shown",
    "email_typing_started",
    "signed_in",
  ]);

  await page.getByRole("link", { name: "My books" }).click();
  // By role, because a book with no cover also writes its title on the thumbnail.
  await expect(page.getByRole("button", { name: /The Fantasy Pick/ })).toBeVisible();

  const marks = await database().collection("library").find().toArray();
  expect(marks.find((mark) => mark.ol_work_id === "E2E-R1")?.not_for_me).toBe(true);
  expect(marks.find((mark) => mark.ol_work_id === "E2E-F1")?.saved).toBe(true);
  expect(errors).toEqual([]);
});

test("the search screen keeps the phone awake", async ({ page }) => {
  await page.addInitScript(() => {
    const counts = { taken: 0, released: 0 };
    Object.assign(window, { screenLocks: counts });
    Object.defineProperty(navigator, "wakeLock", {
      value: {
        request: async () => {
          counts.taken += 1;
          return { release: async () => void (counts.released += 1) };
        },
      },
    });
  });
  const locks = () => page.evaluate(() => Reflect.get(window, "screenLocks"));

  await signUp(page, "e2e-waiting@example.com");
  const data = { searchReady: true, runId: "0".repeat(24), limited: false };
  await page.route("**/api/calls", (route) => route.fulfill({ json: { ok: true, data } }));
  let answer = () => {};
  const answered = new Promise<void>((resolve) => (answer = resolve));
  // The search step stays open until the test lets it end with nothing found.
  await page.route("**/api/research/**", async (route) => {
    if (route.request().method() === "POST") await answered;
    await route.fulfill({ json: { ok: true, data: { genres: [], done: true } } });
  });
  await page.getByRole("button", { name: /talk/i }).click();

  await expect.poll(locks).toEqual({ taken: 1, released: 0 });
  answer();
  await expect.poll(locks).toEqual({ taken: 1, released: 1 });
});

test("books appear while the search is still going", async ({ page }) => {
  await signUp(page, "e2e-early@example.com");
  const user = await database().collection("users").findOne({ email: "e2e-early@example.com" });
  const userId = String(user?._id);
  const runId = await seedSearch(database(), userId, "romance");
  const found = { history: 0, fantasy: 0, romance: 1 };
  // Unfinished in the database too, so that the server brings it back after a tab change.
  const genres = Object.entries(found).map(([name, books]) => ({
    name,
    status: books ? "ready" : "running",
    tries: 1,
  }));
  await database().collection("research_runs").updateOne({ call_id: `e2e-${userId}` }, { $set: { genres } });
  const status = () => {
    const genres = Object.entries(found).map(([name, books]) => ({
      name,
      books,
      status: books ? "ready" : "running",
    }));
    return { ok: true, data: { genres, done: genres.every((genre) => genre.books > 0) } };
  };
  // Each search step stays open until the test lets it end.
  const steps: (() => void)[] = [];
  await page.route("**/api/research/**", async (route) => {
    if (route.request().method() === "POST") await new Promise<void>((end) => steps.push(end));
    await route.fulfill({ json: status() });
  });
  const data = { searchReady: true, runId, limited: false };
  await page.route("**/api/calls", (route) => route.fulfill({ json: { ok: true, data } }));
  const card = page.locator(".book-card h2");
  const arrive = async (genre: "history" | "fantasy") => {
    await expect.poll(() => steps.length).toBeGreaterThan(0);
    const picks = picksFor(runId, userId, genre);
    await database().collection("recommendations").insertMany(picks);
    found[genre] = picks.length;
    // Including any left over from before a tab change, whose answers nobody reads.
    steps.splice(0).forEach((end) => end());
  };

  await page.getByRole("button", { name: /talk/i }).click();
  await expect(card).toHaveText("The Romance Pick");

  // Away to another screen and back while the search is going: it is picked up again.
  await page.getByRole("link", { name: "My books" }).click();
  await expect(card).toHaveCount(0);
  await page.getByRole("link", { name: "Bookworm" }).click();
  await expect(card).toHaveText("The Romance Pick");

  // An earlier genre arrives: it waits behind, and the card on screen is not swapped.
  await arrive("fantasy");
  await expect(page.locator(".deck-card.behind")).toContainText("The Fantasy Pick");
  await expect(card).toHaveText("The Romance Pick");

  await swipeLeft(page);
  await expect(card).toHaveText("The Fantasy Pick");
  await swipeLeft(page);
  await expect(card).toHaveText("The Second Fantasy");
  await swipeLeft(page);
  await expect(page.getByRole("heading", { name: /Finding more/ })).toBeVisible();

  await arrive("history");
  await expect(card).toHaveText("The History Pick");
  await swipeLeft(page);
  await expect(page.getByRole("heading", { name: /for now/ })).toBeVisible();
});

test("a reload that fails can be tried again, even after a swipe", async ({ page }) => {
  await signUp(page, "e2e-offline@example.com");
  const user = await database().collection("users").findOne({ email: "e2e-offline@example.com" });
  const userId = String(user?._id);
  const runId = await seedSearch(database(), userId, "romance");
  const status = (fantasy: number) => ({
    ok: true,
    data: {
      done: fantasy > 0,
      genres: [
        { name: "romance", books: 1, status: "ready" },
        { name: "fantasy", books: fantasy, status: fantasy ? "ready" : "running" },
      ],
    },
  });
  let end = () => {};
  const step = new Promise<void>((resolve) => (end = resolve));
  await page.route("**/api/research/**", async (route) => {
    if (route.request().method() !== "POST") return route.fulfill({ json: status(0) });
    await step;
    await route.fulfill({ json: status(2) });
  });
  const data = { searchReady: true, runId, limited: false };
  await page.route("**/api/calls", (route) => route.fulfill({ json: { ok: true, data } }));
  const card = page.locator(".book-card h2");

  await page.getByRole("button", { name: /talk/i }).click();
  await expect(card).toHaveText("The Romance Pick");

  // The phone loses its connection just as the second genre's books are fetched.
  await page.route("**/api/recommendations**", (route) => route.abort());
  await database().collection("recommendations").insertMany(picksFor(runId, userId, "fantasy"));
  const failed = page.waitForEvent("requestfailed");
  end();
  await failed;
  await swipeLeft(page);

  const again = page.getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible();
  await page.unroute("**/api/recommendations**");
  await again.click();
  await expect(card).toHaveText("The Fantasy Pick");
});

test("a blocked microphone is counted", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  await signUp(page, "e2e-no-mic@example.com");
  const user = await database().collection("users").findOne({ email: "e2e-no-mic@example.com" });

  await page.getByRole("button", { name: /talk/i }).click();

  await expect(page.getByRole("alert").filter({ hasText: "hear you" })).toBeVisible();
  await expect
    .poll(async () => (await journey(String(user?._id))).filter((line) => line.startsWith("call_")))
    .toEqual(["call_not_started mic_blocked"]);
});
