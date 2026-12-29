#!/usr/bin/env node
/**
 * Zeno Week-0 Track B Concierge — Zero-Dependency SessionStart Hook (~50 lines).
 * Drops straight into a pilot team's `.claude/hooks/` or `.cursor/hooks/`
 * to inject `.zeno/DECISIONS.md` deterministically on every new AI coding session.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const ledgerPath = resolve(process.cwd(), ".zeno/DECISIONS.md");

if (!existsSync(ledgerPath)) {
  process.stdout.write(
    JSON.stringify({
      continue: true,
      additionalContext:
        "[Zeno Concierge] No .zeno/DECISIONS.md found. Run `npx @zeno/init` or copy STARTER_DECISIONS.md.",
    })
  );
  process.exit(0);
}

const content = readFileSync(ledgerPath, "utf8").trim();
const header = [
  "=== ZENO DECISION LEDGER (READ-ONLY GUARDRAIL) ===",
  "Respect all Settled Rules and Not Doing boundaries below before editing code.",
  "",
].join("\n");

process.stdout.write(
  JSON.stringify({
    continue: true,
    hookSpecificOutput: {
      hookEventName: "SessionStart",
      additionalContext: `${header}${content}`,
    },
  })
);
