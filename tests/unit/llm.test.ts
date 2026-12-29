import { describe, expect, test, vi } from "vitest";
import { askJson } from "@/lib/llm";

const request = { system: "Rules", user: "Reply" };
const reply = (content: string) =>
  Response.json({ choices: [{ message: { content } }] });
const deps = (...responses: Response[]) => {
  const fetchImpl = vi.fn<typeof fetch>();
  responses.forEach((response) => fetchImpl.mockResolvedValueOnce(response));
  return { apiKey: "test-key", fetchImpl, wait: vi.fn(async () => {}) };
};

describe("askJson", () => {
  test("sends the rules and reply with reasoning off and returns the parsed object", async () => {
    const d = deps(reply('{"a":1}'));

    await expect(askJson(request, d)).resolves.toEqual({ a: 1 });

    const [url, init] = d.fetchImpl.mock.calls[0];
    const body = JSON.parse(String(init?.body));
    expect(String(url)).toBe("https://api.sarvam.ai/v2/chat/completions");
    expect(body).toMatchObject({ model: "sarvam-105b", reasoning_effort: "none" });
    // The strict schema mode pads answers with blanks until they are cut off.
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.messages).toEqual([
      { role: "system", content: "Rules" },
      { role: "user", content: "Reply" },
    ]);
  });

  test("asks once more when the answer is not JSON", async () => {
    const d = deps(reply("sure!"), reply('{"a":2}'));
    await expect(askJson(request, d)).resolves.toEqual({ a: 2 });
  });

  test("fails after a second answer that is not JSON", async () => {
    const d = deps(reply("no"), reply("still no"), reply('{"a":3}'));
    await expect(askJson(request, d)).rejects.toThrow("not JSON");
    expect(d.fetchImpl).toHaveBeenCalledTimes(2);
  });

  test("waits and tries again when the per-minute limit is hit", async () => {
    const d = deps(new Response("slow down", { status: 429 }), reply('{"a":4}'));
    await expect(askJson(request, d)).resolves.toEqual({ a: 4 });
    expect(d.wait).toHaveBeenCalledOnce();
  });

  test("gives up after three busy answers", async () => {
    const busy = () => new Response("slow down", { status: 429 });
    const d = deps(busy(), busy(), busy(), reply('{"a":5}'));
    await expect(askJson(request, d)).rejects.toThrow("429");
  });

  test("reports other failures without repeating the reply text", async () => {
    const d = deps(new Response("secret echo", { status: 500 }));
    await expect(askJson(request, d)).rejects.toThrow(/^Language model failed: 500$/);
  });
});
