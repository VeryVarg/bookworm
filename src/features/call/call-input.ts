import { z } from "zod";

const MAX_LINES = 2000;
const MAX_LINE_LENGTH = 4000;

export const turnInput = z.object({
  n: z.number().int().min(1).max(MAX_LINES),
  speaker: z.enum(["user", "bot"]),
  text: z.string().trim().min(1).max(MAX_LINE_LENGTH),
});
export type TurnInput = z.infer<typeof turnInput>;

export const interactionInput = z.object({
  sarvamInteractionId: z.string().trim().min(1).max(200),
});

export const endInput = z.object({
  reason: z.enum(["closing_line", "time_limit", "user_end", "connection_lost"]),
});
export type EndReason = z.infer<typeof endInput>["reason"];
