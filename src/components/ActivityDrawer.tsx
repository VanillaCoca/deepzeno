"use client";

import { useEffect, useState } from "react";
import { ArchiveRestore, History, RotateCcw, X } from "lucide-react";
import { getCopy, type Lang } from "@/lib/i18n";
import { formatDecisionCode, type BoardActivity, type Decision } from "@/lib/types";
import { formatRelativeTime } from "./client-utils";

export function ActivityDrawer({
  open,
  activities,
  archivedDecisions,
  lang,
  onClose,
  onRevertActivity,
  onRestoreDecision,
  onSelectDecision,
}: {
  open: boolean;
  activities: BoardActivity[];
  archivedDecisions: Decision[];
  lang: Lang;
  onClose: () => void;
  onRevertActivity: (activityId: string) => Promise<void>;
  onRestoreDecision: (decisionId: string) => Promise<void>;
  onSelectDecision: (decisionId: string) => void;
}) {
  const t = getCopy(lang);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleRevert = async (activityId: string) => {
    setBusyId(activityId);
    try {
      await onRevertActivity(activityId);
    } finally {
      setBusyId(null);
    }
  };

  const handleRestore = async (decisionId: string) => {
    setBusyId(decisionId);
    try {
      await onRestoreDecision(decisionId);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="activity-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-[#181715]/28 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[440px] h-full bg-card border-l border-hairline shadow-[-12px_0_40px_-14px_rgba(24,23,21,0.22)] flex flex-col animate-drawer-in">
        <div className="px-5 py-4 border-b border-hairline bg-paper/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-ink-secondary" />
            <div>
              <h2
                id="activity-drawer-title"
                className="font-serif text-[1.25rem] leading-tight text-ink"
              >
                {t.history.title}
              </h2>
              <p className="text-[12px] text-ink-muted">{t.history.subtitle}</p>
            </div>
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

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Archived Decisions (always recoverable!) */}
          {archivedDecisions.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                  {t.history.archivedSection} ({archivedDecisions.length})
                </h3>
              </div>
              <div className="space-y-2">
                {archivedDecisions.map((d) => (
                  <div
                    key={d.id}
                    className="p-3 rounded-[9px] bg-paper border border-hairline flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-ink-muted tabular-nums">
                          {formatDecisionCode(d.seq)}
                        </span>
                        <span className="text-[13px] font-medium text-ink-secondary line-through decoration-ink-muted/60 truncate">
                          {d.title}
                        </span>
                      </div>
                      {d.archived_at && (
                        <p className="mt-1 text-[11.5px] text-ink-muted">
                          {formatRelativeTime(d.archived_at, lang)}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => void handleRestore(d.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-card border border-hairline-strong text-[12px] font-medium text-ink hover:bg-paper-subtle disabled:opacity-50 transition-colors shrink-0"
                    >
                      <ArchiveRestore className="w-3 h-3" />
                      {t.history.restoreAction}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Recent Activity Log */}
          <section>
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-2.5">
              {lang === "zh" ? "最近动态" : "Recent activity"}
            </h3>

            {activities.length === 0 ? (
              <p className="text-[13px] text-ink-muted py-6 text-center border border-dashed border-hairline rounded-[9px]">
                {t.history.empty}
              </p>
            ) : (
              <div className="space-y-2">
                {activities.map((act) => {
                  const isArchivedAction = act.action === "archived" && act.decision_id;
                  const canRevert = act.action !== "reverted";
                  return (
                    <div
                      key={act.id}
                      className="p-3 rounded-[9px] bg-paper/75 border border-hairline hover:border-hairline-strong transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-ink-muted">
                            <span className="font-medium text-ink">
                              {act.actor_name}
                            </span>
                            <span>·</span>
                            <span>{formatRelativeTime(act.created_at, lang)}</span>
                          </div>
                          <p className="mt-1 text-[13px] text-ink leading-snug break-words">
                            {act.summary}
                          </p>
                          {act.decision_id && act.action !== "archived" && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onSelectDecision(act.decision_id!);
                              }}
                              className="mt-1.5 text-[11.5px] font-medium text-ink-secondary hover:text-ink underline underline-offset-2"
                            >
                              {lang === "zh" ? "查看该决策 →" : "Open decision →"}
                            </button>
                          )}
                        </div>

                        {isArchivedAction ? (
                          <button
                            type="button"
                            disabled={busyId === act.decision_id}
                            onClick={() => void handleRestore(act.decision_id!)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] bg-card border border-hairline-strong text-[11.5px] font-medium text-ink hover:bg-paper-subtle disabled:opacity-50 transition-colors shrink-0"
                          >
                            <ArchiveRestore className="w-3 h-3" />
                            {t.history.restoreAction}
                          </button>
                        ) : canRevert ? (
                          <button
                            type="button"
                            disabled={busyId === act.id}
                            onClick={() => void handleRevert(act.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] bg-card border border-hairline-strong text-[11.5px] font-medium text-ink-secondary hover:text-ink hover:bg-paper-subtle disabled:opacity-50 transition-colors shrink-0"
                          >
                            <RotateCcw className="w-3 h-3" />
                            {t.history.revertAction}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
