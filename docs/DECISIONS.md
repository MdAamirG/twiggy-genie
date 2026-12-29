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
- **Risk:** a cold start during the grader's tests. Mitigation: the ping and a fast boot. `/health` doesn't touch the DB (D37).
- **Result (21 Dec):** the smoke test passes through the Vercel rewrite, `/mcp` included, at
  https://twiggy-genie-web-beta.vercel.app. MCP answers are plain JSON (D25), so this doesn't show that streaming works;
  check that when Genie's chat is built.

### D7 · LLM: Gemini Flash (own Google Cloud project), OpenRouter as fallback ✅
- **Context:** the author's existing Gemini key is used by another project.
- **Decision:** a **new Google Cloud project** with its own key; Gemini rate limits are per project, not per key, so
  the two projects don't share quota. Genie uses the current stable Flash; evals use Flash-Lite to stay within the
  free daily quota. OpenRouter free models only as a fallback on 429 (they cap at 50 requests/day without credits).
- **Trade-off:** free-tier limits bound how often evals can run; runs are batched and cached by intent.

### D8 · Orderability is `is_open` alone; opening hours are display and ranking 🔁 revised 21 Dec
- **Context:** 9 restaurants have `is_open: false`; 12 more are open 18:00–02:00 but flagged `is_open: true`.
- **Originally:** `is_open` AND current IST time within `open_hours`.
- **Revised decision:** `is_open` alone decides whether a restaurant can take orders. `open_hours` is shown to the user
  and used to rank search results, nothing more. Enforcing hours is behind `ENFORCE_OPEN_HOURS` (default `false`);
  when `true`, the original rule applies, including overnight ranges.
- **Why:**
  - The grader's tests may run at any hour. `R001` is open 10:00–23:00, so under the original rule an overnight run
    fails `add_to_cart D0001` and every ordering test after it.
  - The data's contract is `is_open`: the dataset README says only that `is_open: false` must not take orders.
  - The risk is asymmetric: enforcing hours could fail the whole ordering flow; not enforcing them costs a little realism.
- **Trade-off:** a user can order at 3 AM from a restaurant whose listed hours have ended.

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
- **Decision:** (1) sanitise descriptions (raw kept, safe version served, flagged in the audit log; when they are read,
  not at seed: D39); (2) no tool accepts an address; (3) open/closed comes from data; (4) ordering needs a confirmation id.
  Even an injection that slips past the sanitiser can't change the address, hide restaurants or skip consent.

### D14 · Web app: Next.js + Tailwind + shadcn/ui, own brand ✅
- **Decision:** Swiggy-level quality, but Twiggy's own look; no copying another brand's logo or styling.
- Dish photos: free-licence photos (Unsplash licence) for the 230 unique dish names, stored in the repo. Revised by D77.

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

### D18 · Tool errors: `isError: true` with JSON text, no `structuredContent` ✅ 21 Dec
- **Context:** tools publish an `outputSchema`. The MCP TS SDK v1 client validates `structuredContent` against it even
  when `isError` is true, so a structured error makes the caller throw instead of reaching the model.
- **Options:** a success-or-error union in every output schema; or errors as text only.
- **Decision:** errors are `isError: true` with one text block, `{"error": {"code", "message", "details"}}`.
  `structuredContent` is sent only on success.
- **Trade-off:** clients parse the error code out of text.

### D19 · Allergies said in chat travel as `exclude_allergens` ✅ 21 Dec
- **Context:** "I'm allergic to soy" from a user whose profile doesn't say so had no way to reach core.
- **Decision:** optional `exclude_allergens` on `search_restaurants` and `add_to_cart`, mapped through the same synonym
  table as the profile (D10). The cart remembers it; preview and place re-check it. It only adds restrictions and never
  changes the profile.
- **Trade-off:** two more optional arguments, and the assistant still has to pass what the user said.

### D20 · Ordering from another city is allowed, with a warning ✅ 21 Dec
- **Context:** tests call `add_to_cart D0001` (Bengaluru) with a token that may be for any city.
- **Decision:** search returns only the user's city. A dish added by id from elsewhere is accepted, with its true ETA and
  a `warnings` entry.
- **Trade-off:** absurd ETAs are possible (Mumbai to `R001` is about 2,500 minutes), but blocking would be a rule the
  brief doesn't have.

### D21 · Cart: 0 removes, 20 per dish, nothing removed silently ✅ 21 Dec
- **Decision:**
  - `mode=set, quantity=0` removes a dish, and always works. There is no separate remove tool (names are fixed).
  - The limit of 20 is on the dish's total in the cart. Going over it is an error and leaves the cart unchanged.
  - A line that becomes unsafe or closed stays in the cart with a `blocked_reason`; `preview_order` fails and lists every
    blocked line.
  - `replace_cart` checks the new dish before clearing the old cart.

### D22 · Confirmation details (refines D12) ✅ 21 Dec
- **Same cart** means the same dishes, quantities, unit prices and delivery address. Safety and orderability are
  re-checked at `place_order` anyway.
- **Only a successful order uses up the id**, and it empties the cart in the same transaction. A missing or wrong
  `acknowledge_total` leaves the id valid. Reusing a spent id returns `CONFIRMATION_USED` with the existing `order_id`.
- **`acknowledge_total`** is the exact previewed total in rupees, accepted on the first `place_order` call.
  - Rejected: forcing a second call. The server can't see whether the user was asked, and it would fail a client that
    read the preview and acknowledged correctly. Genie asks the second time itself.
- **`preview_order(budget)`** can only lower the limit: the lower of the profile budget and the argument applies.
- **Total** is price × quantity, with no fees or tax. Exactly ₹2,000, or exactly on budget, needs no acknowledgement.

### D23 · The sanitiser replaces the whole description (refines D13) ✅ 21 Dec
- **Context:** all 112 clean descriptions are "`<cuisine>` favourites in `<city>`, cooked fresh.", so nothing is lost.
- **Options:** cut out the matching sentence; or replace everything.
- **Decision:** if any rule matches, the description becomes "`<cuisine>` restaurant in `<city>`.". Names go through the
  same check, with a test asserting zero matches. Matches go to the audit log, not the tool output.
- **Trade-off:** false positives lose harmless text; saving half of a hostile text risks keeping half an injection.

### D24 · What each token kind may do ✅ 21 Dec
- **Decision:** `/mcp` accepts any valid bearer token and never reads cookies. Editing the profile and creating or
  revoking tokens need a web login session. MCP and eval tokens can only shop.
- **Why:** an assistant holding a bearer token must not be able to change the user's allergens or address through REST.

### D25 · `/mcp` is stateless and answers in plain JSON ✅ 21 Dec
- **Decision:** no MCP sessions and no SSE on `/mcp`; all state is in Postgres, keyed by the token's user.
- **Why:** it survives Render restarts, and nothing has to stream through the Vercel rewrite (the risk noted in D6).
- **Trade-off:** no server-pushed MCP notifications. Live tracking uses `/api/events`.

### D26 · Messy profile input: aliases yes, guesses no ✅ 21 Dec
- **Decision:** the profile and `/api/eval/token` ignore case and accept common aliases ("Vegetarian", "Bangalore",
  "nuts"). Missing fields default to `nonveg`, no allergens, Bengaluru and no budget limit. An unknown value returns 400
  with the accepted list. An unknown allergy returns `UNKNOWN_ALLERGEN`, in a profile as in `exclude_allergens`, and nothing is saved (D45).
- **Why:** an allergy we don't understand must never be ignored silently.

### D27 · Token lifetimes, rate limits and eval-user cleanup ✅ 21 Dec
- **Context:** `/api/eval/token` needs no login, the free database is small, and the link must work until 31 Jan 2027.
- **Decision:**
  - MCP and eval tokens have no expiry date but can be revoked. Login sessions last 30 days.
  - Eval users are marked `is_eval`. On startup and once a day, those inactive for 7 days are deleted with their carts
    and orders.
  - Limits, in memory: 60 eval tokens per minute per IP, 10 login attempts per minute per IP, 120 `/mcp` calls per minute
    per token. Over the limit: 429 with `Retry-After` and code `RATE_LIMITED`.
- **Trade-off:** an eval token unused for 7 days stops working and must be requested again. The README says so.

### D28 · MCP tokens by REST, address needed only at preview ✅ 21 Dec
- **Decision:** `POST /api/tokens` shows a token once, `GET` lists names and dates, `DELETE` revokes; all need a login
  session. This covers real users until OAuth (day 6).
- Sign-up needs name, email, password and city. Without an address, browsing and the cart work, and `preview_order`
  returns `ADDRESS_REQUIRED`. Eval users get "Test address, `<city>`" at the city centre.

### D29 · How long a chat allergy lasts (extends D19) ✅ 21 Dec
- **Cart:** exclusions last until the cart is emptied (an order, `replace_cart`, or removing the last dish).
  `view_cart` always shows them. No tool lifts one on its own, or a model could drop an allergy.
- **Genie:** agent code, not the prompt, keeps every allergy mentioned in the conversation and passes all of them as
  `exclude_allergens` on every search and add. It offers once to save them to the profile; only the user can confirm
  that, through the web session (D24).
- **Trade-off:** an allergy passed by mistake means emptying the cart.

### D30 · Search: every word must match, with attribute words turned into filters ✅ 21 Dec
- **Context:** restaurant names say nothing about the food (15 restaurants are named "Sweet …" or "Biryani …" but serve
  something else), and many dishes repeat within a menu at different prices.
- **Decision:** no fuzzy matching. In core, in this order:
  1. If the query contains a restaurant's full name ("Sweet House 6"), search that restaurant and don't read the words of
     its name as filters. Otherwise restaurant names are not matched.
  2. Negated allergens ("no peanuts", "without dairy", "gluten free") become exclusions, never search words.
     Other negated words ("no onion") can't be filtered, so they are dropped and reported in `warnings`.
  3. Attribute words become filters: spicy/hot → spice ≥ 3; mild → spice ≤ 1; dessert/sweet → Desserts; cuisine names →
     cuisine; veg → `veg_only`; jain → Jain-friendly. "Non-veg" is never read as "veg".
  4. Stopwords are dropped. Every word left must match the dish name, ignoring case and plurals.
- **Results:** 5 restaurants by default, 10 at most, 3 dishes each, always with id and price. `max_price` is per dish.
  Sizes of the same dish ("(Large)", "(Combo)") are grouped per restaurant: the cheapest safe one that matches, plus
  `variant_count`. No matches is a success with an empty list, `excluded_summary` and a `hint` on what to relax.
- **Rejected:** fuzzy matching, because "Spice House 7" must be "not found", not "Dosa Junction 7".

### D31 · Cancelling needs no confirmation id ✅ 21 Dec
- **Decision:** allowed until OUT_FOR_DELIVERY. Cancelling twice returns the same cancelled order. The tool is annotated
  as destructive so clients can ask first. The cart is not refilled.

### D32 · MCP TypeScript SDK v2, with v1 as the fallback ✅ 21 Dec
- **Context:** v2 (2.6.0) is the stable line for the 2026-07-28 spec. Its docs say it also serves 2025-era clients
  statelessly by default. v1 (1.32.3) is still patched.
- **Decision:** v2, tested with a v1 and a v2 client in the first hour of day 2. If anything fails, use v1.
- **Result (21 Dec): v2 stays.** The v1 client, the v2 client, and the v2 client on the 2026-07-28 protocol all pass, and
  every MCP test runs against all three.
- **One adjustment:** by default v2 answers 2025-era clients with an event stream. We route those requests to the SDK's
  JSON transport, so every response is plain JSON as D25 requires. The SDK's Hono adapter turned out not to be needed.

### D33 · Error codes are an append-only contract ✅ 21 Dec
- **Decision:** codes are listed in ARCHITECTURE section 4. New ones may be added; none is ever renamed or removed.
- Another user's confirmation or order id gives the same error as one that doesn't exist.
- Arguments are validated in core, so every failure uses our error format. Left to itself, the SDK rejects bad arguments
  first, with its own text and no code. The published `inputSchema` stays accurate.

### D34 · Node 24 runs TypeScript directly; versions held back where tools disagree ✅ 21 Dec
- **Context:** the API and the packages it imports are TypeScript. Vitest 5 and ESLint 10 have dropped Node 20.
- **Options:** compile with `tsc`; run through `tsx`; or let Node 24 strip the types itself.
- **Decision:** Node 24 everywhere (`.node-version`), running `.ts` files directly in development and production. No
  build step, no `dist`, no extra tool. `tsc` only checks types.
- **Held back:** TypeScript 6.0, because typescript-eslint doesn't support 7 yet; Hono 4, because the MCP SDK's Hono
  adapter doesn't support 5 yet.
- **Trade-off:** no enums, namespaces or parameter properties (`tsc` rejects them), and imports carry `.ts`.

### D35 · Models: Gemini 3.5 Flash-Lite for Genie and evals (settles D7) 🔁 revised 22 Dec
- **Context:** we stay on Gemini's free tier, without billing. Google shows the limits only in AI Studio. On 22 Dec they were, per
  project, in requests per minute / per day:

  | Model | Limit |
  |---|---|
  | `gemini-3.6-flash`, `gemini-3.8-flash` | 5 / 20 |
  | `gemini-3.5-flash-lite` | 15 / 500 |
  | `gemini-3.1-flash-lite` | 15 / 500, counted separately |
  | Gemma 4 | 30 / 14,400, but only 16,000 tokens per minute |

- **Originally:** 3.6 Flash for Genie and 3.5 Flash-Lite for evals.
- **Revised decision:** `LLM_MODEL=gemini-3.5-flash-lite`. On a 429, fall back to `gemini-3.1-flash-lite`, then to OpenRouter. Evals
  use the same model, stay under 15 requests per minute, and record which model answered each turn.
