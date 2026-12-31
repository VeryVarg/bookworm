import { describe, expect, test } from "vitest";
import {
  nextCard,
  swipeDirection,
  swipeLean,
  topCard,
  type DeckCard,
  upcomingCard,
  keepShown,
  cardPosition,
} from "@/features/recommendations/deck";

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

describe("upcomingCard", () => {
  const genres = ["romance", "scifi"];
  const make = (genre: string, rank: number, saved = false) => ({
    genre,
    rank,
    saved,
    notForMe: false,
    status: "none" as const,
  });

  test("is the card that follows if the one on top is passed", () => {
    const cards = [make("romance", 1), make("scifi", 1), make("romance", 2)];

    expect(upcomingCard(cards, genres)).toBe(cards[1]);
  });

  test("is nothing behind the last card", () => {
    expect(upcomingCard([make("romance", 1)], genres)).toBeNull();
    expect(upcomingCard([], genres)).toBeNull();
  });
});

describe("swipeLean", () => {
  test.each([
    [45, 0, "right", 0.5],
    [-90, 10, "left", 1],
    [5, 180, "down", 1],
    [0, 0, "down", 0],
  ] as const)("a drag of %i, %i leans %s by %f", (dx, dy, toward, strength) => {
    expect(swipeLean(dx, dy)).toEqual({ toward, strength });
  });
});

describe("while books are still arriving", () => {
  const genres = ["romance", "scifi"];
  const make = (genre: string, rank: number, saved = false) => ({
    workId: `${genre}${rank}`,
    genre,
    rank,
    saved,
    notForMe: false,
    status: "none" as const,
  });
  /** Scifi was ready first; romance, which comes before it, has just arrived. */
  const cards = [make("romance", 1), make("scifi", 1), make("scifi", 2)];

  test("keeps the card on screen, though an earlier genre has arrived", () => {
    expect(topCard(cards, genres, "scifi1")?.workId).toBe("scifi1");
  });

  test("shows the arrived genre's best book once that card is dealt with", () => {
    const dealt = [cards[0], make("scifi", 1, true), cards[2]];

    expect(topCard(dealt, genres, "scifi1")?.workId).toBe("romance1");
    expect(topCard(cards, genres, null)?.workId).toBe("romance1");
    expect(topCard(cards, genres, "gone")?.workId).toBe("romance1");
  });

  test("puts behind the held card the one that follows it", () => {
    expect(upcomingCard(cards, genres, cards[1])?.workId).toBe("romance1");
  });

  test("keeps what the reader did when the books are fetched again", () => {
    const shown = [make("scifi", 1, true)];
    const loaded = [make("romance", 1), make("scifi", 1)];

    expect(keepShown(loaded, shown)).toEqual([make("romance", 1), make("scifi", 1, true)]);
  });

  test("leaves a card where it was when a later genre proposes the same book", () => {
    const shown = [make("scifi", 2, true)];
    const moved = { ...make("romance", 1), workId: "scifi2" };

    expect(keepShown([moved], shown)).toEqual(shown);
  });
});

describe("the card's place in the search", () => {
  test("is one more than the cards already saved, passed or read", () => {
    const cards = shelf();
    const marked = [
      { ...cards[0]!, saved: true },
      { ...cards[1]!, notForMe: true },
      { ...cards[2]!, status: "finished" as const },
      ...cards.slice(3),
    ];

    expect(cardPosition(cards)).toBe(1);
    expect(cardPosition(marked)).toBe(4);
  });
});
