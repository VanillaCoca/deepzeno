#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LocalConstraintsBundle } from "@zeno/core";
import {
  evaluateLocalPreToolUse,
  formatSessionStartBanner,
  normalizeHookPayload,
} from "./normalizer.js";
import { scaffoldZenoWorkspace, type ZenoLocalConfig } from "./templates.js";

const SESSION_START_TIMEOUT_MS = 250;

function readConfig(cwd: string): ZenoLocalConfig | null {
  const path = join(cwd, ".zeno", "config.json");
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as ZenoLocalConfig;
  } catch {
    return null;
  }
}

function authHeaders(config: ZenoLocalConfig): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = process.env[config.apiKeyEnv] ?? process.env.ZENO_API_KEY;
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  if (config.actorId) {
    headers["X-Zeno-Actor"] = config.actorId;
  }
  return headers;
}

async function readStdinText(): Promise<string> {
  if (process.stdin.isTTY) return "";
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString("utf8").trim();
}

function getFlag(args: string[], name: string): string | undefined {
  const idx = args.indexOf(name);
  if (idx >= 0 && idx + 1 < args.length) return args[idx + 1];
  return undefined;
}

async function pullBriefToLocalCache(
  cwd: string,
  config: ZenoLocalConfig,
  timeoutMs = SESSION_START_TIMEOUT_MS
): Promise<{
  markdown: string;
  trunkVersion: number;
  banner: string | null;
  fromCache: boolean;
}> {
  const zenoDir = join(cwd, ".zeno");
  mkdirSync(zenoDir, { recursive: true });
  const mdPath = join(zenoDir, "DECISIONS.md");
  const constraintsPath = join(zenoDir, "constraints.json");
  const etagPath = join(zenoDir, ".etag");

  const prevEtag = existsSync(etagPath)
    ? readFileSync(etagPath, "utf8").trim()
    : "";

  const headers: Record<string, string> = {
    ...authHeaders(config),
    Accept: "application/json",
  };
  if (prevEtag) {
    headers["If-None-Match"] = prevEtag;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(
      `${config.apiBaseUrl}/api/projects/${encodeURIComponent(config.slug)}/brief?format=json`,
      { headers, signal: controller.signal }
    );
    clearTimeout(timer);

    if (res.status === 304 && existsSync(mdPath)) {
      return {
        markdown: readFileSync(mdPath, "utf8"),
        trunkVersion: Number(prevEtag.replace(/[^0-9]/g, "")) || 0,
        banner: null,
        fromCache: true,
      };
    }

    if (res.ok) {
      const data = (await res.json()) as {
        trunk_version: number;
        markdown: string;
        constraints: LocalConstraintsBundle;
        re_entry?: {
          should_show: boolean;
          overturns: Array<{
            short_id: string | null;
            actor_name: string;
            change_summary: string;
            overturned_your_rule: boolean;
          }>;
          awaiting_cosign: unknown[];
          pending_proposals_count: number;
        };
      };

      writeFileSync(mdPath, data.markdown, "utf8");
      writeFileSync(
        constraintsPath,
        `${JSON.stringify(data.constraints, null, 2)}\n`,
        "utf8"
      );
      const etag = res.headers.get("etag") ?? `"v${data.trunk_version}"`;
      writeFileSync(etagPath, etag, "utf8");

      const banner =
        data.re_entry &&
        (data.re_entry.overturns.length > 0 ||
          data.re_entry.awaiting_cosign.length > 0)
          ? formatSessionStartBanner({
              slug: config.slug,
              trunkVersion: data.trunk_version,
              overturns: data.re_entry.overturns,
              awaitingCosignCount: data.re_entry.awaiting_cosign.length,
              pendingCount: data.re_entry.pending_proposals_count,
              webUrl: config.apiBaseUrl,
            })
          : null;

      return {
        markdown: data.markdown,
        trunkVersion: data.trunk_version,
        banner,
        fromCache: false,
      };
    }
  } catch {
    clearTimeout(timer);
  }

  // Offline / timeout fallback: serve existing local cache cleanly (never block coding!)
  const cached = existsSync(mdPath) ? readFileSync(mdPath, "utf8") : "";
  return {
    markdown: cached,
    trunkVersion: Number(prevEtag.replace(/[^0-9]/g, "")) || 0,
    banner: null,
    fromCache: true,
  };
}

