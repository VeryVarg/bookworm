import { useEffect, useState } from "react";
import { nextCard, type Card } from "@/features/recommendations/deck";
import { fetchCards, saveMark, type Books, type CardChange } from "./deck-api";

export function useDeck(runId: string) {
  const [books, setBooks] = useState<Books | null>(null);
  const [problem, setProblem] = useState<"load" | "save" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let left = false;
    void fetchCards(runId).then((loaded) => {
      if (left) return;
      if (loaded) setBooks(loaded);
      else setProblem("load");
    });
    return () => void (left = true);
  }, [runId, attempt]);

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
    setProblem(null);
    change(card.workId, fields);
    if (await saveMark(card.workId, fields)) return;
    const { saved, notForMe, status } = card;
    change(card.workId, { saved, notForMe, status });
    setProblem("save");
  }

  const reload = () => {
    setProblem(null);
    setAttempt((n) => n + 1);
  };
  const current = books ? nextCard(books.cards, books.genres) : null;
  return { books, current, problem, mark, reload };
}
