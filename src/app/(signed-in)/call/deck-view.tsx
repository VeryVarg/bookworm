"use client";

import { useEffect, useState, type ReactNode } from "react";
import { BookStack } from "@/components/art";
import { track } from "@/features/events/track";
import type { CardAction, DetailsAction, Via } from "@/features/events/tracked-event";
import { cardPosition, upcomingCard, type Card } from "@/features/recommendations/deck";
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

/** Counts each book once, when it first becomes the card on screen. */
function useShownCard(runId: string, cards: readonly Card[], current: Card | null) {
  const workId = current?.workId;
  useEffect(() => {
    if (!workId) return;
    track({ name: "card_shown", workId, runId, position: cardPosition(cards) });
    // Only a new card counts: a change to the others is not another showing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, workId]);
}

/** The search's books, one card at a time. */
export default function DeckView({ runId, onCallAgain, found = 0, whenOut }: Props) {
  const { books, current, isBehind, loadFailed, saveFailed, mark, reload } = useDeck(runId, found);
  const [openId, setOpenId] = useState<string | null>(null);
  useShownCard(runId, books?.cards ?? [], current);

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
  const onPass = act({ notForMe: true });
  const onSave = act({ saved: true });
  const onRead = act({ status: "finished" });
  const onBack = () => setOpenId(null);
  const book = { workId: current.workId, runId };
  const onCard = (action: CardAction, then: () => void) => (via: Via) => {
    track({ name: "card_action", ...book, action, via });
    then();
  };
  const onDetails = (action: DetailsAction, then: () => void) => () => {
    track({ name: "details_action", ...book, action });
    then();
  };

  return (
    <>
      {openId === current.workId ? (
        <BookDetails
          card={current}
          onBack={onDetails("back", onBack)}
          onRead={onDetails("already_read", onRead)}
          onSave={onDetails("save", onSave)}
        />
      ) : (
        <BookCard
          key={current.workId}
          card={current}
          next={upcomingCard(books.cards, books.genres, current)}
          onPass={onCard("not_for_me", onPass)}
          onOpen={onCard("details", () => setOpenId(current.workId))}
          onRead={onCard("already_read", onRead)}
          onSave={onCard("save", onSave)}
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
