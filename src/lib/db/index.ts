import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString =
  process.env.DATABASE_URL ??
  "postgresql://banana_polish:banana_polish@localhost:5440/banana_polish";

const globalForDb = globalThis as unknown as {
  __bananapolish_pg?: ReturnType<typeof postgres>;
};

const client = globalForDb.__bananapolish_pg ?? postgres(connectionString);
if (!globalForDb.__bananapolish_pg) globalForDb.__bananapolish_pg = client;

export const db = drizzle(client, { schema });
export { schema };
