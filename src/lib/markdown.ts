import { formatDecisionCode, type Board, type Decision, type DecisionCategory } from "./types";

const CATEGORY_LABELS: Record<DecisionCategory, string> = {
  product: "Product",
  tech: "Tech",
  gtm: "GTM",
};

function sanitizeInline(text: string): string {
  return text.replace(/\r?\n+/g, " ").replace(/\s{2,}/g, " ").trim();
}

function formatConsensus(decision: Decision): string {
  if (decision.votes.length === 0) return "";
  let agree = 0;
  let concern = 0;
  for (const v of decision.votes) {
    if (v.stance === "agree") agree++;
    else concern++;
  }
  const parts: string[] = [];
  if (agree > 0) parts.push(`✓ ${agree} agree`);
  if (concern > 0) parts.push(`⚠ ${concern} concern`);
  return parts.length > 0 ? ` — ${parts.join(", ")}` : "";
}

function formatDecisionItem(decision: Decision): string {
  const code = formatDecisionCode(decision.seq);
  const category = decision.category ? ` [${CATEGORY_LABELS[decision.category]}]` : "";
  const aiTag = decision.source === "ai" ? " _(via AI)_" : "";
  const consensus = formatConsensus(decision);
  const lines: string[] = [
    `- **${code}**${category} ${sanitizeInline(decision.title)}${aiTag}${consensus}`,
  ];

  const rationale = sanitizeInline(decision.rationale);
  if (rationale) {
    lines.push(`  - Why: ${rationale}`);
  }

  const revisit = sanitizeInline(decision.revisit_when);
  if (revisit) {
    lines.push(`  - Revisit only if: ${revisit}`);
  }

  return lines.join("\n");
}

function formatSection(heading: string, items: Decision[]): string {
  const lines: string[] = [`## ${heading}`, ""];
  if (items.length === 0) {
    lines.push("_None._");
  } else {
    for (const item of items) {
      lines.push(formatDecisionItem(item));
    }
  }
  return lines.join("\n");
}

/**
 * Compiles a Board + its active Decisions into a crisp, agent-ready 3-section DECISIONS.md
 * that matches the UI 1:1: Decided, Deciding (Open), and Not Doing (Ruled Out).
 */
export function compileDecisionsMarkdown(
  board: Pick<Board, "name" | "north_star" | "version" | "updated_at">,
  decisions: readonly Decision[],
): string {
  const active = decisions
    .filter((d) => d.archived_at === null)
    .slice()
    .sort((a, b) => a.seq - b.seq);

  const decided = active.filter((d) => d.status === "decided");
  const open = active.filter((d) => d.status === "open");
  const killed = active.filter((d) => d.status === "killed");

  const headerLines: string[] = [`# ${sanitizeInline(board.name)} — DECISIONS.md`];
  const northStar = sanitizeInline(board.north_star);
  if (northStar) {
    headerLines.push(`> North Star: ${northStar}`);
  }
  headerLines.push(
    `> Version: v${board.version} · Updated: ${board.updated_at} · ${decided.length} decided · ${open.length} open · ${killed.length} ruled out`,
  );

  return [
    headerLines.join("\n"),
    formatSection("Decided", decided),
    formatSection("Deciding (Open)", open),
    formatSection("Not Doing (Ruled Out)", killed),
  ].join("\n\n") + "\n";
}
