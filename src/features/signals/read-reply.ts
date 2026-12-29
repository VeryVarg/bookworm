import { z } from "zod";
import { askJson, type JsonRequest } from "@/lib/llm";
import { buildMessages } from "./prompt";
import { ANSWER_STATES, LANGUAGES, type TurnSignal } from "./types";
import { cleanSignals } from "./validate";

const output = z.object({
  question: z.number().int().min(1).max(4),
  signals: z.array(z.unknown()),
  answer_state: z.enum(ANSWER_STATES),
  language: z.enum(LANGUAGES).catch("en"),
});

async function ask(request: JsonRequest) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) throw new Error("SARVAM_API_KEY is not set");
  const first = output.safeParse(await askJson(request, { apiKey }));
  if (first.success) return first.data;
  return output.parse(await askJson(request, { apiKey }));
}

/** What one reply means: its question, its checked signals and how it was answered. */
export async function readReply(input: {
  botLine: string;
  reply: string;
  soFar: readonly TurnSignal[];
}) {
  const [system, user] = buildMessages(input);
  const result = await ask({ system: system.content, user: user.content });
  return { ...result, signals: cleanSignals(result.signals, input.reply) };
}
