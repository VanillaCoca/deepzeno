# Zeno — The Live Decision Board

> **Stop re-debating what your team already decided.**

Zeno is a fast, shared 1-page decision board for 2–5 person teams. Track every product, technical, and go-to-market call in **three plain states** — **Deciding**, **Decided**, and **Not Doing** — align via a single invite link, and sync that exact board directly to **Claude Code** and **Cursor** as a live `DECISIONS.md` URL and 2-tool MCP server.

- **Homepage**: [https://deepzeno.ai](https://deepzeno.ai)
- **Live App**: [https://app.deepzeno.ai](https://app.deepzeno.ai)
- **Interactive Demo**: [https://app.deepzeno.ai/demo](https://app.deepzeno.ai/demo)

---

## What Zeno Does

1. **Three Honest States (1:1 across DB, API, UI, and `DECISIONS.md`)**
   - **Deciding (`open`)** — Active calls with teammate votes (`Agree` / `Concern`), comments, and 1-click resolution.
   - **Decided (`decided`)** — Locked team source of truth with `#01` IDs, rationale, and consensus counts.
   - **Not Doing (`killed`)** — Anti-zombie guardrails with explicit `Revisit only if:` tripwires so killed ideas stay killed.
2. **Real Multiplayer Without Login Walls**
   - Create a board in one step and share `/join/<code>` to collaborate live.
   - Lightweight version/ETag live sync keeps teammates' browsers in lockstep with optimistic updates, soft-archive Undo, and per-card activity revert.
   - Paste multi-line notes from Slack/WeChat to batch-add decisions deterministically, with live inline conflict detection as you type.
   - Full bilingual **English / 中文** support.
3. **Zero-Install Sync for Claude Code & Cursor**
   - **Live `DECISIONS.md`**: `GET /api/boards/<slug>/decisions.md` (with `ETag` / `304` support; private boards use `?token=<sync_token>`).
   - **2-Tool Stateless MCP**: `/api/mcp/<slug>` exposes `get_decisions` and `propose_decision` (AI proposals land in **Deciding** tagged `via AI` for human review).

---

## Repository Layout

```text
deepzeno/
├── src/
│   ├── app/                # Next.js 16 App Router pages, REST APIs, and /api/mcp/[slug]
│   ├── components/         # Live board UI, quick capture, inspector, activity & AI sync modals
│   └── lib/                # 3-state types, 3-tier persistence store, search, markdown compiler, HMAC session, i18n
├── supabase/migrations/    # Non-colliding `zeno_boards_v3` Postgres table DDL
├── tests/                  # Core domain, search, markdown, session, and persistence fallback tests
├── landing-prototype/      # Zero-build static homepage deployed to https://deepzeno.ai
│   ├── index.html          # Bilingual landing page + live Board <-> DECISIONS.md vanilla-JS sandbox
│   ├── favicon.svg         # Architectural Z mark
│   └── vercel.json         # Static Vercel config (cleanUrls, security & cache headers)
├── package.json            # Root Next.js 16 app (pnpm@10.32.1)
├── next.config.ts
└── vercel.json             # Root Vercel config for https://app.deepzeno.ai
```

---

## Local Quick Start

Zeno runs out of the box with **zero database or API keys** (pre-seeded with the `Northstar · Launch Plan` demo board at `/demo` using local JSON persistence):

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) or jump straight into the demo board at [http://localhost:3000/demo](http://localhost:3000/demo).

---

## Persistence & Environment Variables

Copy `.env.example` to `.env.local` if you want shared production storage. Zeno automatically selects the highest available tier and degrades gracefully without crashing if credentials are absent:

1. **Tier 1 — Postgres (Recommended for production)**: Set `POSTGRES_URL` (or `DATABASE_URL`). Zeno automatically bootstraps the non-colliding `zeno_boards_v3` table (see [`supabase/migrations/0001_zeno_boards_v3.sql`](supabase/migrations/0001_zeno_boards_v3.sql)) and executes mutations inside row-locked transactions.
2. **Tier 2 — Supabase Storage fallback**: Set `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Automatically stores board snapshots in a private `zeno-boards-v3` bucket when Postgres is not configured.
3. **Tier 3 — Local JSON / ephemeral fallback**: Zero configuration required; writes to `.zeno-data/boards-v3.json` locally (or `/tmp/zeno-boards-v3.json` on read-only serverless filesystems).

Additional optional variables:
- `ZENO_SESSION_SECRET` — Secret used to HMAC-SHA256 sign the `httpOnly` `zeno_session` cookie.
- `ZENO_STANDALONE=1` — Enables Next.js `output: "standalone"` for self-hosted Docker builds (leave unset on Vercel).

---

## Vercel Deployment (Two Production Targets)

This repository deploys cleanly to two Vercel projects from `main`:

| Vercel Project | Live Domain | Root Directory | Framework Preset | Build Command |
| :--- | :--- | :--- | :--- | :--- |
| `deepzeno` | `https://app.deepzeno.ai` | `.` (repo root) | `Next.js` | `pnpm run build` |
| `zeno-landing` | `https://deepzeno.ai` | `landing-prototype` | `Other` | *(none — static)* |

---

## Syncing with Claude Code & Cursor

Pull the latest decisions into any repository:

```bash
curl -sSf "https://app.deepzeno.ai/api/boards/demo/decisions.md" -o DECISIONS.md
```

Or connect your board's MCP endpoint (`https://app.deepzeno.ai/api/mcp/<slug>`, adding `?token=<sync_token>` for private boards) in Claude Code or Cursor to let agents read current decisions (`get_decisions`) and stage new proposals (`propose_decision`).

---

## License

Licensed under the **GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)** — see [`LICENSE`](LICENSE), [`LICENSE-APACHE-2.0`](LICENSE-APACHE-2.0), and [`NOTICE`](NOTICE) for full details and upstream attributions.
