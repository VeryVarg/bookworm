/** Tidies text a model wrote for the reader: no links, and no word of where it was read. */

/** The search model adds its sources inside the text; the links are kept separately. */
const withoutLinks = (text: string) =>
  text
    .replace(/\s*\(\[[^\]]*\]\([^)]*\)\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\s*\([^()]*https?:\/\/[^()]*\)/g, "")
    .replace(/\s*https?:\/\/\S+/g, "")
    .replace(/\s*\[\d+\]/g, "");

const PLACE = /\b(?:on|from|at|in|across)\s+(?:reddit|r\/\w+)(?:\s+(?:threads?|posts?))?,?/gi;
const PEOPLE = /\breddit\s+(?:users?|readers?|commenters?)\b|\bredditors?\b|\breddit\b/gi;

export function plainText(text: string): string {
  const clean = withoutLinks(text)
    .replace(PLACE, "")
    .replace(PEOPLE, "readers")
    .replace(/\br\/\w+/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.,;!?])/g, "$1")
    .trim();
  // Only a sentence that lost its opening words needs a new capital.
  if (clean === text.trim()) return clean;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}
