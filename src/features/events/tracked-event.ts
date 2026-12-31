/** The steps a reader's phone may report. The email steps come before anyone is signed in. */
import { z } from "zod";

export const BEFORE_SIGN_IN = [
  "email_screen_shown",
  "email_typing_started",
  "email_entered",
] as const;

const card = {
  workId: z.string().min(1).max(40),
  runId: z.string().regex(/^[a-f0-9]{24}$/),
};

/** Strict, so nothing else (an email above all) can be sent along. */
export const trackedEvent = z.discriminatedUnion("name", [
  z.strictObject({ name: z.enum([...BEFORE_SIGN_IN, "signed_in"]), visitorId: z.uuid() }),
  z.strictObject({ name: z.literal("card_shown"), ...card, position: z.int().min(1).max(100) }),
  z.strictObject({
    name: z.literal("card_action"),
    ...card,
    action: z.enum(["not_for_me", "details", "already_read", "save"]),
    via: z.enum(["swipe", "button"]),
  }),
  z.strictObject({
    name: z.literal("details_action"),
    ...card,
    action: z.enum(["already_read", "save", "back"]),
  }),
  z.strictObject({
    name: z.literal("call_not_started"),
    reason: z.enum(["mic_blocked", "busy", "failed"]),
  }),
]);

export type TrackedEvent = z.infer<typeof trackedEvent>;
type Named<Name> = Extract<TrackedEvent, { name: Name }>;
export type Step = Extract<TrackedEvent, { visitorId: string }>["name"];
export type CardAction = Named<"card_action">["action"];
export type Via = Named<"card_action">["via"];
export type DetailsAction = Named<"details_action">["action"];

export const isBeforeSignIn = (event: TrackedEvent) =>
  (BEFORE_SIGN_IN as readonly string[]).includes(event.name);
