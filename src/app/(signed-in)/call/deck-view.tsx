"use client";

import { useState } from "react";
import { BookStack } from "@/components/art";
import { upcomingCard } from "@/features/recommendations/deck";
import BookCard from "./book-card";
import BookDetails from "./book-details";
import type { CardChange } from "./deck-api";
import { useDeck } from "./use-deck";
import "./deck.css";

type Props = Readonly<{ runId: string; onCallAgain: () => void }>;

function End({ isEmpty, onCallAgain }: Readonly<{ isEmpty: boolean; onCallAgain: () => void }>) {
  return (
    <>
      <BookStack />
      <h1>
        {isEmpty ? "No new books" : "That’s all"} <em>{isEmpty ? "this time" : "for now"}</em>
      </h1>
      <p className="soft">Talk to Bookworm again for more.</p>
      <button className="button" type="button" onClick={onCallAgain}>
        Call again
      </button>
    </>
  );
}

/** The search's books, one card at a time. */
export default function DeckView({ runId, onCallAgain }: Props) {
  const { books, current, problem, mark, reload } = useDeck(runId);
  const [openId, setOpenId] = useState<string | null>(null);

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
  if (!current) return <End isEmpty={books.cards.length === 0} onCallAgain={onCallAgain} />;

  const act = (change: CardChange) => () => {
    setOpenId(null);
    void mark(current, change);
  };
  const onSave = act({ saved: true });
  const onRead = act({ status: "finished" });

  return (
    <>
      {openId === current.workId ? (
        <BookDetails card={current} onBack={() => setOpenId(null)} onRead={onRead} onSave={onSave} />
      ) : (
        <BookCard
          key={current.workId}
          card={current}
          next={upcomingCard(books.cards, books.genres)}
          onPass={act({ notForMe: true })}
          onOpen={() => setOpenId(current.workId)}
          onRead={onRead}
          onSave={onSave}
        />
      )}
      {problem === "save" && (
        <p className="alert" role="alert">
          That didn’t save. Check your internet and try again.
        </p>
      )}
    </>
  );
}
