/** The lists of My books. Used on the phone, so it imports nothing from the server. */
import type { ReadingStatus } from "./library";

export const SHELVES = ["saved", "started", "finished", "dropped"] as const;
export type Shelf = (typeof SHELVES)[number];

export const SHELF_NAMES: Readonly<Record<Shelf, string>> = {
  saved: "Saved",
  started: "Started",
  finished: "Finished",
  dropped: "Dropped",
};

export type LibraryBook = Readonly<{
  workId: string;
  title: string;
  author: string;
  coverId: number | null;
  shelf: Shelf;
  note: string;
}>;

/** A book is on one list: how far the reader got, or Saved if they only hearted it. */
export function shelfOf(mark: Readonly<{ saved: boolean; status: ReadingStatus }>): Shelf | null {
  if (mark.status !== "none") return mark.status;
  return mark.saved ? "saved" : null;
}

/** What moving a book to a list changes. */
export const changeFor = (shelf: Shelf): { saved?: boolean; status: ReadingStatus } =>
  shelf === "saved" ? { saved: true, status: "none" } : { status: shelf };
