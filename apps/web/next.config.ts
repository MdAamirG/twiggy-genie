import type { NextConfig } from "next";

const API = process.env.VERCEL ? "https://twiggy-genie-api-2oec.onrender.com" : "http://localhost:8787";

/** The web address also serves the API and the MCP server, so that one link is enough and cookies are first-party (D6). */
const config: NextConfig = {
  agentRules: false, // or `next dev` writes an AGENTS.md here
  rewrites: () =>
    Promise.resolve(["/api/:path*", "/mcp", "/health"].map((source) => ({ source, destination: `${API}${source}` }))),
};

export default config;
