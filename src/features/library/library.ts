/** What a reader has done with a book, across all their searches (PRD section 8). */
import type { Db } from "mongodb";
import { ensureIndex } from "@/lib/database";

export const STATUSES = ["none", "started", "finished", "dropped"] as const;
export type ReadingStatus = (typeof STATUSES)[number];

export type LibraryEntry = Readonly<{
  user_id: string;
  ol_work_id: string;
  saved: boolean;
  not_for_me: boolean;
  status: ReadingStatus;
  note: string;
  updated_at: Date;
}>;

export type BookChange = Partial<Pick<LibraryEntry, "saved" | "not_for_me" | "status" | "note">>;

const UNMARKED = { saved: false, not_for_me: false, status: "none", note: "" } as const;

export const libraryOf = (db: Db) => db.collection<LibraryEntry>("library");

export async function markBook(
  db: Db,
  userId: string,
  workId: string,
  change: BookChange,
  now: Date,
) {
  await ensureIndex(db, "library", { user_id: 1, ol_work_id: 1 }, { unique: true });
  // What the change does not set starts blank on a new entry.
  const blanks = Object.fromEntries(Object.entries(UNMARKED).filter(([key]) => !(key in change)));
  await libraryOf(db).updateOne(
    { user_id: userId, ol_work_id: workId },
    { $set: { ...change, updated_at: now }, $setOnInsert: blanks },
    { upsert: true },
  );
}

/** Books this reader has saved, passed on or read. They are not recommended again. */
export async function markedWorkIds(db: Db, userId: string): Promise<Set<string>> {
  const entries = await libraryOf(db)
    .find({
      user_id: userId,
      $or: [{ saved: true }, { not_for_me: true }, { status: { $ne: "none" } }],
    })
    .toArray();
  return new Set(entries.map((entry) => entry.ol_work_id));
}
