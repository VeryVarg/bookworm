/** The search, in steps: first the plan, then one genre per step (PRD section 6). */
import type { Db, ObjectId, WithId } from "mongodb";
import { listTurns } from "@/features/call/turns";
import { markedWorkIds } from "@/features/library/library";
import { extractPending } from "@/features/signals/extract";
import { mergeSignals } from "@/features/signals/merge";
import { ensureIndex } from "@/lib/database";
import { findCandidates, type Candidate } from "./agents";
import { researchBooks, type Book } from "./books";
import { buildAvoid, buildBrief, neverShow, type Avoid, type Brief } from "./brief";
import { removeAvoided, titleKey } from "./filter";
import { planSearch, rankBooks, type BookPick, type Plan } from "./orchestrator";
import {
  claimGenre,
  isBeingSearched,
  lockPlanning,
  MAX_TRIES,
  runsOf,
  setGenre,
  unlockPlanning,
  type Run,
} from "./runs";
import { addMissingLines } from "./transcript";

/** More than the call itself gets, so that Retry still has something to try. */
const PLAN_ATTEMPTS = 6;

/** An unread answer may hold a "never show me", so the search waits for it. */
async function readEveryAnswer(db: Db, callId: string) {
  await extractPending(db, callId, undefined, PLAN_ATTEMPTS);
  const unread = (await listTurns(db, callId)).some(
    (turn) => turn.speaker === "user" && !turn.extracted && (turn.attempts ?? 0) < PLAN_ATTEMPTS,
  );
  if (unread) throw new Error("Answers not read yet");
}

async function heard(db: Db, callId: string) {
  const turns = await listTurns(db, callId);
  return {
    signals: mergeSignals(turns.flatMap((turn) => turn.signals)),
    delegated: turns.some((turn) => turn.question === 1 && turn.answer_state === "delegated"),
  };
}

/** Runs the chosen search agents side by side. Fails only if all of them do. */
async function search(
  brief: Brief,
  agents: Plan["agents"],
  genres: string[],
  avoid: string[],
): Promise<Candidate[]> {
  const parts = { want: brief.want, liked: brief.liked, dropped: brief.dropped };
  const results = await Promise.allSettled(
    agents.map(({ name, focus }) =>
      findCandidates({ agent: name, part: parts[name], genres, focus, avoid }),
    ),
  );
  const failed = results.find((result) => result.status === "rejected");
  const found = results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
  if (failed && found.length === 0) throw failed.reason;
  return found;
}

async function planStep(db: Db, run: WithId<Run>) {
  await addMissingLines(db, run.call_id);
  await readEveryAnswer(db, run.call_id);
  const { signals, delegated } = await heard(db, run.call_id);
  const brief = buildBrief(signals, delegated);
  const plan = await planSearch(brief, buildAvoid(signals));
  const candidates = await search(brief, plan.agents, plan.genres, []);
  const genres = plan.genres.map((name) => ({ name, status: "waiting" as const, tries: 0 }));
  await runsOf(db).updateOne(
    { _id: run._id },
    { $set: { brief, genres, agents: plan.agents, candidates } },
  );
}

type Judged = { books: Book[]; picks: BookPick[] };
type Signals = Awaited<ReturnType<typeof heard>>["signals"];

async function judge(
  db: Db,
  candidates: Candidate[],
  genre: string,
  signals: Signals,
  skip: ReadonlySet<string>,
): Promise<Judged> {
  const books = await researchBooks(db, candidates, genre, skip);
  const kept = removeAvoided(books, buildAvoid(signals), neverShow(signals));
  const forRanking = kept.map(({ author: _, cover_id: __, source_urls: ___, researched_at: ____, ...book }) => book);
  return { books: kept, picks: await rankBooks(signals, forRanking) };
}

const avoidList = (avoid: Avoid) => [...avoid.genres, ...avoid.tags, ...avoid.soft, ...avoid.firmOther];

/** The planned agents first; if nothing survives, they search once more with the avoid list. */
async function pickBooks(db: Db, run: Run, genre: string): Promise<BookPick[]> {
  const { signals } = await heard(db, run.call_id);
  const first = run.candidates.filter((candidate) => candidate.genre === genre);
  const skip = await markedWorkIds(db, run.user_id);
  const { picks } = await judge(db, first, genre, signals, skip);
  if (picks.length > 0 || !run.brief) return picks;

  const tried = new Set(first.map((candidate) => titleKey(candidate.title)));
  const again = await search(run.brief, run.agents, [genre], avoidList(buildAvoid(signals)));
  const fresh = again.filter((candidate) => !tried.has(titleKey(candidate.title)));
  return (await judge(db, fresh, genre, signals, skip)).picks;
}

async function genreStep(db: Db, run: WithId<Run>, genre: string) {
  const runId = String(run._id);
  try {
    const picks = await pickBooks(db, run, genre);
    await ensureIndex(db, "recommendations", { run_id: 1, genre: 1, rank: 1 });
    const recommendations = db.collection("recommendations");
    await recommendations.deleteMany({ run_id: runId, genre });
    if (picks.length > 0) {
      await recommendations.insertMany(
        picks.map((pick) => ({ run_id: runId, user_id: run.user_id, genre, ...pick })),
      );
    }
    await setGenre(db, run._id, genre, picks.length > 0 ? "ready" : "empty");
  } catch (error) {
    // Error messages here hold a service name and status, never what the user said.
    console.error(`Genre ${genre} failed:`, error instanceof Error ? error.message.slice(0, 80) : "unknown");
    await setGenre(db, run._id, genre, "failed");
  }
}

const retryFailed = (db: Db, runId: ObjectId) =>
  runsOf(db).updateOne(
    { _id: runId },
    { $set: { "genres.$[genre].status": "waiting" } },
    { arrayFilters: [{ "genre.status": "failed", "genre.tries": { $lt: MAX_TRIES } }] },
  );

/**
 * Does the next piece of work. Planning is done by one request at a time; after it,
 * requests that arrive together each take a genre. False when there is nothing for
 * this one to do until another has finished.
 */
export async function advanceRun(db: Db, run: WithId<Run>, retry: boolean): Promise<boolean> {
  if (!run.brief && (await lockPlanning(db, run._id, new Date()))) {
    try {
      await planStep(db, run);
    } finally {
      await unlockPlanning(db, run._id);
    }
    return true;
  }
  const planned = run.brief ? run : await runsOf(db).findOne({ _id: run._id });
  if (!planned?.brief) return false;
  if (retry) await retryFailed(db, run._id);
  const genre = await claimGenre(db, run._id, new Date());
  if (!genre) return !(await isBeingSearched(db, run._id, new Date()));
  await genreStep(db, planned, genre);
  return true;
}
