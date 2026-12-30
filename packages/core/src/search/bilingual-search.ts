import type { DecisionNode } from "../types";

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "into",
  "will",
  "should",
  "what",
  "about",
  "have",
  "just",
  "use",
  "our",
  "we",
  "are",
  "not",
  "can",
  "how",
  "的",
  "了",
  "在",
  "是",
  "我",
  "们",
  "有",
  "和",
  "就",
  "不",
  "要",
  "会",
  "也",
  "这",
  "个",
]);

/**
 * Extracts English word tokens (len >= 2) AND CJK 2-char bigrams so core 2-char
 * Chinese terms ("定价", "自研", "缓存", "图库") embedded inside unsegmented
 * clauses are matched reliably without requiring pg_trgm 3-char boundaries.
 */
export function extractBilingualTerms(text: string): string[] {
  const lower = text.toLowerCase();
  const terms = new Set<string>();

  const latinMatches = lower.match(/[a-z0-9][a-z0-9._+-]{1,}/g) ?? [];
  for (const tok of latinMatches) {
    if (!STOPWORDS.has(tok) && tok.length >= 2) {
      terms.add(tok);
    }
  }

  const cjkRuns = lower.match(/[\u4e00-\u9fff]{2,}/g) ?? [];
  for (const run of cjkRuns) {
    if (run.length <= 4) {
      terms.add(run);
    }
    for (let i = 0; i <= run.length - 2; i++) {
      const bigram = run.slice(i, i + 2);
      if (!STOPWORDS.has(bigram)) {
        terms.add(bigram);
      }
    }
  }

  return [...terms];
}

export interface BilingualSearchHit {
  node: DecisionNode;
  score: number;
  matchedTerms: string[];
}

/**
 * <3ms in-process bilingual lexical matcher over a project's committed trunk
 * (<200 nodes). Prioritizes rejected/deferred/confirmed guardrails on ties.
 */
export function searchTrunkBilingual(
  nodes: DecisionNode[],
  query: string,
  options?: { limit?: number; statuses?: DecisionNode["status"][] }
): BilingualSearchHit[] {
  const terms = extractBilingualTerms(query);
  if (terms.length === 0) return [];

  const allowedStatuses = options?.statuses
    ? new Set(options.statuses)
    : null;
  const limit = options?.limit ?? 8;

  const hits: BilingualSearchHit[] = [];

  for (const node of nodes) {
    if (node.status === "archived") continue;
    if (allowedStatuses && !allowedStatuses.has(node.status)) continue;

    const titleLower = node.title.toLowerCase();
    const bodyLower = [
      node.rationale,
      node.scope ?? "",
      node.revisit_trigger ?? "",
      node.source_quote ?? "",
      node.validation_action ?? "",
    ]
      .join(" ")
      .toLowerCase();

    const titleTokens = new Set(titleLower.match(/[a-z0-9][a-z0-9._+-]{1,}/g) ?? []);
    const bodyTokens = new Set(bodyLower.match(/[a-z0-9][a-z0-9._+-]{1,}/g) ?? []);

    let score = 0;
    const matchedTerms: string[] = [];

    for (const term of terms) {
      const isLatin = /^[a-z0-9]/.test(term);
      const inTitle = isLatin ? titleTokens.has(term) : titleLower.includes(term);
      const inBody = isLatin ? bodyTokens.has(term) : bodyLower.includes(term);
      if (inTitle || inBody) {
        matchedTerms.push(term);
        score += inTitle ? 3 : 1;
      }
    }

    if (score > 0) {
      const statusBoost =
        node.status === "rejected" || node.status === "confirmed"
          ? 0.5
          : node.status === "deferred"
            ? 0.3
            : 0;
      hits.push({ node, score: score + statusBoost, matchedTerms });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}
