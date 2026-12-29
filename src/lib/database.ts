import {
  MongoClient,
  type IndexOptions,
  type Db,
  type IndexSpecification,
} from "mongodb";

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

// Keyed by database name: the driver hands out a new Db object on every call.
const indexed = new Set<string>();

/** Creates an index the first time this server needs it. MongoDB does nothing if it exists. */
export async function ensureIndex(
  db: Db,
  collection: string,
  keys: IndexSpecification,
  options?: IndexOptions,
): Promise<void> {
  const key = `${db.databaseName}.${collection}.${JSON.stringify(keys)}`;
  if (indexed.has(key)) return;
  await db.collection(collection).createIndex(keys, options);
  indexed.add(key);
}

export async function closeDb(): Promise<void> {
  const client = await store.bookwormMongo;
  store.bookwormMongo = undefined;
  await client?.close();
}
