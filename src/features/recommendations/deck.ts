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

/** Which book of the search the reader has got to: 1 is the first. */
export const cardPosition = (cards: readonly DeckCard[]) => cards.filter(isSeen).length + 1;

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

/** The card to show. One already on screen stays there, though better ones have arrived. */
export function topCard<T extends DeckCard & { workId: string }>(
  cards: readonly T[],
  genres: readonly string[],
  onScreen: string | null,
): T | null {
  const held = cards.find((card) => card.workId === onScreen && !isSeen(card));
  return held ?? nextCard(cards, genres);
}

/** The books fetched again. A card already held keeps its mark, its place and its reason. */
export function keepShown<T extends { workId: string }>(
  fetched: readonly T[],
  shown: readonly T[],
): T[] {
  const held = new Map(shown.map((card) => [card.workId, card]));
  return fetched.map((card) => held.get(card.workId) ?? card);
}

/** What shows behind the top card: the card that follows if this one is passed. */
export function upcomingCard<T extends DeckCard>(
  cards: readonly T[],
  genres: readonly string[],
  top: T | null = nextCard(cards, genres),
): T | null {
  if (!top) return null;
  const passed = cards.map((card) => (card === top ? { ...card, notForMe: true } : card));
  return nextCard(passed, genres);
}

export type Swipe = "left" | "right" | "down";

/** How far a card must be dragged for it to count. */
const SWIPE_PX = 90;

/** The way a drag is heading, and how close it is to counting (1 means it will). */
export function swipeLean(dx: number, dy: number): { toward: Swipe; strength: number } {
  const isSideways = Math.abs(dx) > Math.abs(dy);
  const toward = isSideways ? (dx > 0 ? "right" : "left") : "down";
  const travelled = isSideways ? Math.abs(dx) : Math.max(0, dy);
  return { toward, strength: Math.min(1, travelled / SWIPE_PX) };
}

export function swipeDirection(dx: number, dy: number): Swipe | null {
  const { toward, strength } = swipeLean(dx, dy);
  return strength === 1 ? toward : null;
}
