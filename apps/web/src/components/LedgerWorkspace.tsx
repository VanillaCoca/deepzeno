"use client";

import type { DecisionNode, DecisionProposal } from "@zeno/core/browser";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Menu,
  MessageSquare,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Terminal,
  UserPlus,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClientProjectPayload } from "@/lib/client-types";
import { COPY, type Lang, useLang } from "@/lib/i18n";
import { DecisionDrawer, nodeStatusToBucket } from "./DecisionDrawer";
import {
  AgentSyncModal,
  IdentityModal,
  PasteNotesModal,
  SearchCheckModal,
} from "./WorkspaceModals";

function initials(name: string): string {
  const clean = name.trim();
  if (!clean) return "?";
  const parts = clean.split(/[\s(（]+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

interface Props {
  initialData: ClientProjectPayload;
  initialLang: Lang;
}

export function LedgerWorkspace({ initialData, initialLang }: Props) {
  const [data, setData] = useState<ClientProjectPayload>(initialData);
  const { lang, toggleLang } = useLang(initialLang);
  const t = COPY[lang];

  // Navigation & filter state
  const [viewMode, setViewMode] = useState<"all" | "needs_review">("all");
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Selection state (right inspector drawer)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedProposalId, setSelectedProposalId] = useState<string | null>(null);

  // Modals
  const [pasteOpen, setPasteOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [identityOpen, setIdentityOpen] = useState(false);

  // Quiet unread strip state
  const [updatesExpanded, setUpdatesExpanded] = useState(false);
  const [acking, setAcking] = useState(false);

  // Inline goal edit state
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState(initialData.project.core_premise);
  const [savingGoal, setSavingGoal] = useState(false);

  // Inline quick-add inputs for each of the 3 sections
  const [openDraft, setOpenDraft] = useState("");
  const [decidedDraft, setDecidedDraft] = useState("");
  const [notDoingDraft, setNotDoingDraft] = useState("");
  const [submittingBucket, setSubmittingBucket] = useState<string | null>(null);
  const decidedInputRef = useRef<HTMLInputElement>(null);

  // Subtle toast & invite copy state
  const [toast, setToast] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/projects/${encodeURIComponent(data.project.slug)}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const next = (await res.json()) as ClientProjectPayload;
      setData(next);
      setGoalDraft(next.project.core_premise);
    }
  }, [data.project.slug]);

  // Global keyboard shortcuts: Cmd/Ctrl+K for search, Escape to close drawer/modals
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === "Escape") {
        if (searchOpen) setSearchOpen(false);
        else if (pasteOpen) setPasteOpen(false);
        else if (syncOpen) setSyncOpen(false);
        else if (identityOpen) setIdentityOpen(false);
        else if (selectedNodeId || selectedProposalId) {
          setSelectedNodeId(null);
          setSelectedProposalId(null);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchOpen, pasteOpen, syncOpen, identityOpen, selectedNodeId, selectedProposalId]);

  const activeNodes = useMemo(
    () => data.nodes.filter((n) => n.status !== "archived"),
    [data.nodes]
  );

  const openNodes = useMemo(
    () => activeNodes.filter((n) => nodeStatusToBucket(n.status) === "open"),
    [activeNodes]
  );
  const decidedNodes = useMemo(
    () => activeNodes.filter((n) => nodeStatusToBucket(n.status) === "decided"),
    [activeNodes]
  );
  const notDoingNodes = useMemo(
    () => activeNodes.filter((n) => nodeStatusToBucket(n.status) === "not_doing"),
    [activeNodes]
  );

  const concernNodes = useMemo(
    () =>
      activeNodes.filter((n) =>
        (n.approvals ?? []).some((a) => a.stance === "concern")
      ),
    [activeNodes]
  );

  const needsAlignmentCount =
    data.openProposals.length +
    openNodes.length +
    concernNodes.filter((n) => nodeStatusToBucket(n.status) !== "open").length;

  const selectedNode = useMemo(
    () => activeNodes.find((n) => n.id === selectedNodeId) ?? null,
    [activeNodes, selectedNodeId]
  );
  const selectedProposal = useMemo(
    () => data.openProposals.find((p) => p.id === selectedProposalId) ?? null,
    [data.openProposals, selectedProposalId]
  );

  const memberById = useMemo(
    () => new Map(data.members.map((m) => [m.user_id, m])),
    [data.members]
  );

  const unreadDeltaCount = data.reEntry
    ? Math.max(0, data.reEntry.to_version - data.reEntry.from_version)
    : 0;
  const overturnsYourRules = useMemo(
    () => (data.reEntry?.overturns ?? []).filter((o) => o.overturned_your_rule),
    [data.reEntry]
  );
  const hasUnread = Boolean(
    data.reEntry &&
      data.reEntry.should_show &&
      (unreadDeltaCount > 0 || overturnsYourRules.length > 0)
  );

  async function handleQuickAdd(
    bucket: "open" | "decided" | "not_doing",
    rawTitle: string
  ) {
    const clean = rawTitle.trim();
    if (!clean) return;
    setSubmittingBucket(bucket);
    try {
      const status =
        bucket === "open"
          ? "validating"
          : bucket === "not_doing"
            ? "rejected"
            : "confirmed";
      const res = await fetch("/api/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "direct",
          slug: data.project.slug,
          expectedTrunkVersion: data.project.trunk_version,
          payload: {
            status,
            domain: "product",
            title: clean,
            rationale: "",
          },
        }),
      });
      if (res.status === 409) {
        showToast(
          lang === "zh"
            ? "账本刚有新更新，正在刷新后请重试"
            : "Ledger updated concurrently — refreshed"
        );
        await refresh();
        return;
      }
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        showToast(j.message || "Could not add decision.");
        return;
      }
      if (bucket === "open") setOpenDraft("");
      if (bucket === "decided") setDecidedDraft("");
      if (bucket === "not_doing") setNotDoingDraft("");
      await refresh();
      showToast(lang === "zh" ? "已记入账本" : "Added to ledger");
    } finally {
      setSubmittingBucket(null);
    }
  }

  async function handleQuickAgree(node: DecisionNode, e: React.MouseEvent) {
    e.stopPropagation();
    const res = await fetch(`/api/nodes/${encodeURIComponent(node.id)}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug: data.project.slug, stance: "agree" }),
    });
    if (res.ok) {
      await refresh();
    }
  }

  async function handleQuickAcceptProposal(
    prop: DecisionProposal,
    e: React.MouseEvent
  ) {
    e.stopPropagation();
    const res = await fetch("/api/commit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "proposal",
        slug: data.project.slug,
        proposalId: prop.id,
        expectedTrunkVersion: data.project.trunk_version,
      }),
    });
    if (res.ok) {
      await refresh();
      showToast(lang === "zh" ? "已采纳" : "Accepted");
    }
  }

  async function handleQuickDismissProposal(
    prop: DecisionProposal,
    e: React.MouseEvent
  ) {
    e.stopPropagation();
    const res = await fetch(`/api/proposals/${encodeURIComponent(prop.id)}/dismiss`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug: data.project.slug }),
    });
    if (res.ok) {
      await refresh();
      showToast(lang === "zh" ? "已忽略" : "Dismissed");
    }
  }

  async function handleSaveGoal(e: React.FormEvent) {
    e.preventDefault();
    setSavingGoal(true);
    try {
      const res = await fetch("/api/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "premise",
          slug: data.project.slug,
          expectedTrunkVersion: data.project.trunk_version,
          corePremise: goalDraft.trim(),
        }),
      });
      if (res.ok) {
        setEditingGoal(false);
        await refresh();
        showToast(t.actions.saved);
      }
    } finally {
      setSavingGoal(false);
    }
  }

  async function handleAckUnread() {
    setAcking(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(data.project.slug)}/ack`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            trigger: "overlay_dismissed",
            trunkVersion: data.project.trunk_version,
          }),
        }
      );
      if (res.ok) {
        setUpdatesExpanded(false);
        await refresh();
      }
    } finally {
      setAcking(false);
    }
  }

  async function handleRollbackEvent(eventId: number) {
    const res = await fetch("/api/commit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "rollback",
        slug: data.project.slug,
        eventId,
        expectedTrunkVersion: data.project.trunk_version,
      }),
    });
    if (res.ok) {
      await refresh();
      showToast(lang === "zh" ? "已一键回退" : "Reverted cleanly");
    }
  }

  function handleCopyInvite() {
    const code = data.project.invite_code;
    if (!code) return;
    const url = `${window.location.origin}/join/${code}`;
    void navigator.clipboard.writeText(url);
    setCopiedInvite(true);
    showToast(t.nav.copiedInvite);
    setTimeout(() => setCopiedInvite(false), 2000);
  }

  function renderDecisionRow(node: DecisionNode, muted = false) {
    const isSelected = selectedNodeId === node.id;
    const approvals = node.approvals ?? [];
    const agreeCount = approvals.filter((a) => a.stance === "agree").length;
    const concernCount = approvals.filter((a) => a.stance === "concern").length;
    const myStance = approvals.find((a) => a.user_id === data.activeActor.userId)?.stance;
    const commentCount = (node.comments ?? []).length;

    return (
      <div
        key={node.id}
        role="button"
        tabIndex={0}
        onClick={() => {
          setSelectedProposalId(null);
          setSelectedNodeId(node.id);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setSelectedProposalId(null);
            setSelectedNodeId(node.id);
          }
        }}
        className={`group flex items-start justify-between gap-4 px-4 py-3.5 text-left transition-colors cursor-pointer ${
          isSelected
            ? "bg-[#F7F7F4]"
            : "bg-[#FFFFFF] hover:bg-[#FAFAF8]"
        }`}
      >
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          <span className="mt-0.5 w-10 shrink-0 font-mono text-[11px] text-[#9A9891]">
            {node.short_id}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-[14px] leading-snug ${
                  muted
                    ? "font-normal text-[#5C5B57]"
                    : "font-medium text-[#121210]"
                }`}
              >
                {node.title}
              </span>
              {node.needs_review_flag ? (
                <span className="border border-[#B42318]/30 bg-[#FEF3F2] px-1.5 py-0.5 font-mono text-[10px] text-[#B42318]">
                  {lang === "zh" ? "需复核" : "Review"}
                </span>
              ) : null}
            </div>

            {node.rationale ? (
              <p className="mt-1 line-clamp-1 text-[12.5px] leading-relaxed text-[#7A7872]">
                {node.rationale}
              </p>
            ) : null}

            {muted && node.revisit_trigger ? (
              <p className="mt-1 font-mono text-[11px] text-[#7A7872]">
                {lang === "zh" ? "重审条件：" : "Revisit when: "}
                <span className="text-[#5C5B57]">{node.revisit_trigger}</span>
              </p>
            ) : null}
          </div>
        </div>

        {/* Right multiplayer consensus & comment signals */}
        <div className="flex shrink-0 items-center gap-2 pt-0.5">
          {concernCount > 0 ? (
            <span className="inline-flex items-center gap-1 border border-[#B42318]/30 bg-[#FEF3F2] px-2 py-0.5 font-mono text-[10px] text-[#B42318]">
              <AlertTriangle className="h-3 w-3" />
              {concernCount}
            </span>
          ) : null}

          {commentCount > 0 ? (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#9A9891]">
              <MessageSquare className="h-3 w-3" />
              {commentCount}
            </span>
          ) : null}

          <button
            type="button"
            onClick={(e) => void handleQuickAgree(node, e)}
            title={t.actions.agree}
            className={`inline-flex items-center gap-1 border px-2 py-0.5 font-mono text-[11px] transition-colors ${
              myStance === "agree"
                ? "border-[#121210] bg-[#121210] text-[#FFFFFF]"
                : agreeCount > 0
                  ? "border-[#EAEAE5] bg-[#FAFAF8] text-[#5C5B57] hover:border-[#121210] hover:text-[#121210]"
                  : "border-transparent text-[#9A9891] opacity-0 group-hover:opacity-100 hover:border-[#D8D7D0] hover:text-[#121210]"
            }`}
          >
            <Check className="h-3 w-3" />
            <span>
              {agreeCount > 0 ? `${agreeCount}/${data.members.length}` : t.actions.agree}
            </span>
          </button>
        </div>
      </div>
    );
  }

  function renderSidebarContent() {
    return (
      <div className="flex h-full flex-col justify-between">
        <div>
          {/* Brand + Lang */}
          <div className="flex items-center justify-between border-b border-[#EAEAE5] px-4 py-3.5">
            <Link
              href="/"
              className="flex items-center gap-2 text-[14px] font-semibold tracking-tight text-[#121210]"
            >
              <span className="inline-block h-2 w-2 bg-[#121210]" />
              Zeno
            </Link>
            <button
              type="button"
              onClick={toggleLang}
              className="border border-[#EAEAE5] px-2 py-0.5 font-mono text-[10px] text-[#5C5B57] transition-colors hover:border-[#121210] hover:text-[#121210]"
            >
              {lang === "en" ? "中文" : "EN"}
            </button>
          </div>

          {/* Workspace Switcher */}
          <div className="relative border-b border-[#EAEAE5] p-3">
            <button
              type="button"
              onClick={() => setSwitcherOpen((v) => !v)}
              className="flex w-full items-center justify-between border border-[#EAEAE5] bg-[#FAFAF8] px-3 py-2 text-left text-[13px] font-medium text-[#121210] hover:border-[#121210]"
            >
              <span className="truncate">{data.project.name}</span>
              <ChevronDown className="ml-2 h-3.5 w-3.5 shrink-0 text-[#7A7872]" />
            </button>

            {switcherOpen ? (
              <div className="absolute left-3 right-3 top-[52px] z-30 border border-[#121210]/15 bg-[#FFFFFF] shadow-lg">
                <div className="max-h-56 divide-y divide-[#EAEAE5] overflow-y-auto">
                  {data.projects.map((p) => (
                    <Link
                      key={p.id}
                      href={`/${p.slug}`}
                      onClick={() => {
                        setSwitcherOpen(false);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex items-center justify-between px-3 py-2.5 text-[12.5px] transition-colors hover:bg-[#FAFAF8] ${
                        p.slug === data.project.slug
                          ? "font-semibold text-[#121210]"
                          : "text-[#5C5B57]"
                      }`}
                    >
                      <span className="truncate">{p.name}</span>
                      {p.slug === data.project.slug ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#121210]" />
                      ) : null}
                    </Link>
                  ))}
                </div>
                <Link
                  href="/new"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center gap-2 border-t border-[#EAEAE5] bg-[#FAFAF8] px-3 py-2.5 text-[12px] font-medium text-[#121210] hover:bg-[#F0F0EB]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t.nav.newProject}
                </Link>
              </div>
            ) : null}
          </div>

          {/* Primary Navigation */}
          <nav className="p-3 space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setViewMode("all");
                setMobileMenuOpen(false);
              }}
              className={`flex w-full items-center justify-between px-3 py-2 text-[13px] transition-colors ${
                viewMode === "all"
                  ? "bg-[#121210] font-medium text-[#FFFFFF]"
                  : "text-[#5C5B57] hover:bg-[#F7F7F4] hover:text-[#121210]"
              }`}
            >
              <span>{t.nav.ledger}</span>
              <span
                className={`font-mono text-[11px] ${
                  viewMode === "all" ? "text-[#FFFFFF]/70" : "text-[#9A9891]"
                }`}
              >
                {activeNodes.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode("needs_review");
                setMobileMenuOpen(false);
              }}
              className={`flex w-full items-center justify-between px-3 py-2 text-[13px] transition-colors ${
                viewMode === "needs_review"
                  ? "bg-[#121210] font-medium text-[#FFFFFF]"
                  : "text-[#5C5B57] hover:bg-[#F7F7F4] hover:text-[#121210]"
              }`}
            >
              <span>{t.nav.needsReview}</span>
              {needsAlignmentCount > 0 ? (
                <span
                  className={`px-1.5 py-0.5 font-mono text-[10px] ${
                    viewMode === "needs_review"
                      ? "bg-[#FFFFFF] text-[#121210]"
                      : "bg-[#FEF3F2] text-[#B42318]"
                  }`}
                >
                  {needsAlignmentCount}
                </span>
              ) : (
                <span className="font-mono text-[11px] text-[#9A9891]">0</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setSyncOpen(true);
                setMobileMenuOpen(false);
              }}
              className="flex w-full items-center justify-between px-3 py-2 text-[13px] text-[#5C5B57] transition-colors hover:bg-[#F7F7F4] hover:text-[#121210]"
            >
              <span className="inline-flex items-center gap-2">
                <Terminal className="h-3.5 w-3.5" />
                {t.nav.agentSync}
              </span>
              <span className="font-mono text-[10px] text-[#9A9891]">MCP</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSearchOpen(true);
                setMobileMenuOpen(false);
              }}
              className="flex w-full items-center justify-between px-3 py-2 text-[13px] text-[#5C5B57] transition-colors hover:bg-[#F7F7F4] hover:text-[#121210]"
            >
              <span className="inline-flex items-center gap-2">
                <Search className="h-3.5 w-3.5" />
                {t.nav.search}
              </span>
              <kbd className="font-mono text-[10px] text-[#9A9891]">⌘K</kbd>
            </button>
          </nav>
        </div>

        {/* Bottom Team & Multiplayer Identity */}
        <div className="border-t border-[#EAEAE5] p-3 space-y-3">
          <div>
            <div className="flex items-center justify-between px-1">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7872]">
                {t.nav.team} ({data.members.length})
              </span>
              {data.project.invite_code ? (
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex items-center gap-1 font-mono text-[10px] text-[#121210] underline-offset-4 hover:underline"
                >
                  {copiedInvite ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <UserPlus className="h-3 w-3" />
                  )}
                  {t.nav.invite}
                </button>
              ) : null}
            </div>

            <div className="mt-2 space-y-1">
              {data.members.slice(0, 6).map((m) => (
                <div
                  key={m.user_id}
                  className="flex items-center gap-2 px-1 py-0.5 text-[12px] text-[#5C5B57]"
                >
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center border border-[#EAEAE5] bg-[#FAFAF8] font-mono text-[9px] font-medium text-[#121210]">
                    {initials(m.display_name)}
                  </span>
                  <span className="truncate">{m.display_name}</span>
                  {m.user_id === data.activeActor.userId ? (
                    <span className="ml-auto font-mono text-[9px] uppercase text-[#9A9891]">
                      {lang === "zh" ? "你" : "you"}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setIdentityOpen(true);
              setMobileMenuOpen(false);
            }}
            className="flex w-full items-center justify-between border border-[#EAEAE5] bg-[#FAFAF8] px-3 py-2 text-left transition-colors hover:border-[#121210]"
          >
            <div className="min-w-0">
              <div className="truncate text-[12px] font-medium text-[#121210]">
                {data.activeActor.displayName}
              </div>
              <div className="font-mono text-[10px] text-[#7A7872]">
                {t.nav.switchOrRename}
              </div>
            </div>
            <Pencil className="ml-2 h-3 w-3 shrink-0 text-[#7A7872]" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F7F7F4] text-[#121210] selection:bg-[#121210] selection:text-[#FFFFFF]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-[248px] shrink-0 border-r border-[#EAEAE5] bg-[#FFFFFF] lg:block">
        <div className="sticky top-0 h-screen">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-50 flex bg-[#121210]/30 lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="h-full w-[268px] border-r border-[#EAEAE5] bg-[#FFFFFF]">
            {renderSidebarContent()}
          </div>
        </div>
      ) : null}

      {/* Main Ledger Canvas */}
      <main
        className={`flex-1 transition-all ${
          selectedNode || selectedProposal ? "xl:pr-[460px]" : ""
        }`}
      >
        {/* Mobile Top Header */}
        <div className="flex items-center justify-between border-b border-[#EAEAE5] bg-[#FFFFFF] px-4 py-3 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="inline-flex items-center gap-2 text-[13px] font-medium text-[#121210]"
          >
            <Menu className="h-4 w-4" />
            {data.project.name}
          </button>
          <div className="flex items-center gap-2">
            {data.project.invite_code ? (
              <button
                type="button"
                onClick={handleCopyInvite}
                className="border border-[#EAEAE5] px-2.5 py-1 text-[11px]"
              >
                {t.nav.invite}
              </button>
            ) : null}
            <button
              type="button"
              onClick={toggleLang}
              className="border border-[#EAEAE5] px-2 py-1 font-mono text-[10px]"
            >
              {lang === "en" ? "中文" : "EN"}
            </button>
          </div>
        </div>

        <div className="mx-auto max-w-[840px] px-4 py-8 sm:px-8 sm:py-10">
          {/* Non-member gentle join notice (for non-demo projects) */}
          {!data.isMember &&
          data.project.slug !== "zeno-demo" &&
          data.project.invite_code ? (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border border-[#121210] bg-[#FFFFFF] px-4 py-3 text-[13px]">
              <span>
                {lang === "zh"
                  ? "你正在以访客身份浏览此账本。加入团队后即可编辑、表态和评论。"
                  : "You’re viewing this ledger as a guest. Join the team to vote, comment, and edit."}
              </span>
              <Link
                href={`/join/${data.project.invite_code}`}
                className="bg-[#121210] px-3.5 py-1.5 text-[12px] font-medium text-[#FFFFFF]"
              >
                {lang === "zh" ? "加入团队" : "Join workspace"}
              </Link>
            </div>
          ) : null}

          {/* Project Header Sheet */}
          <header className="relative border border-[#EAEAE5] bg-[#FFFFFF] px-6 py-6 sm:px-8 sm:py-7">
            <span aria-hidden className="pointer-events-none absolute -left-[5px] -top-[5px] font-mono text-[10px] leading-none text-[#121210]/30">+</span>
            <span aria-hidden className="pointer-events-none absolute -right-[5px] -top-[5px] font-mono text-[10px] leading-none text-[#121210]/30">+</span>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-mono text-[11px] text-[#7A7872]">
                <span>/{data.project.slug}</span>
                <span>·</span>
                <span>v{data.project.trunk_version}</span>
                <span>·</span>
                <span>
                  {activeNodes.length}{" "}
                  {lang === "zh" ? "条决策" : "decisions"}
                </span>
              </div>
              {data.project.invite_code ? (
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex items-center gap-1.5 border border-[#EAEAE5] px-2.5 py-1 font-mono text-[11px] text-[#5C5B57] transition-colors hover:border-[#121210] hover:text-[#121210]"
                >
                  {copiedInvite ? (
                    <Check className="h-3 w-3 text-[#121210]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedInvite ? t.nav.copiedInvite : t.nav.invite}
                </button>
              ) : null}
            </div>

            <h1 className="mt-2.5 text-[26px] font-semibold leading-tight tracking-[-0.025em] sm:text-[30px]">
              {data.project.name}
            </h1>

            {/* Inline-editable 1-line Direction */}
            {editingGoal ? (
              <form onSubmit={handleSaveGoal} className="mt-3 space-y-2">
                <textarea
                  rows={2}
                  autoFocus
                  value={goalDraft}
                  onChange={(e) => setGoalDraft(e.target.value)}
                  className="w-full resize-none border border-[#121210] bg-[#FAFAF8] px-3 py-2 text-[13.5px] leading-relaxed text-[#121210] focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingGoal}
                    className="bg-[#121210] px-3 py-1 text-[12px] font-medium text-[#FFFFFF]"
                  >
                    {savingGoal ? t.actions.saving : t.actions.save}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingGoal(false);
                      setGoalDraft(data.project.core_premise);
                    }}
                    className="border border-[#EAEAE5] px-3 py-1 text-[12px] text-[#5C5B57]"
                  >
                    {t.actions.cancel}
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setEditingGoal(true)}
                className="group mt-2.5 block w-full text-left"
              >
                <p className="text-[13.5px] leading-relaxed text-[#5C5B57] group-hover:text-[#121210]">
                  {data.project.core_premise ||
                    (lang === "zh"
                      ? "点击添加一句话团队目标或产品边界…"
                      : "Click to add a one-line direction for your team & AI…")}
                  <Pencil className="ml-2 inline h-3 w-3 opacity-0 transition-opacity group-hover:opacity-60" />
                </p>
              </button>
            )}

            {/* Calm Action Bar */}
            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#EAEAE5] pt-4">
              <button
                type="button"
                onClick={() => {
                  setViewMode("all");
                  decidedInputRef.current?.focus();
                  decidedInputRef.current?.scrollIntoView({
                    behavior: "smooth",
                    block: "center",
                  });
                }}
                className="inline-flex items-center gap-1.5 bg-[#121210] px-3.5 py-2 text-[12.5px] font-medium text-[#FFFFFF] transition-opacity hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.actions.newDecision}
              </button>

              <button
                type="button"
                onClick={() => setPasteOpen(true)}
                className="inline-flex items-center gap-1.5 border border-[#D8D7D0] bg-[#FFFFFF] px-3.5 py-2 text-[12.5px] text-[#121210] transition-colors hover:border-[#121210]"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                {t.actions.pasteNotes}
              </button>

              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="inline-flex items-center gap-1.5 border border-[#EAEAE5] bg-[#FAFAF8] px-3.5 py-2 text-[12.5px] text-[#5C5B57] transition-colors hover:border-[#121210] hover:text-[#121210]"
              >
                <Search className="h-3.5 w-3.5" />
                {t.actions.checkIdea}
                <kbd className="ml-1 font-mono text-[10px] text-[#9A9891]">⌘K</kbd>
              </button>

              <button
                type="button"
                onClick={() => setSyncOpen(true)}
                className="ml-auto inline-flex items-center gap-1.5 border border-[#EAEAE5] bg-[#FFFFFF] px-3 py-2 font-mono text-[11px] text-[#5C5B57] transition-colors hover:border-[#121210] hover:text-[#121210]"
              >
                <Terminal className="h-3.5 w-3.5" />
                {t.nav.agentSync}
              </button>
            </div>
          </header>

          {/* Quiet Non-Blocking 1-Line Unread Strip */}
          {hasUnread && data.reEntry ? (
            <div className="mt-4 border border-[#EAEAE5] bg-[#FFFFFF]">
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[12.5px]">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`h-2 w-2 shrink-0 ${
                      overturnsYourRules.length > 0
                        ? "bg-[#B42318]"
                        : "bg-[#121210]"
                    }`}
                  />
                  <span className="font-medium text-[#121210]">
                    {unreadDeltaCount === 1
                      ? t.unread.updatesSingle
                      : t.unread.updatesPlural(unreadDeltaCount)}
                  </span>
                  {overturnsYourRules.length > 0 ? (
                    <span className="text-[#B42318]">
                      · {t.unread.overturnedYou}
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setUpdatesExpanded((v) => !v)}
                    className="font-mono text-[11px] text-[#121210] underline-offset-4 hover:underline"
                  >
                    {updatesExpanded ? t.actions.hideChanges : t.actions.viewChanges}
                  </button>
                  <button
                    type="button"
                    disabled={acking}
                    onClick={() => void handleAckUnread()}
                    className="border border-[#EAEAE5] px-2.5 py-1 font-mono text-[11px] text-[#5C5B57] hover:border-[#121210] hover:text-[#121210]"
                  >
                    {t.actions.markRead}
                  </button>
                </div>
              </div>

              {updatesExpanded ? (
                <div className="divide-y divide-[#EAEAE5] border-t border-[#EAEAE5] bg-[#FAFAF8]">
                  {[
                    ...data.reEntry.overturns.map((o) => ({
                      event_id: o.event_id,
                      trunk_version: o.trunk_version,
                      actor_name: o.actor_name,
                      change_summary: o.change_summary,
                    })),
                    ...data.reEntry.other_changes.filter(
                      (c) =>
                        !data.reEntry?.overturns.some(
                          (o) => o.event_id === c.event_id
                        )
                    ),
                  ].map((item) => (
                    <div
                      key={item.event_id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-[12.5px]"
                    >
                      <div className="min-w-0">
                        <span className="mr-2 font-mono text-[10px] text-[#7A7872]">
                          v{item.trunk_version}
                        </span>
                        <span className="font-medium text-[#121210]">
                          {item.actor_name}
                        </span>{" "}
                        <span className="text-[#5C5B57]">{item.change_summary}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRollbackEvent(item.event_id)}
                        className="inline-flex items-center gap-1 border border-[#D8D7D0] bg-[#FFFFFF] px-2 py-1 font-mono text-[10px] text-[#121210] hover:border-[#121210]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        {t.actions.revert}
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* ================================================================
              SECTION 01 · OPEN / NEEDS ALIGNMENT
             ================================================================ */}
          <section className="mt-8">
            <div className="mb-2.5 flex items-baseline justify-between px-1">
              <div className="flex items-baseline gap-2.5">
                <span className="font-mono text-[11px] text-[#9A9891]">01</span>
                <h2 className="text-[14px] font-semibold tracking-tight text-[#121210]">
                  {t.sections.openTitle}
                </h2>
                <span className="text-[12px] text-[#7A7872]">
                  {t.sections.openHint}
                </span>
              </div>
              <span className="font-mono text-[11px] text-[#9A9891]">
                {data.openProposals.length + openNodes.length}
              </span>
            </div>

            <div className="divide-y divide-[#EAEAE5] border border-[#EAEAE5] bg-[#FFFFFF]">
              {/* Open proposals from teammates or AI */}
              {data.openProposals.map((prop) => {
                const target = prop.target_node_id
                  ? activeNodes.find((n) => n.id === prop.target_node_id) ?? null
                  : null;
                const proposer =
                  (prop.proposed_by_user_id &&
                    memberById.get(prop.proposed_by_user_id)?.display_name) ||
                  "AI Agent";
                const isSelected = selectedProposalId === prop.id;
                const heading =
                  prop.proposed_patch.title ?? target?.title ?? "Proposed update";

                return (
                  <div
                    key={prop.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedNodeId(null);
                      setSelectedProposalId(prop.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedNodeId(null);
                        setSelectedProposalId(prop.id);
                      }
                    }}
                    className={`flex flex-wrap items-start justify-between gap-4 border-l-2 border-l-[#B42318] px-4 py-3.5 text-left transition-colors cursor-pointer ${
                      isSelected ? "bg-[#F7F7F4]" : "bg-[#FFFFFF] hover:bg-[#FAFAF8]"
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span className="mt-0.5 shrink-0 font-mono text-[10px] uppercase tracking-wide text-[#B42318]">
                        {target ? target.short_id : "NEW"}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[14px] font-medium leading-snug text-[#121210]">
                          {heading}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#7A7872]">
                          <span>{proposer}</span>
                          {prop.comments.length > 0 ? (
                            <span>· {prop.comments.length} {lang === "zh" ? "条讨论" : "comments"}</span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedNodeId(null);
                          setSelectedProposalId(prop.id);
                        }}
                        className="border border-[#EAEAE5] bg-[#FFFFFF] px-2.5 py-1 text-[11.5px] text-[#5C5B57] hover:border-[#121210] hover:text-[#121210]"
                      >
                        {t.actions.reviewDiff}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => void handleQuickAcceptProposal(prop, e)}
                        className="bg-[#121210] px-2.5 py-1 text-[11.5px] font-medium text-[#FFFFFF] hover:opacity-90"
                      >
                        {t.actions.accept}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => void handleQuickDismissProposal(prop, e)}
                        aria-label={t.actions.dismiss}
                        className="inline-flex h-7 w-7 items-center justify-center text-[#9A9891] hover:text-[#121210]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Open / Validating items */}
              {openNodes.map((n) => renderDecisionRow(n, false))}

              {/* In Needs Alignment mode, also surface any Decided/NotDoing item with an active Concern */}
              {viewMode === "needs_review"
                ? concernNodes
                    .filter((n) => nodeStatusToBucket(n.status) !== "open")
                    .map((n) => renderDecisionRow(n, false))
                : null}

              {data.openProposals.length === 0 && openNodes.length === 0 ? (
                <div className="px-4 py-4 text-[13px] text-[#9A9891]">
                  {t.sections.emptyOpen}
                </div>
              ) : null}

              {/* Inline 1-line Quick Add */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleQuickAdd("open", openDraft);
                }}
                className="flex items-center gap-3 bg-[#FAFAF8] px-4 py-2.5"
              >
                <Plus className="h-3.5 w-3.5 shrink-0 text-[#9A9891]" />
                <input
                  type="text"
                  value={openDraft}
                  disabled={submittingBucket === "open"}
                  onChange={(e) => setOpenDraft(e.target.value)}
                  placeholder={t.sections.addOpenPlaceholder}
                  className="flex-1 bg-transparent text-[13px] text-[#121210] placeholder:text-[#9A9891] focus:outline-none"
                />
                {openDraft.trim() ? (
                  <button
                    type="submit"
                    disabled={submittingBucket === "open"}
                    className="bg-[#121210] px-2.5 py-1 text-[11px] font-medium text-[#FFFFFF]"
                  >
                    {t.actions.save}
                  </button>
                ) : null}
              </form>
            </div>
          </section>

          {/* ================================================================
              SECTION 02 · DECIDED
             ================================================================ */}
          {viewMode === "all" ? (
            <section className="mt-9">
              <div className="mb-2.5 flex items-baseline justify-between px-1">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono text-[11px] text-[#9A9891]">02</span>
                  <h2 className="text-[14px] font-semibold tracking-tight text-[#121210]">
                    {t.sections.decidedTitle}
                  </h2>
                  <span className="text-[12px] text-[#7A7872]">
                    {t.sections.decidedHint}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[#9A9891]">
                  {decidedNodes.length}
                </span>
              </div>

              <div className="divide-y divide-[#EAEAE5] border border-[#EAEAE5] bg-[#FFFFFF]">
                {decidedNodes.length > 0 ? (
                  decidedNodes.map((n) => renderDecisionRow(n, false))
                ) : (
                  <div className="px-4 py-5 text-[13px] text-[#9A9891]">
                    {t.sections.emptyDecided}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleQuickAdd("decided", decidedDraft);
                  }}
                  className="flex items-center gap-3 bg-[#FAFAF8] px-4 py-2.5"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0 text-[#9A9891]" />
                  <input
                    ref={decidedInputRef}
                    type="text"
                    value={decidedDraft}
                    disabled={submittingBucket === "decided"}
                    onChange={(e) => setDecidedDraft(e.target.value)}
                    placeholder={t.sections.addDecidedPlaceholder}
                    className="flex-1 bg-transparent text-[13px] text-[#121210] placeholder:text-[#9A9891] focus:outline-none"
                  />
                  {decidedDraft.trim() ? (
                    <button
                      type="submit"
                      disabled={submittingBucket === "decided"}
                      className="bg-[#121210] px-2.5 py-1 text-[11px] font-medium text-[#FFFFFF]"
                    >
                      {t.actions.save}
                    </button>
                  ) : null}
                </form>
              </div>
            </section>
          ) : null}

          {/* ================================================================
              SECTION 03 · NOT DOING
             ================================================================ */}
          {viewMode === "all" ? (
            <section className="mt-9 pb-16">
              <div className="mb-2.5 flex items-baseline justify-between px-1">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono text-[11px] text-[#9A9891]">03</span>
                  <h2 className="text-[14px] font-semibold tracking-tight text-[#121210]">
                    {t.sections.notDoingTitle}
                  </h2>
                  <span className="text-[12px] text-[#7A7872]">
                    {t.sections.notDoingHint}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[#9A9891]">
                  {notDoingNodes.length}
                </span>
              </div>

              <div className="divide-y divide-[#EAEAE5] border border-[#EAEAE5] bg-[#FFFFFF]">
                {notDoingNodes.length > 0 ? (
                  notDoingNodes.map((n) => renderDecisionRow(n, true))
                ) : (
                  <div className="px-4 py-5 text-[13px] text-[#9A9891]">
                    {t.sections.emptyNotDoing}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleQuickAdd("not_doing", notDoingDraft);
                  }}
                  className="flex items-center gap-3 bg-[#FAFAF8] px-4 py-2.5"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0 text-[#9A9891]" />
                  <input
                    type="text"
                    value={notDoingDraft}
                    disabled={submittingBucket === "not_doing"}
                    onChange={(e) => setNotDoingDraft(e.target.value)}
                    placeholder={t.sections.addNotDoingPlaceholder}
                    className="flex-1 bg-transparent text-[13px] text-[#121210] placeholder:text-[#9A9891] focus:outline-none"
                  />
                  {notDoingDraft.trim() ? (
                    <button
                      type="submit"
                      disabled={submittingBucket === "not_doing"}
                      className="bg-[#121210] px-2.5 py-1 text-[11px] font-medium text-[#FFFFFF]"
                    >
                      {t.actions.save}
                    </button>
                  ) : null}
                </form>
              </div>
            </section>
          ) : null}
        </div>
      </main>

      {/* Right Decision / Proposal Inspector Drawer */}
      <DecisionDrawer
        lang={lang}
        slug={data.project.slug}
        trunkVersion={data.project.trunk_version}
        actor={data.activeActor}
        members={data.members}
        nodes={activeNodes}
        selectedNode={selectedNode}
        selectedProposal={selectedProposal}
        onClose={() => {
          setSelectedNodeId(null);
          setSelectedProposalId(null);
        }}
        onRefresh={refresh}
        onToast={showToast}
      />

      {/* Clean Focused Modals */}
      <PasteNotesModal
        open={pasteOpen}
        lang={lang}
        slug={data.project.slug}
        trunkVersion={data.project.trunk_version}
        onClose={() => setPasteOpen(false)}
        onRefresh={refresh}
        onToast={showToast}
      />

      <SearchCheckModal
        open={searchOpen}
        lang={lang}
        nodes={activeNodes}
        onClose={() => setSearchOpen(false)}
        onSelectNode={(n) => {
          setSelectedProposalId(null);
          setSelectedNodeId(n.id);
        }}
        onQuickAddOpen={async (title) => {
          await handleQuickAdd("open", title);
        }}
      />

      <AgentSyncModal
        open={syncOpen}
        lang={lang}
        slug={data.project.slug}
        decisionsMarkdown={data.decisionsMarkdown}
        onClose={() => setSyncOpen(false)}
      />

      <IdentityModal
        open={identityOpen}
        lang={lang}
        slug={data.project.slug}
        inviteCode={data.project.invite_code ?? null}
        actor={data.activeActor}
        isDemoWorkspace={data.project.slug === "zeno-demo"}
        onClose={() => setIdentityOpen(false)}
        onRefresh={refresh}
        onToast={showToast}
      />

      {/* Quiet Toast */}
      {toast ? (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 border border-[#121210] bg-[#121210] px-4 py-2 font-mono text-[12px] text-[#FFFFFF] shadow-lg"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
