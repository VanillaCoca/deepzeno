"use client";

import type {
  DecisionEvent,
  DecisionNode,
  DecisionProposal,
  NodeDomain,
  NodeStatus,
  ProjectMember,
} from "@zeno/core/browser";
import {
  AlertTriangle,
  Archive,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  History,
  MessageSquare,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ClientActor } from "@/lib/client-types";
import { COPY, type Lang } from "@/lib/i18n";
import { RedlineDiff } from "./RedlineDiff";

export type Bucket = "open" | "decided" | "not_doing";

export function nodeStatusToBucket(status: NodeStatus): Bucket {
  if (status === "validating") return "open";
  if (status === "rejected" || status === "deferred") return "not_doing";
  return "decided";
}

function bucketToNodeStatus(bucket: Bucket, revisitTrigger: string): NodeStatus {
  if (bucket === "open") return "validating";
  if (bucket === "not_doing") {
    return revisitTrigger.trim() ? "deferred" : "rejected";
  }
  return "confirmed";
}

function initials(name: string): string {
  const clean = name.trim();
  if (!clean) return "?";
  const parts = clean.split(/[\s(（]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function shortTime(iso: string, lang: Lang): string {
  const diffMin = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (diffMin < 1) return lang === "zh" ? "刚刚" : "just now";
  if (diffMin < 60) return lang === "zh" ? `${diffMin}分钟前` : `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return lang === "zh" ? `${diffHr}小时前` : `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  return lang === "zh" ? `${diffDay}天前` : `${diffDay}d ago`;
}

interface DecisionDrawerProps {
  lang: Lang;
  slug: string;
  trunkVersion: number;
  actor: ClientActor;
  members: ProjectMember[];
  nodes: DecisionNode[];
  selectedNode: DecisionNode | null;
  selectedProposal: DecisionProposal | null;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function DecisionDrawer({
  lang,
  slug,
  trunkVersion,
  actor,
  members,
  nodes,
  selectedNode,
  selectedProposal,
  onClose,
  onRefresh,
  onToast,
}: DecisionDrawerProps) {
  const t = COPY[lang];

  // Editable node form state
  const [title, setTitle] = useState("");
  const [rationale, setRationale] = useState("");
  const [revisit, setRevisit] = useState("");
  const [bucket, setBucket] = useState<Bucket>("decided");
  const [domain, setDomain] = useState<NodeDomain>("product");
  const [saving, setSaving] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [voting, setVoting] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [events, setEvents] = useState<DecisionEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  useEffect(() => {
    if (selectedNode) {
      setTitle(selectedNode.title);
      setRationale(selectedNode.rationale ?? "");
      setRevisit(selectedNode.revisit_trigger ?? "");
      setBucket(nodeStatusToBucket(selectedNode.status));
      setDomain(selectedNode.domain);
      setShowHistory(false);
      setEvents([]);
      setCommentText("");
    }
  }, [selectedNode?.id, selectedNode?.updated_at]);

  useEffect(() => {
    if (selectedProposal) {
      setCommentText("");
      setCopiedBrief(false);
    }
  }, [selectedProposal?.id]);

  useEffect(() => {
    if (!showHistory || !selectedNode) return;
    let cancelled = false;
    setLoadingEvents(true);
    fetch(`/api/nodes/${encodeURIComponent(selectedNode.id)}/events`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setEvents(Array.isArray(data.events) ? data.events : []);
      })
      .catch(() => {
        if (!cancelled) setEvents([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingEvents(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showHistory, selectedNode?.id, selectedNode?.updated_at]);

  if (!selectedNode && !selectedProposal) return null;

  const memberById = new Map(members.map((m) => [m.user_id, m]));

  // ---------------- NODE INSPECTOR ----------------
  if (selectedNode) {
    const originalBucket = nodeStatusToBucket(selectedNode.status);
    const isDirty =
      title.trim() !== selectedNode.title ||
      rationale.trim() !== (selectedNode.rationale ?? "").trim() ||
      revisit.trim() !== (selectedNode.revisit_trigger ?? "").trim() ||
      bucket !== originalBucket ||
      domain !== selectedNode.domain;

    const approvals = selectedNode.approvals ?? [];
    const myApproval = approvals.find((a) => a.user_id === actor.userId);
    const nodeComments = selectedNode.comments ?? [];

    async function handleSaveNode() {
      if (!selectedNode || !title.trim()) return;
      setSaving(true);
      try {
        const nextStatus = bucketToNodeStatus(bucket, revisit);
        const res = await fetch(`/api/nodes/${encodeURIComponent(selectedNode.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            slug,
            expectedTrunkVersion: trunkVersion,
            title: title.trim(),
            rationale: rationale.trim(),
            revisit_trigger: revisit.trim() || null,
            status: nextStatus,
            domain,
          }),
        });
        if (res.status === 409) {
          onToast(
            lang === "zh"
              ? "队友刚刚更新了账本，正在同步最新状态…"
              : "A teammate just updated the ledger. Reloading…"
          );
          await onRefresh();
          return;
        }
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          onToast(j.message || "Could not save changes.");
          return;
        }
        await onRefresh();
        onToast(t.actions.saved);
      } finally {
        setSaving(false);
      }
    }

    async function handleVote(stance: "agree" | "concern") {
      if (!selectedNode) return;
      setVoting(true);
      try {
        const res = await fetch(
          `/api/nodes/${encodeURIComponent(selectedNode.id)}/approve`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ slug, stance }),
          }
        );
        if (res.ok) {
          await onRefresh();
        }
      } finally {
        setVoting(false);
      }
    }

    async function handlePostNodeComment(e: React.FormEvent) {
      e.preventDefault();
      if (!selectedNode || !commentText.trim()) return;
      setPostingComment(true);
      try {
        const res = await fetch(
          `/api/nodes/${encodeURIComponent(selectedNode.id)}/comments`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ slug, text: commentText.trim() }),
          }
        );
        if (res.ok) {
          setCommentText("");
          await onRefresh();
        }
      } finally {
        setPostingComment(false);
      }
    }

    async function handleArchive() {
      if (!selectedNode) return;
      if (!window.confirm(t.drawer.archiveConfirm)) return;
      setBusyAction(true);
      try {
        const res = await fetch(`/api/nodes/${encodeURIComponent(selectedNode.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            slug,
            expectedTrunkVersion: trunkVersion,
            status: "archived",
          }),
        });
        if (res.ok) {
          onClose();
          await onRefresh();
          onToast(lang === "zh" ? "已归档" : "Archived");
        }
      } finally {
        setBusyAction(false);
      }
    }

    async function handleRollback(eventId: number) {
      setBusyAction(true);
      try {
        const res = await fetch("/api/commit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "rollback",
            slug,
            eventId,
            expectedTrunkVersion: trunkVersion,
          }),
        });
        if (res.ok) {
          await onRefresh();
          onToast(lang === "zh" ? "已回退到该版本" : "Reverted cleanly");
        }
      } finally {
        setBusyAction(false);
      }
    }

    return (
      <aside
        aria-label="Decision inspector"
        className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[460px] flex-col border-l border-[#EAEAE5] bg-[#FFFFFF] shadow-[-12px_0_32px_rgba(18,18,16,0.06)]"
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between border-b border-[#EAEAE5] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[12px] font-medium text-[#121210]">
              {selectedNode.short_id}
            </span>
            <span className="text-[#D8D7D0]">·</span>
            <span className="font-mono text-[11px] text-[#7A7872]">
              v{selectedNode.committed_at_version}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleArchive}
              disabled={busyAction}
              title={t.actions.archive}
              className="inline-flex h-8 w-8 items-center justify-center text-[#7A7872] transition-colors hover:bg-[#F7F7F4] hover:text-[#B42318]"
            >
              <Archive className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-8 w-8 items-center justify-center text-[#7A7872] transition-colors hover:bg-[#F7F7F4] hover:text-[#121210]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Status segmented control */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex border border-[#EAEAE5] bg-[#F7F7F4] p-0.5">
              {(
                [
                  ["open", t.drawer.statusOpen],
                  ["decided", t.drawer.statusDecided],
                  ["not_doing", t.drawer.statusNotDoing],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setBucket(key)}
                  className={`px-3 py-1 text-[12px] font-medium transition-colors ${
                    bucket === key
                      ? "bg-[#121210] text-[#FFFFFF]"
                      : "text-[#5C5B57] hover:text-[#121210]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Area selector */}
            <div className="inline-flex border border-[#EAEAE5]">
              {(
                [
                  ["product", t.drawer.catProduct],
                  ["tech", t.drawer.catTech],
                  ["gtm", t.drawer.catGtm],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setDomain(key)}
                  className={`px-2 py-1 font-mono text-[10px] uppercase tracking-wide transition-colors ${
                    domain === key
                      ? "bg-[#F7F7F4] font-medium text-[#121210]"
                      : "text-[#7A7872] hover:text-[#121210]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Inline editable Title + Why + Revisit */}
          <div className="space-y-4">
            <textarea
              rows={2}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && isDirty) {
                  e.preventDefault();
                  void handleSaveNode();
                }
              }}
              placeholder={t.drawer.titlePlaceholder}
              className="w-full resize-none border border-transparent bg-transparent text-[18px] font-semibold leading-snug tracking-[-0.015em] text-[#121210] placeholder:text-[#9A9891] hover:border-[#EAEAE5] focus:border-[#121210] focus:bg-[#FAFAF8] focus:px-2.5 focus:py-2 focus:outline-none"
            />

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872]">
                {t.drawer.whyLabel}
              </label>
              <textarea
                rows={3}
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
                placeholder={t.drawer.whyPlaceholder}
                className="mt-1.5 w-full resize-none border border-[#EAEAE5] bg-[#FAFAF8] px-3 py-2 text-[13px] leading-relaxed text-[#121210] placeholder:text-[#9A9891] focus:border-[#121210] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>

            {bucket === "not_doing" || revisit.trim() ? (
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872]">
                  {t.drawer.revisitLabel}
                </label>
                <input
                  type="text"
                  value={revisit}
                  onChange={(e) => setRevisit(e.target.value)}
                  placeholder={t.drawer.revisitPlaceholder}
                  className="mt-1.5 w-full border border-[#EAEAE5] bg-[#FAFAF8] px-3 py-2 text-[13px] text-[#121210] placeholder:text-[#9A9891] focus:border-[#121210] focus:bg-[#FFFFFF] focus:outline-none"
                />
              </div>
            ) : null}

            {isDirty ? (
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setTitle(selectedNode.title);
                    setRationale(selectedNode.rationale ?? "");
                    setRevisit(selectedNode.revisit_trigger ?? "");
                    setBucket(originalBucket);
                    setDomain(selectedNode.domain);
                  }}
                  className="border border-[#EAEAE5] px-3 py-1.5 text-[12px] text-[#5C5B57] hover:border-[#121210] hover:text-[#121210]"
                >
                  {t.actions.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveNode()}
                  disabled={saving || !title.trim()}
                  className="bg-[#121210] px-4 py-1.5 text-[12px] font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-40"
                >
                  {saving ? t.actions.saving : t.actions.save}
                </button>
              </div>
            ) : null}
          </div>

          {/* Team Consensus Section */}
          <div className="border-t border-[#EAEAE5] pt-5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872]">
                {t.drawer.consensusLabel}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={voting}
                  onClick={() => void handleVote("agree")}
                  className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-[12px] font-medium transition-colors ${
                    myApproval?.stance === "agree"
                      ? "border-[#121210] bg-[#121210] text-[#FFFFFF]"
                      : "border-[#D8D7D0] bg-[#FFFFFF] text-[#121210] hover:border-[#121210]"
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                  {myApproval?.stance === "agree" ? t.actions.agreed : t.actions.agree}
                </button>
                <button
                  type="button"
                  disabled={voting}
                  onClick={() => void handleVote("concern")}
                  className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-[12px] font-medium transition-colors ${
                    myApproval?.stance === "concern"
                      ? "border-[#B42318] bg-[#B42318] text-[#FFFFFF]"
                      : "border-[#EAEAE5] bg-[#FFFFFF] text-[#5C5B57] hover:border-[#B42318] hover:text-[#B42318]"
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {t.actions.concern}
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {members.map((m) => {
                const vote = approvals.find((a) => a.user_id === m.user_id);
                return (
                  <div
                    key={m.user_id}
                    className={`inline-flex items-center gap-2 border px-2.5 py-1 text-[12px] ${
                      vote?.stance === "concern"
                        ? "border-[#B42318]/40 bg-[#FEF3F2] text-[#B42318]"
                        : vote?.stance === "agree"
                          ? "border-[#121210]/20 bg-[#F7F7F4] text-[#121210]"
                          : "border-[#EAEAE5] bg-[#FFFFFF] text-[#7A7872]"
                    }`}
                  >
                    <span className="inline-flex h-4 w-4 items-center justify-center bg-[#121210] font-mono text-[9px] text-[#FFFFFF]">
                      {initials(m.display_name)}
                    </span>
                    <span>{m.display_name}</span>
                    {vote?.stance === "agree" ? (
                      <Check className="h-3 w-3 text-[#121210]" />
                    ) : vote?.stance === "concern" ? (
                      <AlertTriangle className="h-3 w-3 text-[#B42318]" />
                    ) : (
                      <span className="font-mono text-[10px] text-[#9A9891]">—</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Discussion Thread */}
          <div className="border-t border-[#EAEAE5] pt-5">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872]">
              <MessageSquare className="h-3 w-3" />
              {t.drawer.discussionLabel} ({nodeComments.length})
            </div>

            {nodeComments.length > 0 ? (
              <div className="mt-3 space-y-2.5">
                {nodeComments.map((c) => (
                  <div
                    key={c.id}
                    className="border border-[#EAEAE5] bg-[#FAFAF8] px-3 py-2.5"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-[#121210]">{c.name}</span>
                      <span className="font-mono text-[10px] text-[#9A9891]">
                        {shortTime(c.at, lang)}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] leading-relaxed text-[#3F3E3B]">
                      {c.text}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}

            <form onSubmit={handlePostNodeComment} className="mt-3 flex gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={t.drawer.commentPlaceholder}
                className="flex-1 border border-[#D8D7D0] bg-[#FFFFFF] px-3 py-2 text-[13px] text-[#121210] placeholder:text-[#9A9891] focus:border-[#121210] focus:outline-none"
              />
              <button
                type="submit"
                disabled={postingComment || !commentText.trim()}
                className="inline-flex items-center gap-1.5 bg-[#121210] px-3.5 py-2 text-[12px] font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                {t.drawer.postComment}
              </button>
            </form>
          </div>

          {/* Collapsible History */}
          <div className="border-t border-[#EAEAE5] pt-4">
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="flex w-full items-center justify-between text-left font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872] hover:text-[#121210]"
            >
              <span className="inline-flex items-center gap-1.5">
                <History className="h-3 w-3" />
                {t.drawer.historyLabel}
              </span>
              {showHistory ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>

            {showHistory ? (
              <div className="mt-3 space-y-2">
                {loadingEvents ? (
                  <p className="text-[12px] text-[#7A7872]">Loading…</p>
                ) : events.length === 0 ? (
                  <p className="text-[12px] text-[#7A7872]">{t.drawer.noHistory}</p>
                ) : (
                  events.map((ev) => {
                    const who =
                      (ev.actor_user_id &&
                        memberById.get(ev.actor_user_id)?.display_name) ||
                      "Teammate";
                    return (
                      <div
                        key={ev.id}
                        className="flex items-start justify-between gap-3 border border-[#EAEAE5] bg-[#FAFAF8] px-3 py-2 text-[12px]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 font-mono text-[10px] text-[#7A7872]">
                            <span>v{ev.trunk_version}</span>
                            <span>·</span>
                            <span>{who}</span>
                            <span>·</span>
                            <span>{shortTime(ev.created_at, lang)}</span>
                          </div>
                          <p className="mt-0.5 text-[#3F3E3B]">{ev.change_summary}</p>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleRollback(ev.id)}
                          className="inline-flex shrink-0 items-center gap-1 border border-[#D8D7D0] bg-[#FFFFFF] px-2 py-1 font-mono text-[10px] text-[#121210] hover:border-[#121210]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {t.actions.revert}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            ) : null}
          </div>
        </div>
      </aside>
    );
  }

  // ---------------- PROPOSAL REVIEW INSPECTOR ----------------
  const prop = selectedProposal!;
  const targetNode = prop.target_node_id
    ? nodes.find((n) => n.id === prop.target_node_id) ?? null
    : null;
  const proposerName =
    (prop.proposed_by_user_id &&
      memberById.get(prop.proposed_by_user_id)?.display_name) ||
    "AI Agent";
  const nextTitle =
    prop.proposed_patch.title ?? targetNode?.title ?? "Proposed update";
  const nextRationale =
    prop.proposed_patch.rationale ?? targetNode?.rationale ?? "";

  async function handleAcceptProposal() {
    setBusyAction(true);
    try {
      const res = await fetch("/api/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "proposal",
          slug,
          proposalId: prop.id,
          expectedTrunkVersion: trunkVersion,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        onToast(j.message || "Could not accept proposal.");
        return;
      }
      onClose();
      await onRefresh();
      onToast(lang === "zh" ? "已采纳并写入账本" : "Accepted into ledger");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDismissProposal() {
    setBusyAction(true);
    try {
      const res = await fetch(`/api/proposals/${encodeURIComponent(prop.id)}/dismiss`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      if (res.ok) {
        onClose();
        await onRefresh();
        onToast(lang === "zh" ? "已忽略该提案" : "Dismissed");
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function handleProposalComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim()) return;
    setPostingComment(true);
    try {
      const res = await fetch(
        `/api/proposals/${encodeURIComponent(prop.id)}/comments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug, text: commentText.trim() }),
        }
      );
      if (res.ok) {
        setCommentText("");
        await onRefresh();
      }
    } finally {
      setPostingComment(false);
    }
  }

  function copyConflictBrief() {
    const lines = [
      targetNode
        ? `[Zeno] Proposed change to ${targetNode.short_id}: ${targetNode.title}`
        : `[Zeno] New proposal: ${nextTitle}`,
      `New wording: ${nextTitle}`,
      nextRationale ? `Why: ${nextRationale}` : "",
      prop.source_quote ? `Quote: "${prop.source_quote}"` : "",
      `Review: ${window.location.href}`,
    ]
      .filter(Boolean)
      .join("\n");
    void navigator.clipboard.writeText(lines);
    setCopiedBrief(true);
    setTimeout(() => setCopiedBrief(false), 2000);
  }

  return (
    <aside
      aria-label="Proposal review"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[460px] flex-col border-l border-[#EAEAE5] bg-[#FFFFFF] shadow-[-12px_0_32px_rgba(18,18,16,0.06)]"
    >
      <div className="flex items-center justify-between border-b border-[#EAEAE5] px-5 py-3.5">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 bg-[#B42318]" />
          <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#121210]">
            {t.drawer.proposalTitle}
          </span>
          {targetNode ? (
            <span className="font-mono text-[11px] text-[#7A7872]">
              · {targetNode.short_id}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="inline-flex h-8 w-8 items-center justify-center text-[#7A7872] hover:bg-[#F7F7F4] hover:text-[#121210]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
        <div className="font-mono text-[11px] text-[#7A7872]">
          {proposerName} · {shortTime(prop.created_at, lang)}
        </div>

        {targetNode ? (
          <div className="space-y-3">
            <RedlineDiff
              label={lang === "zh" ? "标题变更" : "Title change"}
              original={targetNode.title}
              proposed={nextTitle}
            />
            {nextRationale !== targetNode.rationale ? (
              <RedlineDiff
                label={lang === "zh" ? "原因变更" : "Context change"}
                original={targetNode.rationale}
                proposed={nextRationale}
              />
            ) : null}
          </div>
        ) : (
          <div className="space-y-2 border border-[#EAEAE5] bg-[#FAFAF8] p-3.5">
            <div className="text-[16px] font-semibold leading-snug text-[#121210]">
              {nextTitle}
            </div>
            {nextRationale ? (
              <p className="text-[13px] leading-relaxed text-[#5C5B57]">
                {nextRationale}
              </p>
            ) : null}
          </div>
        )}

        {prop.source_quote ? (
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872]">
              {t.drawer.proposalSource}
            </div>
            <blockquote className="mt-1.5 border-l-2 border-[#121210] pl-3 text-[13px] italic leading-relaxed text-[#5C5B57]">
              “{prop.source_quote}”
            </blockquote>
          </div>
        ) : null}

        {prop.impacted_nodes.length > 0 ? (
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#B42318]">
              {t.drawer.impactedLabel}
            </div>
            <div className="mt-2 space-y-2">
              {prop.impacted_nodes.map((imp) => (
                <div
                  key={imp.node_id}
                  className="border border-[#EAEAE5] bg-[#FAFAF8] px-3 py-2 text-[12px]"
                >
                  <div className="font-medium text-[#121210]">
                    <span className="mr-2 font-mono text-[11px] text-[#7A7872]">
                      {imp.short_id}
                    </span>
                    {imp.title}
                  </div>
                  <p className="mt-0.5 text-[#5C5B57]">{imp.reason}</p>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Proposal Comments */}
        <div className="border-t border-[#EAEAE5] pt-4">
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872]">
            <MessageSquare className="h-3 w-3" />
            {t.drawer.discussionLabel} ({prop.comments.length})
          </div>
          {prop.comments.length > 0 ? (
            <div className="mt-2.5 space-y-2">
              {prop.comments.map((c) => (
                <div
                  key={c.id}
                  className="border border-[#EAEAE5] bg-[#FAFAF8] px-3 py-2"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#121210]">{c.name}</span>
                    <span className="font-mono text-[10px] text-[#9A9891]">
                      {shortTime(c.at, lang)}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] text-[#3F3E3B]">{c.text}</p>
                </div>
              ))}
            </div>
          ) : null}
          <form onSubmit={handleProposalComment} className="mt-3 flex gap-2">
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder={t.drawer.commentPlaceholder}
              className="flex-1 border border-[#D8D7D0] bg-[#FFFFFF] px-3 py-2 text-[13px] text-[#121210] placeholder:text-[#9A9891] focus:border-[#121210] focus:outline-none"
            />
            <button
              type="submit"
              disabled={postingComment || !commentText.trim()}
              className="bg-[#121210] px-3.5 py-2 text-[12px] font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-40"
            >
              {t.drawer.postComment}
            </button>
          </form>
        </div>
      </div>

      {/* Bottom Action Footer */}
      <div className="border-t border-[#EAEAE5] bg-[#FAFAF8] px-5 py-4 space-y-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void handleAcceptProposal()}
            className="flex-1 bg-[#121210] px-4 py-2.5 text-[13px] font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-40"
          >
            {t.actions.accept}
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void handleDismissProposal()}
            className="border border-[#D8D7D0] bg-[#FFFFFF] px-4 py-2.5 text-[13px] text-[#5C5B57] hover:border-[#121210] hover:text-[#121210] disabled:opacity-40"
          >
            {t.actions.dismiss}
          </button>
        </div>
        <button
          type="button"
          onClick={copyConflictBrief}
          className="inline-flex w-full items-center justify-center gap-1.5 border border-[#EAEAE5] bg-[#FFFFFF] px-3 py-2 font-mono text-[11px] text-[#5C5B57] hover:border-[#121210] hover:text-[#121210]"
        >
          {copiedBrief ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copiedBrief ? t.actions.copied : t.drawer.copyConflictBrief}
        </button>
      </div>
    </aside>
  );
}
