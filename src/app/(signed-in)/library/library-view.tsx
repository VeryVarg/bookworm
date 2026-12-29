"use client";

import { useState } from "react";
import { BookStack } from "@/components/art";
import { SHELF_NAMES, SHELVES, type Shelf } from "@/features/library/shelves";
import ShelfBook from "./shelf-book";
import { useLibrary } from "./use-library";

export default function LibraryView() {
  const { books, problem, isMoving, move, saveNote, reload } = useLibrary();
  const [shelf, setShelf] = useState<Shelf>("saved");
  const [openId, setOpenId] = useState<string | null>(null);
  // Notes being typed are kept here, so closing a book does not throw them away.
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});

  if (!books) {
    if (problem !== "load") return <p className="soft">Getting your books…</p>;
    return (
      <>
        <p className="alert" role="alert">
          Your books didn’t load. Check your internet.
        </p>
        <button className="button" type="button" onClick={reload}>
          Try again
        </button>
      </>
    );
  }
  const shown = books.filter((book) => book.shelf === shelf);

  return (
    <div className="library">
      <h1>
        My <em>books</em>
      </h1>
      <div className="pills" role="group" aria-label="Lists">
        {SHELVES.map((name) => (
          <button key={name} type="button" aria-pressed={shelf === name} onClick={() => setShelf(name)}>
            {SHELF_NAMES[name]}
          </button>
        ))}
      </div>
      {problem === "save" && (
        <p className="alert" role="alert">
          That didn’t save. Check your internet and try again.
        </p>
      )}
      {shown.length === 0 && (
        <>
          <BookStack />
          <p className="soft">Nothing here yet</p>
        </>
      )}
      <ul className="shelf">
        {shown.map((book) => (
          <ShelfBook
            key={book.workId}
            book={book}
            isOpen={openId === book.workId}
            onToggle={() => setOpenId(openId === book.workId ? null : book.workId)}
            isMoving={isMoving}
            draft={drafts[book.workId] ?? book.note}
            onDraft={(text) => setDrafts((all) => ({ ...all, [book.workId]: text }))}
            onMove={(to) => {
              // Follow the book to its new list, and back again if it could not move.
              setShelf(to);
              void move(book, to).then((isSaved) => {
                if (!isSaved) setShelf(book.shelf);
              });
            }}
            onNote={(note) => void saveNote(book, note)}
          />
        ))}
      </ul>
    </div>
  );
}
