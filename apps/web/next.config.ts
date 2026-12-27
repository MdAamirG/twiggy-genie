import type { NextConfig } from "next";

/** Where the API runs locally. Set it to run two copies of the project side by side. */
const API_URL = process.env.API_URL || "http://localhost:8787";

/** What vercel.json does on the live site, for local use: the web address also serves the API and the MCP server (D6). */
const WELL_KNOWN = ["protected-resource", "authorization-server"].flatMap((document) => [`/.well-known/oauth-${document}`, `/.well-known/oauth-${document}/mcp`]);
const localRewrites = [
  ...["/api/:path*", "/oauth/:path*", "/health"].map((source) => ({ source, destination: `${API_URL}${source}` })),
  // The mark tells the API which address it was asked at (D122).
  ...["/mcp", ...WELL_KNOWN].map((source) => ({ source, destination: `${API_URL}${source}?via=web` })),
];

const config: NextConfig = {
  // Or `next dev` writes an AGENTS.md here.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The dish photos are 320 px wide at most.
  images: { imageSizes: [48, 64, 96, 128, 192, 256, 320], deviceSizes: [320, 640], qualities: [75] },
  rewrites: () => Promise.resolve(process.env.VERCEL ? [] : localRewrites),
};

export default config;
