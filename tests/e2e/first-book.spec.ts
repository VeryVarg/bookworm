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
];

const client = new MongoClient(process.env.MONGODB_URI ?? "");
const database = () => client.db(DATABASE);

/** What a finished call would have left behind for this reader. */
async function seedSearch(db: Db, userId: string) {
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
  await db.collection("recommendations").insertMany(
    BOOKS.map(({ id, genre, rank }) => ({
      run_id: runId,
      user_id: userId,
      genre,
      rank,
      ol_work_id: id,
      why_line: "Because you asked for something light.",
    })),
  );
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
