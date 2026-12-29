/** The fields and allowed values of PRD sections 5.3 and 5.4. */
import { ANSWER_STATES } from "./types";

const MOOD = [
  "adventurous", "challenging", "dark", "emotional", "funny", "hopeful", "informative",
  "inspiring", "lighthearted", "mysterious", "reflective", "relaxing", "sad", "tense",
];
const PACE = ["slow", "medium", "fast"];
const FOCUS = ["plot", "character", "ideas", "world"];
const STYLE = [
  "simple_language", "rich_writing", "dense", "sharp_dialogue", "clear_examples",
  "short_chapters", "repetitive",
];
const CONTENT = [
  "violence_gore", "sexual_content", "abuse", "self_harm", "death_grief", "substance_use",
  "strong_language", "animal_harm", "religion", "politics",
];
const GENRE = [
  "contemporary_fiction", "classics", "mystery_thriller", "fantasy", "science_fiction",
  "romance", "historical_fiction", "horror", "young_adult", "self_help", "business_money",
  "psychology", "biography_memoir", "history", "science_technology", "health_wellness",
  "philosophy_spirituality",
];
const ITEM_TYPE = ["book", "show", "podcast", "video", "other"];

/** "text" means the user's own words, with no list. */
type Allowed = readonly string[] | "text";

export const FIELDS: Readonly<Record<string, Readonly<Record<string, Allowed>>>> = {
  want_now: { genre: GENRE, topic: "text", mood: MOOD, goal: ["enjoy", "learn", "apply"] },
  format_context: {
    format: ["print", "ebook", "audiobook"],
    situation: ["commute", "bedtime", "work_break", "weekend", "travel", "anytime"],
  },
  time_budget: {
    minutes_per_day: ["under_15", "15_to_45", "over_45"],
    book_length: ["short", "medium", "long"],
  },
  liked_item: { title: "text", type: ITEM_TYPE, acted_on_it: ["yes", "no"] },
  why_tags: { mood: MOOD, pace: PACE, focus: FOCUS, style: STYLE },
  dropped_item: { title: "text", type: ITEM_TYPE },
  drop_reason: {
    taste: [
      "slow_start", "saggy_middle", "repetitive", "hard_to_read", "weak_characters",
      "too_dark", "not_as_expected",
    ],
    fit: ["no_time"],
    external: ["access", "price"],
    unknown: ["forgot"],
    expected: [...MOOD, ...PACE, ...FOCUS, ...STYLE],
  },
  avoid: { content: CONTENT, genre: GENRE, mood: MOOD, style: STYLE },
  answer_state: { status: ANSWER_STATES },
};

export const MAX_TOPIC_WORDS = 5;

/** The same lists as text, for the extractor's instructions. */
export const fieldList = (): string =>
  Object.entries(FIELDS)
    .flatMap(([field, facets]) =>
      Object.entries(facets).map(([facet, allowed]) => {
        const values = allowed === "text" ? "the user's own words" : allowed.join(", ");
        return `- ${field} / ${facet}: ${values}`;
      }),
    )
    .join("\n");

export { CONTENT, GENRE, MOOD, STYLE };
