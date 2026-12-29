import { useEffect, useRef, useState } from "react";
import type { Search } from "./call-api";
import { startVoiceCall, type CallIds, type Outcome } from "./voice-session";

/** How long after its last sound Bookworm still counts as speaking. */
const SPEAKING_HOLD_MS = 1200;
const TICK_MS = 250;

export type Phase = Outcome | "live" | "mic_blocked";

async function microphoneAllowed(): Promise<boolean> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return true;
  } catch (error) {
    if ((error as Error).name === "NotAllowedError") return false;
    throw error;
  }
}

/** Seconds connected, and whether Bookworm is talking, refreshed while a call is live. */
function useCallClock(isLive: boolean) {
  const connectedAt = useRef(0);
  const spokeAt = useRef(0);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!isLive) return;
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [isLive]);

  const isConnected = connectedAt.current > 0;
  return {
    isConnected,
    seconds: isConnected ? Math.max(0, Math.floor((now - connectedAt.current) / 1000)) : 0,
    isSpeaking: now - spokeAt.current < SPEAKING_HOLD_MS,
    reset: () => void (connectedAt.current = spokeAt.current = 0),
    connected: () => void (connectedAt.current = Date.now()),
    speech: () => void (spokeAt.current = Date.now()),
  };
}

export function useCall(ids: CallIds) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [isMuted, setIsMuted] = useState(false);
  const [search, setSearch] = useState<Search | null>(null);
  const call = useRef<ReturnType<typeof startVoiceCall> | null>(null);
  const isStarting = useRef(false);
  const isGone = useRef(false);
  const clock = useCallClock(phase === "live");

  // Leaving the screen ends the call and switches the microphone off.
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
      call.current?.end();
    };
  }, []);

  async function start() {
    // A second tap, while the first is still asking for the mic, would open a second call.
    if (isStarting.current) return;
    isStarting.current = true;
    clock.reset();
    setIsMuted(false);
    setSearch(null);
    try {
      const allowed = await microphoneAllowed();
      if (isGone.current) return;
      if (!allowed) return setPhase("mic_blocked");
      setPhase("live");
      call.current = startVoiceCall(ids, { ...clock, found: setSearch });
      setPhase(await call.current.outcome);
    } catch {
      setPhase("failed");
    } finally {
      isStarting.current = false;
    }
  }

  function toggleMute() {
    call.current?.setMuted(!isMuted);
    setIsMuted(!isMuted);
  }

  const end = () => call.current?.end();
  const { isConnected, isSpeaking, seconds } = clock;
  return { phase, search, isMuted, isConnected, isSpeaking, seconds, start, end, toggleMute };
}
