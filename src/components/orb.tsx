/** Bookworm's presence: a warm glow wearing round reading glasses. */
export default function Orb({ variant = "" }: Readonly<{ variant?: "" | "tiny" | "speaking" }>) {
  return (
    <span className={`orb ${variant}`} aria-hidden="true">
      <svg viewBox="0 0 64 28" fill="none" stroke="#141312" strokeWidth="3" strokeLinecap="round">
        <circle cx="17" cy="14" r="11" />
        <circle cx="47" cy="14" r="11" />
        <path d="M28 12q4-4 8 0" />
        <path d="M17 12v4M47 12v4" strokeWidth="5" />
      </svg>
    </span>
  );
}
