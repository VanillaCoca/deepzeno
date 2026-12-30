"use client";

import { useCallback, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  Copy,
  CornerDownLeft,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { createDemoBoardData } from "@/lib/demo-seed";
import { getCopy, type Lang } from "@/lib/i18n";
import { compileDecisionsMarkdown } from "@/lib/markdown";
import {
  formatDecisionCode,
  type Board,
  type Decision,
  type DecisionStatus,
} from "@/lib/types";
import { BrandMark, LangToggle } from "./BrandMark";
import { copyToClipboard, parseErrorMessage, setLangCookie } from "./client-utils";

const SANDBOX_USER_ID = "sandbox-visitor";
const SANDBOX_USER_NAME = "You";
const CURATED_SEQS = [5, 1, 2, 7] as const;

interface SandboxState {
  board: Board;
  decisions: Decision[];
  revision: number;
}

function createInitialSandbox(): SandboxState {
  const seed = createDemoBoardData();
  const curated = CURATED_SEQS.map((seq) =>
    seed.decisions.find((d) => d.seq === seq),
  ).filter((d): d is Decision => Boolean(d));

  return {
    board: seed.board,
    decisions: curated,
    revision: 0,
  };
}

function getMarkdownLineTone(line: string): string {
  if (line.startsWith("# ")) return "text-[#FAF9F5] font-semibold";
  if (line.startsWith("## Decided")) return "text-[#5ED09A] font-semibold";
  if (line.startsWith("## Deciding")) return "text-[#F3B354] font-semibold";
  if (line.startsWith("## Not Doing")) return "text-[#F17E75] font-semibold";
  if (line.startsWith("> ")) return "text-[#9D978C]";
  if (line.startsWith("  - Revisit only if:")) return "text-[#F3B354]/90";
  if (line.startsWith("  - ")) return "text-[#BEB8AC]";
  if (line.startsWith("- **#")) return "text-[#F2EFE7]";
  return "text-[#9D978C]";
}

export function HomeExperience({
  initialLang,
  initialDisplayName,
}: {
  initialLang: Lang;
  initialDisplayName: string;
}) {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>(initialLang);
  const t = getCopy(lang);

  // Inline 1-step board creator state
  const [boardName, setBoardName] = useState("");
  const [creatorName, setCreatorName] = useState(initialDisplayName);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Live Interactive Board <-> DECISIONS.md Sandbox state
  const [sandbox, setSandbox] = useState<SandboxState>(() => createInitialSandbox());
  const [sandboxDraft, setSandboxDraft] = useState("");
  const [copiedMd, setCopiedMd] = useState(false);
  const [copyWarning, setCopyWarning] = useState<string | null>(null);

  // Track previous markdown lines so mutated lines flash gently on update
  const prevMdLinesRef = useRef<string[]>([]);
  const [flashedLineIndices, setFlashedLineIndices] = useState<Set<number>>(new Set());
  const [flashEpoch, setFlashEpoch] = useState(0);

  const handleLangChange = useCallback((next: Lang) => {
    setLang(next);
    setLangCookie(next);
  }, []);

  const markdown = useMemo(
    () => compileDecisionsMarkdown(sandbox.board, sandbox.decisions),
    [sandbox.board, sandbox.decisions],
  );

  const mdLines = useMemo(() => markdown.trimEnd().split("\n"), [markdown]);

  // Synchronize line diff flash cleanly when sandbox mutates
  const commitSandboxMutation = useCallback(
    (updater: (prev: SandboxState) => SandboxState) => {
      setSandbox((prev) => {
        const beforeLines = compileDecisionsMarkdown(prev.board, prev.decisions)
          .trimEnd()
          .split("\n");
        prevMdLinesRef.current = beforeLines;
        const next = updater(prev);
        const afterLines = compileDecisionsMarkdown(next.board, next.decisions)
          .trimEnd()
          .split("\n");

        const changed = new Set<number>();
        const beforeSet = new Set(beforeLines);
        afterLines.forEach((line, idx) => {
          if (beforeLines[idx] !== line && !beforeSet.has(line)) {
            changed.add(idx);
          } else if (beforeLines[idx] !== line && line.startsWith("> Version:")) {
            changed.add(idx);
          }
        });
        // If only ordering changed (e.g. moved section), highlight the moved line in its new slot
        if (changed.size <= 1) {
          afterLines.forEach((line, idx) => {
            if (beforeLines[idx] !== line && line.startsWith("- **#")) {
              changed.add(idx);
            }
          });
        }
        setFlashedLineIndices(changed);
        setFlashEpoch((e) => e + 1);
        return next;
      });
    },
    [],
  );

  const handleSandboxVote = useCallback(
    (decisionId: string) => {
      commitSandboxMutation((prev) => {
        const now = new Date().toISOString();
        const decisions = prev.decisions.map((d) => {
          if (d.id !== decisionId) return d;
          const exists = d.votes.some((v) => v.user_id === SANDBOX_USER_ID);
          const votes = exists
            ? d.votes.filter((v) => v.user_id !== SANDBOX_USER_ID)
            : [
                ...d.votes,
                {
                  user_id: SANDBOX_USER_ID,
                  name: SANDBOX_USER_NAME,
                  stance: "agree" as const,
                  at: now,
                },
              ];
          return { ...d, votes, updated_at: now };
        });
        return {
          board: {
            ...prev.board,
            version: prev.board.version + 1,
            updated_at: now,
          },
          decisions,
          revision: prev.revision + 1,
        };
      });
    },
    [commitSandboxMutation],
  );

  const handleSandboxMove = useCallback(
    (decisionId: string, nextStatus: DecisionStatus) => {
      commitSandboxMutation((prev) => {
        const now = new Date().toISOString();
        const decisions = prev.decisions.map((d) =>
          d.id === decisionId ? { ...d, status: nextStatus, updated_at: now } : d,
        );
        return {
          board: {
            ...prev.board,
            version: prev.board.version + 1,
            updated_at: now,
          },
          decisions,
          revision: prev.revision + 1,
        };
      });
    },
    [commitSandboxMutation],
  );

  const handleSandboxAdd = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      const title = sandboxDraft.trim();
      if (!title) return;
      commitSandboxMutation((prev) => {
        const now = new Date().toISOString();
        const seq = prev.board.next_seq;
        const created: Decision = {
          id: `sandbox-${seq}-${Date.now()}`,
          seq,
          status: "open",
          category: null,
          title: title.slice(0, 200),
          rationale: "",
          revisit_when: "",
          author_id: SANDBOX_USER_ID,
          author_name: SANDBOX_USER_NAME,
          source: "human",
          votes: [
            {
              user_id: SANDBOX_USER_ID,
              name: SANDBOX_USER_NAME,
              stance: "agree",
              at: now,
            },
          ],
          comments: [],
          archived_at: null,
          created_at: now,
          updated_at: now,
        };
        return {
          board: {
            ...prev.board,
            version: prev.board.version + 1,
            next_seq: seq + 1,
            updated_at: now,
          },
          decisions: [created, ...prev.decisions],
          revision: prev.revision + 1,
        };
      });
      setSandboxDraft("");
    },
    [commitSandboxMutation, sandboxDraft],
  );

  const handleSandboxReset = useCallback(() => {
    setSandbox(createInitialSandbox());
    setFlashedLineIndices(new Set());
    setSandboxDraft("");
  }, []);

  const handleCopyMarkdown = useCallback(async () => {
    const ok = await copyToClipboard(markdown);
    if (ok) {
      setCopiedMd(true);
      setCopyWarning(null);
      window.setTimeout(() => setCopiedMd(false), 1800);
    } else {
      setCopyWarning(t.errors.copyFailed);
      window.setTimeout(() => setCopyWarning(null), 3500);
    }
  }, [markdown, t.errors.copyFailed]);

  const handleCreateBoard = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = boardName.trim();
    const trimmedCreator = creatorName.trim();
    if (!trimmedName) {
      setCreateError(
        lang === "zh" ? "请先填写项目或看板名称。" : "Please enter a project or board name.",
      );
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      const res = await fetch("/api/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          ...(trimmedCreator ? { creator_name: trimmedCreator } : {}),
        }),
      });
      if (!res.ok) {
        const msg = await parseErrorMessage(res, t.errors.generic);
        setCreateError(msg);
        setCreating(false);
        return;
      }
      const data = (await res.json()) as { board?: { slug?: string } };
      const slug = data.board?.slug;
      if (!slug) {
        setCreateError(t.errors.generic);
        setCreating(false);
        return;
      }
      router.push(`/${slug}`);
    } catch {
      setCreateError(t.errors.network);
      setCreating(false);
    }
  };

  const sandboxOpen = useMemo(
    () => sandbox.decisions.filter((d) => d.status === "open"),
    [sandbox.decisions],
  );
  const sandboxDecided = useMemo(
    () => sandbox.decisions.filter((d) => d.status === "decided"),
    [sandbox.decisions],
  );
  const sandboxKilled = useMemo(
    () => sandbox.decisions.filter((d) => d.status === "killed"),
    [sandbox.decisions],
  );

  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      {/* 56px Minimal Top Bar */}
      <header className="sticky top-0 z-30 h-14 border-b border-hairline bg-paper/92 backdrop-blur-md">
        <div className="max-w-[1120px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 font-semibold text-[15.5px] tracking-[-0.02em] text-ink"
          >
            <BrandMark size={24} />
            <span>Zeno</span>
          </Link>

          <nav className="flex items-center gap-2 sm:gap-2.5">
            <LangToggle lang={lang} onChange={handleLangChange} />
            <Link
              href="/demo"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[7px] text-[13px] font-medium text-ink-secondary hover:text-ink hover:bg-paper-subtle transition-colors"
            >
              {t.nav.demo}
            </Link>
            <a
              href="https://github.com/VanillaCoca/deepzeno"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[7px] text-[13px] font-medium text-ink-secondary hover:text-ink hover:bg-paper-subtle transition-colors"
            >
              {t.nav.github}
            </a>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero + Inline 1-Step Launcher */}
        <section className="max-w-[1120px] mx-auto px-4 sm:px-6 pt-8 sm:pt-11 pb-6">
          <div className="max-w-[780px]">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full border border-hairline bg-card text-[11px] font-mono font-medium tracking-[0.06em] uppercase text-ink-secondary mb-4">
              <span className="w-1.5 h-1.5 rounded-full bg-decided-ink" />
              {t.landing.eyebrow}
            </div>

            <h1 className="font-serif text-[2.1rem] sm:text-[2.9rem] leading-[1.1] tracking-[-0.025em] text-ink">
              {t.landing.heroTitle}
            </h1>

            <p className="mt-3.5 text-[15.5px] sm:text-[16.5px] leading-[1.58] text-ink-secondary max-w-[650px]">
              {t.landing.heroSubtitle}
            </p>
          </div>

          {/* Inline 1-Step Live Board Launcher */}
          <form
            onSubmit={handleCreateBoard}
            className="mt-6 flex flex-col md:flex-row md:items-center gap-2.5 max-w-[820px]"
          >
            <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-1.5 rounded-[11px] bg-card border border-hairline-strong shadow-[0_1px_2px_rgba(24,23,21,0.04),0_6px_18px_-10px_rgba(24,23,21,0.12)]">
              <input
                type="text"
                value={boardName}
                onChange={(e) => {
                  setBoardName(e.target.value);
                  if (createError) setCreateError(null);
                }}
                placeholder={t.landing.boardNamePlaceholder}
                maxLength={80}
                aria-label={t.landing.boardNamePlaceholder}
                className="flex-[1.35] min-w-0 px-3 py-2 text-[14px] bg-transparent text-ink placeholder:text-ink-muted focus:outline-none"
              />
              <div className="hidden sm:block w-px h-5 bg-hairline shrink-0" />
              <input
                type="text"
                value={creatorName}
                onChange={(e) => setCreatorName(e.target.value)}
                placeholder={t.landing.yourNamePlaceholder}
                maxLength={60}
                aria-label={t.landing.yourNamePlaceholder}
                className="flex-[0.8] min-w-0 px-3 py-2 text-[14px] bg-transparent text-ink placeholder:text-ink-muted border-t sm:border-t-0 border-hairline focus:outline-none"
              />
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[8px] bg-ink text-paper text-[13.5px] font-medium hover:bg-[#2C2A27] disabled:opacity-60 transition-colors shrink-0"
              >
                <span>{creating ? t.landing.creatingCta : t.landing.createCta}</span>
              </button>
            </div>

            <Link
              href="/demo"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-[10px] bg-card border border-hairline-strong text-[13.5px] font-medium text-ink hover:bg-paper-hover transition-colors shrink-0"
            >
              <span>{t.landing.openDemoCta}</span>
              <ArrowRight className="w-3.5 h-3.5 text-ink-muted" />
            </Link>
          </form>

          {createError && (
            <p
              role="alert"
              className="mt-2.5 text-[13px] text-killed-ink bg-killed-tint border border-killed-border rounded-[8px] px-3 py-1.5 inline-block"
            >
              {createError}
            </p>
          )}
        </section>

        {/* LIVE Interactive Board <-> DECISIONS.md Split Sandbox */}
        <section
          aria-label={t.landing.sandboxBoardTitle}
          className="max-w-[1120px] mx-auto px-4 sm:px-6 pb-10"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Left Pane: Interactive Mini Board */}
            <div className="lg:col-span-7 flex flex-col rounded-[12px] bg-card border border-hairline shadow-[0_1px_2px_rgba(24,23,21,0.04),0_12px_28px_-16px_rgba(24,23,21,0.12)] overflow-hidden">
              <div className="px-4 py-3 border-b border-hairline bg-paper/70 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-ink">
                      <Sparkles className="w-3.5 h-3.5 text-open-ink" />
                      {t.landing.sandboxBoardTitle}
                    </span>
                    <span className="hidden sm:inline text-[12px] text-ink-muted">
                      · {t.landing.sandboxBoardHint}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSandboxReset}
                  disabled={sandbox.revision === 0}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] text-[12px] font-medium text-ink-secondary hover:text-ink hover:bg-paper-subtle disabled:opacity-40 transition-colors shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  {t.landing.sandboxReset}
                </button>
              </div>

              {/* Inline 1-line Quick Add inside Homepage Sandbox */}
              <form
                onSubmit={handleSandboxAdd}
                className="px-4 py-2.5 border-b border-hairline bg-card flex items-center gap-2"
              >
                <Plus className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                <input
                  type="text"
                  value={sandboxDraft}
                  onChange={(e) => setSandboxDraft(e.target.value)}
                  maxLength={140}
                  placeholder={
                    lang === "zh"
                      ? "试试在这里写一条新决策，按回车看右侧 DECISIONS.md 实时更新…"
                      : "Type a 1-line decision here & press Enter to watch DECISIONS.md update…"
                  }
                  className="flex-1 min-w-0 text-[13px] bg-transparent text-ink placeholder:text-ink-muted focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!sandboxDraft.trim()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-open-tint border border-open-border text-open-ink text-[12px] font-medium hover:bg-[#FCEFD3] disabled:opacity-40 transition-colors shrink-0"
                >
                  <CornerDownLeft className="w-3 h-3" />
                  {t.board.addButton}
                </button>
              </form>

              {/* 3 Semantic Zones */}
              <div className="p-4 space-y-4 flex-1">
                {/* 01 · DECIDING */}
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="w-2 h-2 rounded-full bg-open-ink" />
                    <span className="text-[11px] font-mono font-semibold uppercase tracking-[0.06em] text-open-ink">
                      01 · {t.status.open}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-open-tint text-open-ink border border-open-border">
                      {sandboxOpen.length}
                    </span>
                  </div>

                  {sandboxOpen.length === 0 ? (
                    <div className="px-3 py-2 rounded-[8px] border border-dashed border-hairline text-[12.5px] text-ink-muted">
                      {t.board.emptyOpen}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {sandboxOpen.map((d) => {
                        const youAgreed = d.votes.some((v) => v.user_id === SANDBOX_USER_ID);
                        const agreeCount = d.votes.filter((v) => v.stance === "agree").length;
                        return (
                          <div
                            key={d.id}
                            className="rounded-[9px] border border-open-border bg-open-tint/45 border-l-[3px] border-l-open-ink px-3 py-2.5"
                          >
                            <div className="flex items-start gap-2">
                              <span className="font-mono text-[11.5px] font-semibold text-open-ink tabular-nums pt-[2px]">
                                {formatDecisionCode(d.seq)}
                              </span>
                              <p className="text-[13.5px] font-medium text-ink leading-snug">
                                {d.title}
                              </p>
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-6">
                              <button
                                type="button"
                                onClick={() => handleSandboxVote(d.id)}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-[6px] text-[12px] font-medium border transition-colors ${
                                  youAgreed
                                    ? "bg-decided-ink text-white border-decided-ink"
                                    : "bg-card text-ink border-hairline-strong hover:border-decided-ink hover:text-decided-ink"
                                }`}
                              >
                                <Check className="w-3 h-3" />
                                {t.board.agree}
                                <span className="font-mono tabular-nums opacity-85">
                                  {agreeCount}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSandboxMove(d.id, "decided")}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] text-[12px] font-medium bg-decided-tint text-decided-ink border border-decided-border hover:bg-[#E4F4EA] transition-colors"
                              >
                                → {t.board.lockDecided}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSandboxMove(d.id, "killed")}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] text-[12px] font-medium bg-killed-tint text-killed-ink border border-killed-border hover:bg-[#FDE6E2] transition-colors"
                              >
                                <X className="w-3 h-3" />
                                {t.board.markNotDoing}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 02 · DECIDED */}
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="w-2 h-2 rounded-full bg-decided-ink" />
                    <span className="text-[11px] font-mono font-semibold uppercase tracking-[0.06em] text-decided-ink">
                      02 · {t.status.decided}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-decided-tint text-decided-ink border border-decided-border">
                      {sandboxDecided.length}
                    </span>
                  </div>

                  {sandboxDecided.length === 0 ? (
                    <div className="px-3 py-2 rounded-[8px] border border-dashed border-hairline text-[12.5px] text-ink-muted">
                      {t.board.emptyDecided}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {sandboxDecided.map((d) => {
                        const youAgreed = d.votes.some((v) => v.user_id === SANDBOX_USER_ID);
                        const agreeCount = d.votes.filter((v) => v.stance === "agree").length;
                        return (
                          <div
                            key={d.id}
                            className="rounded-[9px] border border-hairline bg-card border-l-[3px] border-l-decided-ink px-3 py-2 flex items-center justify-between gap-2.5"
                          >
                            <div className="min-w-0 flex items-baseline gap-2">
                              <span className="font-mono text-[11.5px] font-semibold text-decided-ink tabular-nums shrink-0">
                                {formatDecisionCode(d.seq)}
                              </span>
                              <span className="text-[13.5px] font-medium text-ink truncate">
                                {d.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleSandboxVote(d.id)}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-mono tabular-nums border transition-colors ${
                                  youAgreed
                                    ? "bg-decided-ink text-white border-decided-ink"
                                    : "bg-decided-tint text-decided-ink border-decided-border hover:bg-[#E1F3E8]"
                                }`}
                              >
                                ✓ {agreeCount}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSandboxMove(d.id, "open")}
                                title={t.board.reopen}
                                className="px-1.5 py-0.5 rounded text-[11px] text-ink-muted hover:text-ink hover:bg-paper-subtle transition-colors"
                              >
                                ↺
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 03 · NOT DOING */}
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="w-2 h-2 rounded-full bg-killed-ink" />
                    <span className="text-[11px] font-mono font-semibold uppercase tracking-[0.06em] text-killed-ink">
                      03 · {t.status.killed}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-killed-tint text-killed-ink border border-killed-border">
                      {sandboxKilled.length}
                    </span>
                  </div>

                  {sandboxKilled.length === 0 ? (
                    <div className="px-3 py-2 rounded-[8px] border border-dashed border-hairline text-[12.5px] text-ink-muted">
                      {t.board.emptyKilled}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {sandboxKilled.map((d) => (
                        <div
                          key={d.id}
                          className="rounded-[9px] border border-killed-border bg-killed-tint/55 border-l-[3px] border-l-killed-ink px-3 py-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex items-center gap-2">
                              <span className="font-mono text-[11.5px] font-semibold text-killed-ink tabular-nums shrink-0">
                                {formatDecisionCode(d.seq)}
                              </span>
                              <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono font-semibold tracking-[0.06em] bg-killed-tint text-killed-ink border border-killed-border shrink-0">
                                {t.status.ruledOutStamp}
                              </span>
                              <span className="text-[13.5px] font-medium text-ink truncate">
                                {d.title}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleSandboxMove(d.id, "open")}
                              title={t.board.reopen}
                              className="px-1.5 py-0.5 rounded text-[11px] text-ink-muted hover:text-killed-ink hover:bg-killed-tint transition-colors shrink-0"
                            >
                              ↺
                            </button>
                          </div>
                          {d.revisit_when && (
                            <p className="mt-1.5 pl-6 text-[12px] text-ink-secondary">
                              <span className="font-mono text-[11px] font-medium text-killed-ink">
                                {t.board.revisitOnlyIf}:
                              </span>{" "}
                              {d.revisit_when}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right Pane: Live DECISIONS.md Output */}
            <div className="lg:col-span-5 flex flex-col rounded-[12px] bg-code-bg border border-code-border text-code-ink shadow-[0_1px_2px_rgba(24,23,21,0.08),0_14px_30px_-14px_rgba(24,23,21,0.28)] overflow-hidden">
              <div className="px-4 py-3 border-b border-code-border bg-code-header flex items-center justify-between gap-2">
                <div className="min-w-0 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#5ED09A] shrink-0" />
                  <span className="font-mono text-[12px] font-medium text-code-ink truncate">
                    DECISIONS.md
                  </span>
                  <span className="font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded bg-white/8 text-code-muted">
                    v{sandbox.board.version}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyMarkdown}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-white/10 hover:bg-white/15 text-[11.5px] font-medium text-code-ink transition-colors shrink-0"
                >
                  {copiedMd ? (
                    <>
                      <Check className="w-3 h-3 text-[#5ED09A]" />
                      {t.nav.copied}
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      {t.landing.sandboxCopyMd}
                    </>
                  )}
                </button>
              </div>

              {copyWarning && (
                <div className="px-4 py-1.5 bg-[#3A231E] text-[#F8B4AC] text-[11.5px]">
                  {copyWarning}
                </div>
              )}

              <div className="p-4 flex-1 overflow-auto max-h-[460px] lg:max-h-none font-mono text-[12px] leading-[1.68]">
                {mdLines.map((line, idx) => {
                  const isFlashed = flashedLineIndices.has(idx);
                  return (
                    <div
                      key={`${idx}-${isFlashed ? flashEpoch : 0}`}
                      className={`px-1.5 -mx-1.5 rounded-[4px] whitespace-pre-wrap break-words ${getMarkdownLineTone(line)} ${
                        isFlashed ? "md-line-flash" : ""
                      }`}
                    >
                      {line || "\u00A0"}
                    </div>
                  );
                })}
              </div>

              <div className="px-4 py-2.5 border-t border-code-border bg-code-header/70 flex items-center justify-between text-[11.5px] text-code-muted">
                <span>{t.landing.sandboxMdTitle}</span>
                <Link
                  href="/demo"
                  className="font-medium text-[#FAF9F5] hover:underline inline-flex items-center gap-1 shrink-0"
                >
                  {t.nav.demo} →
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Compact 3-Step Strip */}
        <section className="border-t border-hairline bg-paper-subtle/50">
          <div className="max-w-[1120px] mx-auto px-4 sm:px-6 py-8">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  num: t.landing.step1Num,
                  title: t.landing.step1Title,
                  desc: t.landing.step1Desc,
                },
                {
                  num: t.landing.step2Num,
                  title: t.landing.step2Title,
                  desc: t.landing.step2Desc,
                },
                {
                  num: t.landing.step3Num,
                  title: t.landing.step3Title,
                  desc: t.landing.step3Desc,
                },
              ].map((step) => (
                <div key={step.num} className="flex items-start gap-3">
                  <span className="font-mono text-[12px] font-semibold text-ink-muted pt-0.5 tabular-nums">
                    {step.num}
                  </span>
                  <div>
                    <h2 className="text-[14.5px] font-semibold text-ink">{step.title}</h2>
                    <p className="mt-1 text-[13.5px] leading-[1.55] text-ink-secondary">
                      {step.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Single-Line Open-Source Footer */}
      <footer className="border-t border-hairline bg-paper">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-ink-muted">
          <span>{t.landing.footerLicense}</span>
          <div className="flex items-center gap-4">
            <Link href="/demo" className="hover:text-ink transition-colors">
              {t.nav.demo}
            </Link>
            <Link href="/new" className="hover:text-ink transition-colors">
              {t.nav.newBoard}
            </Link>
            <a
              href="https://github.com/VanillaCoca/deepzeno"
              target="_blank"
              rel="noreferrer"
              className="hover:text-ink transition-colors"
            >
              {t.nav.github}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
