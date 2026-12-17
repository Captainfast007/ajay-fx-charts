import path from "path";
import { createPostgresStore } from "@/lib/db/postgres";
import { createSqliteStore } from "@/lib/db/sqlite";
import type { Store } from "@/lib/db/types";

const globalStore = globalThis as unknown as { __fxStore?: Store };

export function getStore(): Store {
  if (!globalStore.__fxStore) {
    const databaseUrl = process.env.DATABASE_URL?.trim();
    globalStore.__fxStore = databaseUrl
      ? createPostgresStore(databaseUrl)
      : createSqliteStore(process.env.SQLITE_PATH || path.join(process.cwd(), "data", "ajay-fx.db"));
  }
  return globalStore.__fxStore;
}

export type { Store } from "@/lib/db/types";
