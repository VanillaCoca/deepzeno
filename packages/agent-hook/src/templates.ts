import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export interface ZenoLocalConfig {
  slug: string;
  apiBaseUrl: string;
  actorId?: string;
  apiKeyEnv: string;
}

export interface ScaffoldResult {
  createdOrUpdated: string[];
  config: ZenoLocalConfig;
}

function writeTextFile(fullPath: string, content: string): void {
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content, "utf8");
}

function ensureLineInFile(fullPath: string, line: string, headerIfNew?: string): boolean {
  if (!existsSync(fullPath)) {
    const initial = headerIfNew ? `${headerIfNew}\n${line}\n` : `${line}\n`;
    writeTextFile(fullPath, initial);
    return true;
  }
  const existing = readFileSync(fullPath, "utf8");
  const lines = existing.split(/\r?\n/).map((l) => l.trim());
  if (lines.includes(line.trim())) {
    return false;
  }
  const sep = existing.endsWith("\n") || existing.length === 0 ? "" : "\n";
  writeFileSync(fullPath, `${existing}${sep}${line}\n`, "utf8");
  return true;
}

/**
 * Scaffolds cross-platform Claude Code + Cursor hooks, skills, rules, and gitignored `.zeno/`
 * in a single `npx @zeno/init` command. Zero main-branch git commits required.
 */
export function scaffoldZenoWorkspace(params: {
  cwd: string;
  slug: string;
  apiBaseUrl: string;
  actorId?: string;
  commandPrefix?: string;
}): ScaffoldResult {
  const { cwd, slug, apiBaseUrl, actorId } = params;
  const cmd = params.commandPrefix ?? "npx --no-install @zeno/init";
  const createdOrUpdated: string[] = [];

  const config: ZenoLocalConfig = {
    slug,
    apiBaseUrl: apiBaseUrl.replace(/\/+$/, ""),
    ...(actorId ? { actorId } : {}),
    apiKeyEnv: "ZENO_API_KEY",
  };

  // 1. Gitignored `.zeno/config.json`
  const configPath = join(cwd, ".zeno", "config.json");
  writeTextFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
  createdOrUpdated.push(".zeno/config.json");

  // 2. Claude Code Plugin manifest (`.claude-plugin/plugin.json`)
  const pluginJsonPath = join(cwd, ".claude-plugin", "plugin.json");
  writeTextFile(
    pluginJsonPath,
    `${JSON.stringify(
      {
        name: "zeno",
        version: "2.0.0",
        description:
          "Zeno Decision Ledger — deterministic SessionStart sync, <5ms PreToolUse guardrails, and /zeno-sync staging.",
        hooks: "./hooks/hooks.json",
        skills: ["./skills/zeno-sync"],
      },
      null,
      2
    )}\n`
  );
  createdOrUpdated.push(".claude-plugin/plugin.json");

  // 3. Claude Code Hooks (`hooks/hooks.json`) — PascalCase events
  const claudeHooksPath = join(cwd, "hooks", "hooks.json");
  writeTextFile(
    claudeHooksPath,
    `${JSON.stringify(
      {
        hooks: {
          SessionStart: [
            {
              hooks: [
                {
                  type: "command",
                  command: `${cmd} hook session-start`,
                  timeout: 5,
                },
              ],
            },
          ],
          PreToolUse: [
            {
              matcher: "Bash|Write|Edit|MultiEdit",
              hooks: [
                {
                  type: "command",
                  command: `${cmd} hook pre-tool-use`,
                  timeout: 2,
                },
              ],
            },
          ],
          Stop: [
            {
              hooks: [
                {
                  type: "command",
                  command: `${cmd} hook stop`,
                  timeout: 5,
                },
              ],
            },
          ],
        },
      },
      null,
      2
    )}\n`
  );
  createdOrUpdated.push("hooks/hooks.json");

  // 4. Explicit `/zeno-sync` Skill (`skills/zeno-sync/SKILL.md`)
  const skillPath = join(cwd, "skills", "zeno-sync", "SKILL.md");
  writeTextFile(
    skillPath,
    `---
name: zeno-sync
description: Stage a ratified decision, architectural pivot, or real-world validation result from this coding session into Zeno without losing team context.
---

# /zeno-sync — Stage Decision Proposal to Zeno

When the founder or engineer explicitly invokes \`/zeno-sync\` (or ratifies a product/tech/GTM decision during this session):

1. Read \`.zeno/DECISIONS.md\` first so you know every existing \`D-N\` ID.
2. Call MCP tool \`check_constraint_conflict\` if the decision touches a Settled, Parked, or Ruled Out boundary.
3. Call MCP tool \`stage_decision_proposal\` using short IDs (\`D-N\`, NEVER raw UUIDs) and include an exact verbatim \`source_quote\` from the human's message.
4. For real-world test results or metrics, call \`log_reality_evidence\` instead.
5. Never stage unendorsed AI suggestions, devil's-advocate probes, or trivial implementation details.
`
  );
  createdOrUpdated.push("skills/zeno-sync/SKILL.md");

  // 5. Cursor Hooks (`.cursor/hooks.json`) — camelCase events
  const cursorHooksPath = join(cwd, ".cursor", "hooks.json");
  writeTextFile(
    cursorHooksPath,
    `${JSON.stringify(
      {
        version: 1,
        hooks: {
          sessionStart: [
            {
              command: `${cmd} hook session-start`,
              timeout: 5,
            },
          ],
          preToolUse: [
            {
              command: `${cmd} hook pre-tool-use`,
              timeout: 2,
            },
          ],
          stop: [
            {
              command: `${cmd} hook stop`,
              timeout: 5,
            },
          ],
        },
      },
      null,
      2
    )}\n`
  );
  createdOrUpdated.push(".cursor/hooks.json");

  // 6. Cursor auto-attached rule (`.cursor/rules/zeno.mdc`)
  const cursorRulePath = join(cwd, ".cursor", "rules", "zeno.mdc");
  writeTextFile(
    cursorRulePath,
    `---
description: Zeno Decision Ledger guardrails (Settled Rules, Active Bets, Parked & Ruled Out paths)
alwaysApply: true
---

Before proposing architecture, dependencies, pricing, or scope changes, read \`.zeno/DECISIONS.md\`.
- Respect all **Settled Rules** and **Not Doing (Parked & Ruled Out)** boundaries.
- If a requested change conflicts with an existing \`D-N\` rule, cite the exact \`D-N\` ID and original quote, and ask whether to stage an \`OVERTURN\` proposal via Zeno MCP (\`stage_decision_proposal\`).
- Never auto-commit \`.zeno/\` files to git.
`
  );
  createdOrUpdated.push(".cursor/rules/zeno.mdc");

  // 7. Ensure `.zeno/` is gitignored (zero main-branch spam!)
  if (ensureLineInFile(join(cwd, ".gitignore"), ".zeno/")) {
    createdOrUpdated.push(".gitignore");
  }

  // 8. Wire `@.zeno/DECISIONS.md` into `CLAUDE.md` idempotently
  if (
    ensureLineInFile(
      join(cwd, "CLAUDE.md"),
      "@.zeno/DECISIONS.md",
      "# Project Guardrails (Zeno)"
    )
  ) {
    createdOrUpdated.push("CLAUDE.md");
  }

  return { createdOrUpdated, config };
}
