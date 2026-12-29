import { z } from "zod";
import { FIELDS, MAX_TOPIC_WORDS } from "./lists";
import type { Signal } from "./types";

const shape = z.object({
  field: z.string(),
  facet: z.string(),
  value: z.string().trim().min(1).max(200),
  user_said: z.string().trim().min(1),
  strength: z.enum(["hard", "soft"]).catch("soft"),
});

const flatten = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

/** The model chooses these names, so only the list's own entries count. */
const allowedFor = (field: string, facet: string) =>
  Object.hasOwn(FIELDS[field], facet) ? FIELDS[field][facet] : undefined;

/**
 * The model sometimes files a facet under the wrong field. Only an unambiguous one is moved,
 * and never out of "avoid": that would turn "never show me" into something the reader wants.
 */
function rehome(signal: Signal): Signal {
  if (signal.field === "avoid" || allowedFor(signal.field, signal.facet)) return signal;
  const homes = Object.keys(FIELDS).filter((field) => allowedFor(field, signal.facet));
  return homes.length === 1 ? { ...signal, field: homes[0] } : signal;
}

/** Puts a value under our fixed names, or under "other" when it fits no list. */
function place(signal: Signal): Signal {
  const allowed = allowedFor(signal.field, signal.facet);
  if (allowed === "text") {
    if (signal.facet !== "topic") return signal;
    const words = signal.value.split(/\s+/).slice(0, MAX_TOPIC_WORDS);
    return { ...signal, value: words.join(" ") };
  }
  const value = signal.value.toLowerCase();
  if (allowed?.includes(value)) return { ...signal, value };
  return { ...signal, facet: "other" };
}

/** Code's check on the model: known fields only, and only words the user really said. */
export function cleanSignals(raw: unknown, line: string): Signal[] {
  if (!Array.isArray(raw)) return [];
  const heard = flatten(line);
  return raw.flatMap((item) => {
    const parsed = shape.safeParse(item);
    if (!parsed.success || !Object.hasOwn(FIELDS, parsed.data.field)) return [];
    if (!heard.includes(flatten(parsed.data.user_said))) return [];
    return [place(rehome(parsed.data))];
  });
}
