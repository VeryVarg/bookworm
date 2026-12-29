import { redirect } from "next/navigation";
import { CONSENT_TEXT } from "@/features/auth/consent";
import { getSession } from "@/lib/session";
import { readAppSettings } from "@/lib/settings";
import WelcomeFlow from "./welcome-flow";

export const dynamic = "force-dynamic";

export default async function WelcomePage() {
  const settings = readAppSettings(process.env);

  if (!settings.ok) {
    console.error(`Missing settings: ${settings.missing.join(", ")}`);
    return (
      <main className="screen">
        <h1>Bookworm</h1>
        <p className="soft">Bookworm is not set up yet. Please try again later.</p>
      </main>
    );
  }

  if ((await getSession()).userId) redirect("/call");

  return <WelcomeFlow policy={CONSENT_TEXT} />;
}
