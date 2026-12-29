import type { TurnSignal } from "./types";

/** Same field, facet and value: the later line wins. Pass signals in line order. */
export function mergeSignals(signals: readonly TurnSignal[]): TurnSignal[] {
  const latest = new Map(
    signals.map((signal) => [`${signal.field}|${signal.facet}|${signal.value}`, signal]),
  );
  return [...latest.values()];
}
