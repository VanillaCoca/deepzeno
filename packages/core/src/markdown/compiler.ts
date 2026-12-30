import { extractBilingualTerms } from "../search/bilingual-search";
import type { DecisionNode, DecisionProposal, Project } from "../types";

/**
 * Deterministic <2KB Markdown compiler shared identically by:
 * - MCP Resource `zeno://project/{slug}/trunk.md`
 * - Local `.zeno/DECISIONS.md` pulled on `SessionStart`
 *
 * Byte-deterministic ordering: status bucket -> short_id numeric order (zero timestamps!).
 */
function shortIdNumber(shortId: string): number {
  const m = shortId.match(/\d+/);
  return m ? Number(m[0]) : 999_999;
}

function sortDeterministic(nodes: DecisionNode[]): DecisionNode[] {
  return [...nodes].sort((a, b) => shortIdNumber(a.short_id) - shortIdNumber(b.short_id));
}

export function compileDecisionsMarkdown(
  project: Pick<Project, "name" | "slug" | "core_premise" | "trunk_version">,
  nodes: DecisionNode[]
): string {
  const activeNodes = nodes.filter((n) => n.status !== "archived");
  const confirmed = sortDeterministic(activeNodes.filter((n) => n.status === "confirmed"));
  const active = sortDeterministic(activeNodes.filter((n) => n.status === "active"));
  const validating = sortDeterministic(activeNodes.filter((n) => n.status === "validating"));
  const deferred = sortDeterministic(activeNodes.filter((n) => n.status === "deferred"));
  const rejected = sortDeterministic(activeNodes.filter((n) => n.status === "rejected"));

  const lines: string[] = [
    `# ${project.name} — Decision Ledger (Zeno v${project.trunk_version})`,
    "",
    "> Ratified source of truth for all teammates and AI coding agents. Do NOT violate Settled or Ruled Out boundaries without staging an explicit proposal.",
    "",
  ];

  if (project.core_premise.trim()) {
    lines.push("## Core Premise", project.core_premise.trim(), "");
  }

  if (confirmed.length > 0) {
    lines.push("## Settled Rules (Hard Boundaries)");
    for (const n of confirmed) {
      lines.push(`- **[${n.short_id}] (${n.domain}) ${n.title}** — ${n.rationale}`);
    }
    lines.push("");
  }

  if (active.length > 0) {
    lines.push("## Active Bets (Max 3)");
    for (const n of active) {
      lines.push(`- **[${n.short_id}] ${n.title}** — ${n.rationale}`);
    }
    lines.push("");
  }

  if (validating.length > 0) {
    lines.push("## Reality Checks (Open Validations)");
    for (const n of validating) {
      const action = n.validation_action ? ` | Test: ${n.validation_action}` : "";
      lines.push(`- [ ] **[${n.short_id}] ${n.title}**${action}`);
    }
    lines.push("");
  }

  if (deferred.length > 0 || rejected.length > 0) {
    lines.push("## Not Doing (Parked & Ruled Out — Do Not Re-enter Blindly)");
    for (const n of deferred) {
      const trigger = n.revisit_trigger ? ` | Revisit ONLY if: ${n.revisit_trigger}` : "";
      const scope = n.scope ? ` (${n.scope})` : "";
      lines.push(`- **[${n.short_id} · PARKED] ${n.title}**${scope} — ${n.rationale}${trigger}`);
    }
    for (const n of rejected) {
      const quote = n.source_quote ? ` | Quote: "${n.source_quote}"` : "";
      lines.push(`- **[${n.short_id} · RULED OUT] ${n.title}** — ${n.rationale}${quote}`);
    }
    lines.push("");
  }

  return `${lines.join("\n").trim()}\n`;
}

export interface LocalConstraintEntry {
  short_id: string;
  status: "confirmed" | "deferred" | "rejected";
  domain: DecisionNode["domain"];
  title: string;
  rationale: string;
  revisit_trigger: string | null;
  source_quote: string | null;
  keywords: string[];
}

export interface LocalConstraintsBundle {
  slug: string;
  trunk_version: number;
  constraints: LocalConstraintEntry[];
}

/**
 * Compiles `.zeno/constraints.json` used by the <5ms local fast-path in `PreToolUse`.
 * Only includes hard guardrails (`rejected`, `deferred`, `confirmed`) so edits stay fast and noise-free.
 */
export function compileLocalConstraints(
  project: Pick<Project, "slug" | "trunk_version">,
  nodes: DecisionNode[]
): LocalConstraintsBundle {
  const guardrails = sortDeterministic(
    nodes.filter(
      (n) =>
        n.status === "rejected" ||
        n.status === "deferred" ||
        n.status === "confirmed"
    )
  );

  return {
    slug: project.slug,
    trunk_version: project.trunk_version,
    constraints: guardrails.map((n) => ({
      short_id: n.short_id,
      status: n.status as "confirmed" | "deferred" | "rejected",
      domain: n.domain,
      title: n.title,
      rationale: n.rationale,
      revisit_trigger: n.revisit_trigger,
      source_quote: n.source_quote,
      keywords: extractBilingualTerms(`${n.title} ${n.rationale}`).slice(0, 16),
    })),
  };
}

/**
 * 1-click "Copy Conflict Brief -> Open in Claude / Cursor" (~250-350 tokens).
 * Replaces an in-app War Room by handing crisp structured context to the user's own Claude Max / ChatGPT Pro.
 */
export function compileConflictBriefForExternalAI(params: {
  project: Pick<Project, "name" | "core_premise" | "trunk_version">;
  proposal: DecisionProposal;
  targetNode: DecisionNode | null;
}): string {
  const { project, proposal, targetNode } = params;
  const lines: string[] = [
    `# Decision Stress-Test Request (${project.name} · trunk v${project.trunk_version})`,
    "",
    `**Current Premise**: ${project.core_premise || "(unset)"}`,
    "",
  ];

  if (targetNode) {
    lines.push(
      `## Existing Trunk Item [${targetNode.short_id} · ${targetNode.status.toUpperCase()}]`,
      `- **Title**: ${targetNode.title}`,
      `- **Rationale**: ${targetNode.rationale}`,
      targetNode.revisit_trigger
        ? `- **Revisit Trigger**: ${targetNode.revisit_trigger}`
        : "",
      targetNode.source_quote
        ? `- **Original Quote**: "${targetNode.source_quote}"`
        : "",
      ""
    );
  }

  lines.push(
    `## Proposed Change (${proposal.operation})`,
    `- **Proposed Title**: ${proposal.proposed_patch.title ?? targetNode?.title ?? "(premise update)"}`,
    `- **Proposed Rationale**: ${proposal.proposed_patch.rationale ?? proposal.proposed_patch.core_premise ?? ""}`,
    `- **New Source Quote**: "${proposal.source_quote}"`,
    ""
  );

  if (proposal.impacted_nodes.length > 0) {
    lines.push("## Likely Impacted Cards");
    for (const imp of proposal.impacted_nodes) {
      lines.push(`- [${imp.short_id}] ${imp.reason}`);
    }
    lines.push("");
  }

  lines.push(
    "## Ask",
    "Challenge this proposed change sharply: (1) What hidden second-order cost or contradiction are we missing? (2) Does the new evidence actually clear our past threshold? (3) What is the smallest 48-hour reality test to settle this?"
  );

  return lines.filter((l) => l !== undefined).join("\n");
}
