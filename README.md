# Twiggy Genie

Order food from any AI assistant. Twiggy exposes its catalogue, cart and orders as **MCP tools**, so a user can say
*"order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian"* in Claude, ChatGPT,
Cursor or Twiggy's own chat, **Genie**, and get it right, safely, every time.

> Status: in development (India AI Open, Round 2). See [`docs/PROGRESS.md`](docs/PROGRESS.md).

## Links

| What | URL |
|---|---|
| Genie web app | https://twiggy-genie-web-beta.vercel.app (log in with one click as a demo user) |
| MCP endpoint | https://twiggy-genie-web-beta.vercel.app/mcp |
| API directly, without Vercel | https://twiggy-genie-api-2oec.onrender.com (also serves `/mcp`) |
| API docs | https://twiggy-genie-web-beta.vercel.app/api/docs |

## What's inside

- **Twiggy Commerce API**: restaurants, menus, carts, orders and an order-status simulator, seeded from the official
  dataset (120 restaurants, 3,000 dishes, 6 cities).
- **Twiggy MCP server**: remote Streamable HTTP at `/mcp`, per-user bearer auth, 8 typed tools.
- **Genie**: Twiggy's own web agent on the same MCP tools: streaming chat, visible tool calls, live cart, Hinglish. It places an
  order only after your yes, and tracks, changes and cancels it in the same chat.
- **The shop**: the same rules without a chat. Search and menus that say which dishes aren't for you and why, a cart, checkout, orders
  that you follow live on a map, "Order again", your usual, and a profile that also connects your own assistant.

## Quick start (local)

Needs Node 24.7 or later and pnpm (`corepack enable`).

```bash
pnpm i
cp .env.example .env              # leave DATABASE_URL empty to use an embedded database
pnpm dev                          # web on http://localhost:3000, api on http://localhost:8787; sets up the database on first start
```

Checks: `pnpm test`, `pnpm lint`, `pnpm typecheck`. With the API running, `pnpm smoke [base-url]` checks its public
contract the way a grader would; it defaults to the local server. On the live link an order is delivered in about 15
minutes, because the simulation runs 3× faster than real time.

On a deployed address, `pnpm smoke` also places and cancels one order through Genie, which takes 3 requests of the free Gemini quota.
`pnpm smoke [base-url] --no-genie` leaves that out.

To run a second copy beside the first, start its API with `PORT=8788`, and its web app in `apps/web` with
`API_URL=http://localhost:8788 pnpm exec next dev -p 3001`.

**Which model Genie uses:** `gemini-3.5-flash-lite`, then `gemini-3.1-flash-lite` when the first nears its limit for the minute, then a
free OpenRouter model. For local work, set `LLM_MODEL=gemma-4-31b-it` and leave `LLM_FALLBACK_MODEL` empty, so that you don't use the live
link's quota.

## Get a test token (for MCP clients and automated tests)

```bash
API=https://twiggy-genie-web-beta.vercel.app
curl -X POST $API/api/eval/token -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"..."}   use as:  Authorization: Bearer <token>
```

Every field is optional: the defaults are `nonveg`, no allergens, Bengaluru and no budget limit. Common words work too, such
as "Vegetarian", "nuts" or "Bangalore". An unknown word returns 400 with the accepted list.

A test token stops working after 7 days without use. Request a new one at any time.

Limits, per minute: 300 test tokens, 10 logins and 10 sign-ups per IP address, and 300 calls per token. Genie takes
10 messages a minute and 40 a day from each address. Over a limit the API
answers 429 with the code `RATE_LIMITED`, and `Retry-After` says how many seconds to wait.

