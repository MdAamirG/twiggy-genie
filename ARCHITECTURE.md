# Architecture

As built on 27 Dec 2026.

## 1. System diagram

```mermaid
flowchart LR
  subgraph Clients
    U[Browser: Genie web app]
    EXT[Claude / ChatGPT / Cursor / MCP Inspector]
    GR[Grader's automated tests]
  end

  subgraph Vercel
    WEB[apps/web · Next.js<br/>shop UI · Genie chat · cart · tracking]
  end

  subgraph HOST[Vercel · a Node function]
    API[apps/api · Hono]
    REST[REST /api/*]
    MCP[/mcp · MCP TS SDK<br/>Streamable HTTP/]
    AG[Genie agent<br/>AI SDK + MCP client]
    SSE[SSE /api/events]
    CORE[packages/core<br/>rules · guardrails · ETA · simulator]
  end

  DB[(Neon Postgres)]
  LLM[Gemini 3.5 Flash-Lite<br/>then 3.1 Flash-Lite, then OpenRouter]
  WX[Open-Meteo weather]

  U --> WEB
  WEB -- "/api/*, /mcp proxied" --> API
  EXT -- "Bearer or OAuth" --> MCP
  GR -- "POST /api/eval/token, /mcp" --> API
  API --> REST & MCP & AG & SSE
  REST --> CORE
  MCP --> CORE
  AG -- "MCP client, user's own token" --> MCP
  AG --> LLM
  AG --> WX
  CORE --> DB
```

**One source of truth.** REST, MCP and Genie all end in `packages/core`. Genie is an MCP client of our own `/mcp`,
using the signed-in user's token, so its model has the powers of any external assistant and no more. The one tool of its own that
changes the cart is `swap_dish`, which core does with the checks of `add_to_cart` (D96).

## 2. Packages

| Path | Responsibility |
|---|---|
| `packages/db` | Drizzle schema, migrations, seed from `data/*.json` |
| `packages/core` | All business rules: search, ETA, opening hours, cart, preview/confirm, orders, simulator, guardrails, sanitiser, audit log. Zod schemas shared by REST and MCP |
| `apps/api` | Hono app: auth, REST, `/mcp`, `/api/eval/token`, Genie chat endpoint (streams), live orders (`/api/events`, D78). OAuth for assistants (`/oauth/*`, D122) |
| `apps/web` | Next.js shop + Genie chat, with a 3D map from OpenFreeMap and a flat one as the fallback (D126); proxies `/api/*` and `/mcp` to the API so the web URL also serves them |
| `evals` | Eval runner: plays the 40 intents and 18 longer chats against the API in its own process, checks the database, writes the report (D114, D115) |

## 3. Data model (Postgres)

```
users            id, email (unique), password_hash (argon2id), name,
                 address_text null, city, lat, lng, diet (veg|jain|eggetarian|nonveg),
                 allergens text[] (canonical keys), default_budget int null,
                 is_eval bool, last_active_at, profile_changed_at, created_at   (email and password null for eval users)
auth_tokens      token_hash (sha256, PK), id (shown to the user), name null, user_id, kind (session|mcp|eval),
                 expires_at null, created_at (revoking deletes the row)
oauth_clients    id, name (chosen by the assistant), redirect_uris[], approved, created_at   (D122)
oauth_codes      code_hash (PK), client_id, user_id, code_challenge, redirect_uri, expires_at   (deleted on the first try)

restaurants      id 'R001' (PK, from dataset), name, city, cuisine, description_raw (sealed;
                 cleaned on read, D39), lat, lng, rating,
                 open_hours text ('10:00-23:00'), is_open bool, price_band
dishes           id 'D0001' (PK), restaurant_id, name, veg_type (veg|egg|nonveg), jain_friendly,
                 spice_level 0-5, allergens text[] (dataset keys; core adds fish by name, D38),
                 price int, prep_minutes int, rating, image_url

carts            id, user_id (unique), exclude_allergens text[] (said in chat, canonical keys), updated_at
                 (the restaurant is its lines')
cart_items       cart_id, dish_id, quantity, PK(cart_id, dish_id)
groups           id (random: the share link), host_id, restaurant_id, expires_at, created_at   (closed once an order has its id, D121)
group_members    id (what others see), group_id, user_id, joined_at, unique(group_id, user_id)
group_items      member_id (who eats it), dish_id, quantity, PK(member_id, dish_id)

order_previews   confirmation_id 'cf_…' (PK), user_id, group_id null (the basket it is for), cart_hash, ack_reasons text[] (empty: no
                 acknowledgement needed), expires_at          (used once an order has its id, D43)
orders           id 'ord_…', user_id, restaurant_id, total, address_text, lat null, lng null,
                 prep_minutes, travel_minutes, placed_at, cancelled_at null,
                 confirmation_id (unique: one confirmation, one order)
                 group_id null
order_items      order_id, dish_id, name, quantity, price, PK(order_id, dish_id)

conversations    id, user_id, created_at          (chats with Genie. Allergies and the limit are read from the messages, D89 and D91)
messages         id (also their order), conversation_id, role, parts json (AI SDK UI message parts, unchanged), created_at
metadata         key (PK), value                              (hash of the last dataset loaded)
audit_log        id, user_id null, source (seed|mcp|rest|genie), action, decision (blocked|allowed|flagged),
                 reason, subject_id, created_at
```

