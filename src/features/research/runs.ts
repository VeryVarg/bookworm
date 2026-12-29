/** One search per finished call: its record, lock and daily limit. */
import { ObjectId, type Db } from "mongodb";
import { turnsOf } from "@/features/call/turns";
import { ensureIndex } from "@/lib/database";
import type { AgentName, Candidate } from "./agents";
import type { Brief } from "./brief";

export type GenreStatus = "waiting" | "running" | "ready" | "empty" | "failed";

export type Run = Readonly<{
  call_id: string;
  user_id: string;
  /** Null until the first step has planned the search. */
  brief: Brief | null;
  genres: { name: string; status: GenreStatus; tries: number }[];
  agents: { name: AgentName; focus: string }[];
  candidates: Candidate[];
  lock_at: Date | null;
  created_at: Date;
}>;

export const SEARCHES_PER_DAY = 3;
/** Every try at a genre is paid for. */
export const MAX_TRIES = 3;
const DAY_MS = 24 * 60 * 60_000;
/** A step cannot run longer than the host's own limit, so an older lock is free. */
const LOCK_MS = 300_000;
const DUPLICATE_KEY = 11000;

export const runsOf = (db: Db) => db.collection<Run>("research_runs");

const answeredSomething = async (db: Db, callId: string) =>
  (await turnsOf(db).countDocuments({
    call_id: callId,
    speaker: "user",
    // A line the extractor has not reached yet counts: it may well be an answer.
    $or: [{ extracted: false }, { answer_state: { $in: ["answered", "delegated"] } }],
  })) > 0;

const searchesUsed = (db: Db, userId: string, now: Date) =>
  runsOf(db).countDocuments({
    user_id: userId,
    created_at: { $gt: new Date(now.getTime() - DAY_MS) },
  });

export const searchesLeft = async (db: Db, userId: string, now: Date) =>
  Math.max(0, SEARCHES_PER_DAY - (await searchesUsed(db, userId, now)));

export type NewRun = { runId: string | null; limited: boolean };

/** The search for this call, made once. None if nothing was answered or the day's are used. */
export async function createRun(db: Db, userId: string, callId: string, now: Date): Promise<NewRun> {
  await ensureIndex(db, "research_runs", { call_id: 1 }, { unique: true });
  await ensureIndex(db, "research_runs", { user_id: 1, created_at: 1 });
  const existing = await runsOf(db).findOne({ call_id: callId });
  if (existing) return { runId: String(existing._id), limited: false };
  if (!(await answeredSomething(db, callId))) return { runId: null, limited: false };
  if ((await searchesLeft(db, userId, now)) === 0) return { runId: null, limited: true };

  try {
    const { insertedId } = await runsOf(db).insertOne({
      call_id: callId,
      user_id: userId,
      brief: null,
      genres: [],
      agents: [],
      candidates: [],
      lock_at: null,
      created_at: now,
    });
    // Counted again after the insert, so requests that arrive together see each other.
    if ((await searchesUsed(db, userId, now)) > SEARCHES_PER_DAY) {
      await runsOf(db).deleteOne({ _id: insertedId });
      return { runId: null, limited: true };
    }
    return { runId: String(insertedId), limited: false };
  } catch (error) {
    if ((error as { code?: number }).code !== DUPLICATE_KEY) throw error;
    return createRun(db, userId, callId, now);
  }
}

/** The search, only if it is this user's. */
export async function findOwnRun(db: Db, runId: string, userId: string) {
  if (!ObjectId.isValid(runId)) return null;
  return runsOf(db).findOne({ _id: new ObjectId(runId), user_id: userId });
}

export const latestRun = (db: Db, userId: string) =>
  runsOf(db).find({ user_id: userId }).sort({ created_at: -1 }).limit(1).next();

/** False when another step of this search is still running. */
export async function lockRun(db: Db, runId: ObjectId, now: Date) {
  const stale = new Date(now.getTime() - LOCK_MS);
  const { modifiedCount } = await runsOf(db).updateOne(
    { _id: runId, $or: [{ lock_at: null }, { lock_at: { $lt: stale } }] },
    { $set: { lock_at: now } },
  );
  return modifiedCount > 0;
}

export const unlockRun = (db: Db, runId: ObjectId) =>
  runsOf(db).updateOne({ _id: runId }, { $set: { lock_at: null } });

export const setGenre = (db: Db, runId: ObjectId, name: string, status: GenreStatus) =>
  runsOf(db).updateOne(
    { _id: runId, "genres.name": name },
    // Starting a genre counts as a try, even if the step is then cut off.
    { $set: { "genres.$.status": status }, $inc: { "genres.$.tries": status === "running" ? 1 : 0 } },
  );

export type RunStatus = {
  genres: { name: string; status: GenreStatus; books: number; canRetry: boolean }[];
  /** Nothing is waiting or running. A failed genre can still be retried. */
  done: boolean;
};

export async function statusOf(db: Db, runId: string): Promise<RunStatus> {
  const run = await runsOf(db).findOne({ _id: new ObjectId(runId) });
  if (!run?.brief) return { genres: [], done: false };
  const genres = await Promise.all(
    run.genres.map(async ({ name, status, tries }) => ({
      name,
      status,
      canRetry: status === "failed" && tries < MAX_TRIES,
      books: await db.collection("recommendations").countDocuments({ run_id: runId, genre: name }),
    })),
  );
  const done = genres.every((genre) => genre.status !== "waiting" && genre.status !== "running");
  return { genres, done };
}
