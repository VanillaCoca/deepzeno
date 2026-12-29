import type { LocalConstraintEntry, LocalConstraintsBundle } from "@zeno/core";

export type IdeClient = "claude-code" | "cursor" | "unknown";

export type NormalizedHookEvent =
  | "session-start"
  | "pre-tool-use"
  | "stop"
  | "unknown";

export interface NormalizedHookPayload {
  ide: IdeClient;
  event: NormalizedHookEvent;
  cwd: string;
  toolName: string | null;
  toolInputText: string;
  command: string | null;
  filePath: string | null;
  transcriptPath: string | null;
  sessionId: string | null;
}

/**
 * Normalizes Claude Code (PascalCase events, snake_case fields: tool_name, tool_input)
 * AND Cursor (camelCase events, camelCase fields: toolName, input) into one clean shape.
 */
export function normalizeHookPayload(
  raw: Record<string, unknown>,
  fallbackCwd: string = process.cwd()
): NormalizedHookPayload {
  const rawEvent = String(
    raw.hook_event_name ?? raw.hookEventName ?? raw.event ?? ""
  );

  const isCursor =
    "toolName" in raw ||
    "hookEventName" in raw ||
    "workspace_roots" in raw ||
    "composer_mode" in raw ||
    rawEvent === "sessionStart" ||
    rawEvent === "preToolUse";

  const isClaudeCode =
    "tool_name" in raw ||
    "hook_event_name" in raw ||
    "transcript_path" in raw ||
    rawEvent === "SessionStart" ||
    rawEvent === "PreToolUse";

  const ide: IdeClient = isCursor
    ? "cursor"
    : isClaudeCode
      ? "claude-code"
      : "unknown";

  const eventLower = rawEvent.toLowerCase().replace(/[^a-z]/g, "");
  let event: NormalizedHookEvent = "unknown";
  if (eventLower === "sessionstart") event = "session-start";
  else if (eventLower === "pretooluse" || eventLower === "beforeshellexecution")
    event = "pre-tool-use";
  else if (eventLower === "stop") event = "stop";

  const toolName =
    typeof raw.tool_name === "string"
      ? raw.tool_name
      : typeof raw.toolName === "string"
        ? raw.toolName
        : null;

  const rawInput = (raw.tool_input ?? raw.input ?? raw.parameters ?? {}) as Record<
    string,
    unknown
  >;

  const command =
    typeof rawInput.command === "string"
      ? rawInput.command
      : typeof rawInput.cmd === "string"
        ? rawInput.cmd
        : null;

  const filePath =
    typeof rawInput.file_path === "string"
      ? rawInput.file_path
      : typeof rawInput.filePath === "string"
        ? rawInput.filePath
        : typeof rawInput.path === "string"
          ? rawInput.path
          : null;

  const toolInputText = [
    command ?? "",
    filePath ?? "",
    typeof rawInput.content === "string" ? rawInput.content.slice(0, 1200) : "",
    typeof rawInput.new_string === "string"
      ? rawInput.new_string.slice(0, 1200)
      : "",
    typeof rawInput.newString === "string"
      ? rawInput.newString.slice(0, 1200)
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const cwd =
    typeof raw.cwd === "string"
      ? raw.cwd
      : Array.isArray(raw.workspace_roots) &&
          typeof raw.workspace_roots[0] === "string"
        ? raw.workspace_roots[0]
        : fallbackCwd;

  const transcriptPath =
    typeof raw.transcript_path === "string"
      ? raw.transcript_path
      : typeof raw.transcriptPath === "string"
        ? raw.transcriptPath
        : null;

  const sessionId =
    typeof raw.session_id === "string"
      ? raw.session_id
      : typeof raw.sessionId === "string"
        ? raw.sessionId
        : null;

  return {
    ide,
    event,
    cwd,
    toolName,
    toolInputText,
    command,
    filePath,
    transcriptPath,
    sessionId,
  };
}

export interface LocalGuardrailMatch {
  constraint: LocalConstraintEntry;
  matchedTokens: string[];
  reason: string;
}

const HIGH_RISK_TOOL_RE =
  /^(?:bash|shell|terminal|run_command|write|edit|multiedit|write_file|edit_file|str_replace)/i;

const HIGH_RISK_ACTION_RE =
  /(?:npm\s+(?:i|install|add)|pnpm\s+(?:i|add)|yarn\s+add|pip\s+install|cargo\s+add|docker\s+|CREATE\s+TABLE|CREATE\s+EXTENSION|ALTER\s+TABLE|git\s+push\s+.*main|package\.json|migrations\/|\.sql\b|schema\.)/i;

/**
 * <5ms zero-network local fast-path guardrail for PreToolUse.
 * Only inspects high-signal actions (dependency installs, migrations, schema/config edits,
 * or explicit mentions of ruled-out technologies/surfaces) to guarantee near-zero noise.
 */
export function evaluateLocalPreToolUse(
  payload: NormalizedHookPayload,
  bundle: LocalConstraintsBundle
): {
  triggered: boolean;
  matches: LocalGuardrailMatch[];
  latencyMs: number;
} {
  const start = performance.now();

  if (!payload.toolInputText.trim()) {
    return { triggered: false, matches: [], latencyMs: performance.now() - start };
  }

  const toolIsWriteOrExec =
    !payload.toolName || HIGH_RISK_TOOL_RE.test(payload.toolName);
  if (!toolIsWriteOrExec) {
    return { triggered: false, matches: [], latencyMs: performance.now() - start };
  }

  const inputLower = payload.toolInputText.toLowerCase();
  const isHighRiskAction = HIGH_RISK_ACTION_RE.test(payload.toolInputText);

  // Extract concrete prohibition targets from rejected/deferred/confirmed rules
  const matches: LocalGuardrailMatch[] = [];

  for (const c of bundle.constraints) {
    // Only intercept tech/product hard boundaries on code edits; skip unrelated GTM unless direct match
    if (c.status === "confirmed" && !isHighRiskAction) continue;

    // Extract specific technical/distinctive tokens (avoid generic words like "use", "app", "team")
    const genericStop = new Set([
      "single",
      "never",
      "zero",
      "only",
      "local",
      "team",
      "flat",
      "free",
      "paid",
      "built",
      "core",
      "rule",
      "store",
      "model",
      "project",
      "stage",
      "first",
      "seed",
      "guardrail",
      "default",
      "manual",
      "click",
      "decisions",
    ]);

    const distinctive = c.keywords.filter(
      (kw) => kw.length >= 3 && !genericStop.has(kw)
    );

    const hitTokens = distinctive.filter((kw) => inputLower.includes(kw));

    // Special high-precision prohibition extraction (e.g., "zero Neo4j or pgvector", "never auto-commit DECISIONS.md to main")
    const prohibitedTerms = extractProhibitedTerms(`${c.title} ${c.rationale}`);
    const hitProhibited = prohibitedTerms.filter((t) => inputLower.includes(t));

    if (
      hitProhibited.length >= 1 ||
      (c.status !== "confirmed" && hitTokens.length >= 2) ||
      (isHighRiskAction && hitTokens.length >= 2)
    ) {
      const merged = [...new Set([...hitProhibited, ...hitTokens])].slice(0, 4);
      matches.push({
        constraint: c,
        matchedTokens: merged,
        reason: `[${c.short_id} · ${c.status.toUpperCase()}] ${c.title} (matched: ${merged.join(", ")})`,
      });
    }
  }

  return {
    triggered: matches.length > 0,
    matches: matches.slice(0, 3),
    latencyMs: Number((performance.now() - start).toFixed(3)),
  };
}

function extractProhibitedTerms(text: string): string[] {
  const lower = text.toLowerCase();
  const results = new Set<string>();
  const patterns = [
    /(?:zero|no|never|without|kill|avoid|forbid|ban)\s+([a-z0-9._-]{3,28})(?:\s+(?:or|and|,|\/)\s+([a-z0-9._-]{3,28}))?/gi,
    /(?:不做|绝不|禁止|砍掉|不用|不上)\s*([a-z0-9._-]{3,28}|[\u4e00-\u9fff]{2,6})/gi,
  ];

  const stop = new Set([
    "hard",
    "built",
    "auto",
    "main",
    "more",
    "than",
    "long",
    "chat",
    "card",
    "user",
    "code",
    "time",
    "data",
    "from",
    "with",
    "that",
    "this",
  ]);

  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower)) !== null) {
      for (const grp of [m[1], m[2]]) {
        if (grp && !stop.has(grp)) {
          results.add(grp);
        }
      }
    }
  }
  return [...results];
}