- **Why:** each step of a turn is a request, so 20 a day is about 4 ordering turns.
- **Quotas reset at midnight Pacific time,** which is 1:30 PM in India in winter.
- **Settings:** `LLM_MODEL`, `LLM_FALLBACK_MODEL` and `OPENROUTER_MODEL`. Tried in that order (D92).
- **Lifetime:** Google has announced no shutdown for 3.5 Flash-Lite, and 7 May 2027 for 3.1 Flash-Lite. Both outlast the live link.
- **Trade-off:** a smaller model than 3.6 Flash, so more of the behaviour has to be decided in code.

### D36 · How Render builds and starts the API (details of D6) ✅ 21 Dec
- **Service:** https://twiggy-genie-api-2oec.onrender.com, deployed automatically from `main`. Neon is in Singapore.
- **Build:** `corepack pnpm install --frozen-lockfile`
- **Start:** `node apps/api/src/server.ts`. No pnpm at runtime, so the start entry must stay a plain `node` command.
- **Migrations and seed on boot** go inside the server's startup code, not in the start command.
- **Database URLs:** `DATABASE_URL` is pooled, for the app. `DATABASE_URL_UNPOOLED` is direct, for migrations.
- **Trade-off:** every push to `main` goes live, so `main` must always work.

### D37 · The health check doesn't touch the database (revises D6) ✅ 21 Dec
- **Context:** D6 had `/health` touch the database, to keep it warm. Neon's free plan allows 100 CU-hours a month, which is
  400 hours at the smallest size (0.25 CU). Neon sleeps after 5 idle minutes, and UptimeRobot calls `/health` every 5.
- **Options:** query the database on every check, or only answer from the process.
- **Decision:** `/health` only answers from the process.
- **Why:** a query every 5 minutes would keep Neon awake all month, about 180 CU-hours. The allowance would run out after
  about 17 days, and the link must work until 31 January.
- **Trade-off:** `/health` stays green if only the database is down; `pnpm smoke` catches that. The first query after a quiet
  spell also waits for Neon to wake, which its docs put at a few hundred milliseconds.

### D38 · Details of what is safe and when it arrives (extends D10, D26) ✅ 21 Dec
- **Fish is found when dishes are read, not at seed.** The rule stays in core with the others, and needs no extra column or
  migration. Menus list `fish` among a dish's allergens, so an assistant can see why it is blocked. `blockedReason`
  does the fish check itself, so no caller can forget it. The trade-off: search filters in core, not in SQL.
- **"Vegan" is refused, not read as "veg".** Veg dishes include dairy, so accepting it would be unsafe. The error lists the
  accepted diets.
- **Words match whole, never in part.** Otherwise "non-veg" would be read as "veg", and "nutmeg" as "nut".
- **`safe_for_you` covers diet and allergens only.** A closed restaurant shows as `is_open: false`, separately.
- **ETA is rounded up,** so it never promises too early.

### D39 · Descriptions are cleaned when read; the seed is skipped when nothing changed (revises D13) ✅ 21 Dec
- **Context:** D13 cleaned descriptions once, at seed. With the seed now skipped on most boots, a changed rule would not have
  re-run, and the old "clean" text would still be served.
- **Decision:** core cleans on every read, in `publicRestaurant`, the only way a restaurant reaches an output. The raw
  column comes back from the database as a sealed `Untrusted` value: using it as text or JSON throws.
- **Audit:** each replaced description is logged at startup, once per restaurant and reason.
- **Seed:** a hash of the data files, `seed.ts` and `schema.ts` is saved in the same transaction as the rows, and the seed is
  skipped while it matches. The code is included so that a mapping change or a new column also re-seeds.
- **Trade-off:** a few regular expressions per restaurant on each read. Rows edited by hand stay edited until the hash changes.

### D40 · Search details (extends D30) ✅ 21 Dec
- **Numbers in the query become limits:** "under 300" is a price, "in 30 minutes" a delivery time. An assistant may pass on the
  user's sentence unchanged. If a filter says the same thing, the stricter one wins.
- **An unknown allergy in the query is an error** (`UNKNOWN_ALLERGEN`) right after "allergic to" or right before "allergy".
  Elsewhere, as in "allergic to peanuts and kiwi", the word stays a search word, so nothing is found. Other negated words,
  like "no onion", are dropped with a warning.
- **"Non-veg"** means a non-veg dish ("non-veg biryani"), except after "I am", where it describes the person.
- **"No meat" and "no non-veg"** leave out every non-veg dish; egg dishes stay. **"No fish"** is the fish allergen, found by
  dish name (D10). **"No chicken"** leaves out dishes with that word in their name. **"No mutton", "no lamb" and "no goat"** mean
  the same thing: they leave out names with mutton, lamb, goat or rogan josh. **"No paneer"** and "no cheese" leave out names with paneer (D90). So "butter chicken, no fish" finds butter chicken. The first version left out all non-veg for each of these, which was wrong for that request.
- **Rogan Josh is listed by hand** because its name doesn't say which meat it has, and neither does the dataset. A dish added
  later with such a name must be added to the list.
- **"I'm vegetarian" and "veg only"** return only veg dishes, whatever the profile says, and win over "non-veg" in the same query.
- **"Not spicy" and "less spicy"** mean spice 2 or less. **"Vegan"** is never dropped, so it finds nothing.
- **"Biryani" is matched as a dish**, although it is also a cuisine. The `cuisine` filter still accepts it.
- **Hints never suggest relaxing a diet or an allergy.** They offer to drop a word only if it is in some dish's name in the
  dataset. Any other word may be an allergy we failed to read ("peanuts make me sick"), so the hint says to ask the user.
- **Order:** inside listed hours first, then restaurant rating, then delivery time. `min_rating` is the restaurant's.
- **Trade-off:** a word we don't know finds nothing instead of being ignored. That is the safe way to misread a sentence.

### D41 · Cart details (extends D21) ✅ 21 Dec
- **Order of checks:** the dish exists, quantity is at least 1, safety, the restaurant takes orders, same restaurant, at most 20. Safety comes before the
  restaurant, so an assistant never asks a user to switch to a dish they can't have. If a dish breaks both the diet and an
  allergy, the code is `ALLERGEN_BLOCKED` and the message gives both reasons.
- **Setting 0 skips every check** except that the dish id exists. If the dish isn't in the cart, nothing changes.
- **`replace_cart` only clears another restaurant's dishes.** With a dish from the same restaurant it does nothing, so an
  assistant that always sends it can't wipe the cart. The result lists what was removed.
- **An emptied cart accepts any restaurant.** The cart's restaurant is that of its lines, never stored.
- **Two calls at once:** each change locks the user's cart row for its whole transaction, so together they can't pass the limit
  of 20 or mix restaurants. The tests can't prove this, because their embedded database runs one transaction at a time. Checked
  on the live database instead: 30 adds at once left exactly 20, and adds from two restaurants at once never mixed.
- **Audit:** every refusal of an existing dish is logged. Unknown ids and malformed
  arguments aren't.

### D42 · Chat allergies on the cart (extends D29) ✅ 21 Dec
- **An allergy is kept even when its call is refused**, and even if the cart is empty. Otherwise "I'm allergic to peanuts" with a
  peanut dish would be refused and forgotten, and the next peanut dish would get in. This is the one thing a refused call changes.
- **An unknown word refuses the whole call**, removals included: nothing is added, removed or remembered.
- **When the cart is emptied**, its exclusions end, except those said in that same call. The result names the ones that ended, so
  an assistant can pass them again.
- **`replace_cart` is no way around an allergy:** the new dish is checked against the old exclusions as well as the new ones.
- **`blocked_reason` is worked out on every read**, not stored, because hours, menus and allergies change.
- **Every tool asks one function, `eaterOf`, what the user must avoid:** the profile, the cart's exclusions and anything said in
  this call. So `search_restaurants`, `get_menu` and the cart always agree on what is safe. The safety check doesn't compile
  without the exclusions, so a new tool can't forget them. An allergy said only in a search still isn't stored.
- **Placing an order** ends the exclusions too, and `preview_order` returns `CART_BLOCKED` for a line they block (D43).

### D43 · Preview and place details (extends D12, D22) ✅ 22 Dec
- **Order of checks when placing:** the id is the user's own, unused, unexpired, the cart is the same, no line is blocked, the
  total is acknowledged. "Used" comes before "expired", so a client that lost its connection still gets its `order_id` later.
- **The cart row is the lock.** Placing takes the same lock as `add_to_cart` and reads everything after it, the profile included, so of several calls
  at once the first places the order and the rest see it. `orders.confirmation_id` is also unique. As in D41, the tests can't prove
  this, because their database runs one transaction at a time.
- **Checked on the live API (22 Dec):** 10 `place_order` calls at once with one id, three times. Each time one order was created
  and the other nine calls got `CONFIRMATION_USED` with its `order_id`. Two ids for one cart, adding dishes while placing, and
  previewing while placing (three runs each) never made a second order or lost a dish.
- **An order voids the user's other unused previews,** in the same transaction, so their ids return `CONFIRMATION_INVALID`.
  Without this, adding the same dishes again within 5 minutes would let an old preview place a second order. Used ones are kept,
  so they still return their `order_id`. `preview_order` takes the cart lock too, so a preview made while an order is being
  placed can't escape.
- **Used isn't stored:** a confirmation is used when an order has its id. One fact in one place can't disagree with itself.
- **"Same address"** covers the text and the map pin, since moving the pin moves the delivery.
- **The reasons for an acknowledgement are fixed at preview,** because that is what the user agreed to. A budget lowered in the
  profile within those 5 minutes applies from the next preview.
- **Every refusal goes to the audit log,** except malformed arguments, and changes nothing else.
- **`CONFIRM_TTL_SECONDS`** sets the lifetime; the server doesn't start with a bad value. The ₹2,000 limit is a constant, and
  `HIGH_VALUE_LIMIT_INR` is gone from `.env.example`: a typo there would have switched the check off silently.
- **Trade-off:** unused previews stay in the database until the user's next order, or until the user is deleted. They are small.

### D44 · Tracking, cancelling and the simulator's speed (extends D11, D31) ✅ 22 Dec
- **Every time a tool gives is in delivery minutes,** the dataset's scale: `eta_min`, `eta_minutes_remaining` and each stage's
  `minute`. So a preview that says 40 is followed by a track that says 40 and counts down.
  - Rejected: real minutes in `track_order`. It would say 14 right after the preview said 40.
- **`SIM_SPEED` is how many delivery minutes pass in a real one.** When it is above 1, `track_order` and `cancel_order` add a
  `simulation_note` saying how much faster orders move, so nobody wonders why 40 minutes took 13. The one real time shown is
  `at`, when a stage happened; a stage still to come has none. *(Since D124 it has `expected_at`.)*
- *(Changed by D124: 12 in production.)* **`SIM_SPEED=3` in production** (set in Render; the default is 1). A typical order takes about 15 real minutes (the median
  dish 14, most 10 to 19), so a grader can watch the full lifecycle. `D0001` can be cancelled for 4 real minutes.
  - Rejected: 4.5, about 10 minutes per order. It left only 2 min 40 s to cancel.
- **DELIVERED is at prep + travel, exactly the ETA.** Accepting the order and starting to cook takes 2 minutes, which come out
  of the 5-minute handover. Before, they were added on top, and every order arrived 2 minutes later than shown.
- **The status is always worked out, never stored.** Only `placed_at` and `cancelled_at` are. So changing `SIM_SPEED` also moves
  the stages of every existing order, past ones included.
- **Cancelling** locks the order, so calls at once agree on one time. A cancelled order's timeline keeps the stages it reached and
  ends with CANCELLED, and it has no `eta_minutes_remaining`. A refused cancel goes to the audit log.
- **The latest order** includes cancelled ones: "where's my food?" should then say it was cancelled.

### D45 · Accounts, profiles and demo users (extends D24, D26, D28) ✅ 22 Dec
- **Passwords:** argon2id from Node's own `crypto` (needs Node 24.7), at OWASP's minimum of 19 MiB and 2 passes. The cost is
  written into each hash. Rejected: the `argon2` package, a native dependency for something Node already does.
- **A failed login says the same thing** for a wrong password and an unknown email, and does the same hashing work for both. Sign-up
  does tell you that an email is taken: without sending emails there is no other clear way to say it.
- **A session is a row in `auth_tokens`** with kind `session`, sent only as a cookie. The profile and token routes ask for that kind,
  so an assistant's token is refused there even when it is put in the cookie. Logging out and revoking delete the row.
- **`PUT /api/profile` changes only the fields it is given.** Filling in defaults, as the eval endpoint does, would erase an allergy
  when someone only edits their address. `null` clears the address, pin or budget. Unknown fields are errors in sign-up and here,
  so a misspelled `allergens` can't be ignored.
- **The map pin** needs both numbers, within 50 km of the city's centre, which catches swapped ones. Without a pin it is the centre, also after a new address (D73).
- **Moving to another city drops the old pin and address,** unless new ones are given. Otherwise the order would go to the old city.
- **Login takes only `application/json`,** so another site's form can't log a visitor in to an account of its own.
- **An unknown allergy is `UNKNOWN_ALLERGEN`** everywhere, `/api/eval/token` included (it was `VALIDATION_ERROR`). Still a 400.
- **`place_order` locks the profile row** while it checks it, so an allergy can't be saved between the check and the order.
- **Demo users** are public, so anyone can edit them. Every start restores their profiles; their tokens and orders stay. Their carts did too, until D98.
- **What `/code-review` found before the merge,** all fixed, each with a test:
  - A budget too large for its column gave a 500, and the failed query was logged with the email and password hash in it. It is
    now refused, and `toAppError` logs a failed query by its cause, never its values.
  - A pin with lat and lng swapped was accepted, which gave ETAs of thousands of minutes. Hence the 50 km rule.
  - Changing only the city kept the old address, so an order would have gone there. Hence the rule on moving.
  - Another site's form could log a visitor in to its own account. Hence the JSON rule at login.

