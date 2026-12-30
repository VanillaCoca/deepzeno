"use client";

import {
  type DecisionNode,
  type NodeStatus,
  searchTrunkBilingual,
} from "@zeno/core/browser";
import {
  AlertTriangle,
  Check,
  Copy,
  FileText,
  Plus,
  Search,
  Sparkles,
  Terminal,
  UserPlus,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ClientActor } from "@/lib/client-types";
import { COPY, type Lang } from "@/lib/i18n";
import { type Bucket, nodeStatusToBucket } from "./DecisionDrawer";

interface ExtractedDraft {
  id: string;
  selected: boolean;
  title: string;
  rationale: string;
  bucket: Bucket;
  domain: "product" | "tech" | "gtm";
  revisit_trigger?: string | null;
}

function draftBucketToStatus(b: Bucket, revisit?: string | null): NodeStatus {
  if (b === "open") return "validating";
  if (b === "not_doing") return revisit?.trim() ? "deferred" : "rejected";
  return "confirmed";
}

function proposedStatusToBucket(s: string | null | undefined): Bucket {
  if (s === "validating") return "open";
  if (s === "rejected" || s === "deferred") return "not_doing";
  return "decided";
}

/* ============================================================================
 * 1. PASTE NOTES MODAL (Preview-first, NEVER discards user text)
 * ========================================================================== */
