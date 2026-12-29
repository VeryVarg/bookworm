"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/art";
import Orb from "@/components/orb";
import DeckView from "./deck-view";
import { keepAwake } from "./keep-awake";
import { runSearch, type GenreProgress, type SearchStatus } from "./search-loop";

function useSearch(runId: string) {
  const [status, setStatus] = useState<SearchStatus | null>(null);
  const [outcome, setOutcome] = useState<"searching" | "done" | "failed">("searching");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let left = false;
    void runSearch(runId, attempt > 0, setStatus, () => left).then((result) => {
      if (!left && result !== "stopped") setOutcome(result);
    });
    return () => void (left = true);
  }, [runId, attempt]);

  // A search takes minutes and nobody touches the screen, so the phone would lock itself,
  // and the phone is what starts each step.
  useEffect(() => (outcome === "searching" ? keepAwake() : undefined), [outcome]);

  const retry = () => {
    setOutcome("searching");
    // Shown as waiting at once, not as failed until the step ends.
    setStatus(
      (current) =>
        current && {
          done: false,
          genres: current.genres.map((g) => (g.canRetry ? { ...g, status: "waiting" } : g)),
        },
    );
    setAttempt((n) => n + 1);
  };
  return { status, outcome, retry };
}

const Heading = ({ lead, accent }: Readonly<{ lead: string; accent: string }>) => (
  <h1>
    {lead} <em>{accent}</em>
  </h1>
);

function headline(outcome: string, genres: GenreProgress[], hasBooks: boolean) {
  const isDone = outcome === "done";
  const broke = isDone && genres.some((genre) => genre.status === "failed");
  if (outcome === "failed" || broke) {
    const note = "Check your internet, then try again.";
    return { lead: "The search", accent: "stopped", note };
  }
  if (!isDone && hasBooks) {
    return { lead: "Finding more", accent: "books", note: "A few more are on the way." };
  }
  if (!isDone) {
    const note = "Reading what readers say. This takes a few minutes.";
    return { lead: "Finding your", accent: "books", note };
  }
  return { lead: "I couldn’t find a", accent: "strong match", note: "" };
}

/** Planning is the first of the steps; each genre searched is one more. */
function Progress({ genres }: Readonly<{ genres: GenreProgress[] }>) {
  const searched = genres.filter((g) => g.status !== "waiting" && g.status !== "running").length;
  const done = genres.length ? (1 + searched) / (1 + genres.length) : 0;
  const percent = Math.round(Math.max(done, 0.08) * 100);
  return (
    <div className="progress" role="progressbar" aria-label="Search progress" aria-valuenow={percent}>
      <span style={{ width: `${percent}%` }} />
    </div>
  );
}

type ScreenProps = ReturnType<typeof useSearch> &
  Readonly<{ found: number; onCallAgain: () => void }>;

/** What shows while there is no card to show. */
function Searching({ status, outcome, retry, found, onCallAgain }: ScreenProps) {
  const genres = status?.genres ?? [];
  const isSearching = outcome === "searching";
  const { lead, accent, note } = headline(outcome, genres, found > 0);
  const needsRetry =
    outcome === "failed" || (outcome === "done" && genres.some((genre) => genre.canRetry));

  return (
    <>
      <Orb variant={isSearching ? "speaking" : ""} />
      <Heading lead={lead} accent={accent} />
      <p className="soft" aria-live="polite">
        {note}
      </p>
      {isSearching && <Progress genres={genres} />}
      {needsRetry && (
        <button className="button" type="button" onClick={retry}>
          Retry
          <Icon name="arrow" />
        </button>
      )}
      {!isSearching && (
        <button className="button light" type="button" onClick={onCallAgain}>
          Call again
        </button>
      )}
    </>
  );
}

type Props = Readonly<{ runId: string; onBooks: () => void; onCallAgain: () => void }>;

/** A search on screen: its cards from the first one found, while it goes on behind them. */
export default function SearchView({ runId, onBooks, onCallAgain }: Props) {
  const search = useSearch(runId);
  const found = search.status?.genres.reduce((sum, genre) => sum + genre.books, 0) ?? 0;

  const hasBooks = found > 0;
  useEffect(() => {
    if (hasBooks) onBooks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasBooks]);

  const searching = <Searching {...search} found={found} onCallAgain={onCallAgain} />;
  if (!hasBooks) return searching;
  return (
    <DeckView
      runId={runId}
      found={found}
      onCallAgain={onCallAgain}
      whenOut={search.outcome === "done" ? undefined : searching}
    />
  );
}