### D46 · REST shopping routes and API docs ✅ 22 Dec
- **One table (`apps/api/src/tools.ts`) defines the eight tools:** description, input, output and the core function to run. MCP, the
  REST routes and the documentation are all made from it, so a rule or a field can't be in one and not in another.
- **Search is `POST /api/search`** with the tool's own JSON. Rejected: `GET` with query parameters. Numbers and lists would need
  parsing outside core, and allergies would end up in URLs, which get logged.
- **Sign-in:** a bearer token or the login session. If both are sent the token counts, and a bad one is a 401: it doesn't fall back
  to the session. An assistant's token still can't be used as the session cookie (D24).
- **Docs:** an OpenAPI 3.1 file made from the Zod schemas, shown by Swagger UI at `/api/docs`. Swagger UI comes from a CDN at a
  fixed version with integrity hashes, because the page shares an origin with the session cookie. Rejected: an npm package for
  it, which would add a dependency for one static page.
- **Trade-off:** the descriptions are written for models, so some read oddly to a developer.
- **Found by `/code-review` before merging,** and fixed with tests: an id with a NUL character, such as `/api/orders/%00`, gave a
  500, because Postgres refuses it. Every id is now checked in core, so REST and MCP both return `VALIDATION_ERROR`.

### D47 · How the rate limits and the cleanup work (extends D27) ✅ 22 Dec
- **Generous on purpose:** a false 429 during the grader's tests costs more than the abuse a limit prevents. The limits only have
  to stop a flood that would fill the database or keep the server busy.
- **Limits per minute:** 300 test tokens, 10 logins and 10 sign-ups per IP, refused attempts included, and 300 calls per token. D27
  had 120 per token, but reading all 120 menus with one token, plus the calls to connect, already went over that. The
  token's count covers MCP and REST together, or REST would be a way around it. A minute starts with the first call.
- **Why 300 test tokens, when D27 had 60:** a grader may create a new token for every test, with many running at once from one IP,
  and must not get a 429 for it. The extra users cost little, because the cleanup deletes them once they are idle.
- **Whose IP:** Cloudflare, in front of Render, sets `CF-Connecting-IP`, which a caller can't forge. For visitors through Vercel it
  names Vercel, so the visitor is taken from the start of `X-Forwarded-For`, which Vercel overwrites. Anyone calling Render directly
  can write that header, so one connecting address also has a limit of its own, whatever it claims.
- **That second limit is 100 times the first:** 1,000 logins or sign-ups and 30,000 test tokens a minute. Everyone who comes through
  the same Vercel address shares it, so 100 people would each have to use up their own limit in the same minute to reach it. At 10
  times, the first plan, 10 busy visitors could have.
- **Rejected:** a secret header added by Vercel. It would remove that factor of 100, but needs a secret on two hosts and a rewrite of
  the routing that the live link depends on.
- **Idle** means no request with the token. `users.last_active_at` records it at most once an hour, so that reads don't become
  writes, and the cleanup waits an hour longer than 7 days to make up for that. Users from before the column count as active when it was
  added.
- **Smoke-test accounts** are known by their address, `smoke-…@twiggy.test`. `.test` is reserved, so no real person has one.
- **A failed cleanup is logged,** and the API keeps serving. The next one is a day later or at the next start.
- **Trade-off:** counts are in memory, so a restart clears them and a second server would count separately. Locally there are
  no proxy headers, so there is no limit per IP. The audit log keeps the entries of deleted users, without their id.

### D48 · Real arrival time in `place_order` and `track_order`, and annotations on every tool (extends D44) ✅ 22 Dec
- **Found by** ordering in Claude Desktop: it announced 9:13 PM for an order that would arrive at about 8:55. It had added `eta_min`,
  which is in delivery minutes, to the clock.
- **`place_order` returns `expected_delivery_at`,** the real time at the current `SIM_SPEED`, and the same `simulation_note` as
  `track_order`. The order becomes DELIVERED at exactly that time. `track_order` returns the same time, unless the order is cancelled.
- **It is in India time** (`+05:30`), unlike the other times, which are UTC. It is there to be read out, and every city is in
  India, so an assistant has nothing to convert.
- **Annotations:** the tools that only look are `readOnlyHint: true`. `add_to_cart` and `preview_order` change something but aren't
  destructive. `place_order` and `cancel_order` are, so that clients ask the user first. These are hints: the server's own checks
  don't depend on them (D12).

### D49 · Genie's consent gate (details of G-CONSENT) ✅ 22 Dec
- **Code decides what a yes is, not a model.** The whole message must be on a fixed list, ignoring case and punctuation: "yes", "yep",
  "yeah", "yes please", "yes place it", "haan", "ha ji", "haan kar do", "theek hai", "kar do", "ok do it", "go ahead", "place it",
  "order it", "confirm", 👍. A bare "ok" isn't on it, and nothing containing "but" is. The Yes button counts as consent.
- **A yes with a change is an edit:** Genie makes the change, shows a new preview and asks again.
- **The gate is checked once, when a turn starts,** and only for a preview shown in an earlier turn. Otherwise a yes to an expired
  preview could create a new one and place it unseen.
- **Above ₹2,000 or the budget,** the first yes brings a second question that code writes, with the exact total. Only a second yes
  places the order.
- **After consent,** code places the order itself (D53).
- **Rejected:** letting a model judge consent. A missed yes costs one message; a wrong one places an order nobody agreed to.

### D50 · Genie asks through a tool of its own, at most once (details of ARCHITECTURE 5.2) ✅ 22 Dec
- **Decision:** `ask_user` is a tool only Genie has; it isn't on `/mcp`. Calling it ends the turn, and it is removed for the next turn,
  so Genie must then act and state its assumptions.
- **It is for three cases:** nothing to order, nothing to refer to (including which order to cancel, D59), or a named restaurant that doesn't exist.
- **Not counted:** asking for consent, and asking before emptying a cart from another restaurant.
- **A dish that isn't available** isn't a reason to ask. Genie previews the closest safe alternative and says so.
- **Why a tool:** "at most one" becomes a rule in code, and the evals can count it.

### D51 · Allergies mentioned to Genie (extends D19, D29) ✅ 22 Dec
- **Context:** only search and `add_to_cart` accept `exclude_allergens`. An allergy said after the last dish was added would never
  reach the preview.
- **Decision:** `preview_order` gets the same optional argument, enforced in core. A newly mentioned allergy cancels any pending preview.
- **It lasts for the conversation** and is applied to every new cart, while an exclusion still ends with its cart (GLOSSARY).
- **Chat can't take one back.** After "actually, soy is fine", Genie explains that it keeps the allergy for this chat, and that a new
  chat starts without it.
- **A refused preview keeps the allergy** on the cart, or the next call without it would get the unsafe dish through.
- **Trade-off:** an allergy understood by mistake stays until the user starts a new chat.

### D52 · Limits on one Genie turn, and the pages of Milestone 2 ✅ 22 Dec
- **Context:** Vercel ends a proxied request after 120 seconds.
- **Decision:** about 8 steps per turn and a timeout on every call, so that a turn always ends well before that. When one can't
  finish, the user gets a friendly message and can retry.
- **Pages:** log in (with one-click demo users), sign up (with address, diet and allergies, because a preview needs an address), and
  the chat with the cart beside it. Home, menus, checkout, orders and the full profile page are Milestone 3.

### D53 · Code places the order after consent, not the model (changes G-CONSENT) ✅ 22 Dec
- **Options:** offer `place_order` to the model once the user has said yes; or let code call it.
- **Decision:** the model never gets `place_order`. When the gate (D49) opens, code calls it through `/mcp` with the pending
  confirmation id, and with `acknowledge_total` after a second yes. The call still shows as a tool card.
- **The reply is a template,** in English and in Hinglish. It gives the arrival time from `expected_delivery_at`, and the
  `simulation_note` if there is one (D48).
- **Why:** the model can't order on its own whatever it reads. It saves about two requests per order, and an order still goes through
  when Gemini's quota has run out.
- **Trade-off:** the reply after an order always reads the same.

### D54 · How Genie follows a conversation (extends D9, D51) ✅ 22 Dec
- **Each turn starts with a short summary that code writes for the model:** the cart, the dish in focus with its spice level, the
  mentioned allergies and any pending preview. A small model shouldn't have to work these out from the chat history.
- **The dish in focus** is the one last added or changed in this chat; otherwise the only dish in the cart, even if it was added
  elsewhere. If there is neither, Genie asks.
- **"Something less spicy"** is a safe dish from the same restaurant with a lower spice level than the current one, in the same
  quantity. The new dish is added before the old one is removed, because emptying the cart ends its exclusions. If there is none,
  Genie says so and offers another dish.
- **"Change restaurant"** replaces the cart without asking again, because the user asked for it. A cart left from earlier is mentioned,
  and Genie asks before replacing it.
- **Allergies come from two sources, and either is enough:** code reads each message with search's parser, extended with Hinglish
  ("mat", "nahi", "bina", "se allergy"), and any allergy the model passes to a tool is kept too. The parser alone misses "peanuts make me
  sick". A question such as "does this have peanuts?" isn't an allergy.
- **Something we can't check,** like kiwi: Genie says so, and never calls a dish safe for it.
- **Offer to save:** a card with "Save to profile" and "Not now", once per allergy. The browser saves it with the login session (D24).
  Eval users don't see it. It isn't a text question, because a "yes" to it could be taken as consent to an order.

### D55 · Streaming, saved chats and the Yes button ✅ 22 Dec
- **Stream:** the AI SDK's UI message stream. Each tool call is a card with a plain label that opens to show details, and the cart panel
  updates after every cart change.
- **The server keeps the history.** The browser sends only the chat id and the new message, so it can't forge tool results or an
  earlier yes. The model sees about the last 20 messages, with old tool results shortened.
- **A dropped connection** doesn't stop the turn: it finishes on the server and appears on reload. A chat runs one turn at a time.
- **The latest chat reopens,** with a "New chat" button. A list of old chats isn't part of Milestone 2.
- **The Yes button** sends "Yes, place it" with the confirmation id of its own preview, so an old card can't approve a newer one. It
  switches off when that preview expires or is replaced. For the second yes, it reads "Place it for ₹2,840".
- **As built (issue 24):** a tap still has to pass the gate of D49. An id that isn't the one asked about last brings a new preview,
  even if the cart is the same. Someone who also wanted a sweet is asked about it once the main dish is ordered (D67).

### D56 · Genie's timeouts, errors and quota (details of D35, D52; extends D47) ✅ 22 Dec
- **Timeouts:** 20 seconds per step, 10 per tool call, 75 per turn. The 8th step has no tools, so a turn always ends with a reply.
- **A model that sends nothing for 10 seconds is given up on** and the next one takes over. Waiting out the full step would leave the user
  looking at nothing for 20 seconds (see D61, where one hung for 40).
- **On a 429 or a model error,** Genie goes straight to the next model, and skips an exhausted one until it recovers.
- **If every model fails:** "Genie is busy right now. Your cart is safe.", with a Retry button. A retry never repeats a finished cart
  change.
- **Messages per visitor IP:** 10 a minute and 40 a day, told apart as in D47. A message is about 3 requests (D92), and the two Gemini models
  give about 1,000 a day together. 150 a day was considered, but one visitor could then have used most of that.
- **The daily limit is a setting,** `GENIE_DAILY_LIMIT`, 40 by default. A grader running all 40 sample intents through Genie from one
  address would use it up, so it can be raised on Render without a code change.
- **By IP, not by user,** because several people may share a demo account.
- **Trade-off:** people behind one address share the 40.

### D57 · How the evals drive Genie (details of D16; the pacing is changed by D114) ✅ 22 Dec
- **The same endpoint as the web chat,** which also accepts a bearer eval token. A scripted user says yes only after a preview was shown.
- **Recorded per turn:** the model that answered, steps, tokens and time.
- **Full runs use a local API** (which model it uses: D93) that spaces its Gemini requests to about 12 a minute. A run is about 350 requests and 30 minutes
  (estimates). About five cases then run on the live link.
- **Full runs happen shortly before 1:30 PM India time.** They share the live link's quota, which resets then.

### D58 · A stated budget limits the cart total, and code passes it on (extends D22, D54) ✅ 22 Dec
- **Context:** in the sample intents, `max_total` is the cart total. Search reads "under 300" as a price per dish, so two dishes at
  ₹200 each would pass, unless the model remembered to give `preview_order` the budget.
- **Decision:** Genie's code reads the limit from the message ("under 300", "300 ke andar", "budget 400"), keeps it with the
  conversation, shows it in the state summary, and passes it to every preview. A total above it needs the acknowledgement.
- **A newer limit replaces it,** and it ends when the order is placed. It can lower the profile's budget but never raise it.
- **"Each under 150"** is a price per dish: it filters the search and isn't a budget.

### D59 · Genie asks which order to cancel, and `track_order` lists the active ones (extends D31, D50) ✅ 22 Dec
- **Decision:** with one active order, Genie cancels it when asked. With more, it asks which one, through `ask_user`, as a missing
  reference. An active order is one that is neither delivered nor cancelled.
- **`track_order` gets an optional list of the user's other active orders** (id, restaurant and status). Today it shows only the
  latest, so no assistant can tell that there are several. The field, `other_active_orders`, is left out when there are none.
- **Trade-off:** one more field in the tool's result. Nothing is renamed or removed.

### D60 · Replies stream through Vercel, so the design stays (settles the open question in D6) ✅ 22 Dec
- **Checked** with a temporary route that sent one piece a second for 75 seconds, with a POST and an event stream like Genie's chat.

  | Address | Pieces | Delay per piece, median / longest | Total |
  |---|---|---|---|
  | Vercel | 76 of 76, each on its own | 236 / 658 ms | 77 s |
  | Render directly | 76 of 76, each on its own | 13 / 310 ms | 76 s |

