import {
  BrowserAudioInterface,
  ConversationAgent,
  InteractionType,
  RateLimitError,
} from "@sarvam/voice-agents-sdk/browser";
import { createLineSender } from "@/features/call/line-sender";
import {
  MAX_CALL_SECONDS,
  endReason,
  isSpeech,
  resumeGreeting,
  saysClosingLine,
} from "@/features/call/live-call";
import {
  createCall,
  endCall,
  postLine,
  saveInteraction,
  type NewCall,
  type Search,
} from "./call-api";

const SAMPLE_RATE = 16000;
const CONNECT_TIMEOUT_MS = 10_000;
/** The library's states once the service has accepted the call. */
const CONNECTED_STATES: readonly string[] = ["connected", "listening", "speaking"];
/** Time for the closing line to be heard before the app hangs up itself. */
const HANG_UP_AFTER_MS = 8_000;

export type CallIds = Readonly<{ orgId: string; workspaceId: string; appId: string; userId: string }>;
export type Outcome = "idle" | "done" | "dropped" | "busy" | "failed";
type Listener = Readonly<{
  connected: () => void;
  speech: () => void;
  found: (search: Search) => void;
}>;
type ReadyCall = Extract<NewCall, { kind: "ready" }>;

type Progress = {
  agent: ConversationAgent | null;
  userEnded: boolean;
  closingSaid: boolean;
  answered: boolean;
  connectedAt: number;
  busy: boolean;
};

const secondsSince = (start: number) => (start ? Math.floor((Date.now() - start) / 1000) : 0);

/**
 * The library can be told to stop while the mic is still opening, and then leaves it on.
 * This switches it off again once it has opened.
 */
class Microphone extends BrowserAudioInterface {
  private released = false;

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

type AgentConfig = ConstructorParameters<typeof ConversationAgent>[0]["config"];

function createAgent(ids: CallIds, call: ReadyCall, progress: Progress, listener: Listener) {
  const sender = createLineSender(call.nextN, postLine(call.callId));
  const greeting = resumeGreeting(call.startQuestion);
  let hasReference = false;
  let accept = (_: boolean) => {};
  const connected = new Promise<boolean>((resolve) => (accept = resolve));

  const agent: ConversationAgent = new ConversationAgent({
    apiKey: "",
    baseUrl: "/api/sarvam/",
    config: {
      org_id: ids.orgId,
      workspace_id: ids.workspaceId,
      app_id: ids.appId,
      user_identifier: ids.userId,
      user_identifier_type: "custom",
      interaction_type: InteractionType.CALL,
      input_sample_rate: SAMPLE_RATE,
      output_sample_rate: SAMPLE_RATE,
      agent_variables: { start_question: String(call.startQuestion) },
      // The library does not export its list of language names, so the name is given directly.
      initial_language_name: "English" as AgentConfig["initial_language_name"],
      ...(greeting ? { initial_bot_message: greeting } : {}),
    },
    audioInterface: new Microphone(),
    audioCallback: async (message) => {
      if (isSpeech(message.audio_base64)) listener.speech();
    },
    stateCallback: (state) => {
      if (CONNECTED_STATES.includes(state)) accept(true);
      const reference = agent.getInteractionId();
      if (hasReference || !reference) return;
      hasReference = true;
      void saveInteraction(call.callId, reference);
    },
    transcriptCallback: async ({ role, content }) => {
      sender.send(role, content);
      if (role === "user") progress.answered = true;
      if (role === "bot" && saysClosingLine(content)) {
        progress.closingSaid = true;
        setTimeout(() => void agent.stop(), HANG_UP_AFTER_MS);
      }
    },
  });
  return { agent, sender, greeting, connected };
}

/** False when the line closes, or ten seconds pass, before the service accepts the call. */
async function accepted(connected: Promise<boolean>, closed: Promise<boolean>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), CONNECT_TIMEOUT_MS);
  });
  try {
    return await Promise.race([connected, closed, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Holds the line until it closes. False when it never connected. */
async function talk(
  session: ReturnType<typeof createAgent>,
  progress: Progress,
  onConnected: () => void,
) {
  const { agent, connected } = session;
  // The user may have left while the call was being set up.
  if (progress.userEnded) return false;
  await agent.start();
  if (progress.userEnded) return false;
  const closed = agent.waitForDisconnect().then(() => false);
  if (!(await accepted(connected, closed))) return false;

  progress.connectedAt = Date.now();
  onConnected();
  const limit = setTimeout(() => void agent.stop(), MAX_CALL_SECONDS * 1000);
  await closed;
  clearTimeout(limit);
  return true;
}

async function run(ids: CallIds, progress: Progress, listener: Listener): Promise<Outcome> {
  const call = await createCall();
  if (call.kind === "answered") {
    listener.found({ runId: call.runId, limited: call.limited });
    return "done";
  }
  if (call.kind !== "ready") return call.kind;
  progress.answered = call.startQuestion > 1;

  const session = createAgent(ids, call, progress, listener);
  const { agent, sender, greeting } = session;
  progress.agent = agent;
  let connected = false;
  try {
    connected = await talk(session, progress, () => {
      // The greeting is not sent back as a line, so the app records the one it chose.
      if (greeting) sender.send("bot", greeting);
      listener.connected();
    });
  } catch (error) {
    progress.busy = error instanceof RateLimitError;
    console.error("Call failed:", error instanceof Error ? error.name : "unknown");
  }
  // Also needed when the far end hung up: only this switches the microphone off.
  await agent.stop();

  const reason = endReason({ ...progress, seconds: secondsSince(progress.connectedAt) });
  await sender.done();
  const search = await endCall(call.callId, reason);
  if (search) listener.found(search);
  if (progress.busy) return "busy";
  if (reason !== "connection_lost") return progress.answered ? "done" : "idle";
  return connected ? "dropped" : "failed";
}

export function startVoiceCall(ids: CallIds, listener: Listener) {
  const progress: Progress = {
    agent: null,
    userEnded: false,
    closingSaid: false,
    answered: false,
    connectedAt: 0,
    busy: false,
  };
  return {
    outcome: run(ids, progress, listener),
    end() {
      progress.userEnded = true;
      void progress.agent?.stop();
    },
    setMuted(muted: boolean) {
      if (muted) progress.agent?.mute();
      else progress.agent?.unmute();
    },
  };
}
