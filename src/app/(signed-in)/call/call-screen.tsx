"use client";

import { Icon } from "@/components/art";
import Orb from "@/components/orb";
import LiveCallView from "./live-call-view";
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
    note: "Your answers are saved. Book suggestions are what we build next.",
    action: null,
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

export default function CallScreen(ids: CallIds) {
  const call = useCall(ids);
  if (call.phase === "live") return <LiveCallView call={call} />;

  const screen = SCREENS[call.phase] ?? IDLE;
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
      {problem && (
        <p className="alert" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}
