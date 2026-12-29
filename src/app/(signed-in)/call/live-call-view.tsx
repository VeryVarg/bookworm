import { Icon } from "@/components/art";
import Orb from "@/components/orb";
import { timeLeft } from "@/features/call/live-call";
import type { useCall } from "./use-call";

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

type Props = Readonly<{ call: ReturnType<typeof useCall> }>;

/** Covers the screen while a call is on. */
export default function LiveCallView({ call }: Props) {
  const word = !call.isConnected ? "Connecting" : call.isSpeaking ? "Speaking" : "Listening";

  return (
    <div className="call" role="dialog" aria-label="Call with Bookworm">
      <p className="timer">{timeLeft(call.seconds) ?? clock(call.seconds)}</p>
      <div className="call-body">
        <Orb variant={word === "Speaking" ? "speaking" : ""} />
        <p className="state" aria-live="polite">
          {word}
        </p>
      </div>
      <div className="controls">
        <span className="control">
          <button className="square" type="button" onClick={call.end} aria-label="End call">
            <Icon name="end" />
          </button>
          End call
        </span>
        <span className="control">
          <button
            className="square"
            type="button"
            onClick={call.toggleMute}
            disabled={!call.isConnected}
            aria-label="Mute"
            aria-pressed={call.isMuted}
          >
            <Icon name={call.isMuted ? "micOff" : "mic"} />
          </button>
          {call.isMuted ? "Muted" : "Mute"}
        </span>
      </div>
    </div>
  );
}
