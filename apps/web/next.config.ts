import type { NextConfig } from "next";

/** Where the API runs locally. Set it to run two copies of the project side by side. */
const API_URL = process.env.API_URL || "http://localhost:8787";

/** What vercel.json does on the live site, for local use: the web address also serves the API and the MCP server (D6). */
const localRewrites = ["/api/:path*", "/mcp", "/health"].map((source) => ({
  source,
  destination: `${API_URL}${source}`,
}));

const config: NextConfig = {
  // Or `next dev` writes an AGENTS.md here.
  agentRules: false,
  experimental: { agentUpgrade: false },
  rewrites: () => Promise.resolve(process.env.VERCEL ? [] : localRewrites),
};

export default config;
