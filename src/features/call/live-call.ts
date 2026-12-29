import type { EndReason } from "./call-input";

export const CLOSING_LINE =
  "Great, I'm finding your books now. They'll show up on your screen.";
export const MAX_CALL_SECONDS = 10 * 60;

/** The four questions of PRD section 7.1. */
export const QUESTIONS = [
  "What would you enjoy reading next?",
  "What's a book you've enjoyed lately?",
  "Was there a book you were excited about but ended up putting down?",
  "Anything you'd like me to steer clear of?",
] as const;

/** Voice peaks run far higher than the agent's faint background noise. */
const SPEECH_PEAK = 6000;
const COUNTDOWN_SECONDS = 60;
/** The app starts its clock a moment after the voice service starts its own. */
const CLOCK_SLACK_SECONDS = 5;

const plain = (text: string) => text.toLowerCase().replace(/’/g, "'");

export const saysClosingLine = (text: string) =>
  plain(text).includes("finding your books now");

export function endReason(call: {
  closingSaid: boolean;
  userEnded: boolean;
  seconds: number;
}): EndReason {
  if (call.closingSaid) return "closing_line";
  if (call.userEnded) return "user_end";
  const timeIsUp = call.seconds >= MAX_CALL_SECONDS - CLOCK_SLACK_SECONDS;
  return timeIsUp ? "time_limit" : "connection_lost";
}

/** Whether a piece of the agent's audio (16-bit, base64) holds a voice. */
export function isSpeech(base64: string): boolean {
  const bytes = atob(base64);
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const unsigned = bytes.charCodeAt(i) | (bytes.charCodeAt(i + 1) << 8);
    const sample = unsigned > 32767 ? unsigned - 65536 : unsigned;
    if (Math.abs(sample) > SPEECH_PEAK) return true;
  }
  return false;
}

export function timeLeft(elapsed: number): string | null {
  const left = MAX_CALL_SECONDS - elapsed;
  if (left > COUNTDOWN_SECONDS) return null;
  return `${Math.max(left, 0)} ${left === 1 ? "second" : "seconds"} left`;
}

/** What Bookworm says first when a dropped call is picked up again. */
export const resumeGreeting = (startQuestion: number): string | null =>
  startQuestion > 1 ? `Welcome back. ${QUESTIONS[startQuestion - 1]}` : null;
