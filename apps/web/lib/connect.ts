/** How to connect each assistant. The same as in the README, which a test in apps/api checks. */
export const connectSteps = (url: string, token: string) => [
  {
    client: "Claude or ChatGPT, without a token",
    how: "In Claude, open Settings → Connectors → Add custom connector. In ChatGPT, turn on developer mode in the settings and create a connector. Paste this address, then log in to Twiggy and allow it.",
    text: url,
  },
  {
    client: "Claude Desktop",
    how: "Open Settings → Developer → Edit Config, add this, and restart the app. It needs Node on your computer.",
    text: `{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "${url}", "--header", "Authorization:\${AUTH_HEADER}"],
      "env": { "AUTH_HEADER": "Bearer ${token}" }
    }
  }
}`,
  },
  {
    client: "Claude Code",
    how: "Run this in a terminal.",
    text: `claude mcp add --transport http twiggy ${url} --header "Authorization: Bearer ${token}"`,
  },
  {
    client: "MCP Inspector",
    how: "Run this in a terminal, then choose Streamable HTTP, the address above, and the header Authorization: Bearer followed by your token.",
    text: "npx @modelcontextprotocol/inspector",
  },
];
