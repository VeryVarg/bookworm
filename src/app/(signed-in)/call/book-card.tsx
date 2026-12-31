"use client";

import { useState } from "react";
import { Icon, type IconName } from "@/components/art";
import type { Via } from "@/features/events/tracked-event";
import { swipeLean, type Card, type Swipe } from "@/features/recommendations/deck";
import CardFace from "./card-face";
import { useSwipe } from "./use-swipe";
import { useSwipeHint } from "./use-swipe-hint";

type Exit = "left" | "down" | "save";

const STAMPS: Readonly<Record<Swipe | "save", string>> = {
  left: "Not for me",
  right: "Details",
  down: "Already read",
  save: "Saved",
};
/** Where the card goes as it leaves the deck. */
const EXITS: Readonly<Record<Exit, string>> = {
  left: "translate(-130%, 2rem) rotate(-18deg)",
  down: "translate(0, 120%)",
  save: "translate(130%, -2rem) rotate(18deg)",
};
const EXIT_MS = 220;
/** Shorter drags show no stamp, so a tap does not flash one. */
const STAMP_FROM = 0.2;

/** Lets the card fly off before the action that removes it, unless motion is turned down. */
function useExit() {
  const [exit, setExit] = useState<Exit | null>(null);
  const leave = (to: Exit, then: () => void) => {
    if (exit) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return then();
    setExit(to);
    window.setTimeout(then, EXIT_MS);
  };
  return { exit, leave };
}

type ActionProps = Readonly<{
  label: string;
  icon: IconName;
  tone: string;
  isShown?: boolean;
  onClick: () => void;
}>;

const Action = ({ label, icon, tone, isShown, onClick }: ActionProps) => (
  <button
    className={`round ${tone}${isShown ? " beckon" : ""}`}
    type="button"
    onClick={onClick}
    aria-label={label}
  >
    <Icon name={icon} />
  </button>
);

type Props = Readonly<{
  card: Card;
  next: Card | null;
  onPass: (via: Via) => void;
  onOpen: (via: Via) => void;
  onRead: (via: Via) => void;
  onSave: (via: Via) => void;
}>;

export default function BookCard({ card, next, onPass, onOpen, onRead, onSave }: Props) {
  const { exit, leave } = useExit();
  const pass = (via: Via) => leave("left", () => onPass(via));
  const read = (via: Via) => leave("down", () => onRead(via));
  const save = (via: Via) => leave("save", () => onSave(via));
  // A card already flying off is decided: its details no longer open.
  const open = (via: Via) => {
    if (!exit) onOpen(via);
  };
  const bySwipe: Record<Swipe, () => void> = {
    left: () => pass("swipe"),
    right: () => open("swipe"),
    down: () => read("swipe"),
  };
  const { drag, handlers } = useSwipe((swipe) => bySwipe[swipe]());
  const hint = useSwipeHint();

  const lean = swipeLean(drag.x, drag.y);
  const stamp = exit ?? (lean.strength > STAMP_FROM ? lean.toward : null);
  const dragged = `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 25}deg)`;
  const lesson = hint.step ? ` show-${hint.step.move}` : "";

  return (
    <>
      <div className="deck">
        {next && (
          <div className="deck-card behind" key={next.workId} aria-hidden="true">
            <CardFace card={next} />
          </div>
        )}
        <article
          className={`deck-card book-card${lesson}`}
          style={{ transform: exit ? EXITS[exit] : dragged }}
          aria-label={card.title}
          {...handlers}
          onPointerDownCapture={hint.stop}
        >
          <CardFace card={card}>
            <div className="card-info">
              <h2>{card.title}</h2>
              <p className="card-author">{card.author}</p>
              <p className="card-why">{card.whyLine}</p>
            </div>
          </CardFace>
          {stamp && (
            <span className={`stamp stamp-${stamp}`} style={{ opacity: exit ? 1 : lean.strength }}>
              {STAMPS[stamp]}
            </span>
          )}
          {hint.step && <span className="swipe-hint">{hint.step.label}</span>}
        </article>
      </div>
      <div className="deck-actions">
        <Action label="Not for me" icon="close" tone="pass" onClick={() => pass("button")} />
        <Action label="Details" icon="info" tone="info" onClick={() => open("button")} />
        <Action
          label="Save"
          icon="heart"
          tone="like"
          isShown={hint.step?.move === "save"}
          onClick={() => save("button")}
        />
      </div>
    </>
  );
}
