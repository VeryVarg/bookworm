/** Which book card comes next. Used on the phone, so it imports nothing from the server. */
import type { ReadingStatus } from "@/features/library/library";

export type DeckCard = Readonly<{
  genre: string;
  rank: number;
  saved: boolean;
  notForMe: boolean;
  status: ReadingStatus;
}>;

export type Card = DeckCard &
  Readonly<{
    workId: string;
    whyLine: string;
    title: string;
    author: string;
    coverId: number | null;
    pages: number | null;
    pros: string[];
    cons: string[];
  }>;

const isSeen = (card: DeckCard) => card.saved || card.notForMe || card.status !== "none";

/**
 * First the best book of each genre. After those, only the genres with a hearted
 * book, mixed; while none is hearted, all of them in turn.
 */
export function nextCard<T extends DeckCard>(
  cards: readonly T[],
  genres: readonly string[],
): T | null {
  const place = (card: T) => genres.indexOf(card.genre);
  const ordered = [...cards].sort((a, b) => a.rank - b.rank || place(a) - place(b));
  const opener = genres
    .map((genre) => ordered.find((card) => card.genre === genre))
    .find((card) => card && !isSeen(card));
  if (opener) return opener;

  const loved = new Set(cards.filter((card) => card.saved).map((card) => card.genre));
  const isWanted = (card: T) => loved.size === 0 || loved.has(card.genre);
  return ordered.find((card) => !isSeen(card) && isWanted(card)) ?? null;
}

export type Swipe = "left" | "right" | "down";

/** How far a card must be dragged for it to count. */
const SWIPE_PX = 90;

export function swipeDirection(dx: number, dy: number): Swipe | null {
  if (Math.abs(dx) > Math.abs(dy)) {
    if (Math.abs(dx) < SWIPE_PX) return null;
    return dx > 0 ? "right" : "left";
  }
  return dy >= SWIPE_PX ? "down" : null;
}
