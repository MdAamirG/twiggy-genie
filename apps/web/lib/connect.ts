/** How to connect each assistant. The same as in the README, which a test in apps/api checks. */
export const connectSteps = (url: string, token: string) => [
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