Order **status is not stored**: it is computed from `placed_at`, the order's prep and travel minutes and
`cancelled_at` (see 5.4), so the lifecycle can never stall or drift if the server restarts.

## 4. MCP tools (contract)

All tools need a bearer token; the user comes from the token, never from an argument. Inputs and outputs are Zod
schemas exported from core and published as JSON Schema (`inputSchema` + `outputSchema`, `structuredContent`).

| Tool | Input | Output (main fields) | Notes |
|---|---|---|---|
| `search_restaurants` | `query?, cuisine?, veg_only?, max_price?, min_rating?, max_eta_min?, spice_min?, spice_max?, exclude_allergens?, fastest_first?, limit?` | restaurants with `eta_min`, matching **safe** dishes (sizes grouped, `variant_count`), `excluded_summary`, `warnings`, `hint` when empty | Only restaurants with `is_open: true` in the user's city; those outside their `open_hours` rank lower. Unsafe dishes are never returned; `excluded_summary` says how many were dropped and why, so the agent can explain "all contain soy". Matching rules: D30 |
| `get_menu` | `restaurant_id` | restaurant (`is_open`, `open_hours`), dishes with `safe_for_you`, `blocked_reason`, `eta_min` | Works for closed restaurants (read-only) |
| `add_to_cart` | `dish_id, quantity=1, mode=add\|set, replace_cart=false, exclude_allergens?` | the cart, as in `view_cart` | Rejects unsafe dishes, closed restaurants, other-restaurant carts unless `replace_cart`. `set` with 0 removes. Exclusions stay on the cart (D42). Another city's dish is accepted with a warning (D20) |
| `view_cart` | none | restaurant, lines (`blocked_reason` if no longer orderable), exclusions, total, `eta_min`, `warnings` | Order of checks and details: D41 |
| `preview_order` | `budget?, exclude_allergens?` | `confirmation_id`, `expires_in_s`, lines, total, ETA, address, `needs_acknowledgement`, `acknowledgement_reasons` | Re-validates everything. `budget` can only lower the profile's limit. New allergies stay on the cart even if the preview is refused (D51) |
| `place_order` | `confirmation_id, acknowledge_total?` | `order_id`, `status`, `placed_at`, `expected_delivery_at`, lines, total, ETA, address, `warnings`, `simulation_note` | See G-CONF in GUARDRAILS.md, D22 and D43 |
| `track_order` | `order_id?` | status, `eta_minutes_remaining`, `expected_delivery_at`, timeline, lines, total, address, `simulation_note`, `other_active_orders` | Latest order if omitted (D44) |
| `cancel_order` | `order_id` | the order, as in `track_order` | Only before OUT_FOR_DELIVERY; repeating it is harmless (D31) |

Errors are returned with `isError: true` and one JSON text block holding a machine code and a sentence the model can
relay (`{"error": {"code": "ALLERGEN_BLOCKED", "message": "…", "details": {…}}}`), so agents recover instead of
looping. They carry no `structuredContent`: SDK clients would reject it against the tool's output schema (D18).
REST uses the same body with an HTTP status.

