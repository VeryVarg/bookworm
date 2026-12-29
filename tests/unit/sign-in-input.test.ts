import { describe, expect, test } from "vitest";
import { isValidEmail, parseSignIn } from "@/features/auth/sign-in-input";

const valid = { email: "reader@example.com", consent: true, adult: true };

describe("parseSignIn", () => {
  test("accepts a valid email with both ticks", () => {
    expect(parseSignIn(valid)).toEqual({ ok: true, value: valid });
  });

  test("treats differently typed versions of one email as the same", () => {
    const result = parseSignIn({ ...valid, email: "  Reader@Example.COM " });
    expect(result.ok && result.value.email).toBe("reader@example.com");
  });

  test.each(["", "reader", "reader@", "@example.com", "a b@example.com"])(
    "rejects the email %j",
    (email) => {
      expect(parseSignIn({ ...valid, email })).toEqual({
        ok: false,
        error: "Enter a valid email address",
      });
    },
  );

  test.each([
    { ...valid, consent: false },
    { ...valid, adult: false },
    { email: valid.email },
  ])("rejects a missing consent or age tick: %j", (input) => {
    expect(parseSignIn(input)).toEqual({
      ok: false,
      error: "Tick the box to say you are 18 or older and agree",
    });
  });

  test.each([null, "text", 5])("rejects a body that is not an object: %j", (input) => {
    expect(parseSignIn(input).ok).toBe(false);
  });
});

describe("isValidEmail", () => {
  test("accepts an address the sign-in would accept", () => {
    expect(isValidEmail("  Reader@Example.com ")).toBe(true);
  });

  test("rejects an unfinished address", () => {
    expect(isValidEmail("reader@")).toBe(false);
  });
});