async function handleHookSessionStart(cwdArg?: string) {
  const stdinRaw = await readStdinText();
  let rawJson: Record<string, unknown> = {};
  if (stdinRaw) {
    try {
      rawJson = JSON.parse(stdinRaw) as Record<string, unknown>;
    } catch {
      rawJson = {};
    }
  }
  const normalized = normalizeHookPayload(rawJson, cwdArg ?? process.cwd());
  const config = readConfig(normalized.cwd);
  if (!config) {
    process.stdout.write(JSON.stringify({ continue: true }));
    return;
  }

  const synced = await pullBriefToLocalCache(normalized.cwd, config);
  if (synced.banner) {
    process.stderr.write(`${synced.banner}\n`);
  }

  const contextParts: string[] = [];
  if (synced.banner) contextParts.push(synced.banner);
  if (synced.markdown) contextParts.push(synced.markdown);

  const additionalContext = contextParts.join("\n\n").trim();

  // Compatible with BOTH Claude Code (`hookSpecificOutput.additionalContext`) & Cursor (`additionalContext`)
  process.stdout.write(
    JSON.stringify({
      continue: true,
      additionalContext,
      hookSpecificOutput: {
        hookEventName: "SessionStart",
        additionalContext,
      },
    })
  );
}

async function handleHookPreToolUse(cwdArg?: string) {
  const stdinRaw = await readStdinText();
  if (!stdinRaw) {
    process.stdout.write(JSON.stringify({ continue: true }));
    return;
  }

  let rawJson: Record<string, unknown>;
  try {
    rawJson = JSON.parse(stdinRaw) as Record<string, unknown>;
  } catch {
    process.stdout.write(JSON.stringify({ continue: true }));
    return;
  }

  const normalized = normalizeHookPayload(rawJson, cwdArg ?? process.cwd());
  const constraintsPath = join(normalized.cwd, ".zeno", "constraints.json");
  if (!existsSync(constraintsPath)) {
    process.stdout.write(JSON.stringify({ continue: true }));
    return;
  }

  const bundle = JSON.parse(
    readFileSync(constraintsPath, "utf8")
  ) as LocalConstraintsBundle;
  const check = evaluateLocalPreToolUse(normalized, bundle);

  if (!check.triggered) {
    process.stdout.write(JSON.stringify({ continue: true }));
    return;
  }

  const warningLines = [
    `[Zeno Guardrail · ${check.latencyMs}ms local check] Action may violate committed decision boundary:`,
    ...check.matches.map((m) => `  - ${m.reason}`),
    `Verify before proceeding, or run \`/zeno-sync\` to stage an explicit OVERTURN proposal.`,
  ];
  const message = warningLines.join("\n");

  // Soft guardrail: ask human confirmation with full context rather than hard-locking solo flow
  process.stdout.write(
    JSON.stringify({
      continue: true,
      permission: "ask",
      user_message: message,
      agent_message: message,
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        permissionDecisionReason: message,
      },
    })
  );
}

async function handleHookStop() {
  const stdinRaw = await readStdinText();
  if (!stdinRaw) {
    process.stdout.write(JSON.stringify({ continue: true }));
    return;
  }
  // Never block Stop; only remind gently when strong decision phrases are present
  const hasDecisionCue =
    /(?:we decided|locked in|ruled out|拍板|敲定|决定暂缓|绝不做)/i.test(
      stdinRaw
    );
  if (hasDecisionCue) {
    process.stderr.write(
      `[Zeno] Detected decision language in this session — run \`/zeno-sync\` if you want to stage a proposal.\n`
    );
  }
  process.stdout.write(JSON.stringify({ continue: true }));
}

