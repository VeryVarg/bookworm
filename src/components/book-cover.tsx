"use client";

import { useState } from "react";

/** Open Library sends a tiny "no image" picture for some covers. */
const MIN_COVER_WIDTH = 100;

const SIZES = { full: "cover full-cover", thumb: "cover thumb-cover" } as const;

export const coverUrl = (coverId: number) =>
  `https://covers.openlibrary.org/b/id/${coverId}-L.jpg?default=false`;

type Props = Readonly<{
  book: Readonly<{ title: string; coverId: number | null }>;
  size?: keyof typeof SIZES;
  /** Called when the picture turns out not to be a real cover. */
  onMissing?: () => void;
}>;

/** The book's cover, or its title on a plain spine when there is no picture. */
export default function BookCover({ book, size = "full", onMissing }: Props) {
  const [isMissing, setIsMissing] = useState(false);
  const setMissing = () => {
    setIsMissing(true);
    onMissing?.();
  };
  const className = SIZES[size];

  if (book.coverId === null || isMissing) {
    return (
      <div className={`${className} blank-cover`} aria-hidden="true">
        {book.title}
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      src={coverUrl(book.coverId)}
      alt=""
      draggable={false}
      onError={setMissing}
      onLoad={(event) => {
        if (event.currentTarget.naturalWidth < MIN_COVER_WIDTH) setMissing();
      }}
    />
  );
}
