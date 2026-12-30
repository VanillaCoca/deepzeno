# Zeno v2.0 — Headless Decision Ledger for Founding Teams

> **Zeno v2.0** is a clean-room architectural rewrite focused on one sharp, high-value job: **preventing asynchronous premise drift between Product/Business founders and AI-assisted Engineers in 2–5 person founding teams.**

Zero built-in multi-turn chat. Zero Day-1 BYOK wall. Zero `main`-branch git commit spam. Single PostgreSQL 16 store.

---

## Core Architecture (4 Features at 10/10 Depth)

1. **1-Page 4-Zone 5-State SuperMap (`apps/web`)**:
   - **Zone 1**: Versioned `Core Premise` + `Settled Rules` strip (hard guardrails).
   - **Zone 2**: `Active Bets [Max 3]` with **1-Step Atomic Swap-In** (`ACTIVE_SLOTS_FULL` enforced atomically inside Postgres RPC).
   - **Zone 3**: `Reality Checks` (`validating`) showing `0 evidence · Open Xd` + `[+ Log result]` that automatically awakens any matching Parked `revisit_trigger` (**Interaction C3**).
   - **Zone 4**: `Not Doing` (`Parked / deferred` with mandatory `revisit_trigger` + `Ruled Out / rejected` with verbatim founder quote) + 5-second direct manual entry (`⌘K`).
2. **Zero-Migration Capture & Two-Stage Speech-Act Reducer (`packages/core/src/reducer`)**:
   - Capture via Remote MCP, IDE Hooks, or `⌘V` Paste-to-Reduce (Claude.ai, WeChat, Zoom, Slack).
   - Hard-JSON Cascade (`claude-haiku-5-5` → ~15% conflict escalation to `claude-sonnet-5-5`), defensive anti-injection parsing, devil's-advocate rejection, and deterministic offline heuristic fallback when `ANTHROPIC_API_KEY` is unset.
3. **Dual-Speed Review & Deterministic 2-Part Watermark Re-entry**:
   - `fast_5s` vs `deliberate_30s` Review Drawer with sentence-level Redline Diff (`redline.ts`), DB-ID-validated `Likely Impacted Cards`, Then-vs-Now quotes, 1-line PR comments, and 1-click `Copy Conflict Brief`.
   - Soft guardrail default (`Commit & Notify` + `Ask Co-sign` + 1-click forward-compensating `Revert`).
   - Watermark Re-entry Overlay & terminal `SessionStart` banner (printing in terminal never clears `last_seen_trunk_version` until explicit `zeno ack` or overlay confirm).
4. **Stateless MCP `2026-07-28` + Cross-IDE Hooks (`packages/agent-hook`)**:
   - `/api/mcp/[slug]` built on `@modelcontextprotocol/server@2.6.0` (`createMcpHandler`, serving both `2026-07-28` and `2025` Streamable HTTP) + RFC 9728 metadata at `/.well-known/oauth-protected-resource/api/mcp/[slug]`.
   - 4 zero-UUID tools (`get_decision_brief`, `check_constraint_conflict`, `stage_decision_proposal`, `log_reality_evidence`) + 2 resources (`trunk.md`, `delta`).
   - `npx @zeno/init` scaffolds both **Claude Code** (PascalCase hooks + `/zeno-sync` skill) and **Cursor** (camelCase hooks + `.cursor/rules/zeno.mdc`), pulling gitignored `.zeno/DECISIONS.md` (`<250ms` ETag 304) and running a `<5ms` zero-network `PreToolUse` guardrail against `.zeno/constraints.json`.

---

## Monorepo Layout

```text
deepzeno/
├── packages/db/          # 8-table PostgreSQL 16 schema, zero-recursion RLS, 4 atomic PL/pgSQL RPCs
├── packages/core/        # Domain core, redline diff, SSRF guard, Dec 2026 cost metering, reducer, stores
├── packages/agent-hook/  # @zeno/init CLI (Claude Code + Cursor normalizer, <5ms PreToolUse, templates)
├── evals/                # Week-0 Dual-Track Gate (20 bilingual + prompt-injection fixtures + Concierge kit)
├── apps/web/             # Next.js 16 App Router + Vanilla CSS SuperMap UI + Stateless MCP + REST APIs
└── docs/                 # ZENO_V2_BLUEPRINT.md (full Design Thinking & Architecture blueprint)
```

---

## Quick Start (Zero-Config Local Demo)

No database or API keys are required to run locally — Zeno boots with a seeded bilingual founding-duo workspace (`zeno-demo`, with `Lin (Product)` and `Chen (Eng)` personas) backed by `MemoryStore` and the offline speech-act reducer:

```bash
pnpm install
pnpm typecheck
pnpm test           # Runs @zeno/core (58 tests), @zeno/init (6 tests), and 20-fixture Week-0 eval
pnpm dev            # Starts http://localhost:3000/zeno-demo
```

### Live Model & Supabase Production Setup

Copy `.env.example` to `.env.local` and configure:
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- Apply `packages/db/supabase/migrations/0001_zeno_v2_schema.sql`
- `ANTHROPIC_API_KEY` (enables live `claude-haiku-5-5` → `claude-sonnet-5-5` reducer cascade & live `pnpm eval`)
- `CREEM_WEBHOOK_SECRET` (optional commercial billing webhooks)

## License

Dual-licensed / AGPL-3.0-or-later & Apache-2.0 — see `LICENSE`, `LICENSE-APACHE-2.0`, and `NOTICE`.
