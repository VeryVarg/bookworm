import { useState, type ReactNode } from "react";
import BookCover, { coverUrl } from "@/components/book-cover";
import type { Card } from "@/features/recommendations/deck";

type Props = Readonly<{ card: Card; children?: ReactNode }>;

/** The whole cover on a blurred copy of itself, with whatever sits over the bottom. */
export default function CardFace({ card, children }: Props) {
  // Blurring a "no image" picture gives a muddy card, so such a card stays plain.
  const [isBlank, setBlank] = useState(false);

  return (
    <>
      {card.coverId !== null && !isBlank && (
        <div
          className="backdrop"
          style={{ backgroundImage: `url(${coverUrl(card.coverId)})` }}
          aria-hidden="true"
        />
      )}
      <div className="card-art">
        <BookCover book={card} onMissing={() => setBlank(true)} />
      </div>
      {children}
    </>
  );
}
