/* The drawn objects and icons used on the screens. */

export function Envelope() {
  return (
    <svg className="art" viewBox="0 0 160 120" aria-hidden="true">
      <ellipse cx="80" cy="108" rx="58" ry="6" fill="#141312" opacity="0.08" />
      <g transform="rotate(-6 80 60)">
        <rect x="20" y="28" width="120" height="76" rx="6" fill="#ead9c0" />
        <path d="M20 34 80 76l60-42" fill="none" stroke="#c9ab85" strokeWidth="2" />
        <path d="M20 100 64 64M140 100 96 64" stroke="#c9ab85" strokeWidth="2" />
        <circle cx="80" cy="76" r="13" fill="#9a2a1f" />
        <path d="M74 72h5q1 0 1 1v8q0-1-1-1h-5zm12 0h-5q-1 0-1 1v8q0-1 1-1h5z" fill="#f1d9c8" />
      </g>
    </svg>
  );
}

export function BookStack() {
  return (
    <svg className="art" viewBox="0 0 160 120" aria-hidden="true">
      <ellipse cx="80" cy="110" rx="60" ry="6" fill="#141312" opacity="0.08" />
      <rect x="28" y="84" width="108" height="22" rx="4" fill="#5c6834" />
      <rect x="34" y="89" width="102" height="12" fill="#f4ead8" />
      <rect x="22" y="62" width="104" height="22" rx="4" fill="#9a2a1f" />
      <rect x="28" y="67" width="98" height="12" fill="#f4ead8" />
      <g transform="rotate(-5 80 51)">
        <rect x="34" y="40" width="96" height="22" rx="4" fill="#d08a2e" />
        <rect x="40" y="45" width="90" height="12" fill="#f4ead8" />
      </g>
    </svg>
  );
}

export type IconName =
  | "back"
  | "arrow"
  | "info"
  | "mic"
  | "micOff"
  | "end"
  | "book"
  | "close"
  | "heart";

const PATHS: Record<IconName, string> = {
  back: "M19 12H5m6-6-6 6 6 6",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-9v5m0-9v.01",
  mic: "M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm-7-3a7 7 0 0 0 14 0m-7 7v3",
  micOff: "M9 9v3a3 3 0 0 0 5 2m1-4V6a3 3 0 0 0-6-1m-4 7a7 7 0 0 0 11 6m3-6a7 7 0 0 1-.5 3M12 19v3M4 3l16 18",
  end: "M3 15v-2c5-5 13-5 18 0v2l-4 1-1-3a11 11 0 0 0-8 0l-1 3Z",
  book: "M12 7c-2-2-5-2-8-1v12c3-1 6-1 8 1 2-2 5-2 8-1V6c-3-1-6-1-8 1Zm0 0v12",
  close: "M6 6l12 12M18 6 6 18",
  heart: "M12 20S4 15.500 4 9.500A4.2 4.2 0 0 1 12 7.500a4.2 4.2 0 0 1 8 2c0 6-8 10.500-8 10.500Z",
};

export function Icon({ name }: Readonly<{ name: IconName }>) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
