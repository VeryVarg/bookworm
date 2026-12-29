"use client";

import { useState, type ReactNode } from "react";
import { BookStack } from "@/components/art";
import { upcomingCard } from "@/features/recommendations/deck";
import BookCard from "./book-card";
import BookDetails from "./book-details";
import type { CardChange } from "./deck-api";
import { useDeck } from "./use-deck";
import "./deck.css";

type Props = Readonly<{
  runId: string;
  onCallAgain: () => void;
  /** While a search is still going: how many books it has, and what to show when they run out. */
  found?: number;
  whenOut?: ReactNode;
}>;

function LoadFailed({ onRetry }: Readonly<{ onRetry: () => void }>) {
  return (
    <>
      <p className="alert" role="alert">
        Your books didn’t load. Check your internet.
      </p>
      <button className="button" type="button" onClick={onRetry}>
        Try again
      </button>
    </>
  );
}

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
export default function DeckView({ runId, onCallAgain, found = 0, whenOut }: Props) {
  const { books, current, isBehind, loadFailed, saveFailed, mark, reload } = useDeck(runId, found);
  const [openId, setOpenId] = useState<string | null>(null);

  const loading = <p className="soft">Getting your books…</p>;
  if (!books) return loadFailed ? <LoadFailed onRetry={reload} /> : loading;
  if (!current) {
    // The end is not announced while books that were found are still on their way.
    if (loadFailed) return <LoadFailed onRetry={reload} />;
    if (isBehind) return whenOut ?? loading;
    return whenOut ?? <End isEmpty={books.cards.length === 0} onCallAgain={onCallAgain} />;
  }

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
          next={upcomingCard(books.cards, books.genres, current)}
          onPass={act({ notForMe: true })}
          onOpen={() => setOpenId(current.workId)}
          onRead={onRead}
          onSave={onSave}
        />
      )}
      {saveFailed && (
        <p className="alert" role="alert">
          That didn’t save. Check your internet and try again.
        </p>
      )}
    </>
  );
}
