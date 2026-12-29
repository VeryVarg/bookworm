import { BookStack } from "@/components/art";
import { requireUserId } from "@/lib/session";

export default async function LibraryPage() {
  await requireUserId();
  return (
    <>
      <BookStack />
      <h1>
        My <em>books</em>
      </h1>
      <p className="soft">Nothing here yet</p>
    </>
  );
}
