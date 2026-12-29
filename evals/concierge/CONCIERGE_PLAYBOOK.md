# Zeno v2.0 — Week-0 Track B Concierge Habit Validation Playbook

## Goal
Validate **cross-person organic sync habit** before investing full Sprint 1–4 polish:
recruit **5 non-friend 2–3 person AI founding pairs** (Product/Business + Technical founder) and measure whether Zeno prevents real drift inside 5 working days.

## Setup (10 Minutes per Team)
1. Copy `STARTER_DECISIONS.md` into `.zeno/DECISIONS.md` (gitignored) and capture the team's 5–8 real rules in a 10-minute onboarding call.
2. Wire `session-start-concierge.mjs` into the technical founder's `.claude/settings.json` or `.cursor/hooks.json` (or run `npx @zeno/init`).
3. Share the team's Zeno Web URL with the product founder for `⌘V` Paste-to-Reduce and `⌘K` Check Idea.

## Pass / Pivot Criteria (Day 5 Audit)
- **PASS**: `>= 3/5` non-friend founding pairs trigger `>= 3` organic captures or conflict intercepts without founder nudging, AND diff accept rate `>= 65%`.
- **PIVOT SIGNAL**: If `< 2/5` pairs organically capture in 5 days, diagnose whether the friction is capture latency, diff verbosity, or lack of active premise drift in that segment.
