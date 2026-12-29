/** Turns proposed titles into real, researched books. Research is saved for every user. */
import type { Db } from "mongodb";
import { ensureIndex } from "@/lib/database";
import { reviewBook, type Candidate, type Review } from "./agents";
import { mergeCandidates } from "./filter";
import { findWork, type Work } from "./open-library";

export type Book = Work & Review & Readonly<{ researched_at: Date }>;

const FRESH_MS = 90 * 24 * 60 * 60_000;
/** Keeps within the outside services' limits. Two genres run at once, so double these. */
const LOOKUPS_AT_ONCE = 2;
const REVIEWS_AT_ONCE = 4;

const booksOf = (db: Db) => db.collection<Book>("books");

/**
 * At most `size` at a time, the next one starting as soon as one ends.
 * The results are in the order of the items, whichever ended first.
 */
export async function inPool<T, R>(
  items: readonly T[],
  size: number,
  work: (item: T) => Promise<R>,
) {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const at = next++;
      [results[at]] = await Promise.allSettled([work(items[at])]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return results;
}

/** The successes. If every one failed, the service is down, and that is passed on. */
function succeeded<R>(results: PromiseSettledResult<R>[]): R[] {
  const done = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
  const failed = results.find((result) => result.status === "rejected");
  if (done.length === 0 && failed) throw failed.reason;
  // Those books are left out; the log is the only trace, such as of a service saying "slow down".
  if (failed) {
    const reason = failed.reason instanceof Error ? failed.reason.message.slice(0, 80) : "unknown";
    console.error(`${results.length - done.length} of ${results.length} books left out: ${reason}`);
  }
  return done;
}

async function savedOrReviewed(db: Db, work: Work, genre: string, now: Date): Promise<Book> {
  const freshSince = new Date(now.getTime() - FRESH_MS);
  // Research with no page behind it is shown, but looked up again next time.
  const saved = await booksOf(db).findOne(
    {
      ol_work_id: work.ol_work_id,
      researched_at: { $gt: freshSince },
      "source_urls.0": { $exists: true },
    },
    { projection: { _id: 0 } },
  );
  if (saved) return saved;

  const book = { ...work, ...(await reviewBook(work, genre)), researched_at: now };
  await booksOf(db).replaceOne({ ol_work_id: work.ol_work_id }, book, { upsert: true });
  return book;
}

/** Books being looked up or reviewed now, so that genres searched together pay once. */
const underway = new Map<string, Promise<Book>>();

function researched(db: Db, work: Work, genre: string, now: Date): Promise<Book> {
  const key = `${db.databaseName}.${work.ol_work_id}`;
  const pending =
    underway.get(key) ??
    savedOrReviewed(db, work, genre, now).finally(() => underway.delete(key));
  underway.set(key, pending);
  return pending;
}

/** Real books for one genre, at most eight, each with what readers said. Skips marked ones. */
export async function researchBooks(
  db: Db,
  candidates: readonly Candidate[],
  genre: string,
  skip: ReadonlySet<string>,
): Promise<Book[]> {
  await ensureIndex(db, "books", { ol_work_id: 1 }, { unique: true });
  const confirmed = succeeded(
    await inPool(candidates, LOOKUPS_AT_ONCE, async (candidate) => {
      const work = await findWork(candidate.title, candidate.author);
      return work ? { ...work, agent: candidate.agent } : null;
    }),
  )
    .filter((book) => book !== null)
    // Before the reviews are paid for.
    .filter((book) => !skip.has(book.ol_work_id));

  const now = new Date();
  return succeeded(
    await inPool(mergeCandidates(confirmed), REVIEWS_AT_ONCE, ({ agent: _, ...work }) =>
      researched(db, work, genre, now),
    ),
  );
}
