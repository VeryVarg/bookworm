import { describe, expect, test } from "vitest";
import { changeFor, shelfOf } from "@/features/library/shelves";

describe("shelfOf", () => {
  test.each([
    [{ saved: true, status: "none" }, "saved"],
    [{ saved: true, status: "started" }, "started"],
    [{ saved: false, status: "finished" }, "finished"],
    [{ saved: true, status: "dropped" }, "dropped"],
    [{ saved: false, status: "none" }, null],
  ] as const)("puts %o on %s", (mark, shelf) => {
    expect(shelfOf(mark)).toBe(shelf);
  });
});

describe("changeFor", () => {
  test("moving back to Saved hearts the book, so it cannot vanish from every list", () => {
    expect(changeFor("saved")).toEqual({ saved: true, status: "none" });
  });

  test("the other lists only change how far the reader got", () => {
    expect(changeFor("dropped")).toEqual({ status: "dropped" });
  });
});