export interface SessionStartBannerInput {
  slug: string;
  trunkVersion: number;
  overturns: Array<{
    short_id: string | null;
    actor_name: string;
    change_summary: string;
    overturned_your_rule: boolean;
  }>;
  awaitingCosignCount: number;
  pendingCount: number;
  webUrl: string;
}

/**
 * Formats an <=8-line terminal Overturn Sync Banner.
 * Printing this banner NEVER advances `last_seen_trunk_version`!
 */
export function formatSessionStartBanner(
  input: SessionStartBannerInput
): string {
  const lines: string[] = [
    `[Zeno] ${input.slug} synced to trunk v${input.trunkVersion} (.zeno/DECISIONS.md)`,
  ];

  if (input.overturns.length > 0) {
    lines.push(
      `[Zeno] ! ${input.overturns.length} unread overturn(s) since your last ack:`
    );
    for (const ov of input.overturns.slice(0, 3)) {
      const tag = ov.overturned_your_rule ? "YOUR RULE" : "TRUNK";
      const code = ov.short_id ? `[${ov.short_id}] ` : "";
      lines.push(
        `  - (${tag}) ${code}${ov.actor_name}: ${ov.change_summary.slice(0, 72)}`
      );
    }
  }

  if (input.awaitingCosignCount > 0 || input.pendingCount > 0) {
    lines.push(
      `[Zeno] Queue: ${input.pendingCount} pending (${input.awaitingCosignCount} awaiting co-sign) -> ${input.webUrl}/${input.slug}`
    );
  }

  if (input.overturns.length > 0) {
    lines.push(
      `[Zeno] Run \`zeno ack\` once reviewed (printing this banner does not clear alerts).`
    );
  }

  return lines.slice(0, 8).join("\n");
}
