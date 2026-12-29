import { ObjectId, type Db } from "mongodb";
import type { Language } from "@/features/signals/types";
import type { EndReason } from "./call-input";
import { nextQuestion } from "./resume";
import { listTurns } from "./turns";
import { ensureIndex } from "@/lib/database";

/** A call is counted as live for 11 minutes, one more than the longest call. */
const LIVE_MS = 11 * 60_000;
const RESUME_MS = 30 * 60_000;
const MAX_LIVE_CALLS = 4;
const LAST_QUESTION = 4;

export type Call = {
  user_id: string;
  status: "live" | "ended" | "dropped";
  sarvam_interaction_ids: string[];
  language: Language;
  started_at: Date;
  /** When the current connection began; a resumed call moves it forward. */
  live_since: Date;
  last_line_at?: Date;
  ended_at: Date | null;
  /** Why the last connection stopped; null while the call is on. */
  end_reason: EndReason | null;
  /** Set when the closing line arrives, in case the phone closes before reporting the end. */
  closing_said?: boolean;
};

export type StartResult =
  | { kind: "busy" }
  | { kind: "answered"; callId: string }
  | { kind: "ready"; callId: string; startQuestion: number; nextN: number };

export const callsOf = (db: Db) => db.collection<Call>("calls");

/** The call, only if it is this user's. */
export async function findOwnCall(db: Db, callId: string, userId: string) {
  if (!ObjectId.isValid(callId)) return null;
  return callsOf(db).findOne({ _id: new ObjectId(callId), user_id: userId });
}

/** A user who starts again has lost their open call, for example by closing the tab. */
async function dropOpenCalls(db: Db, userId: string) {
  // A call that reached the closing line is finished, not lost.
  await callsOf(db).updateMany(
    { user_id: userId, status: "live", closing_said: true },
    [{ $set: { status: "ended", ended_at: "$last_line_at", end_reason: "closing_line" } }],
  );
  await callsOf(db).updateMany({ user_id: userId, status: "live" }, [
    {
      $set: {
        status: "dropped",
        ended_at: { $ifNull: ["$last_line_at", "$live_since"] },
        end_reason: "connection_lost",
      },
    },
  ]);
}

async function findResumable(db: Db, userId: string, now: Date) {
  const [latest] = await callsOf(db)
    .find({ user_id: userId })
    .sort({ live_since: -1 })
    .limit(1)
    .toArray();
  const isRecent = latest?.ended_at && now.getTime() - latest.ended_at.getTime() < RESUME_MS;
  return latest?.status === "dropped" && isRecent ? latest : null;
}

const countOthersLive = (db: Db, userId: string, now: Date) =>
  callsOf(db).countDocuments({
    user_id: { $ne: userId },
    status: "live",
    live_since: { $gt: new Date(now.getTime() - LIVE_MS) },
  });

/** A new call, or the dropped one picked up at its next question. */
export async function startCall(db: Db, userId: string, now: Date): Promise<StartResult> {
  await ensureIndex(db, "calls", { user_id: 1 });
  await dropOpenCalls(db, userId);
  const dropped = await findResumable(db, userId, now);
  const turns = dropped ? await listTurns(db, String(dropped._id)) : [];
  const startQuestion = nextQuestion(turns);

  if (dropped && startQuestion > LAST_QUESTION) {
    await callsOf(db).updateOne({ _id: dropped._id }, { $set: { status: "ended" } });
    return { kind: "answered", callId: String(dropped._id) };
  }
  if ((await countOthersLive(db, userId, now)) >= MAX_LIVE_CALLS) return { kind: "busy" };

  if (dropped) {
    await callsOf(db).updateOne(
      { _id: dropped._id },
      { $set: { status: "live", live_since: now, ended_at: null, end_reason: null } },
    );
    const nextN = (turns.at(-1)?.n ?? 0) + 1;
    return { kind: "ready", callId: String(dropped._id), startQuestion, nextN };
  }

  const { insertedId } = await callsOf(db).insertOne({
    user_id: userId,
    status: "live",
    sarvam_interaction_ids: [],
    language: "en",
    started_at: now,
    live_since: now,
    ended_at: null,
    end_reason: null,
  });
  return { kind: "ready", callId: String(insertedId), startQuestion: 1, nextN: 1 };
}

/** Only a live call changes: a second "end" for the same call does nothing and returns false. */
export async function endCall(db: Db, callId: string, reason: EndReason, now: Date) {
  const status = reason === "connection_lost" ? "dropped" : "ended";
  const { modifiedCount } = await callsOf(db).updateOne(
    { _id: new ObjectId(callId), status: "live" },
    { $set: { status, ended_at: now, end_reason: reason } },
  );
  return modifiedCount > 0;
}

/** Whether this user has started a call that is still on. */
export async function hasLiveCall(db: Db, userId: string, now: Date) {
  const since = new Date(now.getTime() - LIVE_MS);
  const filter = { user_id: userId, status: "live" as const, live_since: { $gt: since } };
  return (await callsOf(db).countDocuments(filter)) > 0;
}
