"use client";

import {
  type ConflictCheckResult,
  type DecisionNode,
  MAX_ACTIVE_BETS,
  type NodeDomain,
  type NodeStatus,
} from "@zeno/core/browser";
import {
  AlertTriangle,
  Bell,
  ClipboardPaste,
  Edit3,
  Inbox,
  Plug,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AwakenedBannerState,
  ClientProjectPayload,
} from "@/lib/client-types";
import {
  CardInspectorModal,
  ConnectModal,
  OmnibarModal,
  PasteReduceModal,
} from "./CommandOverlays";
import { ReEntryOverlay } from "./ReEntryOverlay";
import { ReviewDrawer } from "./ReviewDrawer";

function daysSince(iso: string): number {
  const diff = Date.now() - Date.parse(iso);
  return Math.max(0, Math.floor(diff / (24 * 60 * 60 * 1000)));
}

export function SuperMapWorkspace({
  initialData,
}: {
  initialData: ClientProjectPayload;
}) {
  const [data, setData] = useState<ClientProjectPayload>(initialData);
  const [actorKey, setActorKey] = useState<string>(initialData.activeActor.userId);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Overlays & Drawers (zero page displacement)
  const [showReEntry, setShowReEntry] = useState<boolean>(
    Boolean(initialData.reEntry?.should_show)
  );
  const [showReview, setShowReview] = useState(false);
  const [focusedProposalId, setFocusedProposalId] = useState<string | null>(null);
  const [pasteModalText, setPasteModalText] = useState<string | null>(null);
  const [omnibar, setOmnibar] = useState<{
    tab: "check" | "add";
    status: NodeStatus;
  } | null>(null);
  const [inspected, setInspected] = useState<{
    nodeId: string;
    focusEvidence: boolean;
  } | null>(null);
  const [showConnect, setShowConnect] = useState(false);
  const [awakenedBanner, setAwakenedBanner] =
    useState<AwakenedBannerState | null>(null);

  // Premise inline editor
  const [editingPremise, setEditingPremise] = useState(false);
  const [premiseDraft, setPremiseDraft] = useState(initialData.project.core_premise);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3600);
  }, []);

  const copyText = useCallback(
    (text: string, label: string) => {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(text).catch(() => {});
      }
      showToast(label);
    },
    [showToast]
  );

  const refreshProject = useCallback(
    async (overrideActor?: string) => {
      const targetActor = overrideActor ?? actorKey;
      const res = await fetch(
        `/api/projects/${encodeURIComponent(data.project.slug)}`,
        {
          headers: { "X-Zeno-Actor": targetActor },
          cache: "no-store",
        }
      );
      if (!res.ok) return null;
      const next = (await res.json()) as ClientProjectPayload;
      setData(next);
      setPremiseDraft(next.project.core_premise);
      return next;
    },
    [actorKey, data.project.slug]
  );

  const switchActor = async (newUserId: string) => {
    setActorKey(newUserId);
    const next = await refreshProject(newUserId);
    if (next?.reEntry?.should_show) {
      setShowReEntry(true);
    } else {
      setShowReEntry(false);
    }
  };

  // Global keyboard shortcuts: ⌘K (Omnibar), ⌘V (Paste-to-Reduce outside inputs), Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOmnibar({ tab: "check", status: "confirmed" });
      } else if (e.key === "Escape") {
        setOmnibar(null);
        setPasteModalText(null);
        setShowConnect(false);
        setInspected(null);
        setShowReview(false);
        setShowReEntry(false);
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() ?? "";
      if (
        tag === "input" ||
        tag === "textarea" ||
        target?.isContentEditable ||
        pasteModalText !== null ||
        omnibar !== null ||
        showReview ||
        inspected !== null
      ) {
        return;
      }
      const pasted = e.clipboardData?.getData("text/plain")?.trim() ?? "";
      if (pasted.length >= 16) {
        e.preventDefault();
        setPasteModalText(pasted);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("paste", onPaste);
    };
  }, [pasteModalText, omnibar, showReview, inspected]);

  // Partition nodes into the 4 SuperMap zones (5 states)
  const buckets = useMemo(() => {
    const live = data.nodes.filter((n) => n.status !== "archived");
    return {
      settled: live.filter((n) => n.status === "confirmed"),
      active: live.filter((n) => n.status === "active"),
      validating: live.filter((n) => n.status === "validating"),
      deferred: live.filter((n) => n.status === "deferred"),
      rejected: live.filter((n) => n.status === "rejected"),
    };
  }, [data.nodes]);

  const inspectedNode: DecisionNode | null = useMemo(
    () =>
      inspected
        ? data.nodes.find((n) => n.id === inspected.nodeId) ?? null
        : null,
    [inspected, data.nodes]
  );

  // ── API Actions ───────────────────────────────────────────────────────────
  const handleAckWatermark = async () => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(data.project.slug)}/ack`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Zeno-Actor": actorKey,
          },
          body: JSON.stringify({
            trigger: "overlay_dismissed",
            trunkVersion: data.project.trunk_version,
          }),
        }
      );
      if (res.ok) {
        setShowReEntry(false);
        await refreshProject();
        showToast(`Marked trunk v${data.project.trunk_version} as seen`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSavePremise = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/commit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Zeno-Actor": actorKey,
        },
        body: JSON.stringify({
          mode: "premise",
          slug: data.project.slug,
          expectedTrunkVersion: data.project.trunk_version,
          corePremise: premiseDraft,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { message?: string };
        showToast(err.message ?? "Could not update premise");
        return;
      }
      setEditingPremise(false);
      await refreshProject();
      showToast("Core Premise updated & logged to trunk history");
    } finally {
      setBusy(false);
    }
  };

  const handlePasteReduce = async (transcript: string, sourceLabel: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/reduce", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Zeno-Actor": actorKey,
        },
        body: JSON.stringify({
          slug: data.project.slug,
          transcript,
          sourceSurface: "paste",
          sourceLabel,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { message?: string };
        showToast(err.message ?? "Reduce failed");
        return;
      }
      const out = (await res.json()) as {
        stagedCount: number;
        proposals: Array<{ id: string }>;
        modelUsed: string;
      };
      setPasteModalText(null);
      await refreshProject();
      if (out.stagedCount === 0) {
        showToast(
          `0 proposals staged (${out.modelUsed}) — pure chatter/hypotheticals filtered out`
        );
      } else {
        setFocusedProposalId(out.proposals[0]?.id ?? null);
        setShowReview(true);
        showToast(
          `Staged ${out.stagedCount} surgical proposal(s) in Review Drawer`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCheckIdea = async (
    idea: string
  ): Promise<ConflictCheckResult | null> => {
    setBusy(true);
    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Zeno-Actor": actorKey,
        },
        body: JSON.stringify({ slug: data.project.slug, idea }),
      });
      if (!res.ok) return null;
      return (await res.json()) as ConflictCheckResult;
    } finally {
      setBusy(false);
    }
  };

  const handleDirectAdd = async (params: {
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
  }) => {
    setBusy(true);
    try {
      const res = await fetch("/api/commit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Zeno-Actor": actorKey,
        },
        body: JSON.stringify({
          mode: "direct",
          slug: data.project.slug,
          expectedTrunkVersion: data.project.trunk_version,
          payload: {
            status: params.status,
            domain: params.domain,
            title: params.title,
            rationale: params.rationale,
            scope: params.scope ?? null,
            revisit_trigger: params.revisit_trigger ?? null,
            validation_action: params.validation_action ?? null,
            source_quote: params.source_quote ?? null,
          },
          displaceNodeId: params.displaceNodeId,
          displaceToStatus: params.displaceToStatus,
          displaceReason: params.displaceReason,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { message?: string };
        showToast(err.message ?? "Commit failed");
        return;
      }
      const out = (await res.json()) as {
        trunkVersion: number;
        node: DecisionNode;
      };
      setOmnibar(null);
      await refreshProject();
      showToast(`Committed [${out.node.short_id}] at trunk v${out.trunkVersion}`);
    } finally {
      setBusy(false);
    }
  };

  const handleCommitProposal = async (params: {
    proposalId: string;
    displaceNodeId?: string;
    displaceToStatus?: "deferred" | "rejected";
    displaceReason?: string;
  }) => {
    setBusy(true);
    try {
      const res = await fetch("/api/commit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Zeno-Actor": actorKey,
        },
        body: JSON.stringify({
          mode: "proposal",
          slug: data.project.slug,
          proposalId: params.proposalId,
          expectedTrunkVersion: data.project.trunk_version,
          displaceNodeId: params.displaceNodeId,
          displaceToStatus: params.displaceToStatus,
          displaceReason: params.displaceReason,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { message?: string };
        showToast(err.message ?? "Commit failed");
        return;
      }
      const out = (await res.json()) as { trunkVersion?: number };
      await refreshProject();
      showToast(`Committed proposal -> trunk v${out.trunkVersion ?? ""}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRequestCosign = async (proposalId: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/commit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Zeno-Actor": actorKey,
        },
        body: JSON.stringify({
          mode: "proposal",
          slug: data.project.slug,
          proposalId,
          expectedTrunkVersion: data.project.trunk_version,
          requestCosignOnly: true,
        }),
      });
      if (res.ok) {
        await refreshProject();
        showToast("Flagged as Awaiting Co-sign for co-founder");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDismissProposal = async (proposalId: string) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/proposals/${encodeURIComponent(proposalId)}/dismiss`,
        {
          method: "POST",
          headers: { "X-Zeno-Actor": actorKey },
        }
      );
      if (res.ok) {
        await refreshProject();
        showToast("Proposal dismissed");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAddComment = async (proposalId: string, text: string) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/proposals/${encodeURIComponent(proposalId)}/comments`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Zeno-Actor": actorKey,
          },
          body: JSON.stringify({ text }),
        }
      );
      if (res.ok) {
        await refreshProject();
        showToast("Comment added");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLogEvidence = async (params: {
    nodeId: string;
    evidenceSummary: string;
    promoteToStatus?: NodeStatus;
  }) => {
    setBusy(true);
    try {
      const res = await fetch("/api/evidence", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Zeno-Actor": actorKey,
        },
        body: JSON.stringify({
          slug: data.project.slug,
          nodeId: params.nodeId,
          expectedTrunkVersion: data.project.trunk_version,
          evidenceSummary: params.evidenceSummary,
          promoteToStatus: params.promoteToStatus,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { message?: string };
        showToast(err.message ?? "Could not log evidence");
        return;
      }
      const out = (await res.json()) as {
        awakenedTriggers: AwakenedBannerState["matches"];
      };
      await refreshProject();
      if (out.awakenedTriggers.length > 0) {
        setAwakenedBanner({
          evidenceText: params.evidenceSummary,
          matches: out.awakenedTriggers,
        });
        setInspected(null);
        showToast(
          `Evidence logged — ${out.awakenedTriggers.length} Parked revisit_trigger awakened!`
        );
      } else {
        showToast("Evidence logged to Reality Check");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRevertEvent = async (eventId: number) => {
    setBusy(true);
    try {
      const res = await fetch("/api/commit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Zeno-Actor": actorKey,
        },
        body: JSON.stringify({
          mode: "rollback",
          slug: data.project.slug,
          eventId,
          expectedTrunkVersion: data.project.trunk_version,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { message?: string };
        showToast(err.message ?? "Revert failed");
        return;
      }
      const out = (await res.json()) as { trunkVersion: number };
      await refreshProject();
      showToast(`Forward-reverted event #${eventId} -> trunk v${out.trunkVersion}`);
    } finally {
      setBusy(false);
    }
  };

  const hasUnreadDelta = Boolean(data.reEntry?.should_show);

  return (
    <>
      {/* ── Top Bar ───────────────────────────────────────────────────────── */}
      <header className="topbar">
        <div className="topbar-left">
          <Link
            href="/"
            className="brand-mark"
            title="Back to Zeno homepage"
            style={{ textDecoration: "none" }}
          >
            Z
          </Link>
          <span className="project-title">{data.project.name}</span>
          <button
            type="button"
            className={`version-chip ${hasUnreadDelta ? "has-delta" : ""}`}
            onClick={() => setShowReEntry(true)}
            title="Inspect partner delta & re-entry summary"
          >
            {hasUnreadDelta ? <Bell size={11} /> : null}
            v{data.project.trunk_version}
            {hasUnreadDelta ? " · Unread" : ""}
          </button>
          <span className="plan-meta">
            {data.entitlements.effectivePlan === "trial"
              ? `14d Trial (${data.entitlements.trialDaysRemaining ?? 0}d left · $${data.entitlements.monthlyAiCapUsd.toFixed(2)} pool)`
              : `${data.entitlements.effectivePlan.toUpperCase()} · $${data.entitlements.monthlyAiCapUsd.toFixed(2)} pool`}
          </span>
        </div>

        <div className="topbar-right">
          {data.activeActor.authMode === "demo" && (
            <div className="persona-switch" role="group" aria-label="Demo persona">
              {data.members.map((m) => (
                <button
                  key={m.user_id}
                  type="button"
                  className={`persona-btn ${actorKey === m.user_id ? "active" : ""}`}
                  onClick={() => switchActor(m.user_id)}
                  title={`View ledger as ${m.display_name} (watermark v${m.last_seen_trunk_version})`}
                >
                  {m.display_name.split(" ")[0]}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            className="btn"
            onClick={() => setOmnibar({ tab: "check", status: "confirmed" })}
          >
            <Search size={13} />
            Check / Add
            <span className="kbd">⌘K</span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => setPasteModalText("")}
          >
            <ClipboardPaste size={13} />
            Paste
            <span className="kbd">⌘V</span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => setShowConnect(true)}
          >
            <Plug size={13} />
            MCP / IDE
          </button>

          <button
            type="button"
            className={`btn ${data.openProposals.length > 0 ? "btn-inbox-alert" : ""}`}
            onClick={() => {
              setFocusedProposalId(null);
              setShowReview(true);
            }}
          >
            <Inbox size={13} />
            Review ({data.openProposals.length})
          </button>
        </div>
      </header>

      {/* ── Main 1-Page 4-Zone SuperMap ───────────────────────────────────── */}
      <main className="ledger-shell">
        {/* Interaction C3: Revisit Trigger Awakened Banner */}
        {awakenedBanner && (
          <section className="c3-banner" role="status">
            <div>
              <div className="c3-banner-title">
                <Sparkles size={14} />
                Parked Path Trigger Met — Reconsider Reopening!
              </div>
              {awakenedBanner.matches.map((m) => (
                <div key={m.node_id} style={{ fontSize: 13, marginTop: 4 }}>
                  <span className="short-id">[{m.short_id}]</span>{" "}
                  <strong>{m.title}</strong> — Trigger: “{m.revisit_trigger}” (
                  {m.match_reason})
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const first = awakenedBanner.matches[0];
                  if (first) {
                    setInspected({ nodeId: first.node_id, focusEvidence: false });
                  }
                }}
              >
                Inspect Parked Card
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setAwakenedBanner(null)}
              >
                Dismiss
              </button>
            </div>
          </section>
        )}

        {/* ZONE 1: Core Premise & Settled Rules Strip */}
        <section className="premise-band" aria-label="Core Premise and Settled Rules">
          <div className="premise-header">
            <span className="section-eyebrow">
              Core Premise · Trunk v{data.project.trunk_version}
            </span>
            {!editingPremise && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setEditingPremise(true)}
              >
                <Edit3 size={12} />
                Edit Premise
              </button>
            )}
          </div>

          {editingPremise ? (
            <div className="premise-editor">
              <textarea
                className="textarea"
                value={premiseDraft}
                onChange={(e) => setPremiseDraft(e.target.value)}
                rows={3}
              />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setPremiseDraft(data.project.core_premise);
                    setEditingPremise(false);
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy || premiseDraft.trim().length < 5}
                  onClick={handleSavePremise}
                >
                  Commit Premise Update
                </button>
              </div>
            </div>
          ) : (
            <p className="premise-text">{data.project.core_premise}</p>
          )}

          <div className="settled-strip">
            <div className="premise-header">
              <span className="section-eyebrow" style={{ color: "var(--moss)" }}>
                Settled Rules ({buckets.settled.length}) — Hard Guardrails Injected to Agents
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setOmnibar({ tab: "add", status: "confirmed" })}
              >
                <Plus size={12} />
                Add Rule
              </button>
            </div>
            <div className="settled-grid">
              {buckets.settled.map((node) => (
                <button
                  key={node.id}
                  type="button"
                  className="settled-item"
                  onClick={() =>
                    setInspected({ nodeId: node.id, focusEvidence: false })
                  }
                >
                  <div className="settled-item-top">
                    <span className="short-id">{node.short_id}</span>
                    <span className="domain-label">{node.domain}</span>
                  </div>
                  <div className="settled-title">{node.title}</div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* ZONES 2, 3, 4: Fixed 3-Column Board */}
        <section className="board-grid" aria-label="Decision Board">
          {/* Column 1: Active Bets (Max 3) */}
          <div className="board-column">
            <div className="column-header">
              <div className="column-title-group">
                <h2 className="column-title" style={{ color: "var(--slate-blue)" }}>
                  Active Bets
                </h2>
                <span
                  className={`slot-counter ${buckets.active.length >= MAX_ACTIVE_BETS ? "full" : ""}`}
                >
                  {buckets.active.length} / {MAX_ACTIVE_BETS}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setOmnibar({ tab: "add", status: "active" })}
                title="Add Active Bet (triggers 1-Step Swap-In when 3/3 full)"
              >
                <Plus size={12} />
                {buckets.active.length >= MAX_ACTIVE_BETS ? "Swap-In" : "Add"}
              </button>
            </div>

            {buckets.active.map((node) => (
              <article key={node.id} className="card card-active">
                <div className="card-top">
                  <span className="short-id">{node.short_id}</span>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    {node.needs_review_flag && (
                      <span className="review-flag">
                        <AlertTriangle size={11} />
                        Needs Review
                      </span>
                    )}
                    <span className="domain-label">{node.domain}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="card-title-btn"
                  onClick={() =>
                    setInspected({ nodeId: node.id, focusEvidence: false })
                  }
                >
                  {node.title}
                </button>
                <p className="card-rationale">{node.rationale}</p>
                <div className="card-footer">
                  <span className="stale-meta">
                    {node.evidence_count} evidence · v{node.committed_at_version}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() =>
                      setInspected({ nodeId: node.id, focusEvidence: true })
                    }
                  >
                    + Log result
                  </button>
                </div>
              </article>
            ))}
          </div>

          {/* Column 2: Reality Checks (Open Validations) */}
          <div className="board-column">
            <div className="column-header">
              <div className="column-title-group">
                <h2 className="column-title" style={{ color: "var(--ochre)" }}>
                  Reality Checks
                </h2>
                <span className="slot-counter">{buckets.validating.length}</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setOmnibar({ tab: "add", status: "validating" })}
              >
                <Plus size={12} />
                Add Test
              </button>
            </div>

            {buckets.validating.map((node) => {
              const openDays = daysSince(node.created_at);
              const parentBet = node.parent_bet_id
                ? data.nodes.find((n) => n.id === node.parent_bet_id)
                : null;
              return (
                <article key={node.id} className="card card-validating">
                  <div className="card-top">
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <span className="short-id">{node.short_id}</span>
                      {parentBet && (
                        <span className="domain-label">→ {parentBet.short_id}</span>
                      )}
                    </div>
                    <span className="domain-label">{node.domain}</span>
                  </div>
                  <button
                    type="button"
                    className="card-title-btn"
                    onClick={() =>
                      setInspected({ nodeId: node.id, focusEvidence: false })
                    }
                  >
                    {node.title}
                  </button>
                  {node.validation_action && (
                    <div className="card-callout">
                      <strong>Test:</strong> {node.validation_action}
                    </div>
                  )}
                  <div className="card-footer">
                    <span
                      className={`stale-meta ${node.evidence_count === 0 ? "zero-ev" : ""}`}
                    >
                      {node.evidence_count} evidence · Open {openDays}d
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        setInspected({ nodeId: node.id, focusEvidence: true })
                      }
                    >
                      + Log result
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Column 3: Not Doing (Parked & Ruled Out) */}
          <div className="board-column">
            <div className="column-header">
              <div className="column-title-group">
                <h2 className="column-title" style={{ color: "var(--terracotta)" }}>
                  Not Doing
                </h2>
                <span className="slot-counter">
                  {buckets.deferred.length + buckets.rejected.length}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setOmnibar({ tab: "add", status: "deferred" })}
              >
                <Plus size={12} />
                Park / Kill
              </button>
            </div>

            <div className="column-subhead">
              <span>Parked — Conditional Deferrals ({buckets.deferred.length})</span>
            </div>
            {buckets.deferred.map((node) => (
              <article key={node.id} className="card card-deferred">
                <div className="card-top">
                  <span className="short-id">{node.short_id} · PARKED</span>
                  <span className="domain-label">{node.scope ?? node.domain}</span>
                </div>
                <button
                  type="button"
                  className="card-title-btn"
                  onClick={() =>
                    setInspected({ nodeId: node.id, focusEvidence: false })
                  }
                >
                  {node.title}
                </button>
                <p className="card-rationale">{node.rationale}</p>
                {node.revisit_trigger && (
                  <div className="card-callout card-callout-trigger">
                    <strong>Revisit ONLY if:</strong> {node.revisit_trigger}
                  </div>
                )}
              </article>
            ))}

            <div className="column-subhead" style={{ marginTop: 10 }}>
              <span>Ruled Out — Hard Rejections ({buckets.rejected.length})</span>
            </div>
            {buckets.rejected.map((node) => (
              <article key={node.id} className="card card-rejected">
                <div className="card-top">
                  <span className="short-id" style={{ color: "var(--terracotta)" }}>
                    {node.short_id} · RULED OUT
                  </span>
                  <span className="domain-label">{node.domain}</span>
                </div>
                <button
                  type="button"
                  className="card-title-btn"
                  onClick={() =>
                    setInspected({ nodeId: node.id, focusEvidence: false })
                  }
                >
                  {node.title}
                </button>
                <p className="card-rationale">{node.rationale}</p>
                {node.source_quote && (
                  <blockquote className="card-quote">
                    “{node.source_quote}”
                  </blockquote>
                )}
              </article>
            ))}
          </div>
        </section>
      </main>

      {/* ── Zero-Displacement Overlays & Drawers ──────────────────────────── */}
      {showReEntry && data.reEntry && (
        <ReEntryOverlay
          delta={data.reEntry}
          actorName={data.activeActor.displayName}
          busy={busy}
          onAck={handleAckWatermark}
          onCloseWithoutAck={() => setShowReEntry(false)}
          onInspectNode={(nodeId) => {
            setShowReEntry(false);
            setInspected({ nodeId, focusEvidence: false });
          }}
          onOpenReview={(proposalId) => {
            setShowReEntry(false);
            setFocusedProposalId(proposalId ?? null);
            setShowReview(true);
          }}
          onRevertEvent={handleRevertEvent}
        />
      )}

      {showReview && (
        <ReviewDrawer
          project={data.project}
          nodes={data.nodes}
          proposals={data.openProposals}
          focusedProposalId={focusedProposalId}
          busy={busy}
          onClose={() => setShowReview(false)}
          onCommitProposal={handleCommitProposal}
          onRequestCosign={handleRequestCosign}
          onDismissProposal={handleDismissProposal}
          onAddComment={handleAddComment}
          onCopyText={copyText}
        />
      )}

      {pasteModalText !== null && (
        <PasteReduceModal
          initialText={pasteModalText}
          busy={busy}
          onClose={() => setPasteModalText(null)}
          onSubmit={handlePasteReduce}
        />
      )}

      {omnibar && (
        <OmnibarModal
          initialTab={omnibar.tab}
          initialStatus={omnibar.status}
          activeBets={buckets.active}
          busy={busy}
          onClose={() => setOmnibar(null)}
          onCheckIdea={handleCheckIdea}
          onDirectAdd={handleDirectAdd}
        />
      )}

      {inspectedNode && inspected && (
        <CardInspectorModal
          node={inspectedNode}
          initialFocusEvidence={inspected.focusEvidence}
          actorHeader={actorKey}
          busy={busy}
          onClose={() => setInspected(null)}
          onLogEvidence={handleLogEvidence}
          onRevertEvent={handleRevertEvent}
        />
      )}

      {showConnect && (
        <ConnectModal
          slug={data.project.slug}
          trunkVersion={data.project.trunk_version}
          decisionsMarkdown={data.decisionsMarkdown}
          onClose={() => setShowConnect(false)}
          onCopyText={copyText}
        />
      )}

      {toast && (
        <div className="toast-bar" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );
}
