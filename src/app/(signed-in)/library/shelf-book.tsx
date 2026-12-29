"use client";

import BookCover from "@/components/book-cover";
import { SHELF_NAMES, SHELVES, type LibraryBook, type Shelf } from "@/features/library/shelves";

const MAX_NOTE = 2000;

type NoteProps = Readonly<{
  note: string;
  draft: string;
  onDraft: (text: string) => void;
  onSave: (note: string) => void;
}>;

function Note({ note, draft, onDraft, onSave }: NoteProps) {
  const isKept = draft === note;

  return (
    <>
      <textarea
        className="field note-field"
        aria-label="Private note"
        placeholder="A note only you can see"
        maxLength={MAX_NOTE}
        value={draft}
        onChange={(event) => onDraft(event.target.value)}
      />
      <button
        className="button light"
        type="button"
        disabled={isKept}
        onClick={() => onSave(draft)}
      >
        {isKept && note ? "Note saved" : "Save note"}
      </button>
    </>
  );
}

type Props = Readonly<{
  book: LibraryBook;
  isOpen: boolean;
  isMoving: boolean;
  draft: string;
  onToggle: () => void;
  onDraft: (text: string) => void;
  onMove: (shelf: Shelf) => void;
  onNote: (note: string) => void;
}>;

export default function ShelfBook(props: Props) {
  const { book, isOpen, isMoving, draft, onToggle, onDraft, onMove, onNote } = props;
  return (
    <li className="card shelf-book">
      <button className="shelf-head" type="button" aria-expanded={isOpen} onClick={onToggle}>
        <BookCover book={book} size="thumb" />
        <span>
          <span className="shelf-title">{book.title}</span>
          <span className="author">{book.author}</span>
        </span>
      </button>
      {isOpen && (
        <>
          <div className="pills" role="group" aria-label="Move to">
            {SHELVES.map((shelf) => (
              <button
                key={shelf}
                type="button"
                aria-pressed={book.shelf === shelf}
                disabled={isMoving}
                onClick={() => book.shelf !== shelf && onMove(shelf)}
              >
                {SHELF_NAMES[shelf]}
              </button>
            ))}
          </div>
          <Note note={book.note} draft={draft} onDraft={onDraft} onSave={onNote} />
        </>
      )}
    </li>
  );
}
