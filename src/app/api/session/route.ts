import { POLICY_VERSION } from "@/features/auth/consent";
import { parseSignIn } from "@/features/auth/sign-in-input";
import { saveSignIn } from "@/features/auth/users";
import { failure, ok } from "@/lib/api";
import { getDb } from "@/lib/database";
import { getSession } from "@/lib/session";
import { readAppSettings } from "@/lib/settings";

export async function POST(request: Request): Promise<Response> {
  // A form on another site cannot send JSON, so this blocks forged sign-ins.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return failure(415, "Send JSON");
  }

  const settings = readAppSettings(process.env);
  if (!settings.ok) {
    console.error(`Missing settings: ${settings.missing.join(", ")}`);
    return failure(500, "Bookworm is not set up yet. Please try again later.");
  }

  const body: unknown = await request.json().catch(() => null);
  const input = parseSignIn(body);
  if (!input.ok) return failure(400, input.error);

  try {
    const userId = await saveSignIn(await getDb(), {
      email: input.value.email,
      policyVersion: POLICY_VERSION,
      now: new Date(),
    });
    const session = await getSession();
    session.userId = userId;
    await session.save();
    return ok({ userId });
  } catch (error) {
    // Only the kind of error is logged, so no email or connection string is written out.
    console.error("Sign-in failed:", error instanceof Error ? error.name : "unknown");
    return failure(500, "Could not sign you in. Please try again.");
  }
}
