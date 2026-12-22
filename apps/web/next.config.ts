import type { NextConfig } from "next";

/** What vercel.json does on the live site, for local use: the web address also serves the API and the MCP server (D6). */
const localRewrites = ["/api/:path*", "/mcp", "/health"].map((source) => ({
  source,
  destination: `http://localhost:8787${source}`,
}));

const config: NextConfig = {
  // Or `next dev` writes an AGENTS.md here.
  agentRules: false,
  experimental: { agentUpgrade: false },
  rewrites: () => Promise.resolve(process.env.VERCEL ? [] : localRewrites),
};

export default config;
