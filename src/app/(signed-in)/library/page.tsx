import { requireUserId } from "@/lib/session";
import LibraryView from "./library-view";

export default async function LibraryPage() {
  await requireUserId();
  return <LibraryView />;
}
