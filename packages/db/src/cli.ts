// Usage: node cli.ts migrate | seed
import { openConfiguredDb, seed } from "./index.ts";

const command = process.argv[2];
const conn = await openConfiguredDb();
try {
  if (command === "migrate") await conn.migrate();
  else if (command === "seed") console.log((await seed(conn.db)) ? "dataset loaded" : "dataset unchanged, nothing to do");
  else throw new Error(`Unknown command: ${command}`);
  console.log(`${command}: done`);
} finally {
  await conn.close();
}
