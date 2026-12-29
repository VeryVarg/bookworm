import { useEffect, useState } from "react";
import { keepShown, topCard, type Card } from "@/features/recommendations/deck";
import { fetchCards, saveMark, type Books, type CardChange } from "./deck-api";

/** `onScreen` is the card the books were fetched behind; `found` how many there were. */
type Deck = Books & { onScreen: string | null; found: number };

const showing = (deck: Deck) => topCard(deck.cards, deck.genres, deck.onScreen);

const arrived = (old: Deck | null, fetched: Books, found: number): Deck => ({
  genres: fetched.genres,
  cards: old ? keepShown(fetched.cards, old.cards) : fetched.cards,
  onScreen: (old && showing(old)?.workId) ?? null,
  found,
});

/** `found` is how many books the search has so far: a change fetches them again. */
export function useDeck(runId: string, found: number) {
  const [books, setBooks] = useState<Deck | null>(null);
  // Kept apart: a save that fails, or succeeds, says nothing about whether books arrived.
  const [loadFailed, setLoadFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let left = false;
    void fetchCards(runId).then((fetched) => {
      if (left) return;
      setLoadFailed(!fetched);
      if (!fetched) return;
      setBooks((old) => arrived(old, fetched, found));
    });
    return () => void (left = true);
  }, [runId, found, attempt]);

  const change = (workId: string, fields: CardChange) =>
    setBooks(
      (current) =>
        current && {
          ...current,
          cards: current.cards.map((card) =>
            card.workId === workId ? { ...card, ...fields } : card,
          ),
        },
    );

  /** Moves on at once, and comes back to the card if it could not be saved. */
  async function mark(card: Card, fields: CardChange) {
    setSaveFailed(false);
    change(card.workId, fields);
    if (await saveMark(card.workId, fields)) return;
    const { saved, notForMe, status } = card;
    change(card.workId, { saved, notForMe, status });
    setSaveFailed(true);
  }

  const reload = () => {
    setLoadFailed(false);
    setAttempt((n) => n + 1);
  };
  const current = books ? showing(books) : null;
  /** More books are known of than are here yet. */
  const isBehind = books !== null && books.found !== found;
  return { books, current, isBehind, loadFailed, saveFailed, mark, reload };
}
