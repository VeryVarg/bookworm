import { describe, expect, test } from "vitest";
import { nextCard, swipeDirection, type DeckCard } from "@/features/recommendations/deck";

type Card = DeckCard & { id: string };

const genres = ["romance", "scifi", "help"];
const card = (genre: string, rank: number): Card => ({
  id: `${genre}${rank}`,
  genre,
  rank,
  saved: false,
  notForMe: false,
  status: "none",
});
/** Three books in each genre, listed out of order on purpose. */
const shelf = () => [...genres].reverse().flatMap((genre) => [3, 1, 2].map((rank) => card(genre, rank)));

/** Goes through the deck, loving the books named and passing on the rest. */
function walk(love: string[], cards: Card[] = shelf()) {
  const seen: string[] = [];
  let left = cards;
  for (let next = nextCard(left, genres); next; next = nextCard(left, genres)) {
    const { id } = next;
    seen.push(id);
    const reaction = love.includes(id) ? { saved: true } : { notForMe: true };
    left = left.map((item) => (item.id === id ? { ...item, ...reaction } : item));
  }
  return seen;
}

const openers = ["romance1", "scifi1", "help1"];

describe("nextCard", () => {
  test("starts with the best book of each genre, in genre order", () => {
    expect(walk([]).slice(0, 3)).toEqual(openers);
  });

  test("then shows more of the one genre that was loved", () => {
    expect(walk(["scifi1"])).toEqual([...openers, "scifi2", "scifi3"]);
  });

  test("mixes two loved genres, best books first", () => {
    expect(walk(["romance1", "help1"])).toEqual([
      ...openers,
      "romance2",
      "help2",
      "romance3",
      "help3",
    ]);
  });

  test("keeps rotating all three while nothing is loved, then narrows to the first love", () => {
    expect(walk(["help2"])).toEqual([...openers, "romance2", "scifi2", "help2", "help3"]);
  });

  test("does not treat an already read book as loved, or show it again", () => {
    const cards = shelf().map((item) =>
      item.id === "romance1" ? { ...item, status: "finished" as const } : item,
    );

    expect(walk([], cards).slice(0, 3)).toEqual(["scifi1", "help1", "romance2"]);
  });

  test("passes over a genre with no books, and ends when all are seen", () => {
    expect(walk([], [card("scifi", 1)])).toEqual(["scifi1"]);
    expect(nextCard([], genres)).toBeNull();
  });
});

describe("swipeDirection", () => {
  test.each([
    [120, 10, "right"],
    [-120, -20, "left"],
    [15, 130, "down"],
    [10, -130, null],
    [40, 30, null],
  ])("reads a drag of %i, %i as %s", (dx, dy, direction) => {
    expect(swipeDirection(dx, dy)).toBe(direction);
  });
});
