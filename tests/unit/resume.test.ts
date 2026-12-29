import { describe, expect, test } from "vitest";
import { nextQuestion } from "@/features/call/resume";

const user = (question: number, answer_state: string) => ({
  speaker: "user" as const,
  question,
  answer_state,
});

describe("nextQuestion", () => {
  test("starts at question 1 when nothing was said", () => {
    expect(nextQuestion([])).toBe(1);
  });

  test("moves past a question that was answered, delegated or skipped", () => {
    expect(nextQuestion([user(1, "answered")])).toBe(2);
    expect(nextQuestion([user(1, "answered"), user(2, "delegated")])).toBe(3);
    expect(nextQuestion([user(3, "skipped")])).toBe(4);
  });

  test("stays on a question whose answer was unclear", () => {
    expect(nextQuestion([user(1, "answered"), user(2, "unclear")])).toBe(2);
  });

  test("reports 5 once question 4 is done", () => {
    expect(nextQuestion([user(4, "answered")])).toBe(5);
  });

  test("ignores lines the extractor has not read yet", () => {
    expect(nextQuestion([{ speaker: "user" }, { speaker: "bot" }])).toBe(1);
  });
});
