import type { Avoid } from "./brief";

/** At most this many books per genre are researched (PRD C2). */
export const MAX_PER_GENRE = 8;

/** A title without its subtitle, case or punctuation: what is searched for. */
export const plainTitle = (title: string) =>
  title
    .split(/[:(]| - /)[0]
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

/** For telling whether two titles name one book: a leading article does not count. */
export const titleKey = (title: string) => plainTitle(title).replace(/^(the|a|an) (?=\S)/, "");

/** One entry per book, those proposed by more agents first. */
export function mergeCandidates<T extends { ol_work_id: string; agent: string }>(
  found: readonly T[],
): T[] {
  const byId = new Map<string, { book: T; agents: Set<string> }>();
  for (const book of found) {
    const seen = byId.get(book.ol_work_id);
    if (seen) seen.agents.add(book.agent);
    else byId.set(book.ol_work_id, { book, agents: new Set([book.agent]) });
  }
  return [...byId.values()]
    .sort((a, b) => b.agents.size - a.agents.size)
    .slice(0, MAX_PER_GENRE)
    .map((entry) => entry.book);
}

type Tagged = {
  title: string;
  genre: string;
  content_tags: readonly string[];
  mood_tags: readonly string[];
  style_tags: readonly string[];
};

/** Removes what code can be sure about: firm avoids on our lists, and named titles. */
export function removeAvoided<T extends Tagged>(
  books: readonly T[],
  avoid: Avoid,
  neverTitles: readonly string[],
): T[] {
  const named = new Set(neverTitles.map(titleKey));
  return books.filter(
    (book) =>
      !named.has(titleKey(book.title)) &&
      !avoid.genres.includes(book.genre) &&
      ![...book.content_tags, ...book.mood_tags, ...book.style_tags].some((tag) =>
        avoid.tags.includes(tag),
      ),
  );
}
