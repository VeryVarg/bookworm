"use client";

import { useState } from "react";
import type { Card } from "@/features/recommendations/deck";

/** Open Library sends a tiny "no image" picture for some covers. */
const MIN_COVER_WIDTH = 100;

type Props = Readonly<{ card: Card; isSmall?: boolean }>;

/** The book's cover, or its title on a plain spine when there is no picture. */
export default function BookCover({ card, isSmall }: Props) {
  const [isMissing, setMissing] = useState(false);
  const size = isSmall ? "cover small-cover" : "cover";

  if (card.coverId === null || isMissing) {
    return (
      <div className={`${size} blank-cover`} aria-hidden="true">
        {card.title}
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={size}
      src={`https://covers.openlibrary.org/b/id/${card.coverId}-L.jpg?default=false`}
      alt=""
      draggable={false}
      onError={() => setMissing(true)}
      onLoad={(event) => {
        if (event.currentTarget.naturalWidth < MIN_COVER_WIDTH) setMissing(true);
      }}
    />
  );
}
