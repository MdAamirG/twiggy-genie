// Puts the API in one file, in the layout Vercel deploys as it is: https://vercel.com/docs/build-output-api (D138).
// Vercel's own Hono build renames our .ts files to .js but not the imports between them.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";

const root = join(import.meta.dirname, "..");
const output = join(root, ".vercel/output");
const api = join(output, "functions/index.func");
await mkdir(api, { recursive: true });

await build({
  entryPoints: [join(root, "src/vercel.ts")],
  outfile: join(api, "index.mjs"),
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  external: ["pg-native"], // optional, and not installed
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' }, // for pg, which is CommonJS
});

const json = (path: string, value: object) => writeFile(path, JSON.stringify(value, null, 2));
await json(join(api, ".vc-config.json"), {
  runtime: "nodejs24.x",
  handler: "index.mjs",
  launcherType: "Nodejs",
  shouldAddHelpers: false,
  supportsResponseStreaming: true, // Genie's replies and /api/events
  regions: ["sin1"], // Singapore, next to the database
  maxDuration: 120,
});
await json(join(output, "config.json"), { version: 3, routes: [{ src: "/.*", dest: "/index" }] });
