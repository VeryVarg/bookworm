/** Confirms a book is real and has an English edition, and gets its cover and length. */
import { plainTitle, titleKey } from "./filter";

const SEARCH_URL = "https://openlibrary.org/search.json";
const FIELDS =
  "key,title,author_name,cover_i,number_of_pages_median,language," +
  "editions,editions.cover_i,editions.language";
const TIMEOUT_MS = 15_000;
/** Open Library allows few requests a second. */
const SLOW_DOWN_MS = 1_000;

export type Work = Readonly<{
  ol_work_id: string;
  title: string;
  author: string;
  cover_id: number | null;
  pages: number | null;
}>;

type Doc = Readonly<{
  key?: string;
  title?: string;
  author_name?: string[];
  cover_i?: number;
  number_of_pages_median?: number;
  language?: string[];
  /** The edition that best matches the language asked for. */
  editions?: { docs?: { cover_i?: number; language?: string[] }[] };
}>;

const surname = (author: string) =>
  author.toLowerCase().replace(/[^\p{L}\p{M}\s]+/gu, " ").trim().split(/\s+/).at(-1) ?? "";

/** A work's own cover may be from any translation, so the English one comes first. */
const coverOf = (doc: Doc) =>
  doc.editions?.docs?.find((edition) => edition.language?.includes("eng") && edition.cover_i)
    ?.cover_i ?? doc.cover_i;

function match(doc: Doc, title: string, author: string): Work | null {
  const wanted = surname(author);
  const writer = doc.author_name?.find((name) => surname(name) === wanted);
  const sameTitle = titleKey(doc.title ?? "") === titleKey(title);
  if (!doc.key || !writer || !sameTitle || !doc.language?.includes("eng")) return null;
  return {
    ol_work_id: doc.key.replace("/works/", ""),
    title: doc.title as string,
    author: writer,
    cover_id: coverOf(doc) ?? null,
    pages: doc.number_of_pages_median ?? null,
  };
}

/** Asks again, once, after being told to slow down. */
async function search(query: URLSearchParams) {
  const send = () =>
    fetch(`${SEARCH_URL}?${query}`, {
      headers: { "user-agent": "Bookworm" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  const first = await send();
  if (first.status !== 429) return first;
  await new Promise((resolve) => setTimeout(resolve, SLOW_DOWN_MS));
  return send();
}

/** Null when Open Library does not know the book. Throws when it cannot be asked. */
export async function findWork(title: string, author: string): Promise<Work | null> {
  const query = new URLSearchParams({
    q: `${plainTitle(title)} ${surname(author)}`,
    limit: "3",
    lang: "en",
    fields: FIELDS,
  });
  const response = await search(query);
  if (!response.ok) throw new Error(`Open Library failed: ${response.status}`);
  const { docs = [] } = (await response.json()) as { docs?: Doc[] };
  for (const doc of docs) {
    const work = match(doc, title, author);
    if (work) return work;
  }
  return null;
}
