/** PRD 5.5 and 5.6: code, not a model, decides where each signal goes. */
import { MAX_TOPIC_WORDS } from "@/features/signals/lists";
import type { Signal } from "@/features/signals/types";

export type Brief = Readonly<{
  choose_freely: boolean;
  want: Readonly<{
    genres: string[];
    topics: string[];
    moods: string[];
    goal: string | null;
    audiobook: boolean;
  }>;
  liked: Readonly<{ titles: string[]; types: string[]; qualities: string[] }>;
  dropped: Readonly<{ titles: string[]; wanted: string[] }>;
}>;

/** `tags` covers content, mood and style, which code matches against a book's tags. */
export type Avoid = Readonly<{
  genres: string[];
  tags: string[];
  soft: string[];
  firmOther: string[];
}>;

const DROP_PHRASES: Readonly<Record<string, string>> = {
  slow_start: "gripping from the first page",
  saggy_middle: "keeps momentum throughout",
  repetitive: "concise, no filler",
  hard_to_read: "easy to read",
  weak_characters: "strong characters",
  too_dark: "lighter tone",
};

const words = (value: string) => value.replaceAll("_", " ");
const unique = (values: string[]) => [...new Set(values)];

/** Without a facet, values filed under "other" are left out: they are unlisted text. */
const picker = (signals: readonly Signal[]) => (field: string, facet?: string) =>
  unique(
    signals
      .filter((s) => s.field === field && (facet ? s.facet === facet : s.facet !== "other"))
      .map((s) => s.value),
  );

export function buildBrief(signals: readonly Signal[], delegated: boolean): Brief {
  const pick = picker(signals);
  const want = {
    genres: pick("want_now", "genre"),
    topics: pick("want_now", "topic"),
    moods: pick("want_now", "mood"),
    goal: pick("want_now", "goal").at(-1) ?? null,
    audiobook: pick("format_context", "format").includes("audiobook"),
  };
  const liked = {
    titles: pick("liked_item", "title"),
    types: pick("liked_item", "type"),
    qualities: pick("why_tags").map(words),
  };
  const phrases = pick("drop_reason", "taste").flatMap((reason) => DROP_PHRASES[reason] ?? []);
  const dropped = {
    titles: pick("dropped_item", "title"),
    wanted: [...phrases, ...pick("drop_reason", "expected").map(words)],
  };
  const somethingToSearch = [
    want.genres, want.topics, want.moods, liked.titles, liked.qualities, dropped.wanted,
  ].some((list) => list.length > 0);
  const empty = !somethingToSearch && !want.goal && !want.audiobook;
  return { choose_freely: delegated || empty, want, liked, dropped };
}

/** Books the reader already named are never shown back to them. */
export const neverShow = (signals: readonly Signal[]) => {
  const pick = picker(signals);
  return unique([...pick("liked_item", "title"), ...pick("dropped_item", "title")]);
};

/** Unlisted wording is the user's own, so only a few words of it are ever sent on. */
const shortened = (signal: Signal): Signal =>
  signal.facet === "other"
    ? { ...signal, value: signal.value.split(/\s+/).slice(0, MAX_TOPIC_WORDS).join(" ") }
    : signal;

export function buildAvoid(signals: readonly Signal[]): Avoid {
  const avoided = signals.filter((s) => s.field === "avoid").map(shortened);
  const firm = avoided.filter((s) => s.strength === "hard");
  const tagged = firm.filter((s) => ["content", "mood", "style"].includes(s.facet));
  return {
    genres: unique(firm.filter((s) => s.facet === "genre").map((s) => s.value)),
    tags: unique(tagged.map((s) => s.value)),
    soft: unique(avoided.filter((s) => s.strength === "soft").map((s) => `${s.facet}: ${s.value}`)),
    firmOther: unique(firm.filter((s) => s.facet === "other").map((s) => s.value)),
  };
}
