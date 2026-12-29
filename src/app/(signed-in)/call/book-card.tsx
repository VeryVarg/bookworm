"use client";

import { Icon, type IconName } from "@/components/art";
import type { Card, Swipe } from "@/features/recommendations/deck";
import BookCover from "./book-cover";
import { useSwipe } from "./use-swipe";

const HINTS: Readonly<Record<Swipe, string>> = {
  left: "Not for me",
  right: "Details",
  down: "Already read",
};

type Props = Readonly<{
  card: Card;
  onPass: () => void;
  onOpen: () => void;
  onRead: () => void;
  onSave: () => void;
}>;

const Action = ({ label, icon, onClick }: Readonly<{ label: string; icon: IconName; onClick: () => void }>) => (
  <span className="control">
    <button className="square" type="button" onClick={onClick} aria-label={label}>
      <Icon name={icon} />
    </button>
    {label}
  </span>
);

export default function BookCard({ card, onPass, onOpen, onRead, onSave }: Props) {
  const bySwipe: Record<Swipe, () => void> = { left: onPass, right: onOpen, down: onRead };
  const { drag, pending, handlers } = useSwipe((swipe) => bySwipe[swipe]());
  const transform = `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 30}deg)`;

  return (
    <>
      <article className="card book-card" style={{ transform }} aria-label={card.title} {...handlers}>
        {pending && <span className="swipe-hint">{HINTS[pending]}</span>}
        <BookCover card={card} />
        <h2>{card.title}</h2>
        <p className="author">{card.author}</p>
        <p className="why">{card.whyLine}</p>
      </article>
      <div className="controls">
        <Action label="Not for me" icon="close" onClick={onPass} />
        <Action label="Details" icon="info" onClick={onOpen} />
        <Action label="Save" icon="heart" onClick={onSave} />
      </div>
    </>
  );
}