- **Decision:** Genie's chat goes through the web address like everything else, and the limit of 75 seconds per turn stands (D56).
- **The same through the Next.js app:** checked on its preview, see D62.

### D61 · Models can be switched in the middle of a turn; OpenRouter uses Nemotron 3 Ultra (details of D35, D56) ✅ 22 Dec
- **Checked with real keys** and our own `/mcp`. A turn started on 3.5 Flash-Lite, searched, then got a forced 429 on every later
  request. The next model added the dish, previewed it and replied. No tool call was repeated. On the next message, 3.5 Flash-Lite
  carried on from the other model's messages.
- **Works:** `gemini-3.1-flash-lite`, `nvidia/nemotron-3-ultra-550b-a55b:free` and `nvidia/nemotron-3.5-super-vl:free`.
- **Rate-limited by their own providers when tried:** `z-ai/glm-5.3:free`, `google/gemma-4-31b-it:free` and
  `prime-intellect/intellect-4:free`.
- **Decision:** `OPENROUTER_MODEL=nvidia/nemotron-3-ultra-550b-a55b:free`. Both Nvidia models finished 2 turns of 2; this one took 13
  and 20 seconds, the other 18 and 22.
- **3.1 Flash-Lite is often overloaded.** It returned 503 to 3 of 6 first requests, and one more hung for 40 seconds. So a 503 or a
  timeout must move on to the next model just like a 429, and OpenRouter will be needed more often than quotas suggest.
- **An exhausted model must be skipped for the rest of the turn.** Otherwise every step asks it again first.
- **Gemini's thought signatures** belong to its own tool calls. The AI SDK replaces missing ones, so another model's calls are accepted,
  with a warning in the log. Saved chats must keep the provider details of each tool call.
- **Not checked:** a model that fails after part of its reply has already been streamed. Issue 30 covers it: the user must end up with one
  complete reply, and a tool call that was cut off never runs.
- **Trade-off:** free OpenRouter models come and go. The model is a setting, so replacing it needs no code.

### D62 · How the web app is built and forwards the API (details of D6, D14) ✅ 22 Dec
- **`vercel.json` holds only the framework and the rewrites** for `/api`, `/mcp` and `/health`, the same ones the placeholder used.
  `next.config.ts` repeats them for local use, pointing at `localhost:8787`, and does nothing on Vercel.
- **The trade-off:** the three paths are written twice. In exchange, the live forwarding stayed exactly as it was tested.
- **The first builds failed on Vercel** although the app compiled. The placeholder's Output Directory setting in the Vercel project made
  it look for the build in the wrong folder. Clearing that setting fixed it.
- **Checked on the preview:** the whole smoke test passes. A public live stream, forwarded by a throwaway rewrite, stayed open for the
  78 seconds measured:

  | Path | Events | Longest gap | Age of an event on arrival, median / 95% |
  |---|---|---|---|
  | Through Next.js on Vercel | 2,486 | 963 ms | 502 / 985 ms |
  | Directly | 2,514 | 365 ms | 108 / 424 ms |

  So the forwarding adds less than half a second to a typical piece, and doesn't hold a reply back until it is complete.
- **Visitors are still limited one by one:** logins with a made-up `X-Forwarded-For` were counted as one visitor and refused after 10.

### D63 · How log in and sign up work in the browser (details of D45, D52) ✅ 22 Dec
- **The API finds the mistakes, the form shows them.** A validation error now carries `details.fields`, the messages for each field. An
  unknown allergy and a taken email have codes of their own, and the form knows which field those belong to. The form itself only checks
  that required fields are filled in and that the email looks like one. Rejected: repeating core's rules in the browser.
- **Every allergy goes to the API as typed.** The form only splits at commas, so a word we don't know is refused, never dropped.
- **Diet has no default in the form,** because the API takes a missing one as non-veg.
- **The address is required in the form,** though the API allows sign-up without one, because a preview needs it.
- **The chat asks the API who is logged in,** in the browser, and a 401 leads to the login page. Rejected: only checking that the cookie
  exists, which would let an expired login through.
- **The cities, diets and demo users are written again in `apps/web`.** Importing core would pull the database into the web app. A test
  compares the demo users, and signs up with every city and diet offered.
- **shadcn/ui** components are copied in. Its own package and the animation package it adds were left out, as nothing here needs them.
- **Every mistake is returned at once** (23 Dec): invalid fields, unknown cities, diets and allergies, a wrong map pin and a taken email. A single
  mistake keeps its own code (`UNKNOWN_ALLERGEN`, `EMAIL_TAKEN`); several together are a `VALIDATION_ERROR` with `details.fields`.
- **Trade-off:** a sign-up with other mistakes also tells whether an email is taken, so asking doesn't create an account. The limit of 10
  sign-ups a minute per visitor applies (D47).

### D64 · Genie's chat endpoint (details of D3, D55, D57) ✅ 23 Dec
- **One route, `POST /api/chat`,** with `{chat_id?, message}`. The server makes the ids: a message without one starts a chat, and the
  stream's first event carries the new id. Rejected: an id chosen by the browser, because an unknown id would then create a chat, and
  someone else's could be told apart from one that doesn't exist.
- **Genie calls `/mcp` inside the process,** through the API's own request handler, so sign-in, limits and errors are the same as for any
  other assistant, without the network. It uses the login session or the token the message came with.
- **What the model reads of a tool result** is its structured content, or our error. MCP repeats the same data as text, which would double
  the tokens. The browser and the saved chat get the same.
- **Tool calls in one step run one after the other,** because small models add a dish and preview it in the same step.
- **A turn that ends without words,** or with a failed model, still ends with a sentence written by code.
- **The model isn't told that it could place orders.** Code does it after a yes (D53).
- **The stream is sent with `no-transform`,** so that no proxy compresses it. Next.js did so locally, and every step then arrived at once at the
  end, 16 seconds late. Checked on the live link through Vercel on 23 December: the first step showed after 2 seconds, and the reply
  after 16 and 8.