async function handleInit(args: string[]) {
  const cwd = getFlag(args, "--cwd") ?? process.cwd();
  const slug = getFlag(args, "--slug") ?? "zeno-demo";
  const apiBaseUrl = getFlag(args, "--url") ?? "http://localhost:3000";
  const actorId = getFlag(args, "--actor");

  const scaffold = scaffoldZenoWorkspace({
    cwd,
    slug,
    apiBaseUrl,
    actorId,
  });

  const synced = await pullBriefToLocalCache(cwd, scaffold.config, 1500);
  console.log(`\nZeno v2.0 initialized for project '${slug}' (${apiBaseUrl})`);
  console.log("Generated / updated files:");
  for (const f of scaffold.createdOrUpdated) {
    console.log(`  - ${f}`);
  }
  if (synced.markdown) {
    console.log(
      `\nPulled .zeno/DECISIONS.md (trunk v${synced.trunkVersion}) and .zeno/constraints.json.`
    );
  } else {
    console.log(
      `\nServer not reachable at ${apiBaseUrl} yet — hooks will auto-pull .zeno/DECISIONS.md on next SessionStart.`
    );
  }
}

async function handleAck(args: string[]) {
  const cwd = getFlag(args, "--cwd") ?? process.cwd();
  const config = readConfig(cwd);
  if (!config) {
    console.error("No .zeno/config.json found. Run `zeno init` first.");
    process.exit(1);
  }
  const res = await fetch(
    `${config.apiBaseUrl}/api/projects/${encodeURIComponent(config.slug)}/ack`,
    {
      method: "POST",
      headers: {
        ...authHeaders(config),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ trigger: "cli_ack" }),
    }
  );
  if (!res.ok) {
    console.error(`Failed to ack watermark: HTTP ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  const body = (await res.json()) as {
    last_seen_trunk_version: number;
    display_name: string;
  };
  console.log(
    `[Zeno] Acknowledged trunk v${body.last_seen_trunk_version} for ${body.display_name}.`
  );
}

async function handleCheck(args: string[]) {
  const cwd = getFlag(args, "--cwd") ?? process.cwd();
  const config = readConfig(cwd);
  const idea = args.filter((a) => !a.startsWith("--")).join(" ").trim();
  if (!idea) {
    console.error('Usage: zeno check "<proposed idea or change>"');
    process.exit(1);
  }

  if (config) {
    try {
      const res = await fetch(`${config.apiBaseUrl}/api/check`, {
        method: "POST",
        headers: {
          ...authHeaders(config),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ slug: config.slug, idea }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          verdict: string;
          summary: string;
          matches: Array<{
            short_id: string;
            status: string;
            title: string;
            revisit_trigger?: string | null;
            source_quote?: string | null;
          }>;
        };
        console.log(`\n[Zeno Check] Verdict: ${data.verdict.toUpperCase()}`);
        console.log(`  ${data.summary}`);
        for (const m of data.matches) {
          console.log(`  - [${m.short_id} · ${m.status}] ${m.title}`);
          if (m.revisit_trigger) console.log(`    Trigger: ${m.revisit_trigger}`);
          if (m.source_quote) console.log(`    Quote: "${m.source_quote}"`);
        }
        return;
      }
    } catch {
      // fall back to local cache
    }
  }

  const constraintsPath = join(cwd, ".zeno", "constraints.json");
  if (!existsSync(constraintsPath)) {
    console.error("Server unreachable and no .zeno/constraints.json found.");
    process.exit(1);
  }
  const bundle = JSON.parse(
    readFileSync(constraintsPath, "utf8")
  ) as LocalConstraintsBundle;
  const local = evaluateLocalPreToolUse(
    {
      ide: "unknown",
      event: "pre-tool-use",
      cwd,
      toolName: "Bash",
      toolInputText: idea,
      command: idea,
      filePath: null,
      transcriptPath: null,
      sessionId: null,
    },
    bundle
  );
  console.log(
    local.triggered
      ? `[Zeno Local Check] CONFLICT (${local.latencyMs}ms):\n${local.matches.map((m) => `  - ${m.reason}`).join("\n")}`
      : `[Zeno Local Check] CLEAR (${local.latencyMs}ms)`
  );
}

async function handleAdd(args: string[]) {
  const cwd = getFlag(args, "--cwd") ?? process.cwd();
  const config = readConfig(cwd);
  if (!config) {
    console.error("No .zeno/config.json found. Run `zeno init` first.");
    process.exit(1);
  }
  const status = args[0] ?? "confirmed";
  const title = args[1];
  const rationale = getFlag(args, "--rationale") ?? title ?? "";
  const domain = getFlag(args, "--domain") ?? "product";
  const revisitTrigger = getFlag(args, "--trigger");
  const validationAction = getFlag(args, "--validation");

  if (!title) {
    console.error(
      'Usage: zeno add <confirmed|active|validating|deferred|rejected> "<title>" --rationale "<why>" [--trigger "..."] [--validation "..."]'
    );
    process.exit(1);
  }

  const briefRes = await fetch(
    `${config.apiBaseUrl}/api/projects/${encodeURIComponent(config.slug)}`,
    { headers: authHeaders(config) }
  );
  if (!briefRes.ok) {
    console.error(`Could not fetch project '${config.slug}': HTTP ${briefRes.status}`);
    process.exit(1);
  }
  const bundle = (await briefRes.json()) as {
    project: { id: string; trunk_version: number };
  };

  const commitRes = await fetch(`${config.apiBaseUrl}/api/commit`, {
    method: "POST",
    headers: {
      ...authHeaders(config),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      mode: "direct",
      slug: config.slug,
      expectedTrunkVersion: bundle.project.trunk_version,
      payload: {
        status,
        domain,
        title,
        rationale,
        revisit_trigger: revisitTrigger ?? null,
        validation_action: validationAction ?? null,
      },
    }),
  });

  if (!commitRes.ok) {
    console.error(`Add failed: HTTP ${commitRes.status} ${await commitRes.text()}`);
    process.exit(1);
  }

  const out = (await commitRes.json()) as {
    trunkVersion: number;
    node: { short_id: string; title: string; status: string };
  };
  console.log(
    `[Zeno] Committed [${out.node.short_id} · ${out.node.status}] ${out.node.title} (trunk v${out.trunkVersion})`
  );
}

async function handleRevert(args: string[]) {
  const cwd = getFlag(args, "--cwd") ?? process.cwd();
  const config = readConfig(cwd);
  const eventId = Number(args[0]);
  if (!config || !Number.isFinite(eventId)) {
    console.error("Usage: zeno revert <eventId>");
    process.exit(1);
  }
  const briefRes = await fetch(
    `${config.apiBaseUrl}/api/projects/${encodeURIComponent(config.slug)}`,
    { headers: authHeaders(config) }
  );
  const bundle = (await briefRes.json()) as {
    project: { trunk_version: number };
  };
  const res = await fetch(`${config.apiBaseUrl}/api/commit`, {
    method: "POST",
    headers: {
      ...authHeaders(config),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      mode: "rollback",
      slug: config.slug,
      eventId,
      expectedTrunkVersion: bundle.project.trunk_version,
    }),
  });
  if (!res.ok) {
    console.error(`Revert failed: HTTP ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  const out = (await res.json()) as { trunkVersion: number; eventId: number };
  console.log(
    `[Zeno] Forward-reverted event #${eventId} -> new trunk v${out.trunkVersion} (event #${out.eventId})`
  );
}

async function main() {
  const [cmd, sub, ...rest] = process.argv.slice(2);

  if (!cmd || cmd === "init") {
    await handleInit(cmd === "init" ? [sub, ...rest].filter(Boolean) as string[] : []);
    return;
  }

  if (cmd === "hook") {
    const cwd = getFlag(rest, "--cwd");
    if (sub === "session-start") {
      await handleHookSessionStart(cwd);
      return;
    }
    if (sub === "pre-tool-use") {
      await handleHookPreToolUse(cwd);
      return;
    }
    if (sub === "stop") {
      await handleHookStop();
      return;
    }
  }

  if (cmd === "ack") {
    await handleAck([sub, ...rest].filter(Boolean) as string[]);
    return;
  }

  if (cmd === "check") {
    await handleCheck([sub, ...rest].filter(Boolean) as string[]);
    return;
  }

  if (cmd === "add") {
    await handleAdd([sub, ...rest].filter(Boolean) as string[]);
    return;
  }

  if (cmd === "revert") {
    await handleRevert([sub, ...rest].filter(Boolean) as string[]);
    return;
  }

  console.log(`Zeno v2.0 CLI (@zeno/init)
Commands:
  zeno init [--slug zeno-demo] [--url http://localhost:3000] [--actor <uuid>]
  zeno hook session-start | pre-tool-use | stop
  zeno ack
  zeno check "<idea>"
  zeno add <status> "<title>" --rationale "<why>" [--trigger "..."] [--validation "..."]
  zeno revert <eventId>
`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
