// Usage: node cli.ts migrate | seed
import { databaseUrl, openDb, seed } from "./index.ts";

const command = process.argv[2];
const conn = await openDb(databaseUrl());
try {
  if (command === "migrate") await conn.migrate();
  else if (command === "seed") await seed(conn.db);
  else throw new Error(`Unknown command: ${command}`);
  console.log(`${command}: done`);
} finally {
  await conn.close();
}
