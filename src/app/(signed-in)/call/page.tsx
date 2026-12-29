import Orb from "@/components/orb";
import { requireUserId } from "@/lib/session";
import { readSarvamSettings } from "@/lib/settings";
import CallScreen from "./call-screen";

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
  return <CallScreen orgId={orgId} workspaceId={workspaceId} appId={appId} userId={userId} />;
}
