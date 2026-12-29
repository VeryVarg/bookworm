import { hasLiveCall } from "@/features/call/calls";
import { buildUpstreamUrl } from "@/features/call/signed-url";
import { failure } from "@/lib/api";
import { getDb } from "@/lib/database";
import { unexpected } from "@/lib/route";
import { getSession } from "@/lib/session";
import { readSarvamSettings } from "@/lib/settings";

type Context = { params: Promise<{ org: string; ws: string; app: string }> };

const SARVAM_TIMEOUT_MS = 10_000;
const UNREACHABLE = "Could not reach the voice service";

export async function GET(request: Request, context: Context): Promise<Response> {
  const session = await getSession();
  if (!session.userId) return failure(401, "Sign in first");
  try {
    // A link is paid call time, so it is given only for a call the app has counted.
    const live = await hasLiveCall(await getDb(), session.userId, new Date());
    if (!live) return failure(403, "No call in progress");
  } catch (error) {
    return unexpected("Checking the call", error);
  }

  const settings = readSarvamSettings(process.env);
  if (!settings.ok) {
    console.error(`Missing settings: ${settings.missing.join(", ")}`);
    return failure(500, "The voice service is not set up yet");
  }

  const upstream = buildUpstreamUrl(
    await context.params,
    new URL(request.url).searchParams,
    settings.value,
  );
  if (!upstream) return failure(403, "Unknown app");

  try {
    const response = await fetch(upstream, {
      headers: { "X-API-Key": settings.value.apiKey },
      cache: "no-store",
      signal: AbortSignal.timeout(SARVAM_TIMEOUT_MS),
    });
    const body = await response.text();
    if (!response.ok) {
      // Sarvam's own error text stays in the server log and never reaches the phone.
      console.error(`Sarvam call link failed: ${response.status} ${body.slice(0, 300)}`);
      return response.status === 429
        ? failure(429, "Bookworm is busy, try again in a minute")
        : failure(502, UNREACHABLE);
    }
    // The Sarvam SDK reads this body directly, so it is passed through unwrapped.
    return new Response(body, { headers: { "content-type": "application/json" } });
  } catch (error) {
    // Only the kind of error is logged: a malformed key would otherwise appear in the message.
    console.error("Sarvam call link request failed:", error instanceof Error ? error.name : "");
    return failure(502, UNREACHABLE);
  }
}