**The same tools over REST** (D46), with a login session or a bearer token. Accounts, profile and tokens have routes too. All of
them are documented at `/api/docs`, from the specification at `/api/openapi.json`.

| Route | Tool |
|---|---|
| `POST /api/search` | `search_restaurants` |
| `GET /api/restaurants/:restaurant_id/menu` | `get_menu` |
| `GET /api/cart`, `POST /api/cart/items` | `view_cart`, `add_to_cart` |
| `POST /api/orders/preview`, `POST /api/orders` | `preview_order`, `place_order` |
| `GET /api/orders/latest`, `GET /api/orders/:order_id` | `track_order` |
| `POST /api/orders/:order_id/cancel` | `cancel_order` |
| `POST /api/restaurants/search` | none: the home page's search, up to 20 restaurants (D74) |
| `GET /api/usual` | none: the user's usual order (D81) |
| `GET /api/orders` | none: the user's orders, active ones first (D84) |
| `GET /api/orders/:order_id/route` | none: the rider's way by road, for the map (D126) |
| `GET /api/events` | none: a live stream of the active orders (D78), each with its route for the map (D80) |

**Genie over REST** (D64): `POST /api/chat` with `{chat_id?, message, confirmation_id?, retry?}` answers with the AI SDK's UI message stream. `confirmation_id`
says which preview the order button belongs to, and `retry` goes on with a turn that stopped. Without a
`chat_id` it starts a new chat, whose id is in the stream's first event. `GET /api/chat/:chat_id` reads a chat back after a reload (D88). It takes a login session or a bearer token, like the routes above.

**Error codes.** Append-only: never rename or remove one (D33).

| Area | Codes |
|---|---|
| `/api/auth/*`, `/api/profile`, `/api/tokens` | `EMAIL_TAKEN`, `INVALID_CREDENTIALS` (HTTP 401), `UNKNOWN_ALLERGEN`, `TOKEN_NOT_FOUND` |
| Any call | `VALIDATION_ERROR` (malformed arguments), `UNAUTHORIZED` (HTTP 401), `RATE_LIMITED`, `INTERNAL_ERROR` |
| Lookup | `RESTAURANT_NOT_FOUND`, `DISH_NOT_FOUND`, `ORDER_NOT_FOUND` |
| Safety | `ALLERGEN_BLOCKED`, `DIET_BLOCKED`, `UNKNOWN_ALLERGEN` |
| Cart | `RESTAURANT_CLOSED`, `DIFFERENT_RESTAURANT`, `INVALID_QUANTITY`, `CART_EMPTY`, `CART_BLOCKED`, `NOT_IN_CART` (Genie only) |
| Preview | `ADDRESS_REQUIRED` |
| Place | `CONFIRMATION_INVALID`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_USED`, `CART_CHANGED`, `ACKNOWLEDGEMENT_REQUIRED` |
| Cancel | `CANNOT_CANCEL` |
| `/api/chat` | `CHAT_NOT_FOUND`, `CHAT_BUSY` |

## 5. Key flows

### 5.1 Ordering (any MCP client)

```mermaid
sequenceDiagram
  participant A as Assistant (Genie / Claude / tests)
  participant M as /mcp
  participant C as core
  A->>M: search_restaurants(filters)
  M->>C: search (safe dishes only, open only, ETA)
  A->>M: add_to_cart(D…)
  M->>C: allergen + diet + open + one-restaurant checks
  A->>M: preview_order()
  C-->>A: confirmation_id (5 min, single use, bound to user + cart hash)
  Note over A: Show preview, wait for an explicit "yes"
  A->>M: place_order(confirmation_id[, acknowledge_total])
  C->>C: valid? unexpired? unused? same user? same cart? ack if > ₹2,000 / budget?
  C-->>A: order PLACED
