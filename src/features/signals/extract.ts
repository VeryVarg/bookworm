import { ObjectId, type Db } from "mongodb";
import { callsOf } from "@/features/call/calls";
import { QUESTIONS } from "@/features/call/live-call";
import { listTurns, turnsOf, type Turn } from "@/features/call/turns";
import { mergeSignals } from "./merge";
import { readReply } from "./read-reply";

/** Each try is a paid model call, so a line that keeps failing is left alone. */
const MAX_ATTEMPTS = 3;

/** Counts a try before making it. False when the line has had its share. */
async function claim(db: Db, line: Turn, limit: number) {
  const { modifiedCount } = await turnsOf(db).updateOne(
    { call_id: line.call_id, n: line.n, extracted: false, attempts: { $not: { $gte: limit } } },
    { $inc: { attempts: 1 } },
  );
  return modifiedCount > 0;
}

async function readLine(db: Db, turns: readonly Turn[], line: Turn) {
  const earlier = turns.filter((turn) => turn.n < line.n);
  const result = await readReply({
    // The greeting is never sent as a transcript line, and it asks question 1.
    botLine: earlier.filter((turn) => turn.speaker === "bot").at(-1)?.text ?? QUESTIONS[0],
    reply: line.text,
    soFar: mergeSignals(earlier.flatMap((turn) => turn.signals)),
  });

  const signals = result.signals.map((signal) => ({
    ...signal,
    question: result.question,
    turn: line.n,
  }));
  const { question, answer_state, language } = result;
  await turnsOf(db).updateOne(
    { call_id: line.call_id, n: line.n },
    { $set: { question, answer_state, signals, extracted: true } },
  );
  if (language === "hinglish") {
    await callsOf(db).updateOne({ _id: new ObjectId(line.call_id) }, { $set: { language } });
  }
}

/**
 * Reads the signals in a call's unread user lines, oldest first. A line that fails
 * stays unread, to be tried again when the call ends.
 */
export async function extractPending(
  db: Db,
  callId: string,
  only?: number,
  limit = MAX_ATTEMPTS,
) {
  const turns = await listTurns(db, callId);
  const unread = turns.filter(
    (turn) => !turn.extracted && (only === undefined || turn.n === only),
  );
  for (const line of unread) {
    try {
      if (await claim(db, line, limit)) await readLine(db, await listTurns(db, callId), line);
    } catch (error) {
      // The message holds a status or a kind of error, never what the user said.
      const reason = error instanceof Error ? error.message.slice(0, 80) : "unknown";
      console.error(`Signals not read for line ${line.n}: ${reason}`);
    }
  }
}

const CATCH_UP_MS = 8_000;

/** Reads what a broken-off call left unread, so that it resumes at the right question. */
export async function readUnfinished(db: Db, userId: string) {
  const [latest] = await callsOf(db)
    .find({ user_id: userId })
    .sort({ live_since: -1 })
    .limit(1)
    .toArray();
  if (!latest || latest.status === "ended") return;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise((resolve) => (timer = setTimeout(resolve, CATCH_UP_MS)));
  try {
    await Promise.race([extractPending(db, String(latest._id)), limit]);
  } finally {
    clearTimeout(timer);
  }
}