export function PasteNotesModal({
  open,
  lang,
  slug,
  trunkVersion,
  onClose,
  onRefresh,
  onToast,
}: {
  open: boolean;
  lang: Lang;
  slug: string;
  trunkVersion: number;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const t = COPY[lang];
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState<ExtractedDraft[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  async function handleExtract() {
    if (!text.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/reduce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          transcript: text.trim(),
          sourceSurface: "paste",
          previewOnly: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.message || "Could not read notes.");
        return;
      }
      const candidates = Array.isArray(json.candidates) ? json.candidates : [];
      setDrafts(
        candidates.map(
          (
            c: {
              title?: string;
              rationale?: string;
              proposed_target_status?: string | null;
              domain?: "product" | "tech" | "gtm";
              revisit_trigger?: string | null;
            },
            idx: number
          ) => ({
            id: `draft-${idx}`,
            selected: true,
            title: c.title || "",
            rationale: c.rationale || "",
            bucket: proposedStatusToBucket(c.proposed_target_status),
            domain: c.domain || "product",
            revisit_trigger: c.revisit_trigger ?? null,
          })
        )
      );
    } catch {
      setError("Network error while extracting notes.");
    } finally {
      setLoading(false);
    }
  }

  async function commitDraftList(items: ExtractedDraft[]) {
    setSaving(true);
    setError(null);
    try {
      let currentVer = trunkVersion;
      let added = 0;
      for (const item of items) {
        if (!item.title.trim()) continue;
        const res = await fetch("/api/commit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "direct",
            slug,
            expectedTrunkVersion: currentVer,
            payload: {
              status: draftBucketToStatus(item.bucket, item.revisit_trigger),
              domain: item.domain,
              title: item.title.trim(),
              rationale: item.rationale.trim(),
              revisit_trigger: item.revisit_trigger ?? null,
            },
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setError(json.message || "Failed to save one of the items.");
          break;
        }
        if (typeof json.trunkVersion === "number") {
          currentVer = json.trunkVersion;
        }
        added += 1;
      }
      if (added > 0) {
        setText("");
        setDrafts(null);
        await onRefresh();
        onToast(
          lang === "zh"
            ? `已添加 ${added} 条到账本`
            : `Added ${added} item${added > 1 ? "s" : ""} to ledger`
        );
        onClose();
      }
    } finally {
      setSaving(false);
    }
  }

  async function saveRawNote(bucket: Bucket) {
    const clean = text.trim();
    if (!clean) return;
    const firstLine = clean.split(/\r?\n/)[0]!.trim().slice(0, 180);
    const rest = clean.slice(firstLine.length).trim();
    await commitDraftList([
      {
        id: "raw",
        selected: true,
        title: firstLine,
        rationale: rest,
        bucket,
        domain: "product",
      },
    ]);
  }

  const selectedCount = (drafts ?? []).filter((d) => d.selected && d.title.trim()).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#121210]/30 p-4 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-[640px] flex-col border border-[#EAEAE5] bg-[#FFFFFF] shadow-xl">
        <div className="flex items-center justify-between border-b border-[#EAEAE5] px-6 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#121210]" />
            <h2 className="text-[15px] font-semibold text-[#121210]">{t.paste.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center text-[#7A7872] hover:bg-[#F7F7F4] hover:text-[#121210]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <p className="text-[13px] leading-relaxed text-[#5C5B57]">{t.paste.subtitle}</p>

          <textarea
            rows={5}
            autoFocus
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (drafts !== null) setDrafts(null);
            }}
            placeholder={t.paste.placeholder}
            className="w-full resize-y border border-[#D8D7D0] bg-[#FAFAF8] px-3.5 py-3 text-[13px] leading-relaxed text-[#121210] placeholder:text-[#9A9891] focus:border-[#121210] focus:bg-[#FFFFFF] focus:outline-none"
          />

          {error ? (
            <div className="border border-[#B42318]/30 bg-[#FEF3F2] px-3.5 py-2.5 text-[13px] text-[#B42318]">
              {error}
            </div>
          ) : null}

          {drafts !== null && drafts.length === 0 ? (
            <div className="border border-[#EAEAE5] bg-[#FAFAF8] p-4 space-y-3">
              <div className="text-[13px] font-medium text-[#121210]">
                {t.paste.noMatchesTitle}
              </div>
              <p className="text-[12px] leading-relaxed text-[#5C5B57]">
                {t.paste.noMatchesBody}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveRawNote("open")}
                  className="border border-[#121210] bg-[#FFFFFF] px-3.5 py-2 text-[12px] font-medium text-[#121210] hover:bg-[#F7F7F4]"
                >
                  {t.paste.saveRawAsOpen}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveRawNote("decided")}
                  className="bg-[#121210] px-3.5 py-2 text-[12px] font-medium text-[#FFFFFF] hover:opacity-90"
                >
                  {t.paste.saveRawAsDecided}
                </button>
              </div>
            </div>
          ) : null}

          {drafts !== null && drafts.length > 0 ? (
            <div className="space-y-2.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872]">
                {t.paste.previewHeading}
              </div>
              {drafts.map((d) => (
                <div
                  key={d.id}
                  className={`border p-3 space-y-2 ${
                    d.selected
                      ? "border-[#121210]/30 bg-[#FFFFFF]"
                      : "border-[#EAEAE5] bg-[#FAFAF8] opacity-55"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={d.selected}
                      onChange={(e) =>
                        setDrafts((prev) =>
                          (prev ?? []).map((x) =>
                            x.id === d.id ? { ...x, selected: e.target.checked } : x
                          )
                        )
                      }
                      className="mt-1 h-4 w-4 accent-[#121210]"
                    />
                    <div className="flex-1 space-y-2">
                      <input
                        type="text"
                        value={d.title}
                        onChange={(e) =>
                          setDrafts((prev) =>
                            (prev ?? []).map((x) =>
                              x.id === d.id ? { ...x, title: e.target.value } : x
                            )
                          )
                        }
                        className="w-full border-b border-transparent bg-transparent text-[14px] font-medium text-[#121210] focus:border-[#121210] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={d.rationale}
                        onChange={(e) =>
                          setDrafts((prev) =>
                            (prev ?? []).map((x) =>
                              x.id === d.id ? { ...x, rationale: e.target.value } : x
                            )
                          )
                        }
                        placeholder={t.drawer.whyPlaceholder}
                        className="w-full bg-transparent text-[12px] text-[#5C5B57] placeholder:text-[#9A9891] focus:outline-none"
                      />
                      <div className="inline-flex border border-[#EAEAE5] bg-[#F7F7F4] p-0.5">
                        {(
                          [
                            ["open", t.drawer.statusOpen],
                            ["decided", t.drawer.statusDecided],
                            ["not_doing", t.drawer.statusNotDoing],
                          ] as const
                        ).map(([bKey, bLabel]) => (
                          <button
                            key={bKey}
                            type="button"
                            onClick={() =>
                              setDrafts((prev) =>
                                (prev ?? []).map((x) =>
                                  x.id === d.id ? { ...x, bucket: bKey } : x
                                )
                              )
                            }
                            className={`px-2 py-0.5 text-[11px] ${
                              d.bucket === bKey
                                ? "bg-[#121210] text-[#FFFFFF]"
                                : "text-[#5C5B57] hover:text-[#121210]"
                            }`}
                          >
                            {bLabel}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-[#EAEAE5] bg-[#FAFAF8] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="text-[12px] text-[#5C5B57] hover:text-[#121210]"
          >
            {t.actions.cancel}
          </button>
          <div className="flex items-center gap-2">
            {drafts && drafts.length > 0 ? (
              <button
                type="button"
                disabled={saving || selectedCount === 0}
                onClick={() =>
                  void commitDraftList(drafts.filter((d) => d.selected))
                }
                className="bg-[#121210] px-4 py-2 text-[12px] font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-40"
              >
                {saving ? t.actions.saving : t.paste.saveSelected(selectedCount)}
              </button>
            ) : (
              <button
                type="button"
                disabled={loading || !text.trim()}
                onClick={() => void handleExtract()}
                className="bg-[#121210] px-4 py-2 text-[12px] font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-40"
              >
                {loading ? t.paste.extracting : t.paste.extractBtn}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. SEARCH & CONFLICT CHECK MODAL (⌘K instant bilingual)
 * ========================================================================== */
export function SearchCheckModal({
  open,
  lang,
  nodes,
  onClose,
  onSelectNode,
  onQuickAddOpen,
}: {
  open: boolean;
  lang: Lang;
  nodes: DecisionNode[];
  onClose: () => void;
  onSelectNode: (node: DecisionNode) => void;
  onQuickAddOpen: (title: string) => Promise<void>;
}) {
  const t = COPY[lang];
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  const activeNodes = useMemo(
    () => nodes.filter((n) => n.status !== "archived"),
    [nodes]
  );

  const hits = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    return searchTrunkBilingual(activeNodes, q, { limit: 8 });
  }, [activeNodes, query]);

  if (!open) return null;

  const hasHardClash = hits.some(
    (h) =>
      h.node.status === "rejected" ||
      h.node.status === "deferred" ||
      h.node.status === "confirmed"
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#121210]/30 px-4 pt-[12vh] backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[600px] border border-[#EAEAE5] bg-[#FFFFFF] shadow-xl">
        <div className="flex items-center gap-3 border-b border-[#EAEAE5] px-5 py-3.5">
          <Search className="h-4 w-4 text-[#7A7872]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.check.placeholder}
            className="flex-1 bg-transparent text-[14px] text-[#121210] placeholder:text-[#9A9891] focus:outline-none"
          />
          <kbd className="border border-[#EAEAE5] px-1.5 py-0.5 font-mono text-[10px] text-[#7A7872]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[56vh] overflow-y-auto px-5 py-4">
          {!query.trim() ? (
            <p className="py-6 text-center text-[13px] text-[#7A7872]">
              {t.check.emptyPrompt}
            </p>
          ) : hits.length > 0 ? (
            <div className="space-y-3">
              {hasHardClash ? (
                <div className="flex items-center gap-2 border border-[#B42318]/30 bg-[#FEF3F2] px-3 py-2 text-[12px] font-medium text-[#B42318]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {t.check.conflictFound}
                </div>
              ) : null}

              <div className="divide-y divide-[#EAEAE5] border border-[#EAEAE5]">
                {hits.map(({ node }) => {
                  const b = nodeStatusToBucket(node.status);
                  const badge =
                    b === "not_doing"
                      ? t.drawer.statusNotDoing
                      : b === "open"
                        ? t.drawer.statusOpen
                        : t.drawer.statusDecided;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => {
                        onSelectNode(node);
                        onClose();
                      }}
                      className="flex w-full items-start justify-between gap-3 px-3.5 py-3 text-left transition-colors hover:bg-[#FAFAF8]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-[#7A7872]">
                            {node.short_id}
                          </span>
                          <span className="text-[13px] font-medium text-[#121210]">
                            {node.title}
                          </span>
                        </div>
                        {node.rationale ? (
                          <p className="mt-0.5 line-clamp-1 text-[12px] text-[#5C5B57]">
                            {node.rationale}
                          </p>
                        ) : null}
                      </div>
                      <span
                        className={`shrink-0 border px-2 py-0.5 font-mono text-[10px] ${
                          b === "not_doing"
                            ? "border-[#B42318]/30 bg-[#FEF3F2] text-[#B42318]"
                            : "border-[#EAEAE5] bg-[#F7F7F4] text-[#5C5B57]"
                        }`}
                      >
                        {badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center py-6 text-center">
              <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#121210]">
                <Check className="h-3.5 w-3.5" />
                {t.check.allClear}
              </div>
              <button
                type="button"
                disabled={adding}
                onClick={async () => {
                  setAdding(true);
                  await onQuickAddOpen(query.trim());
                  setAdding(false);
                  onClose();
                }}
                className="mt-4 inline-flex items-center gap-1.5 bg-[#121210] px-4 py-2 text-[12px] font-medium text-[#FFFFFF] hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.check.addAnyway}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. AGENT SYNC MODAL (100% REAL working curl / CLAUDE.md / MCP config)
 * ========================================================================== */
export function AgentSyncModal({
  open,
  lang,
  slug,
  decisionsMarkdown,
  onClose,
}: {
  open: boolean;
  lang: Lang;
  slug: string;
  decisionsMarkdown: string;
  onClose: () => void;
}) {
  const t = COPY[lang];
  const [tab, setTab] = useState<"curl" | "rules" | "mcp">("curl");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [origin, setOrigin] = useState("http://localhost:3000");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, [open]);

  if (!open) return null;

  const briefUrl = `${origin}/api/projects/${slug}/brief`;
  const mcpUrl = `${origin}/api/mcp/${slug}`;

  const curlSnippet = `mkdir -p .zeno && curl -fsSL "${briefUrl}" -o .zeno/DECISIONS.md`;

  const rulesSnippet = `# Team Decision Ledger (Zeno)
Before proposing architecture, pricing, or major dependencies:
1. Read \`.zeno/DECISIONS.md\` (refresh anytime with: \`${curlSnippet}\`).
2. Never re-suggest anything listed under "Not doing" unless its revisit condition is met.
3. Follow all items under "Decided" and flag conflicts before writing code.`;

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        zeno: {
          type: "http",
          url: mcpUrl,
        },
      },
    },
    null,
    2
  );

  function copyText(key: string, value: string) {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#121210]/30 p-4 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-[680px] flex-col border border-[#EAEAE5] bg-[#FFFFFF] shadow-xl">
        <div className="flex items-center justify-between border-b border-[#EAEAE5] px-6 py-4">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-[#121210]" />
            <h2 className="text-[15px] font-semibold text-[#121210]">{t.sync.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center text-[#7A7872] hover:bg-[#F7F7F4] hover:text-[#121210]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          <p className="text-[13px] leading-relaxed text-[#5C5B57]">{t.sync.subtitle}</p>

          <div className="flex border-b border-[#EAEAE5]">
            {(
              [
                ["curl", t.sync.tabCurl],
                ["rules", t.sync.tabRules],
                ["mcp", t.sync.tabMcp],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`-mb-px border-b-2 px-4 py-2 text-[12px] font-medium transition-colors ${
                  tab === k
                    ? "border-[#121210] text-[#121210]"
                    : "border-transparent text-[#7A7872] hover:text-[#121210]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "curl" ? (
            <div className="space-y-3">
              <p className="text-[12px] text-[#5C5B57]">{t.sync.curlDesc}</p>
              <div className="relative border border-[#EAEAE5] bg-[#121210] p-4 font-mono text-[12px] text-[#F7F7F4]">
                <pre className="overflow-x-auto pr-16 whitespace-pre-wrap break-all">
                  {curlSnippet}
                </pre>
                <button
                  type="button"
                  onClick={() => copyText("curl", curlSnippet)}
                  className="absolute right-3 top-3 inline-flex items-center gap-1 border border-[#FFFFFF]/20 bg-[#121210] px-2.5 py-1 text-[11px] text-[#FFFFFF] hover:bg-[#FFFFFF] hover:text-[#121210]"
                >
                  {copiedKey === "curl" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedKey === "curl" ? t.actions.copied : t.actions.copy}
                </button>
              </div>
            </div>
          ) : null}

          {tab === "rules" ? (
            <div className="space-y-3">
              <p className="text-[12px] text-[#5C5B57]">{t.sync.rulesDesc}</p>
              <div className="relative border border-[#EAEAE5] bg-[#FAFAF8] p-4 font-mono text-[12px] text-[#121210]">
                <pre className="overflow-x-auto pr-16 whitespace-pre-wrap">{rulesSnippet}</pre>
                <button
                  type="button"
                  onClick={() => copyText("rules", rulesSnippet)}
                  className="absolute right-3 top-3 inline-flex items-center gap-1 border border-[#D8D7D0] bg-[#FFFFFF] px-2.5 py-1 text-[11px] text-[#121210] hover:border-[#121210]"
                >
                  {copiedKey === "rules" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedKey === "rules" ? t.actions.copied : t.actions.copy}
                </button>
              </div>
            </div>
          ) : null}

          {tab === "mcp" ? (
            <div className="space-y-3">
              <p className="text-[12px] text-[#5C5B57]">{t.sync.mcpDesc}</p>
              <div className="relative border border-[#EAEAE5] bg-[#121210] p-4 font-mono text-[12px] text-[#F7F7F4]">
                <pre className="overflow-x-auto pr-16">{mcpSnippet}</pre>
                <button
                  type="button"
                  onClick={() => copyText("mcp", mcpSnippet)}
                  className="absolute right-3 top-3 inline-flex items-center gap-1 border border-[#FFFFFF]/20 bg-[#121210] px-2.5 py-1 text-[11px] text-[#FFFFFF] hover:bg-[#FFFFFF] hover:text-[#121210]"
                >
                  {copiedKey === "mcp" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedKey === "mcp" ? t.actions.copied : t.actions.copy}
                </button>
              </div>
            </div>
          ) : null}

          {/* Live DECISIONS.md preview */}
          <div className="border-t border-[#EAEAE5] pt-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872]">
                <FileText className="h-3 w-3" />
                {t.sync.previewLabel}
              </span>
              <button
                type="button"
                onClick={() => copyText("md", decisionsMarkdown)}
                className="inline-flex items-center gap-1 border border-[#EAEAE5] px-2.5 py-1 font-mono text-[10px] text-[#5C5B57] hover:border-[#121210] hover:text-[#121210]"
              >
                {copiedKey === "md" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedKey === "md" ? t.actions.copied : "DECISIONS.md"}
              </button>
            </div>
            <pre className="max-h-48 overflow-y-auto border border-[#EAEAE5] bg-[#FAFAF8] p-3.5 font-mono text-[11px] leading-relaxed text-[#3F3E3B] whitespace-pre-wrap">
              {decisionsMarkdown}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. IDENTITY & TEAM INVITE MODAL
 * ========================================================================== */
export function IdentityModal({
  open,
  lang,
  slug,
  inviteCode,
  actor,
  isDemoWorkspace,
  onClose,
  onRefresh,
  onToast,
}: {
  open: boolean;
  lang: Lang;
  slug: string;
  inviteCode: string | null;
  actor: ClientActor;
  isDemoWorkspace: boolean;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const t = COPY[lang];
  const [name, setName] = useState(actor.displayName);
  const [saving, setSaving] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setName(actor.displayName);
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, [actor.displayName, open]);

  if (!open) return null;

  const inviteUrl = inviteCode ? `${origin}/join/${inviteCode}` : "";

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: name.trim(),
          projectSlug: slug,
        }),
      });
      if (res.ok) {
        await onRefresh();
        onToast(lang === "zh" ? `已更新身份为 ${name.trim()}` : `Signed in as ${name.trim()}`);
        onClose();
      }
    } finally {
      setSaving(false);
    }
  }

  async function switchPreset(preset: "lin" | "chen" | "maya") {
    setSaving(true);
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset }),
      });
      if (res.ok) {
        await onRefresh();
        onClose();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#121210]/30 p-4 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[460px] border border-[#EAEAE5] bg-[#FFFFFF] shadow-xl">
        <div className="flex items-center justify-between border-b border-[#EAEAE5] px-6 py-4">
          <h2 className="text-[15px] font-semibold text-[#121210]">{t.identity.title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center text-[#7A7872] hover:bg-[#F7F7F4] hover:text-[#121210]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-6">
          <form onSubmit={saveName} className="space-y-3">
            <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872]">
              {t.identity.nameLabel}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.identity.namePlaceholder}
                className="flex-1 border border-[#D8D7D0] px-3 py-2 text-[13px] text-[#121210] focus:border-[#121210] focus:outline-none"
              />
              <button
                type="submit"
                disabled={saving || !name.trim()}
                className="bg-[#121210] px-4 py-2 text-[12px] font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-40"
              >
                {t.identity.saveName}
              </button>
            </div>
          </form>

          {inviteUrl ? (
            <div className="border-t border-[#EAEAE5] pt-5 space-y-2.5">
              <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872]">
                <UserPlus className="h-3 w-3" />
                {t.identity.inviteSectionLabel}
              </div>
              <p className="text-[12px] text-[#5C5B57]">{t.identity.inviteHint}</p>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={inviteUrl}
                  className="flex-1 border border-[#EAEAE5] bg-[#FAFAF8] px-3 py-2 font-mono text-[11px] text-[#5C5B57]"
                />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(inviteUrl);
                    setCopiedInvite(true);
                    setTimeout(() => setCopiedInvite(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 border border-[#121210] px-3 py-2 text-[12px] font-medium text-[#121210] hover:bg-[#121210] hover:text-[#FFFFFF]"
                >
                  {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedInvite ? t.actions.copied : t.actions.copy}
                </button>
              </div>
            </div>
          ) : null}

          {isDemoWorkspace ? (
            <div className="border-t border-[#EAEAE5] pt-5 space-y-2.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872]">
                {t.identity.demoSwitchLabel}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["lin", "Lin (Product)"],
                    ["chen", "Chen (Eng)"],
                    ["maya", "Maya (Design)"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    disabled={saving}
                    onClick={() => void switchPreset(key)}
                    className={`border px-2.5 py-2 text-[12px] transition-colors ${
                      actor.displayName === label
                        ? "border-[#121210] bg-[#121210] text-[#FFFFFF]"
                        : "border-[#EAEAE5] bg-[#FAFAF8] text-[#121210] hover:border-[#121210]"
                    }`}
                  >
                    {label.split(" ")[0]}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
