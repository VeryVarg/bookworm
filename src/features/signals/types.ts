export type Strength = "hard" | "soft";

/** One fact the user said, under our fixed names. */
export type Signal = Readonly<{
  field: string;
  facet: string;
  value: string;
  user_said: string;
  strength: Strength;
}>;

/** A signal as stored: which question it answered and on which line. */
export type TurnSignal = Signal & Readonly<{ question: number; turn: number }>;

export const ANSWER_STATES = ["answered", "delegated", "skipped", "unclear"] as const;
export type AnswerState = (typeof ANSWER_STATES)[number];

export const LANGUAGES = ["en", "hinglish"] as const;
export type Language = (typeof LANGUAGES)[number];