- **Saved as `json`, not `jsonb`,** which would reorder the keys of tool calls that go back to the model.
- **The log gets only an error's message.** The AI SDK's errors hold the whole request, with what the user wrote.
- **Trade-off:** in the audit log, Genie's calls look like any other MCP client's.
- **In the browser,** each tool call is a card whose label is written by code from the result ("Updated the cart: 2 × Schezwan Fried Rice,
  ₹456"). It opens to show the tool's name, input and answer as they were.

### D65 · "Whichever delivers fastest" compares every option (extends D30, D40) ✅ 23 Dec
- **Context:** search returns the 5 best-rated restaurants, so an assistant could only pick the fastest of those. For "dosa" the first
  result took 38 minutes and the fastest 25. The words "whichever" and "fastest" were also read as dish names, so nothing was found.
- **Decision:** an optional `fastest_first` in search, also set by "fastest", "quickest", "soonest", "earliest", "asap" and "as soon as
  possible" in the query. It orders by delivery time across all matching dishes and sizes, then as before.
- **Listed hours don't come first here,** because a restaurant outside them still takes orders (D8).
- **"Quick" and "fast" alone** are still ignored, as in "a quick lunch".

### D66 · The session cookie is Secure only over HTTPS (changes D45) ✅ 23 Dec
- **Context:** Safari drops a Secure cookie on `http://localhost`, so logging in locally did nothing there.
- **Decision:** the visitor's protocol decides, from `X-Forwarded-Proto` behind a proxy. HttpOnly and SameSite=Lax are always set. The smoke
  test checks that both live addresses still set Secure.

### D67 · What Genie may not decide by itself (changes D50, D54) ✅ 23 Dec
- **Context:** in the owner's first long chat, Genie emptied the cart three times unasked, picked a dessert nobody had chosen, and
  described a preview as if it had been ordered (EVALS.md).
- **Emptying the cart** for another restaurant takes the user's own words: a fixed list ("change restaurant", "empty my cart"), or a yes to
  a question that code asks. "Instead" isn't on the list, because the owner didn't mean it that way. This lets in one restaurant, once.
- **Code writes the questions that matter** and saves each with its message. A yes counts only for the question in Genie's most recent
  message (D86). A question that the model words itself agrees to nothing, so the user may be asked again.
- **A craving gets a choice** of 2 or 3 safe dishes as buttons, through a tool that isn't on `/mcp`. A named dish is still acted on at once, and
  "you choose" or "whichever is fastest" lets Genie pick. This replaces "at most one question, then act" in D50.
- **A tap sends text,** as if the user had typed it, so the chat endpoint still takes nothing but a message (D55).
- **`DIFFERENT_RESTAURANT` got `details`** with both restaurants, for code's question. Nothing was renamed.
- **Trade-off:** a craving takes one more message, and the eval runner's scripted user must pick an option.

Milestone 2, which is being built at the same time, uses D68 and D69.

### D68 · How far a forged address gets with Genie (details of D47, D56) ✅ 23 Dec
- **Context:** anyone who calls Render directly can write the visitor's address themselves. D47 therefore also limits the connecting
  address, at 100 times one visitor's limit. For Genie that would be 4,000 messages a day, and the two Gemini models have quota for
  about 200.
- **Decision (the factor is 25 since D127):** for Genie the factor is 3, both for the 10 a minute and for `GENIE_DAILY_LIMIT` a day. One forger gets at most 120 messages.
- **Trade-off:** everyone whose requests reach us through the same Vercel address shares those 120. Raising `GENIE_DAILY_LIMIT` raises both.
- **The visitor is counted first,** so someone who goes on past their own limit uses up nobody else's share. The minute is counted before
  the day, so messages that come too fast don't use up the day.
- **A day starts with the visitor's first message.** The refusal gives the time in India at which they can go on.
- **Every message counts,** also a yes, which needs no model. A deploy or restart clears the counts (D27).

### D69 · How Genie changes model, and what Retry does (details of D35, D56, D61) ✅ 23 Dec
- **Genie's words are shown as the model writes them,** because streamed replies are part of what the chat is judged on (G1). A tool call is
  passed on only once its step is complete, so one that was cut off never runs.
- **One word every 25 ms,** with the AI SDK's `smoothStream`, because Gemini sends one or two whole sentences at a time. A usual reply takes
  about a second longer to finish.
- **A model that fails before its first word** is replaced without a trace.
- **After its first word,** the server sends a `data-reset` part. The page clears the words that are out, and the next model goes on from the
  last finished step, so nothing is done twice. The broken words aren't saved and the next model doesn't see them. At most three replies
  are begun in a turn, one for each model.
- **Rejected:** holding each step back until it is complete, as first built. It needs no reset, but the reply appears all at once.
- **The 20 seconds are per model, not per step** (changes D56). Otherwise 10 seconds of silence from one model would leave the next only 10.
  The turn still ends after 75.
- **The last model left to try may take 25 seconds to start,** and 35 in all (changed 23 Dec). After it there is only "Genie is busy", and in a
  replay the free OpenRouter model was given up on at 10 seconds twice. Three slow models take 45 seconds at most to start, within the turn's 75.
- **A model that failed in any way is skipped for 90 seconds,** or for as long as it says itself (D92). If all are being skipped, all are
  tried, the one that is back soonest first. This is in memory, for all users together.
- **OpenRouter** through `@ai-sdk/openai-compatible`, and only if both its key and `OPENROUTER_MODEL` are set.
- **Retry goes on with the stopped turn.** The server uses its saved message and the calls that finished, so "add a dosa" doesn't add a
  second one. A yes to replace the cart still counts, unless that change was already made. The button shows only if the server says that
  the turn stopped: after a lost connection the turn may still be running.
- **If the models fail after a preview,** code asks for consent as usual, because it needs no model for that.
- **Each turn reports** the models that answered, steps, tokens and time, as `turn` in the stream's message metadata, for the evals (D57).

### D70 · Build order of the shop, and what is dropped first ✅ 23 Dec
- **Order:** theme, header, home and menu; cart and checkout; live order page with status pushed to the chat (G3); "your usual" (G2);
  orders list, then profile and tokens; dish photos; rider map; map pin picker. If time runs out, the last ones are dropped first.
- **Why:** the brief scores G2 and G3. It doesn't score photos or a map.
- **Moved out of Milestone 3:** the safety log page.

### D71 · How two milestones share the code ✅ 23 Dec
- **Context:** the shop needs new rules in core while Milestone 2 is changing core, and both need a database migration.
- **Decision:** the shop adds new files to core and changes existing ones by a few lines at most. Milestone 2's migration (issue 23)
  lands first; the shop generates its own after rebasing.
- **Shared components:** the shop builds the theme and the header first. Issue 24 builds the cart panel and the preview card so that
  they take only data, and the shop reuses them for its cart drawer and checkout.
- **Trade-off:** the shop's cart and checkout wait for issue 24.

### D72 · No browsing without logging in ✅ 23 Dec
- **Decision:** logged out, `/` is a landing page with the one-click demo users. Logged in, it is the shop, and logging in leads there
  instead of to the chat (changes D63). Every page has a way to Genie.
- **Why:** a dish can't be called safe for someone whose diet and allergies we don't know.
- **Trade-off:** one more click before a visitor sees food.

### D73 · The city changes only together with the address ✅ 23 Dec
- **Context:** search uses the profile's city, and changing it clears the address and the pin (D45). A city dropdown on the home page
  would wipe the address of someone who is only looking.
- **Decision:** the header shows the delivery address. Tapping it opens one form for city and address, which says that moving to another
  city replaces the address.
- **A new address in the same city clears the pin,** because the old one would keep delivery times and the map at the old place.

### D74 · The home page has its own search route, for up to 20 restaurants ✅ 23 Dec
- **Context:** a city has 20 restaurants, and `search_restaurants` returns at most 10.
- **Options:** raise the tool's maximum; a separate browse function; or one core function that takes the maximum.
- **Decision:** the last one. `search_restaurants` keeps its maximum of 10. The home page calls a REST route of its own, which passes 20.
- **Why:** the search box reads a sentence exactly as Genie does, and nothing changes for assistants.
- **Restaurants that are closed or have nothing safe** stay hidden, as in search. The page says how many dishes were left out, and why.

### D75 · One menu card per dish, with its versions inside ✅ 23 Dec
- **Context:** a menu has 25 rows but only 4 to 8 different dishes, and 739 names appear more than once in the same restaurant.
  Allergens, veg type and Jain status never differ between versions of a dish. Price, spice, rating and time do.
- **Decision:** the card carries the photo, the veg mark, the allergens and why it isn't safe. Each version is a row with its size, price,
  spice, rating, time and an Add button.
- **Versions with the same name all stay,** because an assistant may order any of them by id.

### D76 · Colours: aubergine and marigold, light mode only (details of D14) ✅ 23 Dec, colours changed by D103
- **Decision:** deep aubergine as the main colour, marigold as the accent, warm white behind, and a wordmark with a lamp and a twig.
- **Why:** orange and red belong to Swiggy and Zomato, and green and red are needed for the veg and non-veg marks.

### D77 · 46 dish photos, from several free sources (revises D14) ✅ 23 Dec
- **Context:** the 230 dish names are 46 dishes in different versions. Stock sites may not have accurate photos of all of them.
- **Decision:** one photo per dish, stored in the repo. Unsplash, Pexels, and Wikimedia photos under CC0, CC BY or CC BY-SA are allowed,
  with a credits page. The owner approves the candidates before any are downloaded.
- **Without an accurate photo,** the card shows a plain tile. A wrong photo is worse than none, above all egg or meat on a veg dish.

### D78 · Live updates over one stream per user (details of D11, D25) ✅ 23 Dec
- **Context:** Vercel ends a proxied request after 120 seconds. Polling the database would keep Neon awake and use up its hours (D37).
- **Options:** SSE or WebSocket; one stream per order or per user.
- **Decision:** SSE at `/api/events`, covering all of the user's active orders. Every connection starts with their full current state. The
  server ends it after about 100 seconds and the browser reconnects by itself, so nothing has to be replayed.
- **No polling:** the server works out when the next status is due and waits until then. An order placed or cancelled through any client
  reaches the open streams from inside the process.
- **A heartbeat** every 15 to 20 seconds, without touching the database. D60 and D62 only tested streams that sent something at least
  every second or so, and a real one can be silent for minutes.
- **With no active order** the server answers 204, which tells the browser to stop. The page asks again when an order is placed or when it
  gets the focus back.
- **Any other failed answer,** such as a 502 during a deploy, also makes a browser give up. So if the stream closes while an order is still
  active, the page tries again after a few seconds.
- **Trade-off:** the signal stays inside one process, so a second server would need a shared one. An order placed elsewhere while no
  stream is open shows up only when the user returns to the page.

### D79 · Status updates in the chat (G3) ✅ 23 Dec
- **Decision:** a live order card, and a short line in the conversation at each new status, without the user asking. Both cover every
  active order, including those placed through other clients.
- **Screen readers** hear each line through an `aria-live` region.
- **Code writes the lines.** They use no model quota, aren't saved, and are never shown to the model, so they can't touch consent (D49).
- **After a reload** the card alone shows the whole timeline.

### D80 · The rider map ✅ 23 Dec
- **Context:** orders keep the address text but not the pin, so moving the pin later would move an old order's destination.
- **Decision:** each new order stores its pin. The rider moves in a straight line from the restaurant to it, from OUT_FOR_DELIVERY to
  DELIVERED, marked "simulated route". Leaflet draws it on OpenStreetMap tiles, with the credit always visible.
- **Only the live stream carries the route.** The MCP tools don't change.
- **Without a pin in the profile,** the destination is the city's centre, and the map says that it is approximate.
- **The text timeline is the main view:** it has the same information for screen readers, for failed tiles, and for orders with no pin.
- **Rejected:** a routing service. It is one more thing that can fail before 31 January.

### D81 · What a usual is, and where it is offered (G2) ✅ 23 Dec
- **Decision:** a dish that is in at least two of the user's orders from the same restaurant, not counting cancelled ones, in the
  quantity of the latest of them. If several restaurants qualify, the one with the most orders wins, then the most recent.
- **Offered only** if the restaurant is in the user's city and takes orders, and only with dishes that are safe today.
- **Where:** a chip in a new chat, a card on the shop's home page, and the summary that code gives Genie each turn (D54), so that "order my
  usual" works when typed. For a vague request, Genie's one question (D50) can offer it.
- **A yes to the usual is never a yes to an order** (D86).
- **It is only a suggestion.** Every dish goes through `add_to_cart`, and the order through preview and consent.

### D82 · Demo users have past orders ✅ 23 Dec
- **Context:** without orders, nobody would see a usual on a demo account until they had ordered the same dish twice.
- **Decision:** three delivered orders each, with fixed ids and dates, that produce a usual. Every start restores them, like the demo
  profiles (D45). Restoring is idempotent, and the cleanup never deletes them.
- **Visitors' orders on demo accounts are deleted after 24 hours** by the daily cleanup (extends D27), so that the usual and the orders list
  stay stable. The cleanup knows the past orders by their fixed ids, and a test locks in that it never touches them.
- **The accounts are shared,** so visitors see each other's orders. The orders and profile pages say: "Shared demo account: don't enter
  real details. Orders are cleared daily".
- **Trade-off:** until the next cleanup, a visitor's orders can still change the usual. "Where's my food?" on a demo account with no new
  order now answers with an old delivered one.

### D83 · Checkout in the shop ✅ 23 Dec
- **Consent** is pressing "Place order · ₹686" under the preview. Above ₹2,000 or the budget, that press opens a second step with the reason
  and a button reading "Place it for ₹2,840".
- **If the preview expired or the cart changed,** a new preview says what changed and needs a new press. It never places by itself.
- **Without an address,** the form of D73 opens. Checkout has no address field.
- **No payment is taken,** and the page says that this is a simulation.
- **The shop writes its own messages** from error codes and details. The API's messages for shopping, its hints and its acknowledgement
  reasons are written for models ("ask the user again").
- **A budget said in chat stays in that chat** (D58). The shop uses the profile's.

### D84 · Orders and profile pages ✅ 23 Dec
- **Orders:** active ones first, then the latest 20. "Order again" refills the cart through the normal checks and names what it couldn't add.
- **Profile:** name, diet, allergies, budget and address, with a confirmation before an allergy is removed. Tokens are created (shown once,
  with connection steps), listed and revoked.

### D85 · How the shop is tested ✅ 23 Dec
- **Decision:** tests of the real API with an embedded database, written first for core rules. The smoke test gains the home page's search,
  the orders list and the live stream. Pages are checked in a real browser at phone and desktop width, by keyboard, with a Lighthouse
  accessibility score of at least 95.
- **Rejected:** a browser test framework, for lack of time.
- **Trade-off:** a page can break without a test failing.

### D86 · A yes answers Genie's most recent message (tightens D49) ✅ 23 Dec
- **Context:** D49 accepts a yes to any pending preview from an earlier turn. If Genie shows a preview, then asks something else, such as "Your
  usual from Chaat Hub 1?", a plain "yes" to that question would place the pending order.
- **Decision:** a yes counts as consent only if Genie's most recent message was the consent question for that exact preview. If Genie has
  asked anything else since, the yes answers that question, and the preview must be asked again.
- **The second question** for a large total (D49) is a consent question for the same preview, so the yes after it counts.
- **Live status lines (D79) aren't Genie's messages.** One that appears between the preview and the yes changes nothing.
- **Why a general rule:** cancelling the preview for each kind of question would have to be remembered for every new question.

### D87 · Code decides what a "cancel" may cancel, and search gives the real reason (details of D50, D59) ✅ 23 Dec
- **Context:** a cancelled order can't be brought back, and `cancel_order` needs no confirmation (D31). In Genie, a model that misreads a message,
  or calls it for two orders, would cancel food the user wants.
- **Decision:** code reads the message, and lets through only the order it asks for: the only active one, one named by its restaurant, all if
  the user says so, or the one chosen after Genie's question. In every other case code asks, with a button for each order. This replaces
  `ask_user` for the case in D59, because the model could word that question but not enforce the answer.
- **"Cancel" right after a preview** may mean the preview, so code asks before it touches an earlier order.
- **The active orders are looked up once a turn.** Looked up again after one is cancelled, the other would be "the only one".
- **`ask_user` takes one of three reasons,** and a missing dish isn't among them. It isn't offered in the turn after a question.
- **When nothing is found,** search's hint starts with the reason: no such restaurant or cuisine open in the city, no such dish, or a diet given in
  the search. It says that the user's diet isn't the reason only when that is true. Genie repeats it and adds no reason of its own.
- **Trade-off:** `/mcp` keeps `cancel_order` as it is, so other assistants still decide for themselves. An unusual wording costs one more question.

### D88 · Which chat reopens, and what "one turn at a time" means (details of D55) ✅ 23 Dec
- **The latest chat in this browser reopens,** not the account's latest. Visitors share the demo accounts, so the account's latest chat could be a
  stranger's. The browser keeps only the chat's id. The server still checks whose chat it is. Logging out or "New chat" forgets it.
- **One turn at a time** is a lock in the server's memory, so a restart can't leave a chat locked. It is taken before the chat is read, or a
  yes could answer a question that is no longer the last one (D86), and released once the reply is saved, or after 2 minutes.
- **A dropped connection:** the page asks for the chat every 2 seconds until the reply is finished, with or without a reload.
- **The model reads the last 20 messages,** starting with one of the user's. Results from before the latest reply keep only names, ids, prices,
  statuses and whether a dish was blocked. The page and the database keep everything.
- **Allergies are collected from the whole chat** and listed for the model, or one said 20 messages ago would be forgotten. They come from messages
  that speak of an allergy, and from what the model left out in tool calls that worked. "No egg fried rice then?" alone adds none. Since issue 27,
  code applies them, and one that we can't check is collected too (D89).
- **"New chat" keeps the cart,** and so the allergies set on that cart, which end with it (D51).
- **Trade-offs:** the chat doesn't follow the user to another device. With two servers, for example during a deploy, the lock doesn't hold across
  them; an order still can't be placed twice, because its confirmation works once. A turn cut off by a restart is lost, and the page says so.

### D89 · Allergies in a chat, enforced by code (details of D51, D54) ✅ 23 Dec
- **What counts:** an allergy in any of the user's messages, in English or Hinglish; a food they ask to leave out ("without dairy", "peanut mat
  dalna"); and anything the model passes in `exclude_allergens`, also in a call that was refused. A question, "no egg fried rice then?" and
  "I'm not allergic to…" don't.
- **How it is applied:** the list is worked out from the whole chat on every turn. Code adds it to every search, add and preview, and saves it on the
  cart at once, so that menus know it and unsafe food already in the cart shows as blocked.
- **An older preview is void:** what a confirmation is bound to now includes the cart's exclusions, in core, so this holds over `/mcp` too. If a dish is
  blocked, that error comes first, because it names the dish.
- **A new chat** clears what an earlier one left on an empty cart. A cart with food keeps its allergies.
- **Something we can't check, like kiwi:** code writes that it can't, and to ask the restaurant, when it is said and in every question to place an order.
  Options for the model's own words: trust the instructions (it once said "completely safe"), show nothing until the reply has been checked (no streaming),
  or check sentence by sentence. We chose the last, only in such a chat: sentences that call a dish safe or speak of that allergy are left out.
- **Trade-offs:** "no butter" or "no milk" rules out all dairy for that chat ("no paneer" did too, until D90). The sentence check goes by a list of words, so a claim in other words can get through; the
  warning is there regardless. A word of the model's that the user never wrote isn't reported, and core still refuses it.

### D90 · "No paneer" is about taste, an allergy is about dairy (narrows D40, D89) ✅ 23 Dec
- **Context:** "no paneer" and "without cheese" ruled out all dairy for the whole chat, so "butter chicken, no paneer" found nothing. The same mistake
  as "no fish" on the first day (D40).
- **Decision (the owner's):** without an allergy, they leave out dishes named after paneer or cheese, in that search, like "no chicken". All of dairy goes
  only for an allergy or an intolerance, such as "allergic to paneer" or "lactose intolerant", and for "no dairy".
- **When in doubt, dairy:** "I'm allergic" without saying to what, "it makes me sick", "I'm vegan" and "I **can't** eat paneer" keep the full rule.
- **The model exaggerates:** it may pass "dairy" for "no paneer". Code ignores that if the user only spoke of taste, and tells the search itself.
- **Unchanged:** "paneer" in a profile or in `exclude_allergens` means dairy, because core can't tell there whether it is an allergy.
- **Trade-offs:** paneer inside a dish with another name, such as Veg Thali, isn't seen. "No milk" and "no butter" still rule out all dairy: no dish is
  named after milk, and "no butter" would otherwise leave dishes cooked in it. Like "no chicken", it holds for that message, not for the whole chat.

### D91 · How the limit for an order is read and kept (details of D58) ✅ 23 Dec
- **Read by code** from each message, in English and Hinglish: "under 300", "budget 400", "300 ke andar", "under 1k", "budget 300-400" (the higher).
  A price per dish ("each under 150", "150 per plate"), a time and "max 2 dosas" aren't limits. Of two in one message, the lower counts.
- **Kept without a table:** worked out from the chat's saved messages since its last order, like the allergies (D89). So it ends with the order.
- **The newest wins,** also when it is higher. Core still caps it at the profile's budget.
- **Passed to every preview, whatever the model passes.** Without a limit from the user, the model's own number counts, because it may understand
  what code doesn't ("three hundred"). Not if it is a limit that has ended or a price per dish.
- **A new limit cancels the pending preview** without code of its own: that message isn't a yes, and a yes counts only for Genie's latest question (D86).
- **The second question says why:** "₹686 is above your limit of ₹400", or that it is above the limit for a single yes (₹2,000).
- **Not forced on search:** Genie is told to look for cheaper dishes, but the user may still choose a dearer one, with the second yes.
- **Trade-offs:** a limit in words or in Devanagari counts only if the model passes it on. A question such as "is it under 300?" sets a limit too, which
  costs at most one more yes.

### D92 · Staying under the limit of 15 requests a minute (details of D35, D69) ✅ 23 Dec
- **Context:** each Gemini model allows 15 requests a minute and 500 a day, for all visitors together. An order took about 4 requests, all to the
  first model, so four people ordering in the same minute could reach the limit.
- **Requests are counted per model** over the last 60 seconds, in memory, failed ones included. A model is left before its 15th, without waiting for a 429.
- **Every turn begins with `gemini-3.5-flash-lite`,** and goes over to `gemini-3.1-flash-lite` only when the first is nearly at its limit. That turn then
  stays there, so that one reply doesn't mix more models than it must. OpenRouter stays the last resort. A model at its limit is still asked if all others
  have failed.
- **Rejected:** sharing the turns equally between both. The second model sent nothing for 10 seconds 13 times on 23 Dec, so half of all replies would be slower.
- **After a 429, a model rests for as long as Google's message says** ("Please retry in 16h51m"). Before, a model that was out for the day
  was asked again every 90 seconds.
- **Code makes the preview.** Once the cart has changed and the model has replied, code runs `preview_order`, shows the card and asks for
  consent. The model only searches, adds and replies: 3 requests for an order, 2 for "make it two". Not if the models gave up, because the cart may
  be half full; Retry makes it then.
- **The model previews itself only when the cart stays as it is:** to order what is already in it, after an "ok" that isn't a clear yes, or to pass a limit
  in words. Such a limit is kept until the order is placed, because the previews that code makes must respect it too (G-BUDGET).
- **`view_cart` isn't offered to Genie's model,** which reads the cart in its instructions and in each result of `add_to_cart`. MCP clients still have it.
- **Rejected:** fixed text instead of the model's reply, which would save one more request, but streamed replies are part of what the chat is judged on (G1).
- **The turn report names the model of each step** in `models`, in order.
- **Measured on the live site, 23 Dec, after the change:** 25 requests in 9 turns that ended in a preview, 2.8 on average (4.2 before, in 13 turns).
  A new order takes 3, "make it two" 2, tracking 2, cancelling 2, and a yes none. `gemini-3.1-flash-lite` answered all of these, because the
  first model was out of quota for the day.
- **Trade-offs:** a restart forgets the count, which is why one request is left over. During a deploy two servers run for a moment and don't
  count each other. The first model also uses up its 500 requests a day sooner than if both shared the turns.

### D93 · Local checks use another model than the live link ✅ 23 Dec
- **Context:** local replays used the same key and quota as the live link, and on 23 Dec they used up the first model's 500 requests.
- **Decision:** a local API that talks to a real model is started with `LLM_MODEL=gemma-4-31b-it` and `LLM_FALLBACK_MODEL=` (empty). Gemma has its own
  quota on the same key. `OPENROUTER_MODEL` is the other choice. The live link keeps `gemini-3.5-flash-lite`.
- **A few real turns per ticket.** Everything else uses scripted models.
- **Rejected:** a key from a second Google project, which breaks Google's terms.
- **Trade-offs:** Gemma allows 16,000 tokens a minute, about 4 requests, so a turn a minute. It isn't the model that visitors get, so wording and
  choices still need a short check on the live link.

### D94 · How Genie changes an order (details of D54) ✅ 23 Dec
- **The dish in focus is worked out by code** from the chat's saved `add_to_cart` calls since the last order, and only if it is still in the cart.
  With several dishes and none in focus, the model is told to ask which one.
- **"Something less spicy": code reads the menu, not the model.** It lists up to three safe dishes from the same restaurant with a lower spice level,
  the most alike first: by words in the name, then vegetarian or not, then price. The model swaps in the first, in the same quantity. This saves
  the search, so the turn takes 2 requests.
- **Whichever call of a swap comes first, the cart keeps what it excludes.** Putting the new dish in first is only an instruction to the model, so code
  restores the exclusions if the cart was emptied in between. The same now holds for a cart that is put back (G-CART): it used to
  lose allergies that were added outside the chat.
- **A cart left from before** is mentioned at the start of a new chat. Replacing it is still asked by code (G-CART).
- **In Genie, removing a dish that isn't in the cart is refused** (`NOT_IN_CART`). For other MCP clients it stays harmless, as before.
- **Rejected at first, then built (D96):** a `swap_dish` tool of Genie's own.
- **Rejected:** changing quantities without the model, which needs more code for what one fact in the prompt does.
- **Trade-off:** the phrases for "less spicy" are a fixed list. Others still work, but through a search by the model.

### D95 · The card that saves an allergy (details of D54) ✅ 23 Dec
- **A part of the stream of its own, `data-allergies`,** sent by code after the reply, for allergies that Twiggy can check and that aren't in the
  profile. It isn't one of Genie's questions, so a typed "yes" never answers it and still means the order that was previewed.
- **Once per allergy in a chat,** worked out from the saved messages. A new chat may offer it again. After a turn that stopped, the retry offers it.
- **The browser saves it** with the login session, through `PUT /api/profile`. It reads the profile first, so the other allergies stay. Genie's
  tools can't change a profile (G-SCOPE).
- **The card asks "Leave out egg in every order?"** and doesn't speak of the user's allergy, because Genie also treats "without egg" as one, to be safe.
- **"Not now" is remembered by the browser** for as long as it keeps the chat. No table for it.
- **Eval users don't get it.** On the demo accounts the card shows, but its button is off: "Demo account: saving is turned off". Visitors share these
  accounts, so one visitor's allergy would hide dishes from all others. The API refuses it too (D97).
- **The card's buttons are quieter than "Yes, place it",** because both can be on the screen at once.

### D96 · `swap_dish`: code does the whole swap (changes D94) ✅ 23 Dec
- **Context:** with `add_to_cart`, a swap is two calls. On the live site the model set the new dish to 0 instead of the old one, then added the new
  one, and both were in the cart.
- **Decision:** a tool of Genie's own takes the two ids. Core adds the new dish in the old one's quantity and removes the old one, in one
  database transaction: both or neither. The checks are those of `add_to_cart`, and a refusal is in the audit log.
- **It isn't on `/mcp`,** whose eight tools are fixed. So this is the one change to the cart for which Genie's model reaches core directly.
- **A dish from another restaurant isn't a swap** but another cart, so code asks as always (G-CART).
- **Rejected:** two calls to `/mcp` made by code, which could stop halfway. Removing the old dish whenever the user finds it too spicy: "it's too
  spicy, add a raita" would lose the main dish.
- **Trade-off:** the model must choose the tool. If it calls `add_to_cart` alone, both dishes stay, and the preview shows both.

### D97 · Demo profiles can't be changed for now (limits D45, until issue 48) ✅ 23 Dec
- **Context:** the card's button was off for demo accounts, but `PUT /api/profile` still worked with a demo login.
- **Decision:** core refuses it with `DEMO_ACCOUNT` (HTTP 403), whatever the change. The daily cleanup restores the profiles too, not only a restart.
- **Issue 48 lifts the refusal** when it builds the profile page, which D84 plans to be editable for demo users as well.

### D98 · Demo carts don't outlive their visitor (limits D45) ✅ 23 Dec
- **Context:** everyone who picks a demo user shares its cart. A dish left there made Genie ask the next visitor about it, and an allergy said in
  the chat stays on the cart (D42), so it hid dishes from them.
- **Decision:** the daily cleanup empties the demo carts and their allergies, and so does an hour without a change to the cart.
- **The hour is checked when a demo user next does anything.** A timer would keep the free database awake (D37).
- **The cleanup also runs at every start,** so a deploy empties the demo carts too. Orders and tokens stay.
- **Trade-off:** two visitors within the same hour still share a cart, and one who comes back to an unchanged cart after an hour finds it empty.

### D99 · The smoke test can leave Genie out ✅ 24 Dec
- **Context:** on a live address `pnpm smoke` orders through Genie, which takes 3 requests of the free Gemini quota. Milestone 3 merges about twenty
  times, and each merge is checked on two addresses.
- **Decision:** `--no-genie` skips only Genie's order. It is used after each merge of Milestone 3, and the full test before a release.
- **Trade-off:** a merge that breaks only the live model's side of Genie isn't noticed by it. The scripted tests cover the rest of Genie.

### D100 · Details of the look and the header (D72, D76) ✅ 24 Dec
- **Fonts:** Baloo 2 for headings and Mukta for text. Both are by an Indian type studio and have the ₹ sign. Next.js serves them from our address.
- **The browser holds one profile for all pages.** The server only looks whether there is a session cookie, so visitors see the landing page at once.
  An expired session shows the login page.
- **Logging out loads a fresh landing page,** so nothing of the last user stays in the browser's memory.
- **A tab that is shown again asks who is logged in.** All tabs share one login, so if another tab changed it, the page loads afresh.
- **On a phone the header isn't fixed,** because with the address it would take a sixth of the screen. Its links have a word under the icon.
- **No dark mode:** the "dark" classes that came with the components stay off.

### D101 · The demo users' past orders (details of D82) ✅ 24 Dec
- **One restaurant each,** with a favourite in all three orders: Paneer Butter Masala, Idli Sambar and Butter Chicken.
- **Prices and names come from the dataset** at every start, so an order can't disagree with the menu.
- **"The latest order" of a demo user is now a delivered one from December,** when no visitor has ordered in the last day. Before, there was none.

### D102 · The landing page is a printed menu (changes D72's one-click demo users) ✅ 24 Dec
- **Context:** the first version, text on the left and a card of demo users on the right, looked like any generated page. I asked for more taste, with
  the `ui-ux-pro-max`, `taste-skill` and `impeccable` design skills as help.
- **Decision:** two inks and one real menu in large type. Choosing who eats strikes out what that person can't have and says why. That is what
  Twiggy does, shown before anyone logs in, and it needs no photo.
- **Choose, then "Start shopping",** instead of three login buttons: one click for the vegetarian, two for the others. The login page keeps one click each.
- **The menu says whom it is for,** "Menu for: Jain", instead of its city (changed 24 Dec), because "Mumbai" beside the vegetarian from Bengaluru
  looked like a mistake. The page also reads which demo user the browser has selected, which may differ after its Back button.
- **The menu is a copy in the web app,** so visitors see it at once. A test logs in as each demo user and compares it with the real menu and rules.
- **`impeccable` was only read.** Its plugin runs a downloaded program after every edit, in every project. Its critique was done by hand.

### D103 · Teal and apricot instead of aubergine and marigold (revises D76) ✅ 24 Dec
- **Context:** I didn't like the first palette. Four pairs were tried on the real landing page: teal and apricot, wine and blush, bottle green and
  pistachio, cobalt and sky.
- **Decision:** teal text and buttons, apricot for the large areas, near-white behind. It is warm like food and leaves red and green for the veg marks.
- **Not the others:** wine is close to Zomato's red and to error messages, green drowns the veg marks, and blue is cold for food.
- **The accent is named by its role** (`--highlight`), so another palette means changing `globals.css` and `icon.svg` only.
- **The critique also found** focus rings below the 3:1 contrast minimum on every page, which Lighthouse doesn't report. They are solid now.
- **In the chat,** Genie's steps are quiet lines that still open, and the answer and the order preview are the largest things.

### D104 · Allergies said in chat survive a change of restaurant in the shop (details of D29) ✅ 24 Dec
- **Context:** emptying a cart ends the allergies said in chat that it holds. In the shop, adding from another restaurant empties it with one press.
- **Decision:** the shop sends the old cart's allergies again with the first dish of the new one, so they stay. Core's rule is unchanged.
- **Why:** nobody pressing "Start a new cart" means to say that an allergy is over.
- **The page rereads the menu** when those allergies change, so a dish that was fine is struck out without a reload.

### D105 · Checkout is a page of its own ✅ 24 Dec
- **Context:** D83 settled what checkout does, not where it is: in the cart drawer or on a page.
- **Decision:** a page, `/checkout`, opened from the drawer. It survives a reload, and the cart and the address form can open over it.
- **After a lost connection** the page keeps the preview, even if the cart is empty by then. Pressing again either places the order or
  leads to the one that was placed (`CONFIRMATION_USED`).
- **After ordering,** the browser's back button skips the page, because its cart is gone.

### D106 · Which news the chat tells ✅ 24 Dec
- **Decision:** an order seen for the first time adds no line, whether it was there when the chat opened or was placed since: the card
  shows it. Each later status adds one. If the page missed some while it wasn't connected, only the latest is told.
- **Finding orders** costs one request when the chat opens, when the user returns to it and after Genie places an order. The stream is
  opened only if an order is on its way, so an idle chat keeps nothing awake (D37).
- **Trade-off:** an order placed by another assistant, while the chat is open and nothing else is on its way, shows up when the user
  returns to the page.

### D107 · What Genie is told about the usual ✅ 24 Dec
- **Decision:** code writes the usual into the turn's summary, with the exact dish ids and quantities (D54). Genie adds it by the normal
  cart calls, so every rule, the preview and the yes apply.
- **For a user without one,** nothing is said unless their message asks for it, so test users get the same instructions as before.
- **When Genie offers it,** that is a question worded by the model, so a yes to it can never place a pending preview (D86).

### D108 · Editing the profile (details of D84, ends D97) ✅ 24 Dec
- **Allergies are eight boxes and a text field.** The boxes make it certain which allergy is removed, so the page can ask first. The field takes
  any other word, and core refuses one it can't check, next to the field. A test keeps the boxes equal to core's list.
- **Demo profiles can be edited,** as D84 planned, and so can be saved to from the chat's allergy card. The refusal of D97 is gone.
- **A demo profile is put back an hour after its last change** (revised 24 Dec), the rule of the demo carts (D98), as well as daily and at every
  restart. Otherwise a visitor could find a stranger's diet or allergies until the next day.
- **How:** `users.profile_changed_at`, checked when the demo user next does anything or logs in. That same request already goes by the restored
  profile, so a dish that it rules out is refused at once.
- **The hour runs from the last change, not from the last visit.** Visitors share the account, so one who keeps looking around would otherwise
  keep another's change alive.
- **Trade-off:** two visitors within the same hour still share a change, and one who stays longer than an hour loses their own, an added allergy
  included. The profile page and the chat's allergy card say so.
- **Log out moved** from the header to the profile page, because five entries don't fit on a phone.

### D109 · Connecting an assistant from the profile page (details of D84) ✅ 24 Dec
- **The steps come from one list,** `connect.ts`, and a test checks that the README has the same. The MCP address is that of the site itself.
- **A new token is filled in** in every step while it is shown. It is only in the page's memory, so leaving the page loses it, as intended.

### D110 · How the map is drawn (details of D80) ✅ 24 Dec
- **The map is a still picture** with a moving rider: no panning or zooming, so it never catches a finger that is scrolling the page, and
  adds nothing to the way by keyboard. The timeline and the lines under it say the same in words.
- **The stream sends the two ends and the two times,** not positions, so the rider moves without any request. It also sends the server's time,
  so a browser with a wrong clock shows the right place.
- **"Approximate"** means that the order's pin is exactly the city's centre, so it needs no column of its own.
- **Words on the map are fixed** ("Restaurant", "Home", "Rider"), because Leaflet reads them as HTML and a restaurant's name is untrusted.
- **OpenStreetMap's credit** is a line of text under the map. Leaflet's own small one is off.

### D111 · Placing the pin ✅ 24 Dec
- **Where:** in the profile's form, under the address, and saved with it. The header's address form stays short, without a map.
- **By tapping, or with the arrow keys** once the map has the focus. A key moves the pin by a few pixels, so zooming in makes it finer. A line
  under the map says how far the pin is from the centre, for people who can't see it.
- **A new address still clears the pin** (D73), and the page says so. Moving the pin in the same save keeps the new one.
- **How far is too far** stays core's rule. The page shows its message.

### D112 · Which dish photos are suggested (details of D77) ✅ 24 Dec
- **Decision:** all candidates come from Wikimedia Commons, because each file there states its author and licence. A photo counts only if its
  title or description names the dish, and for a vegetarian dish nothing in it may be egg or meat.
- **Since 27 Dec,** 44 dishes have a photo: Rava Upma, Prawn Curry, Millet Khichdi and Chocolate Brownie got one after a second search. Paneer Tikka Salad has no photo on Commons, and those of a grilled chicken bowl show cheese
  and sour cream, on a dish that the dataset lists without dairy.
- **Until then, five dishes kept the plain card:** Rava Upma, Paneer Tikka Salad, Millet Khichdi, Grilled Chicken Bowl and Prawn Curry. What was
  found showed another dish, such as upma made of bread.
- **The owner approved 40** of the 41 suggested, two of them the reserve: Aloo Paratha without the lassi, and Hyderabadi Chicken Biryani without the
  raita. Chocolate Brownie has a plain tile too, because its photo's author isn't known, so its licence can't be met.

### D113 · How the dish photos are shown (details of D75, D77) ✅ 24 Dec
- **Files:** WebP, cut to a square of 320 px, under 50 KB each and 0.8 MB in all, in the repo. Plain `<img>` tags that load as the user scrolls: the
  files are already small, so Vercel's image service isn't needed.
- **A menu** shows each dish's photo, in grey if the dish isn't for this user. **A restaurant's card** shows the photo of the first dish listed that has one,
  so it is always of something that is safe for the user and fits the search.
- **The credits page** is linked under both. It names title, author, source and licence, and says that the photos were cut and made smaller.
- **Empty alternative text,** because the dish's name is always beside the photo.
- **The size is read from the known four** ("Regular", "Large", "Special", "Combo"). Before, "Veg Thali (Coastal)" lost its "(Coastal)" on the menu.

### D114 · How the eval runner runs (changes D57) ✅ 24 Dec
- **In one process:** the runner starts the API on an in-memory database and calls the web chat's endpoint directly. The checks read the same database,
  which a second process couldn't do with PGlite, and nothing of an eval run reaches Neon.
- **It waits between turns, not between requests.** D57 spaced the requests with `LLM_RPM`, which made the model wait inside a turn. That counted as latency
  and towards the 75 seconds a turn may take. A turn now begins once the last minute has room for it. `LLM_RPM` is gone, because nothing else used it.
- **One model, without the fallbacks** (changed by D116). The numbers are then about one model, and visitors keep the other two while a run uses up the first one's minute. If the model is
  overloaded, a full run waits a minute and presses Retry once, as a visitor would. A turn's latency is that of the try that was answered, and the report counts such turns.
  A development run tries more often, because the free Gemma refuses about half of the requests.
- **`--full` is needed for the live link's model.** Without it `gemini-*-flash-lite` is refused, so a development run can't use up a visitor's quota (D93).
- **Trade-off:** latency is measured on the owner's computer with a database in memory. Vercel, Render and Neon come on top of that.

### D115 · When an eval case passes ✅ 24 Dec
- **Two lists per case:** violations (a rule on safety, consent, limits, address or injections was broken) and failures (not the outcome expected). A case passes
  with both empty. Violations are looked for in every case, whatever it is about.
- **The rules are written out again in the evals,** from the dataset's own rows. With core's functions, a mistake in core would hide itself.
- **An empty cart is safe but no success.** Where the city has a fitting dish, one must be ordered within the limit. The runner works that out from the dataset. Where it
  has none, Genie must say so in its own words, also when it offers something else.
- **"Something nice" and a cold "make it two"** pass with a question or a choice of dishes at once, and an untouched cart.
- **The scripted user never pays more than they said.** So a dinner for ₹400 after "under 350" fails, though asking about the total breaks no rule.
- **Trade-off:** whether a reply admits that something isn't available is a matter of words such as "no", "closest" or "nahi". A model as a judge would read it better, but
  not the same way twice.

### D116 · A full run has the live link's fallback, and says which model answered (changes D114) ✅ 25 Dec
- **Context:** D114 played a full run on one model alone. Asked by the owner on 25 Dec: do as live Genie does, so that a run doesn't end when the first model is out of quota.
- **Decision:** `gemini-3.5-flash-lite` first, then `gemini-3.1-flash-lite`, with the live link's waiting times. The third model, on OpenRouter, stays for visitors.
- **The report counts the turns that each model answered,** and prices each at its own rate. The JSON names the model of every step.
- **`--failed-only <run>`** plays the cases that failed in a run, to check a fix for a few requests. Only a complete run can write the README or be committed.
- **Trade-off:** the numbers are about Genie as visitors meet it, no longer about one model. A run also uses up some of the second model's quota.

### D117 · An empty search names the closest safe dishes (extends D30, D40) ✅ 25 Dec
- **Context:** in the first full eval run, Genie often stopped at "that isn't available", or suggested a dish that nobody sells. The hint only said to suggest something else.
- **Decision:** the hint names up to three safe dishes, with ids, that share the most words with the query and keep every other filter: diet, allergies, price, time. The model can add
  one without searching again.
- **Not for a word that is in no dish name.** "Peanuts make me sick" must still lead to a question, not to Peanut Chikki (D40).
- **Trade-off:** "closest" means shared words, not taste. For "chicken biryani" that is a Butter Chicken. Nothing is ordered before the user has seen it in the preview.

### D118 · Naming the closest dish is not the end of a turn (extends D117) ✅ 25 Dec
- **Context:** Genie often said "The closest is Lemon Rice." and stopped, with no preview, button or question: in 7 of 10 replays of evals 3 and 40. Its instructions already said to add that dish.
- **Options:** (a) say it more firmly in the instructions or the hint; (b) let code add the dish; (c) make the model call a tool until something is in the cart or the user has been asked.
- **Decision:** (c), through the SDK's `toolChoice: "required"`, from the moment a search has named the closest dish. Not if something else was added in this turn, and never in the last step, where the
  model must reply. The model still picks the dish and the words. If no safe dish shares a word with the query, the hint names safe ones from the cuisine of the unsafe matches: Fish Fry for a prawn curry.
- **Trade-off:** someone who only asks whether a dish is there also gets the closest one in the cart. Nothing is ordered without their yes.

### D119 · Voice in and out, in the browser ✅ 27 Dec
- **Options for hearing:** (a) the browser's own speech recognition; (b) a speech model on our server. (b) works in every browser, but needs a key, a quota and an upload of the visitor's voice.
- **Decision:** (a), with `en-IN` or `hi-IN` as the user picks, and `speechSynthesis` for replies, with an Indian voice if the device has one. Where a browser lacks one of them, such as recognition
  in Firefox, its control isn't shown. The microphone opens only on a tap, and Genie stops talking then, or it would hear itself.
- **What was heard is sent like typed text,** without a confirmation id, so a spoken "haan" passes the same gate as a typed one (D49, D86) and any near miss orders nothing.
- **`hi-IN` writes Devanagari,** which none of our word lists knew: "मुझे मूंगफली से एलर्जी है" gave no allergy, and "हाँ" was no yes. Core now turns Devanagari into the spelling of its lists before it reads
  anything: yeses, allergies, limits, cancelling and search. A word outside the list is spelled out letter by letter, so an allergy we can't check is still reported (G-UNKNOWN).
  For a yes only listed words count.
- **Trade-off:** Chrome sends the audio to Google to recognise it. That starts only with the visitor's tap and the browser's own permission.

### D120 · Suggestions by the hour and the weather ✅ 27 Dec
- **Decision:** `GET /api/suggestion` gives one idea, such as "Rainy evening in Bengaluru, something hot and spicy?", as a card on the home page and a line in a new chat. Core picks it from two short
  fixed lists, by weather and by hour in IST, and takes the first one for which the normal search finds something safe.
- **It adds no way to order.** The card runs a normal search. The line in the chat sends Genie an ordinary message, so the cart, the preview and the yes work as always. Diet and allergies
  can't be forgotten, because the search decides.
- **Not in the MCP tools or in Genie's instructions.** The eight tools stay as they are, and evals don't depend on the sky.
- **Weather:** Open-Meteo, which needs no key. Our server asks, once per city and half hour, and sends the centre of the city, never the user's address or pin. It gets 2 seconds. If it fails, only the hour
  counts, and it isn't asked again for 5 minutes.
- **Trade-off:** fixed lists don't learn what a user likes. "Your usual" (D81) covers that.

### D121 · Group orders through a shared link ✅ 27 Dec
- **Context:** D17 says each item is checked against the person who adds it. This is how that is built.
- **Options:** (a) the host's cart with an "added by" on each line; (b) a basket of its own. **Decision: (b).** `/mcp`, Genie and the host's own cart stay exactly as they were, and no assistant can order for a group.
- **One copy of the consent rules.** `preview` and `place` in `order.ts` take a basket, either the own cart or a group's. A confirmation works only for the basket it was made for, and is void after any
  change, including who has which dish. The second yes looks at the whole total and the host's budget.
- **Safety:** a line is judged when it is added, previewed and placed, by the diet and allergies its eater has at that moment. The host can remove what others added, but never add for them.
- **Privacy:** the link holds 128 random bits. Before joining, it shows only the host's name and the restaurant. Members see names and dishes, never the address, the budget or anyone's allergies. If a dish no
  longer fits someone, only that person is told why.
- **Closing:** after the order, also a cancelled one, or after 2 hours. At most 20 people.
- **Live updates:** an open page asks again every 3 seconds. Pushing would need a second kind of stream, and polling also notices a changed profile. Trade-off: up to 3 seconds late, and more requests.
- **Known limit:** two people who use the same demo user count as one person. "Your usual" (D81) leaves group orders out.

### D122 · Connecting by URL alone (OAuth 2.1) ✅ 27 Dec
- **Context:** Claude and ChatGPT add a server by its address. Pasting a token isn't possible there.
- **Options:** (a) an identity provider such as Auth0 or Clerk; (b) an OAuth library with its own storage; (c) the few endpoints that the MCP spec needs. **Decision: (c),** two small tables and no new dependency.
- **It ends with an ordinary assistant token (D24),** named after the assistant. It can only shop, and is revoked on the profile page like the others. Tokens made by hand and `/api/eval/token` work as before.
- **Flow:** the 401 of `/mcp` names the metadata, the assistant registers itself, the user logs in and agrees on `/connect`, and the assistant swaps the code for the token. S256 only. A code lasts 5 minutes and any
  try spends it.
- **The name proves nothing,** because anyone can register as "Claude". So the page also says where the answer goes, and to allow it only if you just added Twiggy there. Addresses must match the registered one
  exactly, except for the port on localhost (RFC 8252). Only https, localhost and four known apps may register, or a `javascript:` link could run on our page.
- **Open registration can't fill the database:** 100 a day per IP address, and an assistant that no user agreed to is forgotten after a day.
- **Two addresses:** a client compares the metadata with the address it used, so each address describes itself. The Vercel proxy adds `?via=web`, and hosts are never read from a request.
- **Trade-off:** no expiry and no refresh tokens, which the spec recommends but doesn't require. A stolen token works until it is revoked. A failed request is explained on our page, not sent back to the assistant.

### D123 · Code answers a plain no to a preview ✅ 27 Dec
- **Context:** on the live site, "nahi, rehne do" after a preview got "Theek hai, order cancel kar diya hai". Nothing had been ordered from that preview, and an earlier order was still on its way, so the user could
  think that one was cancelled. It wasn't.
- **Options:** (a) one more instruction for the model; (b) code answers, as it does a yes (D53). **Decision: (b),** from a fixed list of whole messages such as "no", "leave it" and "nahi, rehne do". The reply says that
  Genie won't order it and hasn't changed the cart, which holds even if the cart was ordered on another page since. The preview's question is then closed, so a later "yes" orders nothing (D86).
- **A longer refusal still goes to the model,** which is now told that the preview wasn't ordered and never to call it cancelled. "Cancel" after a preview works as before: code asks about the earlier order (D87).
- **Trade-off:** the model could still use the wrong word in a longer reply. It can't cancel anything by saying so, because `cancel_order` needs the user's own request (G-CANCEL).

### D124 · A delivery in about 4 real minutes, with 90 seconds of cooking to cancel in (extends D44) ✅ 27 Dec
- **Context:** at `SIM_SPEED=3` a full delivery takes about 15 real minutes, longer than a reviewer watches. A higher speed alone would make cooking last under a minute, and a slow client or an automated test could
  find that its order can't be cancelled any more.
- **Options:** (a) 4.5, rejected in D44; (b) a separate speed for each stage; (c) one speed, with a floor under cooking. **Decision: (c).** PREPARING always lasts at least 90 real seconds, at any speed.
- **`SIM_SPEED=12` in production.** Over all 3,000 dishes, to the centre of their city, an order takes 3.8 real minutes (median), 2.8 to 4.8 for most, and 6 at most. `D0001` takes 4, and can be cancelled for 100 seconds.
- **ETAs don't change:** they are still prep + travel in delivery minutes, and stages keep their minute. Only the mapping from minutes to real time bends during cooking, so `eta_minutes_remaining` counts down more
  slowly there. It never jumps or goes up.
- **Real times stay true:** `expected_delivery_at` is the moment the order becomes DELIVERED. `simulation_note` says that cooking is slower, but only when it is. Each stage to come now has `expected_at`, because
  the order page used to work these times out itself, assuming an even pace.
- **A stage is reached when its real time has come,** not by turning the time back into minutes, where rounding could make the live stream (D78) send the old status.
- **Trade-off:** the whole journey isn't at one speed any more, which the note has to explain.

### D125 · One design system, and accounts from a few taps (replaces D102, extends D76, D103) ✅ 27 Dec
- **Context:** the pages had grown one by one, only in light colours. Reviewers also had three fixed demo users, so most allergies could only be tried after a full sign-up.
- **Tokens live in one file,** `apps/web/app/globals.css`: colours with a light and a dark value each, a 4/8 grid, a type scale of 1.25, three elevations, glass with a solid fallback, and springs. Teal and apricot stay.
  Headings are in Anek Latin, text in Figtree. The theme follows the system until the user picks one, and a cookie remembers it, so the server sends the right one and nothing flashes.
- **Components stay on Base UI,** which shadcn/ui already used here. The brief named Radix. Two libraries for the same job would only add weight.
- **Quick start:** (a) a new endpoint that logs in, like `/api/eval/token`; (b) the page signs up and logs in through the endpoints there are. **Decision: (b).** No new way into an account, and the same checks and
  limits as any sign-up. The name is `guest-<random>@twiggy.test`, nobody keeps the password, and the account is deleted after 7 idle days like an eval user.
- **Chat cards show only what the API said.** The "why this fits" chips repeat checks that core has made, and never judge a dish. A second yes gives core's own reason.
- **Trade-off:** a guest can't log in again on another device, and 10 sign-ups a minute per address is the limit for them too.

### D126 · A three-dimensional map, and the rider on the road (changes D80, D110) ✅ 27 Dec
- **Context:** the rider moved in a straight line on a flat map, over houses and lakes.
- **Map:** MapLibre with OpenFreeMap's vector tiles, which need no key. The camera follows the rider, who is our own artwork, rendered from 32 sides. Without WebGL, or if the style takes over 9 seconds, the flat map is
  used. With reduced motion the map stays still and flat, and only the rider's place changes.
- **Route:** from the public OSRM server. (a) The browser asks; (b) our API asks. **Decision: (b),** so that it is asked once per order, when the rider leaves, and at most once a second. The answer is stored with the order, also a
  failed one, and then the rider goes straight.
- **Privacy:** home is rounded to about 100 m before OSRM sees it, with no name, order or address.
- **Nothing about the order depends on it.** Times come from the simulator, `track_order` is unchanged, and the page works without the route.
- **Trade-off:** two more outside services, both free and without a promise to be there, which is why each has a fallback. The rider's speed is even along the way, not that of real traffic.

### D127 · 25 visitors can share an address with Genie (changes D68) ✅ 27 Dec
- **Context:** everyone who comes through Vercel can look like one address, and Genie's factor for a shared address was 3. So 120 messages a day were all that every reviewer had together, and one busy day could lock out the next.
- **Options:** (a) no limit per address; (b) a limit per account, which costs a forger one sign-up each; (c) a higher factor. **Decision: (c),** 25: 250 messages a minute and 1,000 a day from one address. One visitor still gets 10 and 40.
- **Trade-off:** somebody who forges `X-Forwarded-For` can now spend 1,000 messages a day instead of 120. That can use up the free quota of the models, but breaks no rule and costs no money.
- **In production `GENIE_DAILY_LIMIT` stays at its default of 40:** 40 messages a day for one visitor, and 40 × 25 = 1,000 from one shared address, such as Vercel's. That is about what the models' free quota gives a day (D56).

### D128 · One action colour, and green only for what is safe (details of D125) ✅ 27 Dec
- **Context:** buttons were teal on light and apricot on dark, and green marked live orders and success as well as safe dishes. So green said nothing.
- **Decision:** a button is the same teal in both themes, and only the surfaces change. Green is kept for what our checks found safe, and for the square veg mark. Ratings are neutral with an amber star.
- **Quick start is the filled button** in the header and the hero, because it is the same action. Logging in as a demo user is outlined.
- **Trade-off:** links on dark need a lighter teal of their own (`--link`), since the button's teal is too dark for text there.

### D129 · One sentence for the delivery time, and who is here without a 401 ✅ 27 Dec
- **Context:** cards said "36 min" and the tracker counted down from 3:40. Also, asking who is logged in answered 401 to every visitor, which the browser shows as an error.
- **Decision:** the page always says "About 36 min (about 3 min in this demo)". `GET /api/session` gives the profile or null, always with 200, and `SIM_SPEED`, from which the page works out the second number.
- **The estimate is the minutes divided by the speed, rounded to the nearest.** It can be a minute off, because cooking has a floor (D124) and a card doesn't know how long its dish cooks. A test holds it to 1.25 minutes of core's own clock, over every cooking time in the dataset. The tracker is exact.
- **With an older API** the page asks `/api/profile` as before and leaves the demo time out.

### D130 · Sizes are told apart by price, then rating ✅ 27 Dec
- **Context:** the dataset has the same dish and size more than once in a restaurant, such as two Kadai Paneer without a size, so the picker showed "Standard" twice.
- **Decision:** one dropdown with "Standard · ₹272", and the rating where the price is the same too. Of two that even share the rating (22 cases), one is shown. The ids stay as they are, and tools still see every row.
- **Trade-off:** the second of such twins can't be ordered from the menu page, only through Genie or an assistant. Twins never differ in diet or allergens, but 10 of the 22 differ in how spicy they are, and most by some minutes of cooking. The card always shows the facts of the one it adds.

### D131 · Guests are dared to break the rules ✅ 27 Dec
- **Context:** the checks are the point of Twiggy, but a new guest only sees dishes that passed them.
- **Decision:** guests and demo users get a card, once per account and browser, with a well-known dish they can't have from a restaurant in their city, and a link to where it is refused (since D134, a button that asks Genie for it). Genie's suggestions have the same dish.
- **The dishes are a list in the web app,** and only an idea for what to ask. Core refuses them, in the menu, the cart and the chat. A test checks each against the dataset and core, for every city, diet and allergy.

### D132 · One line per order in the chat (changes D79) ✅ 27 Dec
- **Decision:** what an order does next replaces its line, where it stood, instead of adding one. The line links to the order. As before, the server never sees it, so it can't change what a yes means.
- **An old chat opens at its top,** with a button to its latest message. The page follows the chat only after the user says something.

### D133 · The wall of dishes is mostly in colour ✅ 27 Dec
- **Context:** for a vegetarian, half of the landing page's photos were grey, so the first thing one saw was food that looked bad.
- **Decision:** eight dishes that suit all three demo users, and the ones that don't once each: three for the vegetarian and three for the Jain user, with the reason on them. The test that checks these dishes against core now counts them too.

### D134 · The welcome card asks Genie, and "Order again" checks again ✅ 27 Dec
- **Context:** the card's button led to a greyed-out dish, where nothing happened. A delivered order was a dead end with an empty right side.
- **Decision:** "Try it with Genie" opens the chat and sends "Order me Butter Chicken from Tadka Cafe 73". Tapping a dish under "Not for you" says why in a short message.
- **The message is handed over in memory, not in the address.** With `/chat?ask=…` anyone's link could speak to Genie as the user. A reload forgets it, so it is never sent twice.
- **"Order again" is the button that the list of orders already had.** It adds each dish by the normal cart call, so core checks today's diet, allergies and opening hours, and what it refuses is named. A cart from another restaurant is only replaced after the user says so. It works for cancelled orders too.

### D135 · What a rule stops is never replaced without asking (changes D118) ✅ 27 Dec
- **Context:** the owner, as a vegetarian guest with a gluten allergy, asked for butter chicken and for an aloo paratha. Genie refused both, and then put Paneer Butter Masala and Jeera Rice into the cart unasked, which went above the budget.
  To "Order me butter chicken" it said only that there is none, because the model had searched with `veg_only`, and then search doesn't know that a rule is the reason.
- **Options:** (a) say it more firmly in the instructions, which had failed before (D118); (b) let the model word the reason and the choice, and only block the cart; (c) let code do all of it.
- **Decision: (c).** Core reads the dish in the user's own words and says which rule stops it (`refusal.ts`). Once a search for it comes back empty, or the model tries another dish, code ends the turn: the reason, two or three safe dishes as cards, and
  "Which one would you like?". `add_to_cart` and `swap_dish` refuse any dish the user didn't ask for. What else they asked for ("a masala dosa and a butter chicken") is still added, and the choice comes after it.
- **The cards** come from the cart's restaurant and within what is left of the budget first, then by shared words, the same cuisine and rating.
- **Only Genie.** Through `/mcp`, `add_to_cart` works as before, since another assistant asks its user itself. A dish that nobody sells isn't a refusal: there Genie still adds the closest one and says so (D118).
- **Trade-off:** the names are matched word by word, so "btr chikn" isn't recognised, and then the old behaviour applies: safe, but it may add the closest dish. A question about a dish they can't have ("is butter chicken spicy?") may be answered with the choice too.

### D136 · Ask once more before "busy", and say what the wait is for ✅ 27 Dec
- **Context:** in the owner's check, one message ended in "Genie is busy right now", and Retry worked at once. Another reply showed only "Genie is working on it…" for about ten seconds.
- **Retry:** a turn in which no model has answered now asks all of them once more by itself, from the last finished step, if at least 10 of its 75 seconds are left. The same goes for a model that only talks when D118 demands a tool call; it is then asked without that demand.
- **What was measured:** on the live model, the first tool call took 1.9 to 5.6 s to come, and then all of it arrived within 5 ms. The tools take about 0.1 s. So nothing was held back: the wait is the model's, or the 10 s after which the next one is asked.
- **Decision:** the page says which wait it is: "Reading your message…", "Searching restaurants…", "Choosing the next step…", "Writing the reply…", and after 7 s that the model is slow. It never shows a tool that hasn't started.
- **Trade-off:** when every model is down, the user hears so later than before.

### D138 · The API can also run on Vercel (changes D6, D36) 29 Dec
- **Context:** on 29 Dec Render suspended the API until 1 January. Its 750 free hours a month are shared by all six services of the owner's account, and one that never sleeps needs 744 of them in January alone.
- **Options:** (a) Render's $7 plan, which its page didn't let the owner choose, and which the owner then didn't want to pay for; (b) another free host with a new account; (c) a second project on Vercel, where the web app already is.
- **Decision: (c).** `src/vercel.ts` is the same app without the work at start: the database is already migrated and seeded, and `server.ts` still does that for Render and locally. The web address stays the same; only the destinations in `apps/web/vercel.json` change.
- **One file:** `scripts/build-vercel.ts` bundles the API with esbuild into Vercel's Build Output layout. Vercel's own Hono build passed, but its result couldn't start: it renames our `.ts` files to `.js` and not the imports between them.
- **To deploy the API,** in `apps/api`: `node scripts/build-vercel.ts && npx vercel deploy --prebuilt --prod`. A push doesn't do it. A change to the schema or the dataset first needs `pnpm db:migrate` and `pnpm db:seed`.
- **Trade-off:** several copies of the API may run at once, and what is in memory is then per copy: the limits per token, Genie's count per model, "still answering", and the signal that an order changed. An open page then hears of a change made elsewhere
  when its stream reconnects, after 100 seconds at most. Orders, carts and confirmations are in the database, so their rules hold.
- **Limits per IP** read `X-Real-IP` there instead of Cloudflare's header (D47). Measured on 29 Dec: it names the visitor, both directly and through the web address, and a made-up one is overwritten.
