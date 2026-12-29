/** Adds user lines the phone failed to send, from Sarvam's own transcript (PRD section 6). */
import { ObjectId, type Db } from "mongodb";
import { callsOf } from "@/features/call/calls";
import { listTurns, turnsOf, type Turn } from "@/features/call/turns";
import { readSarvamSettings, type SarvamSettings } from "@/lib/settings";

const BASE_URL = "https://apps.sarvam.ai/api/analytics/v1";
const TIMEOUT_MS = 10_000;

type Message = Readonly<{ role?: string; content?: string }>;

const plain = (text: string) =>
  (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).join(" ");

async function fetchMessages(settings: SarvamSettings, interactionId: string): Promise<Message[]> {
  const { orgId, workspaceId, appId, apiKey } = settings;
  const path = [orgId, workspaceId, appId, "transcripts", interactionId].map(encodeURIComponent);
  const response = await fetch(`${BASE_URL}/${path.join("/")}`, {
    headers: { "X-API-Key": apiKey },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Transcript failed: ${response.status}`);
  return ((await response.json()) as { messages?: Message[] }).messages ?? [];
}

/**
 * The lines the call record lacks, each numbered to sit after the line before it.
 * A line is present if a saved one holds the same words or a longer version of them.
 */
export function missingLines(messages: readonly Message[], saved: readonly Turn[]) {
  const mine = saved.filter((turn) => turn.speaker === "user");
  const taken = new Set(saved.map((turn) => turn.n));
  let after = 0;
  let added = 0;
  return messages.flatMap((message) => {
    const words = plain(message.content ?? "");
    if (message.role !== "user" || !words) return [];
    // Padded, so that "no" is not found inside "know".
    const match = mine.find((turn) => ` ${plain(turn.text)} `.includes(` ${words} `));
    if (match) {
      after = match.n;
      added = 0;
      return [];
    }
    do added += 1;
    while (taken.has(after + added / 1000));
    return [{ n: after + added / 1000, text: (message.content as string).slice(0, 2000) }];
  });
}

/** Never fails the search: without the transcript, the saved lines are what there is. */
export async function addMissingLines(db: Db, callId: string): Promise<void> {
  try {
    const settings = readSarvamSettings(process.env);
    if (!settings.ok) return;
    const call = await callsOf(db).findOne({ _id: new ObjectId(callId) });
    for (const interactionId of call?.sarvam_interaction_ids ?? []) {
      const messages = await fetchMessages(settings.value, interactionId);
      for (const line of missingLines(messages, await listTurns(db, callId))) {
        await turnsOf(db).updateOne(
          { call_id: callId, n: line.n },
          { $setOnInsert: { speaker: "user", text: line.text, signals: [], extracted: false } },
          { upsert: true },
        );
      }
    }
  } catch (error) {
    console.error("Transcript not read:", error instanceof Error ? error.message.slice(0, 80) : "unknown");
  }
}
