import { useEffect, useState } from "react";

export type Hint = "right" | "left" | "down" | "save";

const STEPS: readonly Readonly<{ move: Hint; label: string }>[] = [
  { move: "right", label: "Swipe right for details" },
  { move: "left", label: "Swipe left: not for me" },
  { move: "down", label: "Swipe down: already read" },
  { move: "save", label: "Tap the heart to save" },
];
const STEP_MS = 1300;
const SEEN_KEY = "bookworm.swipeHint";

/** Storage can be blocked (some private modes); then the hint is simply not shown. */
function isFirstTime() {
  try {
    return window.localStorage.getItem(SEEN_KEY) === null;
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    window.localStorage.setItem(SEEN_KEY, "seen");
  } catch {
    // Without storage the lesson may play again, which does no harm.
  }
}

/** Plays the four moves once on this phone, the first time a card is shown. */
export function useSwipeHint() {
  const [index, setIndex] = useState(() => (isFirstTime() ? 0 : STEPS.length));
  const step = STEPS[index] ?? null;
  const isPlaying = step !== null;

  useEffect(() => {
    if (!isPlaying) return;
    markSeen();
    const timer = window.setInterval(() => setIndex((i) => i + 1), STEP_MS);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  /** Any touch on the card ends the lesson. */
  const stop = () => setIndex(STEPS.length);
  return { step, stop };
}
