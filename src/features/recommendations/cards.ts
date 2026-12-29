/** A search's books as the phone shows them, with what the reader has done with each. */
import type { Db, WithId } from "mongodb";
import { libraryOf } from "@/features/library/library";
import type { Book } from "@/features/research/books";
import type { Run } from "@/features/research/runs";
import type { Card } from "./deck";

type Recommendation = {
  run_id: string;
  user_id: string;
  genre: string;
  ol_work_id: string;
  rank: number;
  why_line: string;
};

/** A book picked under two genres is one card, where it ranks best. */
function onePerBook(picks: readonly Recommendation[], genres: readonly string[]) {
  const place = (pick: Recommendation) => genres.indexOf(pick.genre);
  const best = [...picks].sort((a, b) => a.rank - b.rank || place(a) - place(b));
  return best.filter((pick, i) => best.findIndex((p) => p.ol_work_id === pick.ol_work_id) === i);
}

export async function cardsFor(db: Db, userId: string, run: WithId<Run>) {
  const picks = await db
    .collection<Recommendation>("recommendations")
    .find({ run_id: String(run._id), user_id: userId })
    .toArray();
  const workIds = picks.map((pick) => pick.ol_work_id);
  const ofThese = { ol_work_id: { $in: workIds } };
  const books = await db.collection<Book>("books").find(ofThese).toArray();
  const marks = await libraryOf(db).find({ user_id: userId, ...ofThese }).toArray();

  const bookById = new Map(books.map((book) => [book.ol_work_id, book]));
  const markById = new Map(marks.map((mark) => [mark.ol_work_id, mark]));
  const genres = run.genres.map((genre) => genre.name);
  const cards: Card[] = onePerBook(picks, genres).flatMap((pick) => {
    const book = bookById.get(pick.ol_work_id);
    if (!book) return [];
    const mark = markById.get(pick.ol_work_id);
    // The pages the opinions came from stay on the server.
    return [
      {
        workId: pick.ol_work_id,
        genre: pick.genre,
        rank: pick.rank,
        whyLine: pick.why_line,
        title: book.title,
        author: book.author,
        coverId: book.cover_id,
        pages: book.pages,
        pros: book.pros,
        cons: book.cons,
        saved: mark?.saved ?? false,
        notForMe: mark?.not_for_me ?? false,
        status: mark?.status ?? "none",
      },
    ];
  });
  const sorted = cards.sort(
    (a, b) => genres.indexOf(a.genre) - genres.indexOf(b.genre) || a.rank - b.rank,
  );
  return { genres, cards: sorted };
}

/** For "See last books": the reader's latest search that found anything. */
export async function latestRunWithBooks(db: Db, userId: string): Promise<string | null> {
  const latest = await db
    .collection<Recommendation>("recommendations")
    .find({ user_id: userId })
    .sort({ _id: -1 })
    .limit(1)
    .next();
  return latest?.run_id ?? null;
}
