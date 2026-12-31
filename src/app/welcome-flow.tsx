"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { isValidEmail } from "@/features/auth/sign-in-input";
import { trackStep } from "@/features/events/track";
import { ConsentStep, EmailStep, LandingStep } from "./welcome-steps";

const NETWORK_ERROR = "Could not reach Bookworm. Check your internet and try again.";

/** Returns an error message, or null when the user is signed in. */
async function signIn(body: unknown): Promise<string | null> {
  try {
    const response = await fetch("/api/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const reply: { ok: boolean; error?: string } = await response.json();
    return reply.ok ? null : (reply.error ?? NETWORK_ERROR);
  } catch {
    return NETWORK_ERROR;
  }
}

/** One question per screen: hello, email, then consent. */
export default function WelcomeFlow({ policy }: Readonly<{ policy: string }>) {
  const router = useRouter();
  const [step, setStep] = useState<"landing" | "email" | "consent">("landing");
  const [email, setEmail] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  async function finish() {
    setIsSending(true);
    setError(null);
    const failure = await signIn({ email, consent: agreed, adult: agreed });
    if (failure) {
      setError(failure);
      setIsSending(false);
      return;
    }
    trackStep("signed_in");
    router.replace("/call");
  }

  function start() {
    trackStep("email_screen_shown");
    setStep("email");
  }

  function type(value: string) {
    if (value) trackStep("email_typing_started");
    setEmail(value);
  }

  function enterEmail() {
    trackStep("email_entered");
    setStep("consent");
  }

  if (step === "landing") return <LandingStep onStart={start} />;

  if (step === "email") {
    return (
      <EmailStep
        email={email}
        isValid={isValidEmail(email)}
        onChange={type}
        onBack={() => setStep("landing")}
        onContinue={enterEmail}
      />
    );
  }

  return (
    <ConsentStep
      policy={policy}
      agreed={agreed}
      isSending={isSending}
      error={error}
      onAgree={setAgreed}
      onBack={() => setStep("email")}
      onContinue={finish}
    />
  );
}
