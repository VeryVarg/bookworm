import type { SarvamIds } from "@/features/call/signed-url";

export type SarvamSettings = SarvamIds & Readonly<{ apiKey: string }>;

const NAMES = {
  // Voice agents have their own dashboard key; SARVAM_API_KEY is for the LLM.
  apiKey: "SARVAM_VOICE_API_KEY",
  orgId: "SARVAM_ORG_ID",
  workspaceId: "SARVAM_WORKSPACE_ID",
  appId: "SARVAM_APP_ID",
} as const;

const MIN_SECRET_LENGTH = 32;
/** The committed version of the voice agent that calls use unless SARVAM_APP_VERSION says otherwise. */
const DEFAULT_APP_VERSION = "1";

export type AppSettings = Readonly<{
  mongoUri: string;
  sessionSecret: string;
}>;

/** What sign-in needs. */
export function readAppSettings(
  env: Readonly<Record<string, string | undefined>>,
): { ok: true; value: AppSettings } | { ok: false; missing: string[] } {
  const missing = [
    env.MONGODB_URI ? null : "MONGODB_URI",
    (env.SESSION_SECRET?.length ?? 0) >= MIN_SECRET_LENGTH ? null : "SESSION_SECRET",
  ].filter((name) => name !== null);
  if (missing.length > 0) return { ok: false, missing };

  return {
    ok: true,
    value: {
      mongoUri: env.MONGODB_URI as string,
      sessionSecret: env.SESSION_SECRET as string,
    },
  };
}

export function readSarvamSettings(
  env: Readonly<Record<string, string | undefined>>,
): { ok: true; value: SarvamSettings } | { ok: false; missing: string[] } {
  const missing = Object.values(NAMES).filter((name) => !env[name]);
  if (missing.length > 0) return { ok: false, missing };

  return {
    ok: true,
    value: {
      apiKey: env[NAMES.apiKey] as string,
      orgId: env[NAMES.orgId] as string,
      workspaceId: env[NAMES.workspaceId] as string,
      appId: env[NAMES.appId] as string,
      appVersion: env.SARVAM_APP_VERSION || DEFAULT_APP_VERSION,
    },
  };
}
