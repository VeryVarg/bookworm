import { useEffect, useState } from "react";
import { changeFor, type LibraryBook, type Shelf } from "@/features/library/shelves";
import { saveMark } from "../call/deck-api";

async function fetchLibrary(): Promise<LibraryBook[] | null> {
  try {
    const response = await fetch("/api/library", { signal: AbortSignal.timeout(20_000) });
    const reply = await response.json();
    return reply.ok ? reply.data.books : null;
  } catch {
    return null;
  }
}

export function useLibrary() {
  const [books, setBooks] = useState<LibraryBook[] | null>(null);
  const [problem, setProblem] = useState<"load" | "save" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isMoving, setMoving] = useState(false);

  useEffect(() => {
    let left = false;
    void fetchLibrary().then((loaded) => {
      if (left) return;
      if (loaded) setBooks(loaded);
      else setProblem("load");
    });
    return () => void (left = true);
  }, [attempt]);

  const change = (workId: string, fields: Partial<LibraryBook>) =>
    setBooks(
      (current) =>
        current?.map((book) => (book.workId === workId ? { ...book, ...fields } : book)) ?? null,
    );

  /**
   * Moves the book at once, and puts it back if the move could not be saved.
   * One move at a time, so a slow failure cannot undo a later one.
   */
  async function move(book: LibraryBook, shelf: Shelf): Promise<boolean> {
    setProblem(null);
    setMoving(true);
    change(book.workId, { shelf });
    const isSaved = await saveMark(book.workId, changeFor(shelf));
    if (!isSaved) {
      change(book.workId, { shelf: book.shelf });
      setProblem("save");
    }
    setMoving(false);
    return isSaved;
  }

  async function saveNote(book: LibraryBook, note: string) {
    setProblem(null);
    const isSaved = await saveMark(book.workId, { note });
    if (isSaved) change(book.workId, { note });
    else setProblem("save");
    return isSaved;
  }

  const reload = () => {
    setProblem(null);
    setAttempt((n) => n + 1);
  };
  return { books, problem, isMoving, move, saveNote, reload };
}
