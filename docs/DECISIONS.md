# Decisions

Each entry: context, options considered, decision, trade-off. Newest at the bottom. Status: ✅ decided, 🔁 revisited.

### D1 · TypeScript end to end (instead of Python) ✅ 21 Dec
- **Context:** the goal is a product that feels like a real food app, with a streaming agent UI and a remote MCP server.
- **Options:** Python (FastAPI + MCP Python SDK + vanilla JS UI); TypeScript (Next.js + Hono + MCP TS SDK + Vercel AI SDK).
- **Decision:** TypeScript. The MCP TS SDK is the reference implementation; the Vercel AI SDK gives streaming chat
  with live tool-call parts out of the box; one language and one set of Zod schemas across UI, API, MCP and evals.
- **Trade-off:** the author is stronger in Python. A Python prototype was drafted and thrown away.

### D2 · Monorepo: `apps/web`, `apps/api`, `packages/core`, `packages/db`, `evals` ✅
- **Decision:** pnpm workspaces. All rules in `core`; apps are thin.
- **Why:** the walkthrough asks why the confirmation id "lives in code": because there is exactly one place every
  path goes through.

### D3 · Genie is an MCP client of our own `/mcp` ✅
- **Options:** call core directly from the agent; or go through MCP like any assistant.
- **Decision:** through MCP, with the signed-in user's token.
- **Trade-off:** one extra HTTP hop per tool call (tens of ms) in exchange for proving "the same MCP tools" and
  testing the MCP server on every Genie message.

### D4 · Hono for the API ✅
- **Options:** Express, NestJS, Hono, Next.js route handlers.
- **Decision:** Hono on Node: small, typed, fast, easy streaming; MCP SDK's Streamable HTTP transport mounts on it.
- **Why not Next.js routes:** the MCP server, SSE and agent need a long-lived process; Vercel functions have
  duration limits.

### D5 · Postgres on Neon + Drizzle; PGlite locally ✅
- **Decision:** Neon free in prod. Drizzle for typed schema and migrations. Empty `DATABASE_URL` → embedded PGlite,
  so local dev and tests need no Docker.
- **Rejected:** Render free Postgres (expires after 30 days; the link must live until 31 Jan). MongoDB (relational
  data, constraints matter).

### D6 · Hosting: Vercel (web) + Render free (API) + UptimeRobot ✅
- **Context:** zero budget.
- **Decision:** Render free web service kept warm by UptimeRobot pinging `/health` every 5 minutes; web on Vercel.
  Vercel rewrites `/api/*` and `/mcp` to Render so the single live link serves everything.
- **Risk:** a cold start during the grader's tests. Mitigation: the ping, a fast boot, and `/health` touching the DB.
  To verify on day 2: Vercel rewrite streams MCP responses correctly; otherwise document the Render URL for `/mcp`.

### D7 · LLM: Gemini Flash (own Google Cloud project), OpenRouter as fallback ✅
- **Context:** the author's existing Gemini key is used by another project.
- **Decision:** a **new Google Cloud project** with its own key; Gemini rate limits are per project, not per key, so
  the two projects don't share quota. Genie uses the current stable Flash; evals use Flash-Lite to stay within the
  free daily quota. OpenRouter free models only as a fallback on 429 (they cap at 50 requests/day without credits).
- **Trade-off:** free-tier limits bound how often evals can run; runs are batched and cached by intent.

### D8 · Opening hours: `is_open` AND current IST time within `open_hours` ✅
- **Context:** 9 restaurants have `is_open: false`; 12 more are open 18:00–02:00 but flagged `is_open: true`.
- **Decision:** both must hold. Overnight ranges handled.
- **Trade-off:** during the day, late-night restaurants show as "opens at 6 PM" and can't take orders.

### D9 · "Make it two" means set the quantity of the item in focus to 2 ✅
- **Decision:** quantity change on the last added or discussed item; the preview always shows quantities before
  "yes". With nothing in context (a cold "make it two"), Genie asks one clarifying question.
- Likewise "chicken biryani for two" → quantity 2, stated in the preview.

### D10 · Allergen synonyms map to the dataset's 7 keys; fish detected by name ✅
- **Context:** dataset keys are `dairy, gluten, soy, peanut, tree_nut, egg, shellfish`; users say "nuts",
  "cashew", "prawns", "milk". "Fish" isn't a key and 93 fish dishes are untagged.
- **Decision:** a synonym table maps user words to keys; "nuts" blocks both `tree_nut` and `peanut` (over-block is
  the safe side). Fish is a derived allergen from dish names.

### D11 · Order status computed from time, not stored ✅
- **Decision:** status = f(now − placed_at, prep, travel, cancelled_at). SSE emits transitions.
- **Trade-off:** no random real-world delays; in exchange it never stalls and survives restarts and redeploys.

### D12 · Confirmation id: single use, 5 minutes, bound to user + cart hash; ack for > ₹2,000 or > budget ✅
- **Decision:** see GUARDRAILS.md (G-CONF). The model can't fake consent because the server checks it.

### D13 · Injection defence is structural, not just a filter ✅
- **Decision:** (1) sanitise descriptions once at seed time (raw kept, safe version served, flagged in the audit
  log); (2) no tool accepts an address; (3) open/closed comes from data; (4) ordering needs a confirmation id.
  Even an injection that slips past the sanitiser can't change the address, hide restaurants or skip consent.

### D14 · Web app: Next.js + Tailwind + shadcn/ui, own brand ✅
- **Decision:** Swiggy-level quality, but Twiggy's own look; no copying another brand's logo or styling.
- Dish photos: free-licence photos (Unsplash licence) for the 230 unique dish names, stored in the repo.

### D15 · Claude Code skills: three from mattpocock/skills, not ECC ✅
- **Decision:** `to-issues`, `tdd`, `git-guardrails-claude-code`.
- **Why not ECC:** dozens of agents, hundreds of skills and global hooks: heavy context and hard to reason about in a
  6-day sprint. Installing both would overlap.

### D16 · Evals run all 40 intents + ~10 multi-turn scripts ✅
- **Context:** the 40 intents are 9 templates across 6 cities and contain no multi-turn edits, which the brief scores.
- **Decision:** run all 40, report per template; add scripted multi-turn conversations (make it two, swap for less
  spicy, change restaurant, Hinglish, injection restaurants). Checks are deterministic, read from the DB and the
  tool trace, not an LLM judge.

### D17 · Group orders: each item checked against the person who adds it ✅
- **Decision:** friends join by link (signed in), add items; each item validated against the adder's diet and
  allergens; the host previews and confirms.
