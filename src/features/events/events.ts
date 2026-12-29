import type { Db } from "mongodb";
import { ensureIndex } from "@/lib/database";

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