```

### 5.2 Genie: ask vs act (decided in code, not only in the prompt)

1. **Offer** 2 or 3 safe dishes as buttons for a craving or a category ("something sweet", "something nice"). This is a tool of
   Genie's own, `offer_dishes`, that ends the turn. It is removed when the user leaves the choice to Genie (D67).
2. **Ask** one question when a reference resolves to nothing ("make it two" with an empty cart and no dish in context), or a named
   restaurant does not exist. This is a tool of Genie's own, `ask_user`, that ends the turn and isn't offered in the next one (D50).
   Which order to cancel is asked by code (D87, G-CANCEL).
3. **Act** on a named dish: pick the best match for the stated constraints, state any assumption in the preview
   ("2 × Chicken Biryani, for two") so the user can correct it.
   Once the cart has changed and the model has replied, code makes the preview and asks for consent, which saves a request (D92).
   "Make it two" and "something less spicy" are about the dish in focus, which code works out (D94). A swap is one call, `swap_dish` (D96).
4. **Never empty the cart** for another restaurant unless the user asked for it or said yes to code's question (G-CART).
5. **Never order without consent.** The model never gets `place_order`. Code calls it, through `/mcp`, only when a preview is
   pending and the user's latest message is an explicit yes to it (D49, D53). The server's confirmation id is the second, independent lock.
   A yes only answers Genie's most recent message, so any other question in between means a new preview (D86).
6. **What a rule stops** is refused by code, with the rule as the reason and two or three safe dishes to choose from. Nothing goes into the cart
   until the user has chosen (D135). A dish that nobody sells is different: Genie adds the closest one and says so (D118).

### 5.3 ETA

`eta_min = max(prep_minutes in cart) + travel_min`, with `travel_min = 5 (handover) + 3 × km`
(≈20 km/h city speed), rounded up, `km` = haversine from restaurant to the user's location. User location = profile pin if set,
else the centre of their city (eval users only have a city).

### 5.4 Order simulator

Status is a pure function of time since `placed_at` (scaled by `SIM_SPEED`):
PLACED → ACCEPTED (+1 min) → PREPARING (+2) → OUT_FOR_DELIVERY (+2 + prep) → DELIVERED (+prep + travel, which is the ETA).
These are delivery minutes, like every ETA. At `SIM_SPEED=12`, as in production, 12 pass in a real one, except that PREPARING lasts at
least 90 real seconds, so that there is time to cancel. A typical order is delivered in about 4 real minutes (D44, D124).
`GET /api/events` pushes each transition to the pages (D78). Timers in the API work out when the next one comes, without the database.

### 5.5 Opening hours

A restaurant takes orders if and only if `is_open` is true (D8, revised). Checked at add, preview and place.
`open_hours` is shown to the user and used to rank search results; it never blocks an order.

Setting `ENFORCE_OPEN_HOURS=true` (default `false`) also requires the current IST time to be inside `open_hours`,
with overnight ranges like 18:00–02:00 handled.

## 6. Security

- Passwords: argon2id. Tokens: 256-bit random, stored as SHA-256, revocable, scoped by kind.
- Per-user isolation: every query is scoped by the token's user id; ids from another user return "not found".
- Web auth: httpOnly, SameSite=Lax session cookie, Secure over HTTPS, on the web origin (API proxied, so no third-party cookies).
- Token powers (D24): `/mcp` takes any valid bearer token and never cookies; profile edits and token creation or
  revocation need a web login session.
- MCP auth: `Authorization: Bearer`; 401 with `WWW-Authenticate` for missing or invalid tokens. For connectors, OAuth 2.1 on top
  (PKCE and dynamic client registration), which ends with the same kind of token (D122).
- Eval users inactive for 7 days are deleted on startup and daily, with their carts and orders (D27).
- Smoke-test accounts (`smoke-…@twiggy.test`) are deleted after 24 hours, by the same cleanup (D47).
- Rate limiting per token and per IP, in memory (D27, D47); request ids in structured logs; CORS restricted to the web origin.

## 7. Deployment

| Piece | Where | Notes |
|---|---|---|
| Web | Vercel Hobby | Rewrites `/api/*` and `/mcp` to the API |
| API | Vercel Hobby, a project of its own | One bundled function in Singapore, next to the DB (D138). It ran on Render until 29 Dec 2026, and still can: there it migrates on boot, and seeds if the dataset changed |
| DB | Neon free | Not Render Postgres (free instances expire after 30 days) |

## 8. Trade-offs

See `docs/DECISIONS.md` for the full list. The big ones: TypeScript over Python (best streaming agent UI and the
reference MCP SDK, at the cost of the author's stronger language); computed order status over a background job
(simpler, restart-safe, at the cost of not modelling random delays); a separate web and API host (free tiers force
it), bridged by rewrites so one URL serves everything.
