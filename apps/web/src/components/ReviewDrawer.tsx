"use client";

import {
  compileConflictBriefForExternalAI,
  type DecisionNode,
  type DecisionProposal,
  DEFAULT_PAUSE_TRIGGER,
  MAX_ACTIVE_BETS,
  type Project,
} from "@zeno/core/browser";
import {
  AlertTriangle,
  Check,
  Copy,
  MessageSquare,
  Send,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { useState } from "react";
import { RedlineDiff } from "./RedlineDiff";

export function ReviewDrawer({
  project,
  nodes,
  proposals,
  focusedProposalId,
  onClose,
  onCommitProposal,
  onRequestCosign,
  onDismissProposal,
  onAddComment,
  onCopyText,
  busy,
}: {
  project: Project;
  nodes: DecisionNode[];
  proposals: DecisionProposal[];
  focusedProposalId: string | null;
  onClose: () => void;
  onCommitProposal: (params: {
    proposalId: string;
    displaceNodeId?: string;
    displaceToStatus?: "deferred" | "rejected";
    displaceReason?: string;
  }) => Promise<void>;
  onRequestCosign: (proposalId: string) => Promise<void>;
  onDismissProposal: (proposalId: string) => Promise<void>;
  onAddComment: (proposalId: string, text: string) => Promise<void>;
  onCopyText: (text: string, label: string) => void;
  busy: boolean;
}) {
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [swapSelection, setSwapSelection] = useState<
    Record<
      string,
      {
        displaceNodeId: string;
        displaceToStatus: "deferred" | "rejected";
        displaceReason: string;
      }
    >
  >({});

  const activeBets = nodes.filter((n) => n.status === "active");
  const ordered = [...proposals].sort((a, b) => {
    if (a.id === focusedProposalId) return -1;
    if (b.id === focusedProposalId) return 1;
    if (a.review_tier !== b.review_tier) {
      return a.review_tier === "deliberate_30s" ? -1 : 1;
    }
    return 0;
  });

  return (
    <div
      className="backdrop backdrop-right"
      role="dialog"
      aria-modal="true"
      aria-label="Proposal Review Drawer"
    >
      <div className="drawer-panel">
        <div className="panel-header">
          <div>
            <div className="section-eyebrow">
              Dual-Speed Review · Soft Guardrail Default
            </div>
            <h2 className="panel-title">
              Staged Proposals ({proposals.length})
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close Review Drawer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="panel-body">
          {ordered.length === 0 ? (
            <div
              style={{
                padding: "32px 16px",
                textAlign: "center",
                color: "var(--ink-secondary)",
              }}
            >
              <p style={{ margin: 0, fontWeight: 600 }}>
                Review inbox is clear.
              </p>
              <p style={{ margin: "6px 0 0", fontSize: 13 }}>
                Stage proposals from Claude Code / Cursor via MCP or press{" "}
                <span className="kbd">⌘V</span> to paste a messy conversation.
              </p>
            </div>
          ) : (
            ordered.map((prop) => {
              const targetNode = prop.target_node_id
                ? nodes.find((n) => n.id === prop.target_node_id) ?? null
                : null;
              const isDeliberate = prop.review_tier === "deliberate_30s";
              const targetStatus =
                prop.proposed_target_status ?? targetNode?.status ?? "confirmed";
              const needsSwapIn =
                targetStatus === "active" &&
                targetNode?.status !== "active" &&
                activeBets.length >= MAX_ACTIVE_BETS;

              const swapState = swapSelection[prop.id] ?? {
                displaceNodeId: activeBets[0]?.id ?? "",
                displaceToStatus: "deferred" as const,
                displaceReason: DEFAULT_PAUSE_TRIGGER,
              };

              const updateSwap = (
                patch: Partial<{
                  displaceNodeId: string;
                  displaceToStatus: "deferred" | "rejected";
                  displaceReason: string;
                }>
              ) => {
                setSwapSelection((prev) => ({
                  ...prev,
                  [prop.id]: { ...swapState, ...patch },
                }));
              };

              return (
                <article
                  key={prop.id}
                  className={`proposal-card ${isDeliberate ? "deliberate" : "fast"}`}
                >
                  <div className="card-top">
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        flexWrap: "wrap",
                      }}
                    >
                      <span
                        className={`tier-tag ${isDeliberate ? "deliberate" : "fast"}`}
                      >
                        {isDeliberate ? "DELIBERATE · 30s" : "FAST · 5s"}
                      </span>
                      {prop.review_status === "awaiting_cosign" ? (
                        <span className="tier-tag cosign">AWAITING CO-SIGN</span>
                      ) : null}
                      <span className="short-id">
                        {prop.operation}
                        {targetNode ? ` → ${targetNode.short_id}` : ""}
                      </span>
                      <span className="domain-label">
                        {targetStatus.toUpperCase()}
                      </span>
                    </div>
                    <span className="domain-label">
                      via {prop.source_surface}
                      {prop.source_ref?.client ? `/${prop.source_ref.client}` : ""}
                    </span>
                  </div>

                  {/* Title + Redline Diff if modifying existing card */}
                  {targetNode && prop.proposed_patch.title ? (
                    <RedlineDiff
                      label="Title Redline (Old → Proposed)"
                      oldText={targetNode.title}
                      newText={prop.proposed_patch.title}
                    />
                  ) : (
                    <div style={{ fontWeight: 600, fontSize: 14.5 }}>
                      {prop.proposed_patch.title ??
                        prop.proposed_patch.core_premise ??
                        "Decision Update"}
                    </div>
                  )}

                  {targetNode && prop.proposed_patch.rationale ? (
                    <RedlineDiff
                      label="Rationale Redline"
                      oldText={targetNode.rationale}
                      newText={prop.proposed_patch.rationale}
                    />
                  ) : prop.proposed_patch.rationale ? (
                    <p className="card-rationale">
                      {prop.proposed_patch.rationale}
                    </p>
                  ) : null}

                  {/* Then vs Now Source Quotes */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {targetNode?.source_quote ? (
                      <blockquote className="card-quote">
                        <strong>Then ({targetNode.short_id}):</strong> “
                        {targetNode.source_quote}”
                      </blockquote>
                    ) : null}
                    <blockquote
                      className="card-quote"
                      style={{ borderLeftColor: "var(--ink-primary)" }}
                    >
                      <strong>Now (verbatim):</strong> “{prop.source_quote}”
                    </blockquote>
                  </div>

                  {/* Trigger / Validation fields if present */}
                  {prop.proposed_patch.revisit_trigger ? (
                    <div className="card-callout card-callout-trigger">
                      <strong>Revisit Trigger:</strong>{" "}
                      {prop.proposed_patch.revisit_trigger}
                    </div>
                  ) : null}

                  {prop.proposed_patch.validation_action ? (
                    <div className="card-callout">
                      <strong>Validation Test:</strong>{" "}
                      {prop.proposed_patch.validation_action}
                    </div>
                  ) : null}

                  {/* Hybrid 4B Server-Validated Impacted Cards */}
                  {prop.impacted_nodes.length > 0 && (
                    <div className="impact-list">
                      <div
                        style={{
                          fontWeight: 600,
                          color: "var(--ochre)",
                          display: "flex",
                          alignItems: "center",
                          gap: 5,
                        }}
                      >
                        <AlertTriangle size={13} />
                        Likely Impacted Cards ({prop.impacted_nodes.length})
                      </div>
                      {prop.impacted_nodes.map((imp) => (
                        <div key={imp.node_id}>
                          <span className="short-id">[{imp.short_id}]</span>{" "}
                          <strong>{imp.title}</strong> — {imp.reason}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 1-Step Atomic Swap-In when Active Bets = 3/3 */}
                  {needsSwapIn && (
                    <div className="swap-box">
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: 12.5,
                          color: "var(--slate-blue)",
                        }}
                      >
                        Active Bets full (3 / 3) — 1-Step Atomic Swap-In required
                      </div>
                      <div style={{ fontSize: 12, color: "var(--ink-secondary)" }}>
                        Choose which Active Bet moves out in the same trunk commit:
                      </div>
                      {activeBets.map((bet) => (
                        <label key={bet.id} className="swap-option">
                          <input
                            type="radio"
                            name={`swap-${prop.id}`}
                            checked={swapState.displaceNodeId === bet.id}
                            onChange={() => updateSwap({ displaceNodeId: bet.id })}
                          />
                          <div>
                            <span className="short-id">[{bet.short_id}]</span>{" "}
                            {bet.title}
                          </div>
                        </label>
                      ))}
                      <div className="field-row">
                        <select
                          className="select"
                          value={swapState.displaceToStatus}
                          onChange={(e) =>
                            updateSwap({
                              displaceToStatus: e.target.value as
                                | "deferred"
                                | "rejected",
                            })
                          }
                        >
                          <option value="deferred">Move to Parked (deferred)</option>
                          <option value="rejected">Move to Ruled Out (rejected)</option>
                        </select>
                        <input
                          className="input"
                          value={swapState.displaceReason}
                          onChange={(e) =>
                            updateSwap({ displaceReason: e.target.value })
                          }
                          placeholder="Revisit trigger / reason"
                        />
                      </div>
                    </div>
                  )}

                  {/* 1-Line PR Human Comments */}
                  <div className="comment-thread">
                    {prop.comments.map((c) => (
                      <div key={c.id} className="comment-item">
                        <MessageSquare
                          size={11}
                          style={{ marginRight: 5, verticalAlign: "middle" }}
                        />
                        <strong>{c.name}:</strong> {c.text}
                      </div>
                    ))}
                    <form
                      style={{ display: "flex", gap: 6, marginTop: 2 }}
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const text = (commentDrafts[prop.id] ?? "").trim();
                        if (!text) return;
                        await onAddComment(prop.id, text);
                        setCommentDrafts((prev) => ({ ...prev, [prop.id]: "" }));
                      }}
                    >
                      <input
                        className="input"
                        style={{ height: 28, fontSize: 12 }}
                        placeholder="Add 1-line PR note for co-founder..."
                        value={commentDrafts[prop.id] ?? ""}
                        onChange={(e) =>
                          setCommentDrafts((prev) => ({
                            ...prev,
                            [prop.id]: e.target.value,
                          }))
                        }
                      />
                      <button
                        type="submit"
                        className="btn btn-sm"
                        disabled={busy || !(commentDrafts[prop.id] ?? "").trim()}
                      >
                        <Send size={11} />
                        Note
                      </button>
                    </form>
                  </div>

                  {/* Action Bar */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                      paddingTop: 6,
                      borderTop: "1px solid var(--border-hairline)",
                    }}
                  >
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          const brief = compileConflictBriefForExternalAI({
                            project,
                            proposal: prop,
                            targetNode,
                          });
                          onCopyText(
                            brief,
                            "Conflict Brief copied — paste into Claude or Cursor"
                          );
                        }}
                        title="Copy concise 300-token Conflict Brief to stress-test in Claude/Cursor"
                      >
                        <Copy size={12} />
                        Copy Conflict Brief
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busy}
                        onClick={() => onDismissProposal(prop.id)}
                      >
                        <Trash2 size={12} />
                        Dismiss
                      </button>
                    </div>

                    <div style={{ display: "flex", gap: 6 }}>
                      {isDeliberate &&
                        prop.review_status !== "awaiting_cosign" && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={busy}
                            onClick={() => onRequestCosign(prop.id)}
                          >
                            <UserCheck size={12} />
                            Ask Co-sign
                          </button>
                        )}
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busy}
                        onClick={() =>
                          onCommitProposal({
                            proposalId: prop.id,
                            ...(needsSwapIn ? swapState : {}),
                          })
                        }
                      >
                        <Check size={12} />
                        {isDeliberate ? "Commit & Notify" : "Accept"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
