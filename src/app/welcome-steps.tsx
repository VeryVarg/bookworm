import type { FormEvent, ReactNode } from "react";
import { Envelope, Icon } from "@/components/art";
import { CONSENT_LABEL } from "@/features/auth/consent";

export function LandingStep({ onStart }: Readonly<{ onStart: () => void }>) {
  return (
    <main className="step landing">
      <p className="brand">Bookworm</p>
      <div className="step-body">
        <h1>
          Tell me what you like, and I&rsquo;ll find your <em>next book</em>
        </h1>
      </div>
      <button className="button light" type="button" onClick={onStart}>
        Find my book
      </button>
      <p className="small">Your call with Bookworm is processed by Sarvam, our voice provider.</p>
    </main>
  );
}

type FrameProps = Readonly<{
  progress: number;
  action: string;
  canContinue: boolean;
  onBack: () => void;
  onContinue: () => void;
  children: ReactNode;
}>;

/** The shared shape of a question: progress, content, then back and continue. */
function StepFrame({ progress, action, canContinue, onBack, onContinue, children }: FrameProps) {
  function submit(event: FormEvent) {
    event.preventDefault();
    if (canContinue) onContinue();
  }

  return (
    <main className="step">
      <div className="progress" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>
      <form className="step-form" onSubmit={submit} noValidate>
        <div className="step-body">{children}</div>
        <div className="step-actions">
          <button className="square" type="button" onClick={onBack} aria-label="Back">
            <Icon name="back" />
          </button>
          <button className="button" type="submit" disabled={!canContinue}>
            {action}
          </button>
        </div>
      </form>
    </main>
  );
}

type EmailProps = Readonly<{
  email: string;
  isValid: boolean;
  onChange: (email: string) => void;
  onBack: () => void;
  onContinue: () => void;
}>;

export function EmailStep({ email, isValid, onChange, onBack, onContinue }: EmailProps) {
  return (
    <StepFrame
      progress={50}
      action="Continue"
      canContinue={isValid}
      onBack={onBack}
      onContinue={onContinue}
    >
      <Envelope />
      <h1>
        Your <em>email</em>
      </h1>
      <input
        className="field"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        aria-label="Email"
        placeholder="you@example.com"
        autoFocus
        value={email}
        onChange={(event) => onChange(event.target.value)}
      />
    </StepFrame>
  );
}

type ConsentProps = Readonly<{
  policy: string;
  agreed: boolean;
  isSending: boolean;
  error: string | null;
  onAgree: (agreed: boolean) => void;
  onBack: () => void;
  onContinue: () => void;
}>;

export function ConsentStep(props: ConsentProps) {
  const { policy, agreed, isSending, error, onAgree, onBack, onContinue } = props;
  return (
    <StepFrame
      progress={92}
      action={isSending ? "Saving..." : "Continue"}
      canContinue={agreed && !isSending}
      onBack={onBack}
      onContinue={onContinue}
    >
      <h1>
        One last thing before we <em>talk</em>
      </h1>
      <p className="card note">
        <Icon name="info" />
        <span>{policy}</span>
      </p>
      <label className="card choice">
        <span>{CONSENT_LABEL}</span>
        <input type="checkbox" checked={agreed} onChange={(event) => onAgree(event.target.checked)} />
      </label>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
    </StepFrame>
  );
}
