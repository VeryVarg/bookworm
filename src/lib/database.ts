import { MongoClient, type Db } from "mongodb";

const DEFAULT_DATABASE = "bookworm";
const CONNECT_TIMEOUT_MS = 10_000;

// Kept on globalThis so a reload in development reuses the connection.
const store = globalThis as typeof globalThis & { bookwormMongo?: Promise<MongoClient> };

export async function getDb(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");

  store.bookwormMongo ??= new MongoClient(uri, {
    serverSelectionTimeoutMS: CONNECT_TIMEOUT_MS,
  })
    .connect()
    .catch((error) => {
      // Forget the failed attempt so the next request can try again.
      store.bookwormMongo = undefined;
      throw error;
    });

  return (await store.bookwormMongo).db(process.env.MONGODB_DB ?? DEFAULT_DATABASE);
}

export async function closeDb(): Promise<void> {
  const client = await store.bookwormMongo;
  store.bookwormMongo = undefined;
  await client?.close();
}
