const PASSED = new Set(["answered", "delegated", "skipped"]);

export type AskedTurn = Readonly<{
  speaker: "user" | "bot";
  question?: number;
  answer_state?: string;
}>;

/** The first question the user has not got past. 5 means all four are done. */
export function nextQuestion(turns: readonly AskedTurn[]): number {
  const passed = turns
    .filter((turn) => turn.speaker === "user" && PASSED.has(turn.answer_state ?? ""))
    .map((turn) => turn.question ?? 0);
  return Math.max(0, ...passed) + 1;
}
