import type { Db } from "mongodb";
import { ensureIndex } from "@/lib/database";
import { BEFORE_SIGN_IN, isBeforeSignIn, type TrackedEvent } from "./tracked-event";

/** PRD section 15. Each later build step adds the events it creates. */
export type CallEvent = "call_started" | "call_completed";
export type BookEvent = "card_swiped" | "book_saved" | "status_changed";

/** Records something that happened to a call, once however often it is reported. */
export async function recordCallEvent(db: Db, name: CallEvent, userId: string, callId: string) {
  await ensureIndex(db, "events", { name: 1, at: 1 });
  await db.collection("events").updateOne(
    { name, "data.call_id": callId },
    { $setOnInsert: { user_id: userId, name, at: new Date(), data: { call_id: callId } } },
    { upsert: true },
  );
}

/** Records each thing a reader does with a book, once: a repeat adds nothing. */
export async function recordBookEvent(
  db: Db,
  name: BookEvent,
  userId: string,
  data: Readonly<Record<string, string>>,
) {
  await ensureIndex(db, "events", { name: 1, at: 1 });
  const fields = Object.entries(data).map(([field, value]) => [`data.${field}`, value]);
  await db.collection("events").updateOne(
    { name, user_id: userId, ...Object.fromEntries(fields) },
    { $setOnInsert: { at: new Date() } },
    { upsert: true },
  );
}

/** Anyone can report the email steps, so a day's worth is capped against a script. */
export const ANONYMOUS_PER_DAY = 2000;
const DAY_MS = 24 * 60 * 60_000;

async function isAnonymousLimitReached(db: Db, now: Date) {
  const since = new Date(now.getTime() - DAY_MS);
  const filter = { name: { $in: [...BEFORE_SIGN_IN] }, user_id: null, at: { $gte: since } };
  const count = await db.collection("events").countDocuments(filter, { limit: ANONYMOUS_PER_DAY });
  return count >= ANONYMOUS_PER_DAY;
}

type Fields = Readonly<Record<string, string | number>>;

/** What tells a step apart (a repeat of it adds nothing), and what is noted only the first time. */
function parts(event: TrackedEvent): [same: Fields, first: Fields] {
  switch (event.name) {
    case "card_shown":
      return [{ work_id: event.workId }, { run_id: event.runId, position: event.position }];
    case "card_action":
      return [
        { work_id: event.workId, action: event.action },
        { run_id: event.runId, via: event.via },
      ];
    case "details_action":
      return [{ work_id: event.workId, action: event.action }, { run_id: event.runId }];
    case "call_not_started":
      return [{ reason: event.reason }, {}];
    default:
      return [{ visitor_id: event.visitorId }, {}];
  }
}

const inData = (fields: Fields) =>
  Object.fromEntries(Object.entries(fields).map(([field, value]) => [`data.${field}`, value]));

/** A card step is only about a book that this search recommended to this reader. */
export async function isAboutOwnBook(db: Db, event: TrackedEvent, userId: string | null) {
  if (!("workId" in event)) return true;
  await ensureIndex(db, "recommendations", { user_id: 1, ol_work_id: 1 });
  const filter = { user_id: userId, run_id: event.runId, ol_work_id: event.workId };
  return (await db.collection("recommendations").countDocuments(filter, { limit: 1 })) > 0;
}

/** Records a step the phone reports, once for each reader, or visitor before sign-in. */
export async function recordTrackedEvent(
  db: Db,
  event: TrackedEvent,
  userId: string | null,
  now: Date,
) {
  await ensureIndex(db, "events", { name: 1, at: 1 });
  const isAnonymous = isBeforeSignIn(event);
  if (isAnonymous && (await isAnonymousLimitReached(db, now))) return;
  const [same, first] = parts(event);
  await db.collection("events").updateOne(
    { name: event.name, user_id: isAnonymous ? null : userId, ...inData(same) },
    { $setOnInsert: { at: now, ...inData(first) } },
    { upsert: true },
  );
}
