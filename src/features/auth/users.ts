import type { Db } from "mongodb";

// Keyed by name: the driver hands out a new Db object on every call.
const indexed = new Set<string>();

/** Creates the user, or records fresh consent for a known email. Returns the user ID. */
export async function saveSignIn(
  db: Db,
  input: Readonly<{ email: string; policyVersion: string; now: Date }>,
): Promise<string> {
  const users = db.collection("users");
  if (!indexed.has(db.databaseName)) {
    await users.createIndex({ email: 1 }, { unique: true });
    indexed.add(db.databaseName);
  }

  const user = await users.findOneAndUpdate(
    { email: input.email },
    {
      $set: {
        consent_at: input.now,
        policy_version: input.policyVersion,
        adult_confirmed: true,
      },
      $setOnInsert: { created_at: input.now },
    },
    { upsert: true, returnDocument: "after" },
  );
  if (!user) throw new Error("User was not saved");
  return String(user._id);
}
