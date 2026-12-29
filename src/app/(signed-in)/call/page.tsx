import Orb from "@/components/orb";
import { latestRunWithBooks } from "@/features/recommendations/cards";
import { latestRun, searchesLeft, statusOf } from "@/features/research/runs";
import { getDb } from "@/lib/database";
import { requireUserId } from "@/lib/session";
import { readSarvamSettings } from "@/lib/settings";
import CallScreen from "./call-screen";

const DAY_MS = 24 * 60 * 60_000;

/** The user's recent search, if it still has work to do. */
async function searchState(userId: string) {
  const db = await getDb();
  const now = new Date();
  const run = await latestRun(db, userId);
  const isRecent = run && now.getTime() - run.created_at.getTime() < DAY_MS;
  const status = isRecent ? await statusOf(db, String(run._id)) : null;
  // A genre that failed can still be retried, so the search comes back for it too.
  const unfinished = status && (!status.done || status.genres.some((genre) => genre.canRetry));
  return {
    unfinishedRun: run && unfinished ? String(run._id) : null,
    lastBooksRun: await latestRunWithBooks(db, userId),
    searchesLeft: await searchesLeft(db, userId, now),
  };
}

export default async function CallPage() {
  const userId = await requireUserId();
  const settings = readSarvamSettings(process.env);

  if (!settings.ok) {
    console.error(`Missing settings: ${settings.missing.join(", ")}`);
    return (
      <>
        <Orb />
        <h1>
          Almost <em>ready</em>
        </h1>
        <p className="soft">The voice call is not set up yet.</p>
      </>
    );
  }

  const { orgId, workspaceId, appId } = settings.value;
  const ids = { orgId, workspaceId, appId, userId };
  return <CallScreen {...ids} {...await searchState(userId)} />;
}
