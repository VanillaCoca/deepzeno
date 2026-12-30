"use client";

import {
  type ConflictCheckResult,
  type DecisionEvent,
  type DecisionNode,
  DEFAULT_PAUSE_TRIGGER,
  MAX_ACTIVE_BETS,
  type NodeDomain,
  type NodeStatus,
} from "@zeno/core/browser";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  History,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";

/* ── 1. ⌘V Paste-to-Reduce Modal ───────────────────────────────────────────── */
export function PasteReduceModal({
  initialText,
  onClose,
  onSubmit,
  busy,
}: {
  initialText: string;
  onClose: () => void;
  onSubmit: (transcript: string, sourceLabel: string) => Promise<void>;
  busy: boolean;
}) {
  const [text, setText] = useState(initialText);
  const [sourceLabel, setSourceLabel] = useState("claude.ai");

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Paste to Reduce"
    >
      <div className="modal-panel">
        <div className="panel-header">
          <div>
            <div className="section-eyebrow">
              Zero-Migration Capture · Two-Stage Speech-Act Reducer
            </div>
            <h2 className="panel-title">Paste Conversation or Notes</h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="panel-body">
          <div style={{ fontSize: 13, color: "var(--ink-secondary)" }}>
            Drop raw Claude Max, ChatGPT, WeChat, or Zoom snippets. Zeno filters
            out devil&apos;s-advocate chatter &amp; unendorsed AI suggestions,
            and stages at most 3 surgical diffs in your Review Drawer.
          </div>

          <div className="field">
            <label className="field-label" htmlFor="paste-source">
              Source Surface Label
            </label>
            <select
              id="paste-source"
              className="select"
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
            >
              <option value="claude.ai">Claude.ai / Claude Desktop</option>
              <option value="wechat">WeChat / Slack / Founders Chat</option>
              <option value="chatgpt">ChatGPT</option>
              <option value="zoom">Zoom / Meeting Transcript</option>
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="paste-transcript">
              Raw Transcript (EN / ZH)
            </label>
            <textarea
              id="paste-transcript"
              className="textarea"
              style={{ minHeight: 190 }}
              placeholder={
                'Example:\nLin: 我们暂缓 Linear 双向同步，除非有超过 15 个付费团队要求。\nChen: We are ruling out a Chrome extension — DOM scrapers break every two weeks.'
              }
              value={text}
              onChange={(e) => setText(e.target.value)}
              autoFocus
            />
          </div>
        </div>

        <div className="panel-footer">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() =>
              setText(
                "Lin: 我们决定暂缓 Linear 双向同步，除非超过 15 个付费团队主动提工单。\nChen: We are ruling out a Chrome extension for v2.0 — maintaining DOM scrapers breaks every two weeks."
              )
            }
          >
            <Sparkles size={12} />
            Load Bilingual Sample
          </button>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || text.trim().length < 8}
              onClick={() => onSubmit(text, sourceLabel)}
            >
              <ClipboardPaste size={13} />
              {busy ? "Distilling..." : "Distill into Review Drawer"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── 2. ⌘K Omnibar (1-Shot Conflict Check + 5-Second Direct Add) ───────────── */
export function OmnibarModal({
  initialTab,
  initialStatus,
  activeBets,
  onClose,
  onCheckIdea,
  onDirectAdd,
  busy,
}: {
  initialTab: "check" | "add";
  initialStatus: NodeStatus;
  activeBets: DecisionNode[];
  onClose: () => void;
  onCheckIdea: (idea: string) => Promise<ConflictCheckResult | null>;
  onDirectAdd: (params: {
    status: NodeStatus;
    domain: NodeDomain;
    title: string;
    rationale: string;
    scope?: string;
    revisit_trigger?: string;
    validation_action?: string;
    source_quote?: string;
    displaceNodeId?: string;
    displaceToStatus?: "deferred" | "rejected";
    displaceReason?: string;
  }) => Promise<void>;
  busy: boolean;
}) {
  const [tab, setTab] = useState<"check" | "add">(initialTab);

  // Check tab state
  const [idea, setIdea] = useState("");
  const [checkResult, setCheckResult] = useState<ConflictCheckResult | null>(
    null
  );

  // Add tab state
  const [status, setStatus] = useState<NodeStatus>(initialStatus);
  const [domain, setDomain] = useState<NodeDomain>("product");
  const [title, setTitle] = useState("");
  const [rationale, setRationale] = useState("");
  const [scope, setScope] = useState("MVP / Seed stage");
  const [trigger, setTrigger] = useState("");
  const [validation, setValidation] = useState("");
  const [quote, setQuote] = useState("");

  // Swap-in state when adding active bet while 3/3 full
  const needsSwapIn = status === "active" && activeBets.length >= MAX_ACTIVE_BETS;
  const [displaceNodeId, setDisplaceNodeId] = useState(activeBets[0]?.id ?? "");
  const [displaceToStatus, setDisplaceToStatus] = useState<
    "deferred" | "rejected"
  >("deferred");
  const [displaceReason, setDisplaceReason] = useState(DEFAULT_PAUSE_TRIGGER);

  const canAdd =
    title.trim().length > 0 &&
    rationale.trim().length > 0 &&
    (status !== "deferred" || trigger.trim().length > 0) &&
    (status !== "validating" || validation.trim().length > 0) &&
    (!needsSwapIn || Boolean(displaceNodeId));

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Zeno Command Bar"
    >
      <div className="modal-panel">
        <div className="panel-header">
          <div>
            <div className="section-eyebrow">⌘K Quick Guardrail &amp; Entry</div>
            <h2 className="panel-title">
              {tab === "check"
                ? "Check Idea Against Committed Trunk"
                : "Add Decision Directly (5-Second Entry)"}
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="tab-row">
          <button
            type="button"
            className={`tab-btn ${tab === "check" ? "active" : ""}`}
            onClick={() => setTab("check")}
          >
            <Search size={13} style={{ marginRight: 5, verticalAlign: "-2px" }} />
            Check Idea
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === "add" ? "active" : ""}`}
            onClick={() => setTab("add")}
          >
            <Plus size={13} style={{ marginRight: 5, verticalAlign: "-2px" }} />
            Add Directly
          </button>
        </div>

        {tab === "check" ? (
          <div className="panel-body">
            <form
              style={{ display: "flex", gap: 8 }}
              onSubmit={async (e) => {
                e.preventDefault();
                if (idea.trim().length < 2) return;
                const res = await onCheckIdea(idea.trim());
                setCheckResult(res);
              }}
            >
              <input
                className="input"
                placeholder='e.g. "Should we take a $12k self-hosted deal?" or "Add Neo4j graph DB"'
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                autoFocus
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy || idea.trim().length < 2}
              >
                {busy ? "Checking..." : "Check"}
              </button>
            </form>

            {checkResult ? (
              <div className={`verdict-box ${checkResult.verdict}`}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontWeight: 700,
                    fontSize: 13.5,
                  }}
                >
                  {checkResult.verdict === "conflict" ? (
                    <ShieldAlert size={15} color="var(--terracotta)" />
                  ) : checkResult.verdict === "caution" ? (
                    <AlertTriangle size={15} color="var(--ochre)" />
                  ) : (
                    <CheckCircle2 size={15} color="var(--moss)" />
                  )}
                  <span>VERDICT: {checkResult.verdict.toUpperCase()}</span>
                </div>
                <div style={{ fontSize: 13 }}>{checkResult.summary}</div>

                {checkResult.matches.map((m) => (
                  <div
                    key={m.node_id}
                    style={{
                      background: "var(--bg-surface)",
                      border: "1px solid var(--border-hairline)",
                      borderRadius: 6,
                      padding: "9px 11px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div
                      style={{ display: "flex", gap: 6, alignItems: "center" }}
                    >
                      <span className="short-id">[{m.short_id}]</span>
                      <span className="domain-label">{m.status}</span>
                      <strong style={{ fontSize: 13 }}>{m.title}</strong>
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--ink-secondary)" }}>
                      {m.conflict_reason}
                    </div>
                    {m.revisit_trigger ? (
                      <div style={{ fontSize: 12, color: "var(--ochre)" }}>
                        <strong>Revisit Trigger:</strong> {m.revisit_trigger}
                      </div>
                    ) : null}
                    {m.source_quote ? (
                      <blockquote className="card-quote">
                        “{m.source_quote}”
                      </blockquote>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 12.5, color: "var(--ink-muted)" }}>
                Try checking:{" "}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() =>
                    setIdea("Add built-in multi-turn Web Chat War Room")
                  }
                >
                  “built-in Web Chat”
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setIdea("Install Neo4j and pgvector")}
                >
                  “Neo4j + pgvector”
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setIdea("Take a self-hosted enterprise deal")}
                >
                  “self-hosted enterprise”
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="panel-body">
              <div className="field-row">
                <div className="field">
                  <label className="field-label" htmlFor="add-status">
                    Bucket / State
                  </label>
                  <select
                    id="add-status"
                    className="select"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as NodeStatus)}
                  >
                    <option value="confirmed">Settled Rule (Hard Boundary)</option>
                    <option value="active">
                      Active Bet ({activeBets.length}/{MAX_ACTIVE_BETS})
                    </option>
                    <option value="validating">Reality Check (Open Test)</option>
                    <option value="deferred">Not Doing — Parked (with Trigger)</option>
                    <option value="rejected">Not Doing — Ruled Out</option>
                  </select>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="add-domain">
                    Domain
                  </label>
                  <select
                    id="add-domain"
                    className="select"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value as NodeDomain)}
                  >
                    <option value="product">Product</option>
                    <option value="tech">Tech</option>
                    <option value="gtm">GTM / Pricing</option>
                  </select>
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="add-title">
                  Decision Statement (1 crisp line)
                </label>
                <input
                  id="add-title"
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Never add per-seat billing before 500 paying teams"
                  autoFocus
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="add-rationale">
                  Why (Rationale)
                </label>
                <textarea
                  id="add-rationale"
                  className="textarea"
                  value={rationale}
                  onChange={(e) => setRationale(e.target.value)}
                  placeholder="Concrete reason or trade-off..."
                />
              </div>

              {status === "deferred" && (
                <div className="field-row">
                  <div className="field">
                    <label className="field-label" htmlFor="add-scope">
                      Scope
                    </label>
                    <input
                      id="add-scope"
                      className="input"
                      value={scope}
                      onChange={(e) => setScope(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="add-trigger">
                      Revisit Trigger (Required)
                    </label>
                    <input
                      id="add-trigger"
                      className="input"
                      value={trigger}
                      onChange={(e) => setTrigger(e.target.value)}
                      placeholder="e.g. >=10 paid teams request it"
                    />
                  </div>
                </div>
              )}

              {status === "validating" && (
                <div className="field">
                  <label className="field-label" htmlFor="add-validation">
                    Concrete Test &amp; Pass/Fail Bar (Required)
                  </label>
                  <input
                    id="add-validation"
                    className="input"
                    value={validation}
                    onChange={(e) => setValidation(e.target.value)}
                    placeholder="e.g. Call 5 founders; pass if >=3 agree to install hooks"
                  />
                </div>
              )}

              {status === "rejected" && (
                <div className="field">
                  <label className="field-label" htmlFor="add-quote">
                    Founder Quote (Optional for manual entry)
                  </label>
                  <input
                    id="add-quote"
                    className="input"
                    value={quote}
                    onChange={(e) => setQuote(e.target.value)}
                    placeholder="Optional verbatim reminder for future-you"
                  />
                </div>
              )}

              {needsSwapIn && (
                <div className="swap-box">
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: 12.5,
                      color: "var(--slate-blue)",
                    }}
                  >
                    Active Bets full (3 / 3) — 1-Step Atomic Swap-In
                  </div>
                  {activeBets.map((bet) => (
                    <label key={bet.id} className="swap-option">
                      <input
                        type="radio"
                        name="direct-swap"
                        checked={displaceNodeId === bet.id}
                        onChange={() => setDisplaceNodeId(bet.id)}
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
                      value={displaceToStatus}
                      onChange={(e) =>
                        setDisplaceToStatus(
                          e.target.value as "deferred" | "rejected"
                        )
                      }
                    >
                      <option value="deferred">Move to Parked (deferred)</option>
                      <option value="rejected">Move to Ruled Out</option>
                    </select>
                    <input
                      className="input"
                      value={displaceReason}
                      onChange={(e) => setDisplaceReason(e.target.value)}
                      placeholder="Revisit trigger"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="panel-footer">
              <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                Commits atomically to trunk with optimistic version guard.
              </span>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !canAdd}
                onClick={() =>
                  onDirectAdd({
                    status,
                    domain,
                    title: title.trim(),
                    rationale: rationale.trim(),
                    scope: status === "deferred" ? scope.trim() : undefined,
                    revisit_trigger:
                      status === "deferred" ? trigger.trim() : undefined,
                    validation_action:
                      status === "validating" ? validation.trim() : undefined,
                    source_quote: quote.trim() || undefined,
                    ...(needsSwapIn
                      ? { displaceNodeId, displaceToStatus, displaceReason }
                      : {}),
                  })
                }
              >
                <Plus size={13} />
                {needsSwapIn ? "Swap-In & Commit" : "Commit to Trunk"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ── 3. Card Inspector + Evidence Logger (C3) + Audit Revert Timeline ──────── */
export function CardInspectorModal({
  node,
  initialFocusEvidence,
  actorHeader,
  onClose,
  onLogEvidence,
  onRevertEvent,
  busy,
}: {
  node: DecisionNode;
  initialFocusEvidence: boolean;
  actorHeader: string;
  onClose: () => void;
  onLogEvidence: (params: {
    nodeId: string;
    evidenceSummary: string;
    promoteToStatus?: NodeStatus;
  }) => Promise<void>;
  onRevertEvent: (eventId: number) => Promise<void>;
  busy: boolean;
}) {
  const [events, setEvents] = useState<DecisionEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [evidenceText, setEvidenceText] = useState("");
  const [promoteStatus, setPromoteStatus] = useState<NodeStatus>(node.status);

  useEffect(() => {
    let active = true;
    setLoadingEvents(true);
    fetch(`/api/nodes/${encodeURIComponent(node.id)}/events`, {
      headers: { "X-Zeno-Actor": actorHeader },
    })
      .then((r) => r.json())
      .then((d: { events?: DecisionEvent[] }) => {
        if (active) setEvents(d.events ?? []);
      })
      .catch(() => {
        if (active) setEvents([]);
      })
      .finally(() => {
        if (active) setLoadingEvents(false);
      });
    return () => {
      active = false;
    };
  }, [node.id, node.updated_at, actorHeader]);

  return (
    <div
      className="backdrop backdrop-right"
      role="dialog"
      aria-modal="true"
      aria-label={`Inspect ${node.short_id}`}
    >
      <div className="drawer-panel">
        <div className="panel-header">
          <div>
            <div className="section-eyebrow">
              {node.short_id} · {node.status.toUpperCase()} · {node.domain} · v
              {node.committed_at_version}
            </div>
            <h2 className="panel-title">{node.title}</h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="panel-body">
          <p className="card-rationale" style={{ fontSize: 14, whiteSpace: "pre-line" }}>
            {node.rationale}
          </p>

          {node.validation_action && (
            <div className="card-callout">
              <strong>Validation Test:</strong> {node.validation_action}
            </div>
          )}

          {node.revisit_trigger && (
            <div className="card-callout card-callout-trigger">
              <strong>Revisit ONLY if:</strong> {node.revisit_trigger}
              {node.scope ? ` (${node.scope})` : ""}
            </div>
          )}

          {node.source_quote && (
            <blockquote className="card-quote">“{node.source_quote}”</blockquote>
          )}

          {/* Evidence Logging Form (fires C3 revisit_trigger wake-up!) */}
          <section
            style={{
              border: "1px solid var(--border-strong)",
              borderRadius: 8,
              padding: 13,
              background: "var(--bg-elevated)",
              display: "flex",
              flexDirection: "column",
              gap: 9,
            }}
          >
            <div className="section-eyebrow" style={{ color: "var(--moss)" }}>
              + Log Real-World Result (Auto-checks Parked Revisit Triggers)
            </div>
            <textarea
              className="textarea"
              style={{ minHeight: 74 }}
              value={evidenceText}
              onChange={(e) => setEvidenceText(e.target.value)}
              autoFocus={initialFocusEvidence}
              placeholder="e.g. Four enterprise prospects offered >$20k/yr ARR citing self-hosted on-prem procurement blocker..."
            />
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <select
                className="select"
                style={{ width: "auto" }}
                value={promoteStatus}
                onChange={(e) => setPromoteStatus(e.target.value as NodeStatus)}
              >
                <option value={node.status}>Keep status ({node.status})</option>
                <option value="confirmed">Promote to Settled</option>
                <option value="active">Promote to Active Bet</option>
                <option value="deferred">Move to Parked</option>
                <option value="rejected">Move to Ruled Out</option>
              </select>
              <button
                type="button"
                className="btn btn-moss btn-sm"
                disabled={busy || evidenceText.trim().length < 4}
                onClick={async () => {
                  await onLogEvidence({
                    nodeId: node.id,
                    evidenceSummary: evidenceText.trim(),
                    promoteToStatus: promoteStatus,
                  });
                  setEvidenceText("");
                }}
              >
                Log Result
              </button>
            </div>
          </section>

          {/* Immutable Audit History + 1-Click Forward Revert */}
          <section className="timeline">
            <div className="section-eyebrow">
              <History size={12} />
              Immutable Audit History ({events.length})
            </div>
            {loadingEvents ? (
              <div style={{ fontSize: 12.5, color: "var(--ink-muted)" }}>
                Loading audit events...
              </div>
            ) : events.length === 0 ? (
              <div style={{ fontSize: 12.5, color: "var(--ink-muted)" }}>
                Committed at trunk v{node.committed_at_version} (initial seed).
              </div>
            ) : (
              events.map((ev) => (
                <div key={ev.id} className="timeline-item">
                  <div>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <span className="short-id">v{ev.trunk_version}</span>
                      <span className="domain-label">{ev.event_type}</span>
                      {ev.is_overturn && (
                        <span className="tier-tag deliberate">OVERTURN</span>
                      )}
                    </div>
                    <div style={{ marginTop: 3 }}>{ev.change_summary}</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={busy}
                    onClick={() => onRevertEvent(ev.id)}
                    title="Forward-compensating rollback to before this event"
                  >
                    <RotateCcw size={11} />
                    Revert
                  </button>
                </div>
              ))
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/* ── 4. Connect MCP & IDE Hooks Modal ──────────────────────────────────────── */
export function ConnectModal({
  slug,
  trunkVersion,
  decisionsMarkdown,
  onClose,
  onCopyText,
}: {
  slug: string;
  trunkVersion: number;
  decisionsMarkdown: string;
  onClose: () => void;
  onCopyText: (text: string, label: string) => void;
}) {
  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const initCmd = `npx @zeno/init --slug ${slug} --url ${origin}`;
  const mcpUrl = `${origin}/api/mcp/${slug}`;
  const rfc9728Url = `${origin}/.well-known/oauth-protected-resource/api/mcp/${slug}`;
  const byteSize = new TextEncoder().encode(decisionsMarkdown).length;

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Connect MCP and IDE Hooks"
    >
      <div className="modal-panel" style={{ maxWidth: 720 }}>
        <div className="panel-header">
          <div>
            <div className="section-eyebrow">
              Headless Truth Layer · MCP 2026-07-28 + Local IDE Hooks
            </div>
            <h2 className="panel-title">Connect Claude Code, Cursor &amp; Claude.ai</h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="panel-body">
          <div className="field">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span className="field-label">
                <Terminal size={12} style={{ marginRight: 5, verticalAlign: "-1px" }} />
                1. Install Local IDE Hooks (Claude Code + Cursor · gitignored .zeno/)
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onCopyText(initCmd, "CLI init command copied")}
              >
                <Copy size={11} />
                Copy
              </button>
            </div>
            <pre className="code-block">{initCmd}</pre>
          </div>

          <div className="field">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span className="field-label">
                2. Stateless Remote MCP Server (OAuth 2.1 + RFC 9728 Discovery)
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onCopyText(mcpUrl, "MCP endpoint URL copied")}
              >
                <Copy size={11} />
                Copy URL
              </button>
            </div>
            <pre className="code-block">{`MCP Endpoint: ${mcpUrl}\nRFC 9728 PRM: ${rfc9728Url}`}</pre>
          </div>

          <div className="field">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span className="field-label">
                3. Live Compiled .zeno/DECISIONS.md (trunk v{trunkVersion} ·{" "}
                {(byteSize / 1024).toFixed(2)} KB)
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  onCopyText(decisionsMarkdown, "DECISIONS.md copied")
                }
              >
                <Copy size={11} />
                Copy Markdown
              </button>
            </div>
            <pre className="code-block" style={{ maxHeight: 240 }}>
              {decisionsMarkdown}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
