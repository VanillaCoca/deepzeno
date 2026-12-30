import type { Decision } from "./types";

export interface SearchHit {
  decision: Decision;
  score: number;
  matchedTerms: string[];
}

const EN_STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "do",
  "for",
  "from",
  "in",
  "is",
  "it",
  "of",
  "on",
  "or",
  "our",
  "so",
  "that",
  "the",
  "this",
  "to",
  "we",
  "with",
]);

const CJK_RUN_RE = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]+/g;
const LATIN_WORD_RE = /[a-z0-9]+/g;
const SEQ_QUERY_RE = /^#?(\d{1,5})$/;

interface QueryTokens {
  rawLower: string;
  seqQuery: number | null;
  enTokens: string[];
  cjkBigrams: string[];
  cjkSingles: string[];
  cjkRuns: string[];
}

function tokenizeQuery(query: string): QueryTokens {
  const trimmed = query.trim();
  const rawLower = trimmed.toLowerCase();

  const seqMatch = SEQ_QUERY_RE.exec(trimmed);
  const seqQuery = seqMatch ? Number.parseInt(seqMatch[1] ?? "", 10) : null;

  const rawEn = rawLower.match(LATIN_WORD_RE) ?? [];
  const filteredEn = rawEn.filter((t) => t.length >= 2 && !EN_STOPWORDS.has(t));
  const enTokens = Array.from(new Set(filteredEn.length > 0 ? filteredEn : rawEn));

  const cjkRuns = trimmed.match(CJK_RUN_RE) ?? [];
  const cjkBigramsSet = new Set<string>();
  const cjkSinglesSet = new Set<string>();

  for (const run of cjkRuns) {
    if (run.length === 1) {
      cjkSinglesSet.add(run);
    } else {
      for (let i = 0; i < run.length - 1; i++) {
        cjkBigramsSet.add(run.slice(i, i + 2));
      }
    }
  }

  return {
    rawLower,
    seqQuery: Number.isFinite(seqQuery) ? seqQuery : null,
    enTokens,
    cjkBigrams: Array.from(cjkBigramsSet),
    cjkSingles: Array.from(cjkSinglesSet),
    cjkRuns,
  };
}

function extractLatinWords(textLower: string): string[] {
  return textLower.match(LATIN_WORD_RE) ?? [];
}

function scoreLatinField(
  words: string[],
  textLower: string,
  enTokens: string[],
  weight: number,
  matched: Set<string>,
): number {
  if (enTokens.length === 0 || words.length === 0) return 0;
  let score = 0;
  const wordSet = new Set(words);

  for (const token of enTokens) {
    if (wordSet.has(token)) {
      score += 2.0 * weight;
      matched.add(token);
    } else if (token.length >= 3 && words.some((w) => w.startsWith(token))) {
      score += 1.3 * weight;
      matched.add(token);
    } else if (token.length >= 4 && textLower.includes(token)) {
      score += 0.8 * weight;
      matched.add(token);
    }
  }
  return score;
}

function scoreCjkField(
  text: string,
  cjkBigrams: string[],
  cjkSingles: string[],
  cjkRuns: string[],
  weight: number,
  matched: Set<string>,
): number {
  if (!text) return 0;
  let score = 0;

  for (const bg of cjkBigrams) {
    if (text.includes(bg)) {
      score += 2.0 * weight;
      matched.add(bg);
    }
  }

  for (const ch of cjkSingles) {
    if (text.includes(ch)) {
      score += 1.4 * weight;
      matched.add(ch);
    }
  }

  for (const run of cjkRuns) {
    if (run.length >= 3 && text.includes(run)) {
      score += 1.8 * weight;
      matched.add(run);
    }
  }

  return score;
}

const STATUS_PRIORITY: Record<Decision["status"], number> = {
  killed: 3,
  decided: 2,
  open: 1,
};

/**
 * Ultra-fast (<1ms) bilingual search across active (non-archived) decisions.
 * Combines English word-boundary/prefix matching with CJK 2-char bigram matching.
 */
export function searchDecisions(
  decisions: readonly Decision[],
  query: string,
  limit = 8,
): SearchHit[] {
  const trimmed = query.trim();
  if (!trimmed || limit <= 0) return [];

  const tokens = tokenizeQuery(trimmed);
  const totalTermCount =
    tokens.enTokens.length + tokens.cjkBigrams.length + tokens.cjkSingles.length;

  if (totalTermCount === 0 && tokens.seqQuery === null) return [];

  const hits: SearchHit[] = [];

  for (const decision of decisions) {
    if (decision.archived_at !== null) continue;

    let score = 0;
    const matched = new Set<string>();

    if (tokens.seqQuery !== null && decision.seq === tokens.seqQuery) {
      score += 100;
      matched.add(`#${String(decision.seq).padStart(2, "0")}`);
    }

    const titleLower = decision.title.toLowerCase();
    const rationaleLower = decision.rationale.toLowerCase();
    const revisitLower = decision.revisit_when.toLowerCase();
    const metaLower = `${decision.category ?? ""} ${decision.author_name}`.toLowerCase();

    if (tokens.rawLower.length >= 3 && titleLower.includes(tokens.rawLower)) {
      score += 6.0;
    } else if (tokens.rawLower.length >= 4 && rationaleLower.includes(tokens.rawLower)) {
      score += 2.5;
    }

    score += scoreLatinField(extractLatinWords(titleLower), titleLower, tokens.enTokens, 3.0, matched);
    score += scoreLatinField(extractLatinWords(revisitLower), revisitLower, tokens.enTokens, 1.8, matched);
    score += scoreLatinField(extractLatinWords(rationaleLower), rationaleLower, tokens.enTokens, 1.4, matched);
    score += scoreLatinField(extractLatinWords(metaLower), metaLower, tokens.enTokens, 0.9, matched);

    score += scoreCjkField(decision.title, tokens.cjkBigrams, tokens.cjkSingles, tokens.cjkRuns, 3.0, matched);
    score += scoreCjkField(decision.revisit_when, tokens.cjkBigrams, tokens.cjkSingles, tokens.cjkRuns, 1.8, matched);
    score += scoreCjkField(decision.rationale, tokens.cjkBigrams, tokens.cjkSingles, tokens.cjkRuns, 1.4, matched);
    score += scoreCjkField(decision.author_name, tokens.cjkBigrams, tokens.cjkSingles, tokens.cjkRuns, 0.9, matched);

    if (totalTermCount > 1 && matched.size > 1) {
      const coverage = matched.size / totalTermCount;
      score += coverage * 3.0;
    }

    if (score > 0) {
      hits.push({
        decision,
        score: Math.round(score * 100) / 100,
        matchedTerms: Array.from(matched),
      });
    }
  }

  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const spDiff = STATUS_PRIORITY[b.decision.status] - STATUS_PRIORITY[a.decision.status];
    if (spDiff !== 0) return spDiff;
    return b.decision.seq - a.decision.seq;
  });

  return hits.slice(0, limit);
}

/**
 * Specialized live Conflict Radar helper for Quick Capture.
 * Surfaces existing `killed` (Not Doing) or `decided` rules that clash with a draft title.
 */
export function findConflictMatches(
  decisions: readonly Decision[],
  draftTitle: string,
  limit = 3,
): SearchHit[] {
  const trimmed = draftTitle.trim();
  if (trimmed.length < 2) return [];

  const nonOpen = decisions.filter(
    (d) => d.archived_at === null && (d.status === "killed" || d.status === "decided"),
  );

  return searchDecisions(nonOpen, trimmed, limit * 2)
    .filter((hit) => hit.score >= 3.5)
    .slice(0, limit);
}
