"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Archive,
  Check,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { getCopy, type Lang } from "@/lib/i18n";
import {
  formatDecisionCode,
  type Actor,
  type BoardActivity,
  type Decision,
  type DecisionCategory,
  type DecisionStatus,
  type VoteStance,
} from "@/lib/types";
import {
  formatRelativeTime,
  getAvatarTone,
  getInitials,
  getShortName,
} from "./client-utils";

export interface DecisionUpdatePayload {
  title?: string;
  status?: DecisionStatus;
  category?: DecisionCategory | null;
  rationale?: string;
  revisit_when?: string;
}

export function DecisionInspector({
  decision,
  activities,
  actor,
  lang,
  onClose,
  onSave,
  onVote,
  onComment,
  onArchive,
  onRevertActivity,
}: {
  decision: Decision | null;
  activities: BoardActivity[];
  actor: Actor;
  lang: Lang;
  onClose: () => void;
  onSave: (decisionId: string, patch: DecisionUpdatePayload) => Promise<boolean>;
  onVote: (decisionId: string, stance: VoteStance) => Promise<void>;
  onComment: (decisionId: string, text: string) => Promise<boolean>;
  onArchive: (decision: Decision) => Promise<void>;
  onRevertActivity: (activityId: string) => Promise<boolean>;
}) {
  const t = getCopy(lang);

  const [title, setTitle] = useState("");
  const [status, setStatus] = useState<DecisionStatus>("open");
  const [category, setCategory] = useState<DecisionCategory | null>(null);
  const [rationale, setRationale] = useState("");
  const [revisitWhen, setRevisitWhen] = useState("");
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const [commentText, setCommentText] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [revertingId, setRevertingId] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);

  const activeIdRef = useRef<string | null>(null);
  const syncedUpdatedAtRef = useRef<string | null>(null);

  const isDirty = useMemo(() => {
    if (!decision) return false;
    return (
      title !== decision.title ||
      status !== decision.status ||
      category !== decision.category ||
      rationale !== decision.rationale ||
      revisitWhen !== decision.revisit_when
    );
  }, [category, decision, rationale, revisitWhen, status, title]);

  // Reset form ONLY when switching to a different decision, OR when an external update arrives while clean.
  // Never wipes unsaved typing during 3-second background polls!
  useEffect(() => {
    if (!decision) {
      activeIdRef.current = null;
      syncedUpdatedAtRef.current = null;
      return;
    }

    const switchedCard = activeIdRef.current !== decision.id;
    const remoteChangedWhileClean =
      syncedUpdatedAtRef.current !== decision.updated_at && !isDirty;

    if (switchedCard || remoteChangedWhileClean) {
      activeIdRef.current = decision.id;
      syncedUpdatedAtRef.current = decision.updated_at;
      setTitle(decision.title);
      setStatus(decision.status);
      setCategory(decision.category);
      setRationale(decision.rationale);
      setRevisitWhen(decision.revisit_when);
      if (switchedCard) {
        setCommentText("");
        setJustSaved(false);
      }
    }
  }, [decision, isDirty]);

  useEffect(() => {
    if (!decision) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [decision, onClose]);

  const cardActivities = useMemo(() => {
    if (!decision) return [];
    return activities.filter((a) => a.decision_id === decision.id).slice(0, 12);
  }, [activities, decision]);

  if (!decision) return null;

  const myVote = decision.votes.find((v) => v.user_id === actor.userId)?.stance ?? null;
  const agreeCount = decision.votes.filter((v) => v.stance === "agree").length;
  const concernCount = decision.votes.filter((v) => v.stance === "concern").length;

  const handleSave = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || !isDirty || saving) return;

    const patch: DecisionUpdatePayload = {};
    if (trimmedTitle !== decision.title) patch.title = trimmedTitle;
    if (status !== decision.status) patch.status = status;
    if (category !== decision.category) patch.category = category;
    if (rationale.trim() !== decision.rationale) patch.rationale = rationale.trim();
    if (revisitWhen.trim() !== decision.revisit_when) {
      patch.revisit_when = revisitWhen.trim();
    }

    if (Object.keys(patch).length === 0) return;

    setSaving(true);
    const ok = await onSave(decision.id, patch);
    setSaving(false);
    if (ok) {
      syncedUpdatedAtRef.current = null; // allow clean sync to server response
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 1800);
    }
  };

  const handlePostComment = async (e: FormEvent) => {
    e.preventDefault();
    const text = commentText.trim();
    if (!text || postingComment) return;
    setPostingComment(true);
    setCommentText("");
    const ok = await onComment(decision.id, text);
    setPostingComment(false);
    if (!ok) {
      // Restore draft if the post failed so user never loses text
      setCommentText(text);
    }
  };

  const handleArchiveClick = async () => {
    if (archiving) return;
    setArchiving(true);
    try {
      await onArchive(decision);
    } finally {
      setArchiving(false);
    }
  };

  const handleRevertClick = async (activityId: string) => {
    setRevertingId(activityId);
    try {
      const ok = await onRevertActivity(activityId);
      if (ok) {
        // Force clean resync to reverted fields
        activeIdRef.current = null;
      }
    } finally {
      setRevertingId(null);
    }
  };

  const statusOptions: Array<{
    value: DecisionStatus;
    label: string;
    activeClass: string;
  }> = [
    {
      value: "open",
      label: t.status.open,
      activeClass: "bg-open-tint text-open-ink border-open-border shadow-xs",
    },
    {
      value: "decided",
      label: t.status.decided,
      activeClass: "bg-decided-tint text-decided-ink border-decided-border shadow-xs",
    },
    {
      value: "killed",
      label: t.status.killed,
      activeClass: "bg-killed-tint text-killed-ink border-killed-border shadow-xs",
    },
  ];

  const categoryOptions: Array<{ value: DecisionCategory | null; label: string }> = [
    { value: null, label: t.category.none },
    { value: "product", label: t.category.product },
    { value: "tech", label: t.category.tech },
    { value: "gtm", label: t.category.gtm },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="decision-inspector-heading"
      className="fixed inset-0 z-40 flex justify-end bg-[#181715]/25 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[490px] h-full bg-card border-l border-hairline shadow-[-12px_0_40px_-14px_rgba(24,23,21,0.22)] flex flex-col animate-drawer-in">
        {/* Drawer Header */}
        <div className="px-5 py-3.5 border-b border-hairline bg-paper/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              id="decision-inspector-heading"
              className="font-mono text-[12.5px] font-semibold tabular-nums text-ink"
            >
              {formatDecisionCode(decision.seq)}
            </span>
            {decision.source === "ai" && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-paper-subtle border border-hairline text-[10.5px] font-mono text-ink-secondary">
                <Sparkles className="w-2.5 h-2.5 text-open-ink" />
                {t.board.viaAi}
              </span>
            )}
            <span className="text-[12px] text-ink-muted truncate">
              {getShortName(decision.author_name)} ·{" "}
              {formatRelativeTime(decision.updated_at, lang)}
            </span>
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

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-hairline">
          {/* Edit Form */}
          <form
            onSubmit={handleSave}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void handleSave();
              }
            }}
            className="p-5 space-y-4"
          >
            {/* 3-Way Semantic Status Selector */}
            <div>
              <span className="block text-[11.5px] font-mono uppercase tracking-[0.05em] text-ink-muted mb-1.5">
                {t.inspector.statusLabel}
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {statusOptions.map((opt) => {
                  const active = status === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setStatus(opt.value)}
                      className={`px-2.5 py-2 rounded-[8px] border text-[13px] font-medium transition-all ${
                        active
                          ? opt.activeClass
                          : "bg-paper border-hairline text-ink-secondary hover:text-ink hover:bg-paper-subtle"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category Pills */}
            <div>
              <span className="block text-[11.5px] font-mono uppercase tracking-[0.05em] text-ink-muted mb-1.5">
                {t.inspector.categoryLabel}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {categoryOptions.map((opt) => {
                  const active = category === opt.value;
                  return (
                    <button
                      key={opt.value ?? "none"}
                      type="button"
                      onClick={() => setCategory(opt.value)}
                      className={`px-2.5 py-1 rounded-full border text-[12px] font-medium transition-colors ${
                        active
                          ? "bg-ink text-paper border-ink"
                          : "bg-paper border-hairline text-ink-secondary hover:text-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Decision Title */}
            <div>
              <label
                htmlFor="inspector-title"
                className="block text-[11.5px] font-mono uppercase tracking-[0.05em] text-ink-muted mb-1.5"
              >
                {t.inspector.titleLabel}
              </label>
              <textarea
                id="inspector-title"
                rows={2}
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-[9px] bg-paper border border-hairline-strong text-[15px] font-medium leading-snug text-ink focus:bg-card focus:border-ink focus:outline-none resize-none"
              />
            </div>

            {/* Rationale (Why) */}
            <div>
              <label
                htmlFor="inspector-rationale"
                className="block text-[11.5px] font-mono uppercase tracking-[0.05em] text-ink-muted mb-1.5"
              >
                {t.inspector.rationaleLabel}
              </label>
              <textarea
                id="inspector-rationale"
                rows={3}
                maxLength={2000}
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
                placeholder={t.inspector.rationalePlaceholder}
                className="w-full px-3 py-2 rounded-[9px] bg-paper border border-hairline-strong text-[13.5px] leading-relaxed text-ink placeholder:text-ink-muted focus:bg-card focus:border-ink focus:outline-none resize-y"
              />
            </div>

            {/* Revisit Only If */}
            <div>
              <label
                htmlFor="inspector-revisit"
                className="block text-[11.5px] font-mono uppercase tracking-[0.05em] text-ink-muted mb-1.5"
              >
                {t.inspector.revisitLabel}
              </label>
              <input
                id="inspector-revisit"
                type="text"
                maxLength={400}
                value={revisitWhen}
                onChange={(e) => setRevisitWhen(e.target.value)}
                placeholder={t.inspector.revisitPlaceholder}
                className={`w-full px-3 py-2 rounded-[9px] border text-[13.5px] text-ink placeholder:text-ink-muted focus:bg-card focus:border-ink focus:outline-none ${
                  status === "killed"
                    ? "bg-killed-tint/50 border-killed-border"
                    : "bg-paper border-hairline-strong"
                }`}
              />
            </div>

            {/* Save + 1-Click Archive (Zero window.confirm!) */}
            <div className="pt-1 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={archiving}
                onClick={() => void handleArchiveClick()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-hairline text-[12.5px] font-medium text-ink-secondary hover:text-killed-ink hover:border-killed-border hover:bg-killed-tint transition-colors disabled:opacity-50"
              >
                <Archive className="w-3.5 h-3.5" />
                {t.inspector.archive}
              </button>

              <div className="flex items-center gap-2">
                {justSaved && !isDirty && (
                  <span className="inline-flex items-center gap-1 text-[12px] font-medium text-decided-ink">
                    <Check className="w-3.5 h-3.5" />
                    {t.inspector.saved}
                  </span>
                )}
                <button
                  type="submit"
                  disabled={!isDirty || !title.trim() || saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-ink text-paper text-[13px] font-medium hover:bg-[#2C2A27] disabled:opacity-40 transition-colors"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {saving ? t.inspector.saving : t.inspector.save}
                </button>
              </div>
            </div>
          </form>

          {/* Team Consensus Section */}
          <section className="p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-[11.5px] font-mono uppercase tracking-[0.05em] text-ink-muted">
                {t.inspector.teamStance}
              </h3>
              <span className="font-mono text-[11.5px] tabular-nums text-ink-secondary">
                ✓ {agreeCount} · ⚠ {concernCount}
              </span>
            </div>

            {decision.votes.length === 0 ? (
              <p className="text-[12.5px] text-ink-muted mb-3">
                {t.inspector.noVotesYet}
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5 mb-3">
                {decision.votes.map((v) => (
                  <span
                    key={v.user_id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium border ${
                      v.stance === "agree"
                        ? "bg-decided-tint text-decided-ink border-decided-border"
                        : "bg-open-tint text-open-ink border-open-border"
                    }`}
                  >
                    <span>{v.stance === "agree" ? "✓" : "⚠"}</span>
                    <span>{getShortName(v.name)}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void onVote(decision.id, "agree")}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[8px] border text-[13px] font-medium transition-colors ${
                  myVote === "agree"
                    ? "bg-decided-ink text-white border-decided-ink"
                    : "bg-paper border-hairline-strong text-ink hover:border-decided-ink hover:text-decided-ink"
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                {t.board.agree}
              </button>
              <button
                type="button"
                onClick={() => void onVote(decision.id, "concern")}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[8px] border text-[13px] font-medium transition-colors ${
                  myVote === "concern"
                    ? "bg-open-ink text-white border-open-ink"
                    : "bg-paper border-hairline-strong text-ink hover:border-open-ink hover:text-open-ink"
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                {t.board.concern}
              </button>
            </div>
          </section>

          {/* Live Discussion Comment Thread */}
          <section className="p-5">
            <div className="flex items-center gap-1.5 mb-3">
              <MessageSquare className="w-3.5 h-3.5 text-ink-muted" />
              <h3 className="text-[11.5px] font-mono uppercase tracking-[0.05em] text-ink-muted">
                {t.inspector.commentsTitle} ({decision.comments.length})
              </h3>
            </div>

            {decision.comments.length === 0 ? (
              <p className="text-[12.5px] text-ink-muted mb-3">
                {t.inspector.noCommentsYet}
              </p>
            ) : (
              <div className="space-y-2.5 mb-3.5">
                {decision.comments.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-[9px] bg-paper border border-hairline"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className={`w-5 h-5 rounded-full border text-[9.5px] font-semibold inline-flex items-center justify-center shrink-0 ${getAvatarTone(c.user_id || c.name)}`}
                      >
                        {getInitials(c.name)}
                      </span>
                      <span className="text-[12.5px] font-medium text-ink">
                        {c.name}
                      </span>
                      <span className="text-[11px] text-ink-muted ml-auto">
                        {formatRelativeTime(c.at, lang)}
                      </span>
                    </div>
                    <p className="text-[13.5px] text-ink-secondary leading-relaxed whitespace-pre-wrap break-words pl-7">
                      {c.text}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handlePostComment} className="flex items-center gap-2">
              <input
                type="text"
                maxLength={1000}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={t.inspector.commentPlaceholder}
                className="flex-1 min-w-0 px-3 py-2 rounded-[8px] bg-paper border border-hairline-strong text-[13.5px] text-ink placeholder:text-ink-muted focus:bg-card focus:border-ink focus:outline-none"
              />
              <button
                type="submit"
                disabled={!commentText.trim() || postingComment}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-[8px] bg-ink text-paper text-[12.5px] font-medium hover:bg-[#2C2A27] disabled:opacity-40 transition-colors shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                {t.inspector.postComment}
              </button>
            </form>
          </section>

          {/* Per-card Change Log with 1-Click Revert */}
          {cardActivities.length > 0 && (
            <section className="p-5">
              <h3 className="text-[11.5px] font-mono uppercase tracking-[0.05em] text-ink-muted mb-2.5">
                {t.inspector.cardHistory}
              </h3>
              <div className="space-y-2">
                {cardActivities.map((act) => (
                  <div
                    key={act.id}
                    className="flex items-start justify-between gap-2.5 text-[12.5px] p-2.5 rounded-[8px] bg-paper/75 border border-hairline"
                  >
                    <div className="min-w-0">
                      <p className="text-ink leading-snug break-words">{act.summary}</p>
                      <p className="mt-0.5 text-[11px] text-ink-muted">
                        {act.actor_name} · {formatRelativeTime(act.created_at, lang)}
                      </p>
                    </div>
                    {act.action !== "reverted" && (
                      <button
                        type="button"
                        disabled={revertingId === act.id}
                        onClick={() => void handleRevertClick(act.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] bg-card border border-hairline-strong text-[11px] font-medium text-ink-secondary hover:text-ink hover:bg-paper-subtle disabled:opacity-50 transition-colors shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {t.inspector.revert}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
