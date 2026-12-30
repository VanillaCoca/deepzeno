"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Cpu, FileText, Terminal, X } from "lucide-react";
import { getCopy, type Lang } from "@/lib/i18n";
import { compileDecisionsMarkdown } from "@/lib/markdown";
import type { BoardData } from "@/lib/types";
import { copyToClipboard } from "./client-utils";

type SyncTab = "markdown" | "rules" | "mcp";

export function SyncAiModal({
  open,
  data,
  isDemo,
  lang,
  onClose,
  onErrorToast,
}: {
  open: boolean;
  data: BoardData;
  isDemo: boolean;
  lang: Lang;
  onClose: () => void;
  onErrorToast: (msg: string) => void;
}) {
  const t = getCopy(lang);
  const [tab, setTab] = useState<SyncTab>("markdown");
  const [origin, setOrigin] = useState("https://app.deepzeno.ai");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.origin) {
      setOrigin(window.location.origin);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const markdown = useMemo(
    () => compileDecisionsMarkdown(data.board, data.decisions),
    [data.board, data.decisions],
  );

  const tokenQuery = isDemo
    ? ""
    : `?token=${encodeURIComponent(data.board.sync_token)}`;
  const mdUrl = `${origin}/api/boards/${encodeURIComponent(data.board.slug)}/decisions.md${tokenQuery}`;
  const mcpUrl = `${origin}/api/mcp/${encodeURIComponent(data.board.slug)}${tokenQuery}`;

  const curlCommand = `mkdir -p .zeno && curl -fsSL "${mdUrl}" -o .zeno/DECISIONS.md`;

  const claudeSnippet = `## Team Decisions (Live from Zeno — ${data.board.name})
Before proposing architecture changes, new features, or dependencies, sync and read the team's live decision board:

\`\`\`bash
${curlCommand}
\`\`\`

Always follow every rule in \`## Decided\` and never build or re-propose anything listed under \`## Not Doing (Ruled Out)\` unless its \`Revisit only if\` trigger has been met.`;

  const cursorSnippet = `---
description: Sync and obey live team decisions from Zeno (${data.board.name})
alwaysApply: true
---

Before implementing non-trivial changes, refresh \`.zeno/DECISIONS.md\`:
\`${curlCommand}\`

Rules:
1. Treat \`## Decided\` as locked source of truth.
2. Never build anything listed under \`## Not Doing (Ruled Out)\`.
3. If a decision is still under \`## Deciding (Open)\`, ask the user before committing to one side.`;

  const mcpJson = JSON.stringify(
    {
      mcpServers: {
        [`zeno-${data.board.slug}`]: {
          type: "http",
          url: mcpUrl,
        },
      },
    },
    null,
    2,
  );

  const handleCopy = async (key: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } else {
      onErrorToast(t.errors.copyFailed);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-ai-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#181715]/35 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[680px] max-h-[88vh] flex flex-col rounded-[14px] bg-card border border-hairline shadow-[0_24px_64px_-16px_rgba(24,23,21,0.34)] overflow-hidden animate-toast-in">
        {/* Header */}
        <div className="px-5 py-4 border-b border-hairline bg-paper/75 flex items-start justify-between gap-3">
          <div>
            <h2
              id="sync-ai-modal-title"
              className="font-serif text-[1.4rem] leading-tight text-ink"
            >
              {t.syncModal.title}
            </h2>
            <p className="mt-1 text-[13px] text-ink-secondary">
              {t.syncModal.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.inspector.close}
            className="p-1.5 rounded-[7px] text-ink-muted hover:text-ink hover:bg-paper-subtle transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 border-b border-hairline bg-card flex items-center gap-1 overflow-x-auto">
          {(
            [
              {
                id: "markdown" as const,
                label: t.syncModal.tabMarkdown,
                icon: FileText,
              },
              {
                id: "rules" as const,
                label: lang === "zh" ? "Claude Code & Cursor" : "Claude Code & Cursor",
                icon: Terminal,
              },
              {
                id: "mcp" as const,
                label: lang === "zh" ? "远程 MCP" : "Remote MCP",
                icon: Cpu,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border-b-2 -mb-px whitespace-nowrap transition-colors ${
                  active
                    ? "border-ink text-ink"
                    : "border-transparent text-ink-muted hover:text-ink"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Tab Panels */}
        <div className="p-5 overflow-y-auto space-y-4">
          {tab === "markdown" && (
            <>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[12.5px] font-medium text-ink">
                    {lang === "zh" ? "一键拉取最新 DECISIONS.md（支持 ETag 304）" : "Live pull command (supports ETag 304)"}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy("curl", curlCommand)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-paper-subtle border border-hairline text-[12px] font-medium text-ink hover:bg-paper-hover transition-colors"
                  >
                    {copiedKey === "curl" ? (
                      <>
                        <Check className="w-3 h-3 text-decided-ink" />
                        {t.nav.copied}
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        {t.syncModal.copyCommand}
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3 rounded-[9px] bg-code-bg border border-code-border text-code-ink font-mono text-[12px] overflow-x-auto leading-relaxed">
                  {curlCommand}
                </pre>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[12.5px] font-medium text-ink">
                    {t.syncModal.markdownHint}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy("md", markdown)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[6px] bg-ink text-paper text-[12px] font-medium hover:bg-[#2C2A27] transition-colors"
                  >
                    {copiedKey === "md" ? (
                      <>
                        <Check className="w-3 h-3 text-[#5ED09A]" />
                        {t.nav.copied}
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        {t.syncModal.copyMarkdown}
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3.5 rounded-[9px] bg-code-bg border border-code-border text-code-ink font-mono text-[12px] overflow-auto max-h-[280px] leading-relaxed whitespace-pre-wrap break-words">
                  {markdown}
                </pre>
              </div>
            </>
          )}

          {tab === "rules" && (
            <>
              <p className="text-[13px] text-ink-secondary">{t.syncModal.curlHint}</p>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-mono text-[12px] font-semibold text-ink">
                    CLAUDE.md
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy("claude", claudeSnippet)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-paper-subtle border border-hairline text-[12px] font-medium text-ink hover:bg-paper-hover transition-colors"
                  >
                    {copiedKey === "claude" ? (
                      <>
                        <Check className="w-3 h-3 text-decided-ink" />
                        {t.nav.copied}
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        {t.syncModal.copyCommand}
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3.5 rounded-[9px] bg-code-bg border border-code-border text-code-ink font-mono text-[11.5px] overflow-x-auto leading-relaxed whitespace-pre-wrap break-words">
                  {claudeSnippet}
                </pre>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-mono text-[12px] font-semibold text-ink">
                    .cursor/rules/zeno.mdc
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy("cursor", cursorSnippet)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-paper-subtle border border-hairline text-[12px] font-medium text-ink hover:bg-paper-hover transition-colors"
                  >
                    {copiedKey === "cursor" ? (
                      <>
                        <Check className="w-3 h-3 text-decided-ink" />
                        {t.nav.copied}
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        {t.syncModal.copyCommand}
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3.5 rounded-[9px] bg-code-bg border border-code-border text-code-ink font-mono text-[11.5px] overflow-x-auto leading-relaxed whitespace-pre-wrap break-words">
                  {cursorSnippet}
                </pre>
              </div>
            </>
          )}

          {tab === "mcp" && (
            <>
              <p className="text-[13px] text-ink-secondary">{t.syncModal.mcpHint}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-[9px] bg-paper border border-hairline">
                  <p className="font-mono text-[12px] font-semibold text-decided-ink">
                    get_decisions
                  </p>
                  <p className="mt-1 text-[12.5px] text-ink-secondary leading-snug">
                    {lang === "zh"
                      ? "读取最新 DECISIONS.md 或按关键词 / 状态实时检索团队规则。"
                      : "Reads live DECISIONS.md or filters rules by keyword and status."}
                  </p>
                </div>
                <div className="p-3 rounded-[9px] bg-paper border border-hairline">
                  <p className="font-mono text-[12px] font-semibold text-open-ink">
                    propose_decision
                  </p>
                  <p className="mt-1 text-[12.5px] text-ink-secondary leading-snug">
                    {lang === "zh"
                      ? "AI 提议默认安全落入「讨论中」并标记 via AI，由人类 1 键锁定或否决。"
                      : "Safely submits AI proposals into Deciding tagged via AI for 1-click human lock or rule-out."}
                  </p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-mono text-[12px] font-semibold text-ink">
                    mcp.json
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy("mcp", mcpJson)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[6px] bg-ink text-paper text-[12px] font-medium hover:bg-[#2C2A27] transition-colors"
                  >
                    {copiedKey === "mcp" ? (
                      <>
                        <Check className="w-3 h-3 text-[#5ED09A]" />
                        {t.nav.copied}
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        {t.syncModal.copyConfig}
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3.5 rounded-[9px] bg-code-bg border border-code-border text-code-ink font-mono text-[12px] overflow-x-auto leading-relaxed">
                  {mcpJson}
                </pre>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
