import type { Db } from "mongodb";
import type { AnswerState, TurnSignal } from "@/features/signals/types";
import type { TurnInput } from "./call-input";

const DUPLICATE_KEY = 11000;
/** Shorter lines, such as "Yes please", can begin a later, separate answer by chance. */
const MIN_REPEATED_WORDS = 3;

export type Turn = Readonly<{
  call_id: string;
  n: number;
  speaker: "user" | "bot";
  text: string;
  question?: number;
  answer_state?: AnswerState;
  signals: TurnSignal[];
  extracted: boolean;
  /** How many times the extractor has tried this line. */
  attempts?: number;
}>;

export const turnsOf = (db: Db) => db.collection<Turn>("turns");

// Keyed by name: the driver hands out a new Db object on every call.
const indexed = new Set<string>();

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

function carriesOn(longer: string, shorter: string) {
  const start = wordsOf(shorter);
  const all = wordsOf(longer);
  return start.length >= MIN_REPEATED_WORDS && start.every((word, i) => all[i] === word);
}

/**
 * When the user talks on, the voice service sends their whole answer again, longer.
 * The shorter copy goes, with Bookworm's cut-off reply to it.
 */
async function removeShorterCopy(db: Db, callId: string, line: TurnInput) {
  const previous = await turnsOf(db).findOne(
    { call_id: callId, speaker: "user", n: { $lt: line.n } },
    { sort: { n: -1 } },
  );
  if (!previous || !carriesOn(line.text, previous.text)) return;
  await turnsOf(db).deleteMany({ call_id: callId, n: { $gte: previous.n, $lt: line.n } });
}

/** Saves one line. False when this line number is already there. */
export async function addTurn(db: Db, callId: string, line: TurnInput): Promise<boolean> {
  if (!indexed.has(db.databaseName)) {
    await turnsOf(db).createIndex({ call_id: 1, n: 1 }, { unique: true });
    indexed.add(db.databaseName);
  }
  try {
    // Only the user's lines are waiting for the extractor.
    const extracted = line.speaker === "bot";
    await turnsOf(db).insertOne({ call_id: callId, ...line, signals: [], extracted });
    if (line.speaker === "user") await removeShorterCopy(db, callId, line);
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === DUPLICATE_KEY) return false;
    throw error;
  }
}

export const listTurns = (db: Db, callId: string) =>
  turnsOf(db).find({ call_id: callId }).sort({ n: 1 }).toArray();
