/** One question to OpenAI, answered from a web search limited to Reddit. */
const RESPONSES_URL = "https://api.openai.com/v1/responses";
const MODEL = "gpt-6-luna";
/** Eight books, four at a time, each tried twice, must fit inside a step's 300 seconds. */
const TIMEOUT_MS = 45_000;
const ATTEMPTS = 2;
const RETRY_WAIT_MS = 2_000;

export type SearchRequest = Readonly<{
  prompt: string;
  name: string;
  schema: object;
  maxSearches: number;
}>;

export type SearchAnswer = Readonly<{
  value: unknown;
  /** The Reddit pages the search really opened. */
  pages: string[];
  wasRead: (url: string) => boolean;
}>;

type Item = {
  type?: string;
  action?: { sources?: { url?: string }[] };
  content?: { type?: string; text?: string }[];
};

const isReddit = (url: string) => {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && /(^|\.)reddit\.com$/.test(hostname);
  } catch {
    return false;
  }
};

/** A Reddit post is known by its ID; the title part of the address is optional. */
const postId = (url: string) => /\/comments\/([a-z0-9]+)/i.exec(url)?.[1] ?? url;

function read(output: Item[]): SearchAnswer {
  const pages = output
    .flatMap((item) => (item.type === "web_search_call" ? (item.action?.sources ?? []) : []))
    .map((source) => source.url ?? "")
    .filter(isReddit);
  const text = output
    .flatMap((item) => (item.type === "message" ? (item.content ?? []) : []))
    .filter((part) => part.type === "output_text")
    .map((part) => part.text)
    .join("");
  const seen = new Set(pages.map(postId));
  return {
    value: JSON.parse(text),
    pages: [...new Set(pages)],
    wasRead: (url) => isReddit(url) && seen.has(postId(url)),
  };
}

async function ask(request: SearchRequest, apiKey: string): Promise<SearchAnswer> {
  const response = await fetch(RESPONSES_URL, {
    method: "POST",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: MODEL,
      // Not kept on OpenAI's side after the answer.
      store: false,
      tools: [
        {
          type: "web_search",
          filters: { allowed_domains: ["reddit.com"] },
          search_context_size: "medium",
        },
      ],
      tool_choice: "required",
      max_tool_calls: request.maxSearches,
      include: ["web_search_call.action.sources"],
      text: {
        format: { type: "json_schema", name: request.name, schema: request.schema, strict: true },
      },
      input: request.prompt,
    }),
  });
  // The reply body may repeat what was asked, so only the status is reported.
  if (!response.ok) throw new Error(`Search failed: ${response.status}`);
  return read(((await response.json()) as { output?: Item[] }).output ?? []);
}

/** Tries once more after a failure. */
export async function searchReddit(request: SearchRequest): Promise<SearchAnswer> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is missing");
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await ask(request, apiKey);
    } catch (error) {
      if (attempt >= ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_WAIT_MS));
    }
  }
}
