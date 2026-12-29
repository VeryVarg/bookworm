import { BrowserAudioInterface } from "@sarvam/voice-agents-sdk/browser";
import { describe, expect, test } from "vitest";

/**
 * The app hands the voice library an open mic by replacing one of its private methods.
 * A library update that renames it would bring the second mic opening back unnoticed.
 */
describe("the voice library", () => {
  test("still opens its mic through the method the app replaces", () => {
    const methods = BrowserAudioInterface.prototype as unknown as Record<string, unknown>;

    expect(typeof methods.getMicStreamWithFallback).toBe("function");
    expect(String(methods.start)).toContain("this.getMicStreamWithFallback()");
  });
});
