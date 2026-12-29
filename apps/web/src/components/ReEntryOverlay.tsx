"use client";

import type { ReEntryDelta } from "@zeno/core/browser";
import { AlertTriangle, Check, GitPullRequest, RotateCcw, X } from "lucide-react";

export function ReEntryOverlay({
  delta,
  actorName,
  onAck,
  onCloseWithoutAck,
  onInspectNode,
  onOpenReview,
  onRevertEvent,
  busy,
}: {
  delta: ReEntryDelta;
  actorName: string;
  onAck: () => Promise<void>;
  onCloseWithoutAck: () => void;
  onInspectNode: (nodeId: string) => void;
  onOpenReview: (proposalId?: string) => void;
  onRevertEvent: (eventId: number) => Promise<void>;
  busy: boolean;
}) {
  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Since your last visit"
    >
      <div className="modal-panel">
        <div className="panel-header">
          <div>
            <div className="section-eyebrow">
              Deterministic Re-entry · v{delta.from_version} → v{delta.to_version}
            </div>
            <h2 className="panel-title">
              While you were away, {actorName.split(" ")[0]}
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onCloseWithoutAck}
            aria-label="Close without clearing watermark"
            title="Close without clearing watermark"
          >
            <X size={16} />
          </button>
        </div>

        <div className="panel-body">
          {/* Section 1: Waiting on your call (Overturns & Co-signs) */}
          {(delta.overturns.length > 0 || delta.awaiting_cosign.length > 0) && (
            <section className="reentry-section">
              <div className="section-eyebrow" style={{ color: "var(--terracotta)" }}>
                <AlertTriangle size={13} />
                1. Waiting on your call ({delta.overturns.length + delta.awaiting_cosign.length})
              </div>

              {delta.overturns.map((ov) => (
                <div key={ov.event_id} className="reentry-row overturn">
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        marginBottom: 3,
                      }}
                    >
                      {ov.overturned_your_rule ? (
                        <span className="tier-tag deliberate">OVERTURNED YOUR RULE</span>
                      ) : (
                        <span className="tier-tag cosign">TRUNK OVERTURN</span>
                      )}
                      {ov.short_id ? (
                        <span className="short-id">{ov.short_id}</span>
                      ) : null}
                      <span className="domain-label">v{ov.trunk_version}</span>
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                      {ov.actor_name}: {ov.change_summary}
                    </div>
                    {ov.old_title ? (
                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--ink-secondary)",
                          marginTop: 2,
                        }}
                      >
                        Was: <span style={{ textDecoration: "line-through" }}>{ov.old_title}</span>
                      </div>
                    ) : null}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    {ov.node_id ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onInspectNode(ov.node_id!)}
                      >
                        Inspect
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busy}
                      onClick={() => onRevertEvent(ov.event_id)}
                      title="Forward-compensating revert (preserves audit history)"
                    >
                      <RotateCcw size={12} />
                      Revert
                    </button>
                  </div>
                </div>
              ))}

              {delta.awaiting_cosign.map((prop) => (
                <div key={prop.id} className="reentry-row">
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        marginBottom: 3,
                      }}
                    >
                      <span className="tier-tag cosign">AWAITING CO-SIGN</span>
                      <span className="domain-label">{prop.operation}</span>
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                      {prop.proposed_patch.title ?? "Core Premise Update"}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: "var(--ink-secondary)",
                        marginTop: 2,
                      }}
                    >
                      “{prop.source_quote.slice(0, 120)}”
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onOpenReview(prop.id)}
                  >
                    <GitPullRequest size={12} />
                    Review
                  </button>
                </div>
              ))}
            </section>
          )}

          {/* Section 2: Other partner commits since watermark */}
          {delta.other_changes.length > 0 && (
            <section className="reentry-section">
              <div className="section-eyebrow">
                2. Other trunk commits since v{delta.from_version}
              </div>
              {delta.other_changes.map((item) => (
                <div key={item.event_id} className="reentry-row">
                  <div>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      {item.short_id ? (
                        <span className="short-id">{item.short_id}</span>
                      ) : null}
                      <span className="domain-label">
                        v{item.trunk_version} · {item.event_type}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, marginTop: 2 }}>
                      <strong>{item.actor_name}</strong>: {item.change_summary}
                    </div>
                  </div>
                </div>
              ))}
              {delta.truncated_other_count > 0 && (
                <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                  + {delta.truncated_other_count} additional older change(s) in audit log.
                </div>
              )}
            </section>
          )}

          {delta.overturns.length === 0 &&
            delta.awaiting_cosign.length === 0 &&
            delta.other_changes.length === 0 && (
              <div style={{ color: "var(--ink-secondary)", fontSize: 13.5 }}>
                You are fully caught up at trunk v{delta.to_version}.
              </div>
            )}
        </div>

        <div className="panel-footer">
          <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
            Closing via X keeps alerts unread; clicking confirm advances your watermark.
          </span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={onAck}
          >
            <Check size={14} />
            Got it — mark v{delta.to_version} seen
          </button>
        </div>
      </div>
    </div>
  );
}
