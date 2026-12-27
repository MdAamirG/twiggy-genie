# Progress

Deadline: **Sun 27 Dec, 11:59 PM IST**. Target: submit Sun afternoon. Order of work: mandatory items bulletproof
and deployed first, then good-to-haves, then bonuses, then OAuth and polish. Points come from what works on the
live link.

## Plan

### Day 1 · Mon 21 Dec: foundations
- [x] Design, dataset review, decisions (this repo's docs)
- [x] Monorepo scaffold (pnpm, TS strict, Vitest, lint), CI running tests
- [x] `packages/db`: schema, migrations, seed from `data/*.json` (hours)
- [x] `packages/core`: guardrails + allergen synonyms + diet + opening hours + ETA, with tests first

### Day 2 · Tue 22 Dec: commerce + MCP, deployed
- [x] First hour: MCP SDK v2 serves both a v1 and a v2 client; if anything fails, fall back to v1 (D32)
- [x] core: search, menu, cart, preview/confirm, orders, simulator (tests for every GUARDRAILS row)
- [x] `apps/api`: auth (signup/login/profile), REST, `POST /api/eval/token`, `/mcp` with the 8 tools, OpenAPI docs
- [x] Verified in MCP Inspector and Claude Desktop
- [x] Deployed: Neon + Render + UptimeRobot; Vercel placeholder with rewrites; check `/mcp` through the rewrite

### Day 3 · Wed 23 Dec: Genie
- [x] Design settled (D35, D49 to D59)
- [x] Risk checks: streaming through Vercel (D60), switching models mid-turn (D61), Next.js in place of the placeholder (D62)
- [x] Log in with one-click demo users, and sign up (D63)
- [x] Ask Genie for food: streamed replies, tool cards, saved messages (issue 23, D64)
- [x] Preview card, live cart panel and orders after a yes (issue 24)
- [x] Message limits per visitor (issue 32, D68)
- [x] Next model after a failure, and Retry (issue 30, D69)
- [x] Asking once, tracking and cancelling in the chat (issue 26, D87)
- [x] Chats survive reloads and dropped connections (issue 31, D88)
- [x] Allergies said in chat are applied by code, and kiwi is reported (issue 27, D89)
- [x] "No paneer" leaves out paneer dishes, not all dairy (D90)
- [x] A limit said in chat holds for the whole cart, with a second yes above it (issue 25, D91)
- [x] Genie goes over to the second Gemini model before the first reaches its limit, and an order takes 3 requests instead of 4 (D92, D93)
- [x] Changing the order in a few words: "make it two", "something less spicy" (issue 29, D94)
- [x] A card offers to save an allergy said in chat to the profile (issue 28, D95)
- [x] Checked on the live link: orders in English and Hinglish, a second yes, a refused allergy, an edit, a cancellation, phone and keyboard (issue 33)
- [x] Agent loop (AI SDK + MCP client on own `/mcp`), ask-vs-act policy, consent gate on `place_order`
- [x] Streaming chat UI with tool-call cards + live cart panel (G1)
- [x] Multi-turn edits: make it two, swap for less spicy, change restaurant
- [x] Conversation persistence

### Day 4 · Thu 24 Dec: the product
- [x] Design settled (D70 to D86)
- [x] Colours, logo, a header on every page and a landing page with the demo users (issue 35, D76, D100), redesigned in teal and apricot (D102, D103)
- [x] The address in the header opens one form for city and address (issue 38, D73)
- [x] Home: search in plain words, cuisines, filters and restaurants with safe dishes and times (issue 36, D74)
- [x] Menu page: a card per dish with every version, and why a dish isn't for you (issue 37, D75)
- [x] The cart in a drawer on every page, with quantities (issue 39)
- [x] Checkout: the exact order, one press, and the order's page (issue 42, D83, D105)
- [x] An order's own page, with its timeline and cancelling (issue 40)
- [x] The order page follows its order live, over one stream per user (issue 41, D78)
- [x] The chat shows where every order is, and tells each new status (issue 43, G3, D79, D106)
- [x] Your orders: those on their way, the latest others, and "Order again" (issue 47, D84)
- [x] Profile: name, diet, allergies, budget and address (issue 48, D84, D108)
- [x] Tokens for assistants on the profile page, with the steps to connect one (issue 49, D109)
- [x] Your exact spot: a pin on a map in the profile (issue 52, D111)
- [x] "Your usual from …" on the home page (issue 45, D81)
- [x] Genie knows the usual, and a new chat offers it (issue 46, G2)
- [x] The order page shows the rider on a map (issue 51, D80, D110)
- [x] The live check of the shop (issue 53)
- [x] Dish photos for 40 of the 46 dishes, with a credits page (issue 50, D77, D112, D113)

### Day 5 · Fri 25 Dec: evals + bonuses
- [x] Eval runner, all 40 + multi-turn, results in README, failures logged and fixed (M6). Spec: issue 54
  - [x] The runner plays one case and saves the chat (issue 55, D114)
  - [x] The 40 intents, checked (issue 56, D115)
  - [x] 15 multi-turn chats (issue 57)
  - [x] Metrics, report, resume and the README's table (issue 58)
  - [x] Development run on Gemma, and fixes (issue 59). Gemma was overloaded and answered only a few cases, see EVALS.md
  - [x] Full runs on the live model, before and after the fixes (issues 60 to 63, D116, D117): 53, then 55 of 55, no violations. The final run on 27 Dec: 55 of 55 again
- [x] Hinglish; voice in and out (D119)

### Day 6 · Sat 26 Dec: bonuses + connector
- [x] Group orders via shared link (D121)
- [x] Time-of-day and weather suggestions (D120)
- [ ] Safety log page (audit), moved out of Milestone 3 (D70)
- [x] OAuth 2.1 so Twiggy can be added by URL in Claude / ChatGPT (D122)

### Day 7 · Sun 27 Dec: harden + submit
- [x] Full eval run on the live link's models, live site checked in a fresh browser, README and ARCHITECTURE final, secrets scan
- [ ] Submit

## Daily log

### 21 Dec
- Reviewed brief and dataset; found 8 injections, 9 closed + 12 late-night restaurants, several impossible intents,
  the non-existent "Spice House 7". Locked stack and design (D1–D17). Repo initialised with docs and dataset.
- Milestone 1 design review: revised D8 (`is_open` alone decides orderability) and added D18–D33. Review closed.
- Issues 2 and 3: scaffold and CI; database, seed, test tokens, `/mcp` with `get_menu`. SDK v2 passed the client check.
- Issue 4: Neon, Render, Vercel and UptimeRobot accounts are set up, and the API is live on Render (D36). Its database has no
  tables until issue 5.
- Issue 5: the server migrates and seeds on boot. `pnpm smoke` checks the public contract, runs in CI, and passes on both
  Render and Vercel.
- Issue 6: menus mark each dish safe or not for the user, with the reason and a delivery time. Profiles accept common words.
- Issue 7: descriptions are served, with the 8 injected ones replaced. The seed is skipped on boot when nothing changed.
- Issue 8: `search_restaurants`. All 40 example orders were run through it as written.
- Issue 9: the cart, with `add_to_cart` and `view_cart`.
- Issue 10: allergies said in chat stay on the cart, and lines that can't be ordered any more say why.

### 22 Dec
- Issue 11: `preview_order` and `place_order`. `GET /` on the API describes the service.
- Issue 12: `track_order` and `cancel_order`, so all 8 tools exist. Orders take about 15 real minutes in production.
- Issue 13: accounts, sessions, profiles, tokens for assistants, and three demo users.
- Issue 14: the shopping tools over REST, and API docs at `/api/docs`.
- Issue 15: rate limits, and the cleanup of idle test users and smoke-test accounts.
- Issue 16, the live check: smoke test on both addresses, a full order with MCP Inspector, and two visitors through Vercel with
  separate login limits. The README explains how to connect a client. An order in the Claude Desktop app passed too.
- **Milestone 1 is done.** From the Claude Desktop test: every tool now has annotations, and `place_order` gives the real arrival time.
- Tickets 1 to 4 of Milestone 2: the three risk checks (D60 to D62), and allergies mentioned after the cart is filled.
- Issue 22: log in with one-click demo users, and sign up in one form.

### 23 Dec
- Issue 23: chat with Genie, who searches, fills the cart and previews. Sign-up returns every mistake at once.
- Issues 24, 26, 30, 31 and 32: orders after a yes, one question at most, tracking and cancelling, the next model after a failure, chats
  that survive a reload, and message limits.
- Issues 25, 27, 28 and 29: limits and allergies said in chat are applied by code, a card offers to save an allergy, and an order can be
  changed in a few words. Demo accounts can't save an allergy.
- Genie goes over to its second model before the first reaches its limit for the minute (D92). Local checks with real models use Gemma (D93).
- Issue 33, the live check: all the orders worked, some after a "busy" turn. It found a swap that left both dishes in the cart, so code now does
  the whole swap (D96). Demo profiles can't be changed until issue 48 (D97), and
  demo carts are emptied daily and after an hour without a change (D98). `pnpm smoke` now also places and cancels an order through Genie on a deployed address.

### 24 Dec
- Milestone 3, issues 35 to 49, 51 and 52: the whole shop, live orders on a page, in the chat and on a map, the usual, the profile and tokens.
- The site was redesigned as a printed menu, in teal and apricot (D102, D103).
- Issue 53, the live check, on the web address with a demo user, at phone size and with the keyboard: an order above the budget,
  which asked first; a dish with peanut, refused; a cancellation; "Order again"; and the usual. An order placed through an MCP client
  appeared in the web app, and went from placed to delivered on its page and in the chat, which also told of the cancelled one.
- Issue 50: the owner approved 40 dish photos. They are on the menus and restaurant cards, with a credits page (D112, D113).
- After the owner's review: demo profiles are put back an hour after their last change (D108), and the landing page's menu always follows
  the demo user that is selected (D102).

### 25 Dec
- **Milestone 4 is done.** Run 1 passed 53 of 55 cases. Reading all its chats led to three fixes: search names the closest safe dishes (D117), more Hinglish is recognised, and
  an offer with the same dish twice isn't refused. Run 2 passed all 55. Neither run broke a rule on consent, diet, allergies, limits or addresses.
- Reading run 2 found three small things that no check counts, listed as open in EVALS.md.

### 27 Dec
- Issue 64: Genie goes on after it has named the closest dish (D118). `/health` names the commit that is live.
- Voice in and out, suggestions by hour and weather, group orders, and connecting an assistant by address alone (D119 to D122), each on its own branch and reviewed.
- A plain no to a preview is answered by code, after Genie called a preview "cancelled" on the live site (D123).
- The final eval run: 55 of 55, no violations. Reading all of its chats found one wrong sentence, about a milder dish, which is fixed, and one small thing left open (EVALS.md).
- The full git history was searched for keys, passwords and the values of the local `.env`: none found.
- The README was rewritten, with captures from the live site.
- Deliveries take about 4 real minutes at `SIM_SPEED=12`, with at least 90 seconds to cancel (D124).
- The web app was redesigned with one design system, light and dark (D125): landing, Quick start, shop, menu, Genie with photo cards and a side panel, checkout, groups, profile.
- The rider drives on real roads on a 3D map (D126). Walked through on the preview at desktop and phone size, from the landing page to
  a delivery, with voice through a stand-in for the microphone. The faster delivery and the road route were checked locally, because a preview uses the live API.
- A last polish from the owner's list of 23 points (D127 to D133): Genie's shared limit, one delivery time everywhere, a size picker without twins, a welcome card, a cart bar, one line per order in the chat, a map that waits for its streets, and
  one action colour. The contrast of every small text was measured against the pixels behind it, in both themes.
- The welcome card asks Genie for the forbidden dish, a dish that is not for you says why, and a delivered order can be ordered again (D134).
- Released in the evening (a232392), with `SIM_SPEED=12`. On the live site: the full `pnpm smoke` passes on both addresses; an order was placed and followed on a route of 265 points along the roads, and was delivered after 3 min 24 s; "Order again" filled the cart;
  and Genie was asked four times for butter chicken as a vegetarian. It never got into the cart, and three of the four replies said that the diet is why. The README's pictures were retaken in both themes.
- After the owner's own check of the live site: Genie names the rule that stops a dish and offers safe ones to choose from, instead of adding one unasked (D135). It asks the models once more before it says that it is busy, and the page names what it is waiting for (D136).
  A preview above the budget or ₹2,000 says so on the card, demo minutes round to the nearest, and four more dishes have a photo. Two stay plain: Paneer Tikka Salad and Grilled Chicken Bowl.
- Run 4 of the evals, on the live model: the 25 refusal, substitute and budget cases all pass, no violations (EVALS.md).
- Released (f9f47f5). `pnpm smoke` passes on both live addresses, and the live Genie refused "Order me butter chicken" by naming the diet and offering three safe dishes. The README's Genie GIF, in both themes, is of that chat.