For a token of your own account, or of a [test login](#test-logins), log in and create one on the profile page of the web app, or here.
It doesn't expire, and it can only shop:

```bash
curl -c cookies.txt -X POST $API/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"veg@example.com","password":"twiggy-veg-demo"}'
curl -b cookies.txt -X POST $API/api/tokens -H 'content-type: application/json' -d '{"name":"My assistant"}'
# -> {"id":"...","name":"My assistant","created_at":"...","token":"..."}   the token is shown only this once
```

## Connect a client

Every client needs the MCP endpoint and a token, from either of the ways above.

**Claude Desktop:** Settings → Developer → Edit Config, add this, and restart the app. It needs Node on your computer.
[`mcp-remote`](https://www.npmjs.com/package/mcp-remote) passes the token on, because Twiggy has no OAuth yet.

```json
{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://twiggy-genie-web-beta.vercel.app/mcp", "--header", "Authorization:${AUTH_HEADER}"],
      "env": { "AUTH_HEADER": "Bearer <token>" }
    }
  }
}
```

**Claude Code:**

```bash
claude mcp add --transport http twiggy https://twiggy-genie-web-beta.vercel.app/mcp --header "Authorization: Bearer <token>"
```

**MCP Inspector:** run `npx @modelcontextprotocol/inspector`, then choose *Streamable HTTP*, the URL
`https://twiggy-genie-web-beta.vercel.app/mcp` and the header `Authorization: Bearer <token>`. Or call a tool from the command line:

```bash
npx @modelcontextprotocol/inspector --cli https://twiggy-genie-web-beta.vercel.app/mcp --transport http \
  --header "Authorization: Bearer <token>" --method tools/call --tool-name search_restaurants --tool-arg query="dosa under 300"
```

## Test logins

| Email | Password | Profile |
|---|---|---|
| veg@example.com | `twiggy-veg-demo` | Veg, allergic to peanuts, ₹500 budget, Bengaluru |
| jain@example.com | `twiggy-jain-demo` | Jain, ₹600 budget, Mumbai |
| nonveg@example.com | `twiggy-nonveg-demo` | Non-veg, ₹1,000 budget, Delhi |

These accounts are public and shared, so don't put anything personal in them. You can change their profiles, which
are put back daily and at every restart. Their carts are emptied daily and after an hour without a change. Each has three past orders, which always stay. Orders that visitors
place on them are cleared daily, once they are 24 hours old.

## Feature status

| ID | Feature | Status |
|---|---|---|
| M1 | Auth and profile | ✅ |
| M2 | Commerce API (filters, ETA, lifecycle, closed rules) | ✅ |
| M3 | MCP server (8 tools, schemas, auth, confirmation flow) | ✅ |
| M4 | Genie agent (multi-turn, one clarifying question, preview + "yes") | ✅ |
| M5 | Guardrails in code (allergens, diet, ₹2,000, injections) | ✅ |
| M6 | Evals (40 intents + multi-turn, metrics in README) | ⬜ |
| G1 | Streaming replies + readable tool-call trace | ✅ |
| G2 | Preference memory ("your usual from …?") | ✅ |
| G3 | Live order tracking pushed to chat (SSE) | ✅ |
| + | A full shop beside the chat, with the rider on a map | ✅ |
| B | Voice in/out | ⬜ |
| B | Hinglish | ✅ |
| B | Group orders via shared link | ⬜ |
| B | Time-of-day / weather suggestions | ⬜ |
| + | OAuth 2.1 so Twiggy can be added as a connector by URL | ⬜ |

## Eval results

_TBD: table generated by `pnpm evals` (task success, constraint violations, avg tool calls, latency, cost)._
Details and failure analysis: [`docs/EVALS.md`](docs/EVALS.md).

## Photo credits

The dish photos are from Wikimedia Commons, each under its own licence: see [the credits page](https://twiggy-genie-web-beta.vercel.app/credits).

## Docs

- [`ARCHITECTURE.md`](ARCHITECTURE.md): diagram, data model, flows, trade-offs
- [`docs/DECISIONS.md`](docs/DECISIONS.md): every design decision with alternatives and trade-offs
- [`docs/GUARDRAILS.md`](docs/GUARDRAILS.md): every trap and the code + test that stops it
- [`docs/DATASET.md`](docs/DATASET.md): what we found in the dataset
- [`docs/EVALS.md`](docs/EVALS.md): method, results, failures and fixes
- [`docs/AI_USAGE.md`](docs/AI_USAGE.md): AI usage log
