const CHAT_URL = "https://api.sarvam.ai/v2/chat/completions";
const MODEL = "sarvam-105b";
const MAX_TOKENS = 1500;
const TIMEOUT_MS = 30_000;
const BUSY_WAITS_MS = [2_000, 5_000];

/** The system text must describe the JSON wanted; the caller checks its shape. */
export type JsonRequest = Readonly<{ system: string; user: string }>;

export type LlmDeps = Readonly<{
  apiKey: string;
  fetchImpl?: typeof fetch;
  wait?: (ms: number) => Promise<unknown>;
}>;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function requestBody(request: JsonRequest): string {
  return JSON.stringify({
    model: MODEL,
    temperature: 0,
    max_tokens: MAX_TOKENS,
    reasoning_effort: "none",
    // Not "json_schema": that mode makes this model pad its answer until it is cut off.
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: request.system },
      { role: "user", content: request.user },
    ],
  });
}

/** One answer from the model, waiting out its per-minute limit. */
async function complete(request: JsonRequest, deps: LlmDeps): Promise<string> {
  const { apiKey, fetchImpl = fetch, wait = sleep } = deps;
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetchImpl(CHAT_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "api-subscription-key": apiKey },
      body: requestBody(request),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 429 && attempt < BUSY_WAITS_MS.length) {
      await wait(BUSY_WAITS_MS[attempt]);
      continue;
    }
    // The reply body may repeat what the user said, so only the status is reported.
    if (!response.ok) throw new Error(`Language model failed: ${response.status}`);
    const body = await response.json();
    return String(body?.choices?.[0]?.message?.content ?? "");
  }
}

const parse = (text: string): { value: unknown } | null => {
  try {
    return { value: JSON.parse(text) };
  } catch {
    return null;
  }
};

/** Asks for JSON, and asks once more if the answer cannot be read. */
export async function askJson(request: JsonRequest, deps: LlmDeps): Promise<unknown> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const parsed = parse(await complete(request, deps));
    if (parsed) return parsed.value;
  }
  throw new Error("Language model answer was not JSON");
}
