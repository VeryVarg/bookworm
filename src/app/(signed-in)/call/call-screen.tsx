"use client";

import { useState } from "react";
import { Icon } from "@/components/art";
import Orb from "@/components/orb";
import LiveCallView from "./live-call-view";
import { runToShow } from "./search-loop";
import SearchView from "./search-view";
import DeckView from "./deck-view";
import { useCall, type Phase } from "./use-call";
import type { CallIds } from "./voice-session";

type Screen = Readonly<{ lead: string; accent: string; note: string; action: string | null }>;

const IDLE: Screen = {
  lead: "What should you",
  accent: "read next?",
  note: "Four short questions about your mood, and what you enjoyed or put down.",
  action: "Let’s talk",
};

const SCREENS: Partial<Record<Phase, Screen>> = {
  done: {
    lead: "That’s",
    accent: "all I need",
    note: "Your answers are saved.",
    action: "Call again",
  },
  dropped: {
    lead: "The call",
    accent: "dropped",
    note: "Carry on where you left off. This works for 30 minutes.",
    action: "Carry on",
  },
};

const PROBLEMS: Partial<Record<Phase, string>> = {
  busy: "Bookworm is busy, try again in a minute",
  mic_blocked:
    "Bookworm can’t hear you. Allow the microphone for this site in your browser settings, then try again.",
  failed: "The call didn’t go through. Check your internet and try again.",
};

const LIMIT_REACHED = "You’ve used today’s 3 searches. You can talk again, but new books come tomorrow.";

type Props = CallIds &
  Readonly<{ unfinishedRun: string | null; lastBooksRun: string | null; searchesLeft: number }>;

export default function CallScreen({ unfinishedRun, lastBooksRun, searchesLeft, ...ids }: Props) {
  const call = useCall(ids);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [openRun, setOpenRun] = useState<string | null>(null);
  const [shownRun, setShownRun] = useState<string | null>(null);
  // Once its books are on screen a search stays there, though it is no longer unfinished.
  const [followed, setFollowed] = useState<string | null>(null);
  if (call.phase === "live") return <LiveCallView call={call} />;

  // A search left running, for example by a locked phone, is picked up on return.
  const latest = call.search?.runId;
  const isIdle = call.phase === "idle";
  const runId =
    followed ?? runToShow({ idle: isIdle, found: latest, unfinished: unfinishedRun, dismissed });
  if (openRun) {
    return <DeckView key={openRun} runId={openRun} onCallAgain={() => setOpenRun(null)} />;
  }
  if (runId) {
    const leave = () => {
      setDismissed(runId);
      setFollowed(null);
    };
    const keep = () => {
      setShownRun(runId);
      setFollowed(runId);
    };
    return <SearchView key={runId} runId={runId} onBooks={keep} onCallAgain={leave} />;
  }
  const lastBooks = shownRun ?? lastBooksRun;

  const wasLeft = dismissed !== null && (latest ?? unfinishedRun) === dismissed;
  const usedUp = call.search?.limited || (call.phase === "idle" && searchesLeft === 0);
  const screen = (wasLeft ? undefined : SCREENS[call.phase]) ?? IDLE;
  const problem = PROBLEMS[call.phase];
  return (
    <>
      <Orb />
      <h1>
        {screen.lead} <em>{screen.accent}</em>
      </h1>
      <p className="soft">{screen.note}</p>
      {screen.action && (
        <button className="button" type="button" onClick={call.start}>
          {screen.action}
          <Icon name="arrow" />
        </button>
      )}
      {lastBooks && (
        <button className="button light" type="button" onClick={() => setOpenRun(lastBooks)}>
          See last books
        </button>
      )}
      {usedUp && <p className="soft">{LIMIT_REACHED}</p>}
      {problem && (
        <p className="alert" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}
