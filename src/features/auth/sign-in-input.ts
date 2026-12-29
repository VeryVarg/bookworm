import { z } from "zod";

const EMAIL_ERROR = "Enter a valid email address";
const CONSENT_ERROR = "Tick the box to say you are 18 or older and agree";
const MAX_EMAIL_LENGTH = 254;

const emailSchema = z
  .string({ error: EMAIL_ERROR })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: EMAIL_ERROR }).max(MAX_EMAIL_LENGTH, { error: EMAIL_ERROR }));

export const isValidEmail = (email: string) => emailSchema.safeParse(email).success;

const schema = z.object(
  {
    email: emailSchema,
    consent: z.literal(true, { error: CONSENT_ERROR }),
    adult: z.literal(true, { error: CONSENT_ERROR }),
  },
  { error: "Send your email and the ticked box" },
);

export type SignIn = z.infer<typeof schema>;

export function parseSignIn(
  input: unknown,
): { ok: true; value: SignIn } | { ok: false; error: string } {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, value: result.data };
  return { ok: false, error: result.error.issues[0]?.message ?? EMAIL_ERROR };
}
