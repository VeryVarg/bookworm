/** The mic of a call: opened once, when the user taps, and handed to the voice library. */
import { BrowserAudioInterface } from "@sarvam/voice-agents-sdk/browser";

/** What the voice library itself asks for, so echo and noise are handled as it expects. */
const SOUND = {
  channelCount: 1,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  sampleRate: 16000,
};

/** Null when the user, or the browser, says no. */
export async function openMicrophone(): Promise<MediaStream | null> {
  const open = (audio: MediaTrackConstraints | true) =>
    navigator.mediaDevices.getUserMedia({ audio });
  try {
    // Some phones refuse the settings above; a plain mic is better than none.
    return await open(SOUND).catch((error: Error) => {
      if (error.name === "NotAllowedError") throw error;
      return open(true);
    });
  } catch (error) {
    if ((error as Error).name === "NotAllowedError") return null;
    throw error;
  }
}

export const closeMicrophone = (stream: MediaStream) =>
  stream.getTracks().forEach((track) => track.stop());

const isWorking = (stream: MediaStream) =>
  stream.getAudioTracks().some((track) => track.readyState === "live");

/**
 * The voice library, using a mic that is already open. It can also be told to stop while
 * the mic is still being set up, and would then leave it on: this switches it off again.
 */
export class Microphone extends BrowserAudioInterface {
  private released = false;

  constructor(stream: MediaStream) {
    super();
    // Private to TypeScript, so it is replaced by name. A test guards the name.
    const openAnother = BrowserAudioInterface.prototype["getMicStreamWithFallback"];
    Object.assign(this, {
      getMicStreamWithFallback: async () =>
        this.released || isWorking(stream) ? stream : openAnother.call(this),
    });
  }

  async start(...args: Parameters<BrowserAudioInterface["start"]>) {
    try {
      await super.start(...args);
    } finally {
      if (this.released) await super.stop();
    }
  }

  async stop() {
    this.released = true;
    await super.stop();
  }
}
