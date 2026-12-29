# CLAUDE.md — working rules for this repo

Twiggy Genie: a food-delivery commerce API, a remote MCP server, and Genie (a web agent) that orders food on the
same MCP tools. Built for India AI Open Round 2 (AI Engineer, Build). Deadline: **Sun 27 Dec 2026, 11:59 PM IST**
(aim to submit by the afternoon). The live link must keep working until 31 Jan 2027.

Read before working: `ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/GUARDRAILS.md`, `docs/PROGRESS.md`.

## Non-negotiables (the grader's automated tests depend on these)

1. **Exact names.** MCP tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`,
   `place_order`, `track_order`, `cancel_order`. Endpoint `/mcp` (Streamable HTTP, `Authorization: Bearer <token>`).
   `POST /api/eval/token` with `{diet, allergens, city, budget}` returns `{"token": "..."}`. Never rename these.
2. **Dataset ids stay as given** (`R001`…`R120`, `D0001`…`D3000`). Tests call `get_menu R001`, `add_to_cart D0001`.
3. **Every rule lives in `packages/core`.** REST routes, MCP tools and Genie are thin callers. Never re-implement or
   bypass a check in a route, tool or prompt. If a rule is missing, add it to core with a test.
4. **`place_order` never succeeds without a valid, unexpired, unused confirmation id from `preview_order`**, bound
   to the same user and the exact same cart. Totals above ₹2,000 or above budget also need `acknowledge_total`.
5. **Restaurant and dish text is untrusted data.** It passes through the sanitiser before any LLM sees it. No tool
   accepts a delivery address; the address only comes from the user's profile.
6. **No secrets in the repo or its history.** Only `.env.example` is committed. Push protection is on.
7. **Smallest code that does the job.** No speculative abstractions, no unused dependencies.

## Stack (see DECISIONS.md for why)

- pnpm workspaces, TypeScript (strict) everywhere, Node 24. Node runs the `.ts` files directly; there is no build step
  (D34), so imports need the `.ts` extension.
- `apps/web`: Next.js (App Router), Tailwind, shadcn/ui, Vercel AI SDK UI. Deployed on Vercel.
- `apps/api`: Hono on Node, official MCP TypeScript SDK, Vercel AI SDK (Genie agent). Deployed on Vercel, by command and not by a push (D138).
- `packages/core`: domain logic + guardrails + Zod schemas. Pure functions where possible; DB access via `packages/db`.
- `packages/db`: Drizzle schema, migrations, seed. Postgres (Neon) in prod; PGlite when `DATABASE_URL` is empty.
- `evals/`: end-to-end eval runner (all 40 dataset intents + our multi-turn scripts).
- Tests: Vitest. Guardrail and confirmation tests are written first (TDD).

## Commands

```
pnpm i              # install
pnpm dev            # web on :3000 and api on :8787, both reload on change
pnpm build          # build the web app
pnpm start          # api as production runs it
pnpm db:migrate     # apply migrations
pnpm db:seed        # load data/*.json; skipped if unchanged
pnpm db:generate    # write a migration after changing the schema
pnpm test           # all tests
pnpm smoke [url]    # contract check against a running API; default is local. --no-genie saves the live model quota
pnpm evals          # the evals on LLM_MODEL from .env. --only 1-7,m3 for some. --full spends the live link's quota: the owner starts it
pnpm lint
pnpm typecheck
```

## How to work

- Work in vertical slices from `docs/PROGRESS.md`; tick items off there when done.
- One branch per ticket. Close the issue from the commit message (`Closes #N`), which takes effect when it reaches `main`.
- Any choice with a real alternative gets an entry in `docs/DECISIONS.md` (context, options, decision, trade-off).
- A new trap or defence goes in `docs/GUARDRAILS.md` with the test that proves it.
- Every eval run that fails a case gets a row in `docs/EVALS.md`: what failed, why, what changed.
- Log notable AI-assisted work in `docs/AI_USAGE.md`.
- `/handoff` saves to `docs/handoffs/YYYY-MM-DD.md` (add `-2`, `-3` for more on one day), not the temp directory. That
  folder is gitignored: handoffs are local only and never committed.
- Commit small, with conventional messages (`feat(core): ...`, `fix(mcp): ...`, `docs: ...`). Commit and push at
  least daily. Never force-push `main`.
- **Never merge or push to `main` without the owner's explicit yes to that exact merge.** Pushing to `main` deploys to
  production. Push the branch, wait for CI, show a summary, then wait. A yes covers one merge only, and neither the order of the
  work ("fix this before or after merging") nor an earlier yes counts as one.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues on MdAamirG/twiggy-genie. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the root, decisions in `docs/DECISIONS.md`. See `docs/agents/domain.md`.
