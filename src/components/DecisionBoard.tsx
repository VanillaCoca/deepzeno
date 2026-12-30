"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  CornerDownLeft,
  Cpu,
  History,
  Link2,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import { DEMO_USERS } from "@/lib/demo-seed";
import { getCopy, type Lang } from "@/lib/i18n";
import { findConflictMatches, searchDecisions } from "@/lib/search";
import {
  formatDecisionCode,
  type Actor,
  type Board,
  type BoardActivity,
  type BoardData,
  type BoardSummary,
  type Decision,
  type DecisionCategory,
  type DecisionStatus,
  type VoteStance,
} from "@/lib/types";
import { ActivityDrawer } from "./ActivityDrawer";
import { BrandMark, LangToggle } from "./BrandMark";
import {
  copyToClipboard,
  getAvatarTone,
  getInitials,
  getShortName,
  parseBulkLines,
  parseErrorMessage,
  setLangCookie,
} from "./client-utils";
import {
  DecisionInspector,
  type DecisionUpdatePayload,
} from "./DecisionInspector";
import { NewBoardModal } from "./NewBoardModal";
import { SyncAiModal } from "./SyncAiModal";

type SyncState = "live" | "syncing" | "offline";

interface ToastMessage {
  id: number;
  tone: "info" | "error" | "undo";
  text: string;
  undoDecisionId?: string;
}

const POLL_INTERVAL_MS = 3000;

export function DecisionBoard({
  initialData,
  initialActor,
  initialBoards,
  initialLang,
  isDemo,
}: {
  initialData: BoardData;
  initialActor: Actor;
  initialBoards: BoardSummary[];
  initialLang: Lang;
  isDemo: boolean;
}) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const t = getCopy(lang);

  const [data, setData] = useState<BoardData>(initialData);
  const [actor, setActor] = useState<Actor>(initialActor);
  const [boards, setBoards] = useState<BoardSummary[]>(initialBoards);
  const [syncState, setSyncState] = useState<SyncState>("live");

  // Navigation / Popover / Modal states
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [identityOpen, setIdentityOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [newBoardOpen, setNewBoardOpen] = useState(false);
  const [selectedDecisionId, setSelectedDecisionId] = useState<string | null>(null);

  // Header inline edit (protected by ref so background polls NEVER clobber typing!)
  const [editingHeader, setEditingHeader] = useState(false);
  const [headerNameDraft, setHeaderNameDraft] = useState(initialData.board.name);
  const [headerStarDraft, setHeaderStarDraft] = useState(initialData.board.north_star);
  const [savingHeader, setSavingHeader] = useState(false);
  const isEditingHeaderRef = useRef(false);

  // Identity rename form
  const [nameDraft, setNameDraft] = useState(initialActor.displayName);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [switchingPreset, setSwitchingPreset] = useState<string | null>(null);

  // Search
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Quick Capture
  const [captureText, setCaptureText] = useState("");
  const [captureStatus, setCaptureStatus] = useState<DecisionStatus>("open");
  const [submittingCapture, setSubmittingCapture] = useState(false);

  // Invite copy flash
  const [inviteCopied, setInviteCopied] = useState(false);

  // Subtle highlight flash for remotely updated cards
  const [flashedCardIds, setFlashedCardIds] = useState<Set<string>>(new Set());

  // Toast / Undo toast
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Refs for safe polling and outside-click dismissal
  const boardVersionRef = useRef(initialData.board.version);
  const pollInFlightRef = useRef(false);
  const lastLocalMutationAtRef = useRef(0);
  const switcherRef = useRef<HTMLDivElement | null>(null);
  const identityRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    boardVersionRef.current = data.board.version;
  }, [data.board.version]);

  useEffect(() => {
    isEditingHeaderRef.current = editingHeader;
  }, [editingHeader]);

  useEffect(() => {
    setNameDraft(actor.displayName);
  }, [actor.displayName]);

  const showToast = useCallback(
    (
      tone: ToastMessage["tone"],
      text: string,
      options?: { durationMs?: number; undoDecisionId?: string },
    ) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      const id = Date.now();
      setToast({ id, tone, text, undoDecisionId: options?.undoDecisionId });
      const duration = options?.durationMs ?? (tone === "undo" ? 6000 : tone === "error" ? 4500 : 2400);
      toastTimerRef.current = window.setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
        toastTimerRef.current = null;
      }, duration);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleLangChange = useCallback((next: Lang) => {
    setLang(next);
    setLangCookie(next);
  }, []);

  // Global keyboard shortcuts (Cmd/Ctrl+K focuses search, Esc closes popovers)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (e.key === "Escape") {
        if (switcherOpen) setSwitcherOpen(false);
        if (identityOpen) setIdentityOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [identityOpen, switcherOpen]);

  // Outside-click dismissal for Board Switcher and Identity Popover
  useEffect(() => {
    if (!switcherOpen && !identityOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (switcherOpen && switcherRef.current && !switcherRef.current.contains(target)) {
        setSwitcherOpen(false);
      }
      if (identityOpen && identityRef.current && !identityRef.current.contains(target)) {
        setIdentityOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [identityOpen, switcherOpen]);

  // Fetch latest board state (used by 3s poll, focus/visibilitychange, and post-revert sync)
  const syncBoardFromServer = useCallback(
    async (options?: { forceFull?: boolean; silent?: boolean }) => {
      if (pollInFlightRef.current) return;
      if (!options?.forceFull && typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }

      pollInFlightRef.current = true;
      const slug = data.board.slug;
      const query = options?.forceFull
        ? ""
        : `?sinceVersion=${encodeURIComponent(String(boardVersionRef.current))}`;

      try {
        const res = await fetch(`/api/boards/${encodeURIComponent(slug)}${query}`, {
          method: "GET",
          cache: "no-store",
        });

        if (res.status === 304) {
          setSyncState("live");
          return;
        }

        if (!res.ok) {
          if (res.status >= 500 || res.status === 0) {
            setSyncState("offline");
          }
          if (!options?.silent) {
            const msg = await parseErrorMessage(res, t.errors.generic);
            showToast("error", msg);
          }
          return;
        }

        const payload = (await res.json()) as BoardData & {
          actor?: Actor;
          boards?: BoardSummary[];
        };

        setSyncState("live");

        setData((prev) => {
          const prevVersion = prev.board.version;
          const prevById = new Map(prev.decisions.map((d) => [d.id, d.updated_at]));
          const changedIds = new Set<string>();
          for (const d of payload.decisions) {
            if (prevById.get(d.id) !== d.updated_at) {
              changedIds.add(d.id);
            }
          }

          const isExternalUpdate =
            payload.board.version > prevVersion &&
            Date.now() - lastLocalMutationAtRef.current > 1800;

          if (isExternalUpdate && !options?.forceFull) {
            if (changedIds.size > 0) {
              setFlashedCardIds(changedIds);
              window.setTimeout(() => setFlashedCardIds(new Set()), 1500);
            }
            showToast("info", t.board.updatedByTeammate, { durationMs: 2200 });
          }

          // Protect in-progress header edits from poll clobbering
          if (!isEditingHeaderRef.current) {
            setHeaderNameDraft(payload.board.name);
            setHeaderStarDraft(payload.board.north_star);
          }

          return {
            board: payload.board,
            members: payload.members,
            decisions: payload.decisions,
            activities: payload.activities,
          };
        });

        if (Array.isArray(payload.boards)) {
          setBoards(payload.boards);
        }
        if (payload.actor) {
          setActor(payload.actor);
        }
      } catch {
        setSyncState("offline");
      } finally {
        pollInFlightRef.current = false;
      }
    },
    [data.board.slug, showToast, t.board.updatedByTeammate, t.errors.generic],
  );

  // Real Live Multiplayer Polling: 3s interval when tab visible + immediate refresh on focus/visibilitychange
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncBoardFromServer({ silent: true });
      }
    }, POLL_INTERVAL_MS);

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void syncBoardFromServer({ silent: true });
      }
    };

    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [syncBoardFromServer]);

  // Helper to mark local mutation timestamp & merge returned board/decision cleanly
  const mergeBoardDecisionResponse = useCallback(
    (
      nextBoard: Board,
      nextDecision: Decision,
      returnedActor?: Actor,
    ) => {
      lastLocalMutationAtRef.current = Date.now();
      boardVersionRef.current = nextBoard.version;
      setData((prev) => {
        const exists = prev.decisions.some((d) => d.id === nextDecision.id);
        const decisions = exists
          ? prev.decisions.map((d) => (d.id === nextDecision.id ? nextDecision : d))
          : [...prev.decisions, nextDecision];
        return {
          ...prev,
          board: nextBoard,
          decisions,
        };
      });
      if (returnedActor) {
        setActor(returnedActor);
      }
    },
    [],
  );

  // Invite link copy
  const handleCopyInvite = async () => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/join/${data.board.invite_code}`;
    const ok = await copyToClipboard(url);
    if (ok) {
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 1800);
    } else {
      showToast("error", t.errors.copyFailed);
    }
  };

  // Demo persona switch
  const handleDemoPreset = async (preset: "lin" | "chen" | "maya") => {
    if (switchingPreset) return;
    setSwitchingPreset(preset);
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset }),
      });
      if (!res.ok) {
        const msg = await parseErrorMessage(res, t.errors.generic);
        showToast("error", msg);
        return;
      }
      const payload = (await res.json()) as { actor?: Actor };
      if (payload.actor) {
        setActor(payload.actor);
      }
    } catch {
      showToast("error", t.errors.network);
    } finally {
      setSwitchingPreset(null);
    }
  };

  // Update display name in Identity Popover
  const handleSaveIdentity = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (!trimmed || savingIdentity) return;

    setSavingIdentity(true);
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: trimmed, slug: data.board.slug }),
      });
      if (!res.ok) {
        const msg = await parseErrorMessage(res, t.errors.generic);
        showToast("error", msg);
        return;
      }
      const payload = (await res.json()) as { actor?: Actor };
      if (payload.actor) {
        setActor(payload.actor);
      }
      setIdentityOpen(false);
      void syncBoardFromServer({ forceFull: true, silent: true });
    } catch {
      showToast("error", t.errors.network);
    } finally {
      setSavingIdentity(false);
    }
  };

  // Inline Board Header Save (Title + North Star)
  const handleStartEditHeader = () => {
    setHeaderNameDraft(data.board.name);
    setHeaderStarDraft(data.board.north_star);
    setEditingHeader(true);
  };

  const handleCancelEditHeader = () => {
    setHeaderNameDraft(data.board.name);
    setHeaderStarDraft(data.board.north_star);
    setEditingHeader(false);
  };

  const handleSaveHeader = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const trimmedName = headerNameDraft.trim();
    const trimmedStar = headerStarDraft.trim();
    if (!trimmedName || savingHeader) return;

    if (trimmedName === data.board.name && trimmedStar === data.board.north_star) {
      setEditingHeader(false);
      return;
    }

    setSavingHeader(true);
    try {
      const res = await fetch(`/api/boards/${encodeURIComponent(data.board.slug)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          north_star: trimmedStar,
        }),
      });
      if (!res.ok) {
        const msg = await parseErrorMessage(res, t.errors.generic);
        showToast("error", msg);
        return;
      }
      const payload = (await res.json()) as {
        board: Board;
        activities?: BoardActivity[];
        actor?: Actor;
      };
      lastLocalMutationAtRef.current = Date.now();
      boardVersionRef.current = payload.board.version;
      setData((prev) => ({
        ...prev,
        board: payload.board,
        activities: payload.activities ?? prev.activities,
      }));
      setBoards((prev) =>
        prev.map((b) =>
          b.id === payload.board.id ? { ...b, name: payload.board.name } : b,
        ),
      );
      if (payload.actor) setActor(payload.actor);
      setEditingHeader(false);
    } catch {
      showToast("error", t.errors.network);
    } finally {
      setSavingHeader(false);
    }
  };

  // Active & archived decisions
  const activeDecisions = useMemo(
    () => data.decisions.filter((d) => d.archived_at === null),
    [data.decisions],
  );

  const archivedDecisions = useMemo(
    () =>
      data.decisions
        .filter((d) => d.archived_at !== null)
        .sort((a, b) => (b.archived_at ?? "").localeCompare(a.archived_at ?? "")),
    [data.decisions],
  );

  // Quick Capture derived states: Multi-Line Bulk Paste + Live Conflict Radar
  const bulkLines = useMemo(() => parseBulkLines(captureText), [captureText]);
  const isBulkMode = bulkLines.length >= 2;

  const conflictMatches = useMemo(() => {
    if (isBulkMode) return [];
    const trimmed = captureText.trim();
    if (trimmed.length < 3) return [];
    return findConflictMatches(activeDecisions, trimmed, 3);
  }, [activeDecisions, captureText, isBulkMode]);

  const submitNewDecisions = async (titles: string[]) => {
    const cleanTitles = titles
      .map((item) => item.trim().slice(0, 200))
      .filter((item) => item.length > 0);
    if (cleanTitles.length === 0 || submittingCapture) return;

    setSubmittingCapture(true);
    try {
      const body =
        cleanTitles.length === 1
          ? { title: cleanTitles[0], status: captureStatus }
          : {
              items: cleanTitles
                .slice(0, 30)
                .map((title) => ({ title, status: captureStatus })),
            };

      const res = await fetch(
        `/api/boards/${encodeURIComponent(data.board.slug)}/decisions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );

      if (!res.ok) {
        const msg = await parseErrorMessage(res, t.errors.generic);
        showToast("error", msg);
        return;
      }

      const payload = (await res.json()) as {
        board: Board;
        created: Decision[];
        actor?: Actor;
      };
      lastLocalMutationAtRef.current = Date.now();
      boardVersionRef.current = payload.board.version;

      setData((prev) => ({
        ...prev,
        board: payload.board,
        decisions: [...prev.decisions, ...payload.created],
      }));
      if (payload.actor) setActor(payload.actor);
      setCaptureText("");
      // Quietly refresh activities so History stays fresh
      void syncBoardFromServer({ forceFull: true, silent: true });
    } catch {
      showToast("error", t.errors.network);
    } finally {
      setSubmittingCapture(false);
    }
  };

  const handleCaptureSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isBulkMode) {
      void submitNewDecisions(bulkLines);
    } else if (captureText.trim()) {
      void submitNewDecisions([captureText.trim()]);
    }
  };

  const handleCaptureKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (isBulkMode) {
        void submitNewDecisions(bulkLines);
      } else if (captureText.trim()) {
        void submitNewDecisions([captureText.trim()]);
      }
    }
  };

  const handleKeepAsSingle = () => {
    const merged = bulkLines.join(" — ").slice(0, 200);
    setCaptureText(merged);
  };

  // Optimistic Vote Toggle (1-click, instant response, honest rollback on failure)
  const handleVote = useCallback(
    async (decisionId: string, stance: VoteStance) => {
      let snapshot: Decision | null = null;
      const now = new Date().toISOString();

      lastLocalMutationAtRef.current = Date.now();
      setData((prev) => ({
        ...prev,
        decisions: prev.decisions.map((d) => {
          if (d.id !== decisionId) return d;
          snapshot = d;
          const existing = d.votes.find((v) => v.user_id === actor.userId);
          let nextVotes = d.votes;
          if (existing) {
            if (existing.stance === stance) {
              nextVotes = d.votes.filter((v) => v.user_id !== actor.userId);
            } else {
              nextVotes = d.votes.map((v) =>
                v.user_id === actor.userId
                  ? { ...v, stance, name: actor.displayName, at: now }
                  : v,
              );
            }
          } else {
            nextVotes = [
              ...d.votes,
              {
                user_id: actor.userId,
                name: actor.displayName,
                stance,
                at: now,
              },
            ];
          }
          return { ...d, votes: nextVotes, updated_at: now };
        }),
      }));

      try {
        const res = await fetch(
          `/api/boards/${encodeURIComponent(data.board.slug)}/decisions/${encodeURIComponent(decisionId)}/vote`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ stance }),
          },
        );
        if (!res.ok) {
          const msg = await parseErrorMessage(res, t.errors.generic);
          if (snapshot) {
            const revertTo = snapshot;
            setData((prev) => ({
              ...prev,
              decisions: prev.decisions.map((d) => (d.id === decisionId ? revertTo : d)),
            }));
          }
          showToast("error", msg);
          return;
        }
        const payload = (await res.json()) as {
          board: Board;
          decision: Decision;
          actor?: Actor;
        };
        mergeBoardDecisionResponse(payload.board, payload.decision, payload.actor);
      } catch {
        if (snapshot) {
          const revertTo = snapshot;
          setData((prev) => ({
            ...prev,
            decisions: prev.decisions.map((d) => (d.id === decisionId ? revertTo : d)),
          }));
        }
        showToast("error", t.errors.network);
      }
    },
    [
      actor.displayName,
      actor.userId,
      data.board.slug,
      mergeBoardDecisionResponse,
      showToast,
      t.errors.generic,
      t.errors.network,
    ],
  );

  // Optimistic Update / Quick Move Decision
  const handleUpdateDecision = useCallback(
    async (decisionId: string, patch: DecisionUpdatePayload): Promise<boolean> => {
      let snapshot: Decision | null = null;
      const now = new Date().toISOString();

      lastLocalMutationAtRef.current = Date.now();
      setData((prev) => ({
        ...prev,
        decisions: prev.decisions.map((d) => {
          if (d.id !== decisionId) return d;
          snapshot = d;
          return {
            ...d,
            ...(patch.title !== undefined ? { title: patch.title } : {}),
            ...(patch.status !== undefined ? { status: patch.status } : {}),
            ...(patch.category !== undefined ? { category: patch.category } : {}),
            ...(patch.rationale !== undefined ? { rationale: patch.rationale } : {}),
            ...(patch.revisit_when !== undefined
              ? { revisit_when: patch.revisit_when }
              : {}),
            updated_at: now,
          };
        }),
      }));

      try {
        const res = await fetch(
          `/api/boards/${encodeURIComponent(data.board.slug)}/decisions/${encodeURIComponent(decisionId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patch),
          },
        );
        if (!res.ok) {
          const msg = await parseErrorMessage(res, t.errors.generic);
          if (snapshot) {
            const revertTo = snapshot;
            setData((prev) => ({
              ...prev,
              decisions: prev.decisions.map((d) => (d.id === decisionId ? revertTo : d)),
            }));
          }
          showToast("error", msg);
          return false;
        }
        const payload = (await res.json()) as {
          board: Board;
          decision: Decision;
          actor?: Actor;
        };
        mergeBoardDecisionResponse(payload.board, payload.decision, payload.actor);
        void syncBoardFromServer({ forceFull: true, silent: true });
        return true;
      } catch {
        if (snapshot) {
          const revertTo = snapshot;
          setData((prev) => ({
            ...prev,
            decisions: prev.decisions.map((d) => (d.id === decisionId ? revertTo : d)),
          }));
        }
        showToast("error", t.errors.network);
        return false;
      }
    },
    [
      data.board.slug,
      mergeBoardDecisionResponse,
      showToast,
      syncBoardFromServer,
      t.errors.generic,
      t.errors.network,
    ],
  );

  // Optimistic Comment Append
  const handleAddComment = useCallback(
    async (decisionId: string, text: string): Promise<boolean> => {
      let snapshot: Decision | null = null;
      const now = new Date().toISOString();
      const tempId = `temp-${Date.now()}`;

      lastLocalMutationAtRef.current = Date.now();
      setData((prev) => ({
        ...prev,
        decisions: prev.decisions.map((d) => {
          if (d.id !== decisionId) return d;
          snapshot = d;
          return {
            ...d,
            comments: [
              ...d.comments,
              {
                id: tempId,
                user_id: actor.userId,
                name: actor.displayName,
                text,
                at: now,
              },
            ],
            updated_at: now,
          };
        }),
      }));

      try {
        const res = await fetch(
          `/api/boards/${encodeURIComponent(data.board.slug)}/decisions/${encodeURIComponent(decisionId)}/comments`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text }),
          },
        );
        if (!res.ok) {
          const msg = await parseErrorMessage(res, t.errors.generic);
          if (snapshot) {
            const revertTo = snapshot;
            setData((prev) => ({
              ...prev,
              decisions: prev.decisions.map((d) => (d.id === decisionId ? revertTo : d)),
            }));
          }
          showToast("error", msg);
          return false;
        }
        const payload = (await res.json()) as {
          board: Board;
          decision: Decision;
          actor?: Actor;
        };
        mergeBoardDecisionResponse(payload.board, payload.decision, payload.actor);
        return true;
      } catch {
        if (snapshot) {
          const revertTo = snapshot;
          setData((prev) => ({
            ...prev,
            decisions: prev.decisions.map((d) => (d.id === decisionId ? revertTo : d)),
          }));
        }
        showToast("error", t.errors.network);
        return false;
      }
    },
    [
      actor.displayName,
      actor.userId,
      data.board.slug,
      mergeBoardDecisionResponse,
      showToast,
      t.errors.generic,
      t.errors.network,
    ],
  );

  // 1-Click Archive with 6s Undo Toast (ZERO window.confirm!)
  const handleArchiveDecision = useCallback(
    async (decision: Decision) => {
      const now = new Date().toISOString();
      const snapshot = decision;

      setSelectedDecisionId(null);
      lastLocalMutationAtRef.current = Date.now();
      setData((prev) => ({
        ...prev,
        decisions: prev.decisions.map((d) =>
          d.id === decision.id ? { ...d, archived_at: now } : d,
        ),
      }));

      try {
        const res = await fetch(
          `/api/boards/${encodeURIComponent(data.board.slug)}/decisions/${encodeURIComponent(decision.id)}`,
          { method: "DELETE" },
        );
        if (!res.ok) {
          const msg = await parseErrorMessage(res, t.errors.generic);
          setData((prev) => ({
            ...prev,
            decisions: prev.decisions.map((d) => (d.id === decision.id ? snapshot : d)),
          }));
          showToast("error", msg);
          return;
        }
        const payload = (await res.json()) as {
          board: Board;
          decision: Decision;
          actor?: Actor;
        };
        mergeBoardDecisionResponse(payload.board, payload.decision, payload.actor);
        showToast(
          "undo",
          `${t.inspector.archivedToast} (${formatDecisionCode(decision.seq)})`,
          { durationMs: 6000, undoDecisionId: decision.id },
        );
        void syncBoardFromServer({ forceFull: true, silent: true });
      } catch {
        setData((prev) => ({
          ...prev,
          decisions: prev.decisions.map((d) => (d.id === decision.id ? snapshot : d)),
        }));
        showToast("error", t.errors.network);
      }
    },
    [
      data.board.slug,
      mergeBoardDecisionResponse,
      showToast,
      syncBoardFromServer,
      t.errors.generic,
      t.errors.network,
      t.inspector.archivedToast,
    ],
  );

  // Restore archived decision (from Undo toast OR History Drawer)
  const handleRestoreDecision = useCallback(
    async (decisionId: string) => {
      setToast(null);
      lastLocalMutationAtRef.current = Date.now();
      try {
        const res = await fetch(
          `/api/boards/${encodeURIComponent(data.board.slug)}/decisions/${encodeURIComponent(decisionId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ restore: true }),
          },
        );
        if (!res.ok) {
          const msg = await parseErrorMessage(res, t.errors.generic);
          showToast("error", msg);
          return;
        }
        const payload = (await res.json()) as {
          board: Board;
          decision: Decision;
          actor?: Actor;
        };
        mergeBoardDecisionResponse(payload.board, payload.decision, payload.actor);
        void syncBoardFromServer({ forceFull: true, silent: true });
      } catch {
        showToast("error", t.errors.network);
      }
    },
    [
      data.board.slug,
      mergeBoardDecisionResponse,
      showToast,
      syncBoardFromServer,
      t.errors.generic,
      t.errors.network,
    ],
  );

  // 1-Click Revert Activity
  const handleRevertActivity = useCallback(
    async (activityId: string): Promise<boolean> => {
      lastLocalMutationAtRef.current = Date.now();
      try {
        const res = await fetch(
          `/api/boards/${encodeURIComponent(data.board.slug)}/revert`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ activityId }),
          },
        );
        if (!res.ok) {
          const msg = await parseErrorMessage(res, t.errors.generic);
          showToast("error", msg);
          return false;
        }
        await syncBoardFromServer({ forceFull: true, silent: true });
        showToast("info", t.inspector.revertedToast);
        return true;
      } catch {
        showToast("error", t.errors.network);
        return false;
      }
    },
    [
      data.board.slug,
      showToast,
      syncBoardFromServer,
      t.errors.generic,
      t.errors.network,
      t.inspector.revertedToast,
    ],
  );

  // Search filtering
  const trimmedSearch = searchQuery.trim();
  const searchHits = useMemo(() => {
    if (!trimmedSearch) return null;
    return searchDecisions(activeDecisions, trimmedSearch, 100);
  }, [activeDecisions, trimmedSearch]);

  const visibleDecisions = useMemo(() => {
    if (!searchHits) return activeDecisions;
    return searchHits.map((h) => h.decision);
  }, [activeDecisions, searchHits]);

  const openDecisions = useMemo(
    () =>
      visibleDecisions
        .filter((d) => d.status === "open")
        .sort((a, b) => b.seq - a.seq),
    [visibleDecisions],
  );

  const decidedDecisions = useMemo(
    () =>
      visibleDecisions
        .filter((d) => d.status === "decided")
        .sort((a, b) => a.seq - b.seq),
    [visibleDecisions],
  );

  const killedDecisions = useMemo(
    () =>
      visibleDecisions
        .filter((d) => d.status === "killed")
        .sort((a, b) => a.seq - b.seq),
    [visibleDecisions],
  );

  const selectedDecision = useMemo(
    () =>
      selectedDecisionId
        ? data.decisions.find((d) => d.id === selectedDecisionId) ?? null
        : null,
    [data.decisions, selectedDecisionId],
  );

  const categoryLabel = (cat: DecisionCategory | null): string | null => {
    if (!cat) return null;
    return t.category[cat];
  };

  const isDemoPresetUser = DEMO_USERS.some((u) => u.userId === actor.userId);
  const defaultModalCreator = isDemoPresetUser ? "" : actor.displayName;

  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      {/* 56px Sticky Top Bar (No heavy enterprise sidebar!) */}
      <header className="sticky top-0 z-30 h-14 border-b border-hairline bg-paper/94 backdrop-blur-md">
        <div className="max-w-[1040px] mx-auto h-full px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-3">
          {/* Left: Zeno Mark + Board Switcher */}
          <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1 md:flex-initial">
            <Link
              href="/"
              aria-label="Zeno Home"
              className="p-1 rounded-[7px] hover:bg-paper-subtle transition-colors shrink-0"
            >
              <BrandMark size={24} />
            </Link>

            <span className="text-hairline-strong select-none hidden sm:inline">/</span>

            <div className="relative min-w-0 max-w-full" ref={switcherRef}>
              <button
                type="button"
                onClick={() => setSwitcherOpen((v) => !v)}
                aria-expanded={switcherOpen}
                aria-haspopup="menu"
                className="flex items-center gap-1 px-1.5 sm:px-2 py-1.5 rounded-[7px] text-[13.5px] font-semibold text-ink hover:bg-paper-subtle transition-colors max-w-full sm:max-w-[230px]"
              >
                <span className="truncate min-w-0">{data.board.name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-ink-muted shrink-0" />
              </button>

              {switcherOpen && (
                <div
                  role="menu"
                  className="absolute left-0 mt-1.5 w-[260px] rounded-[11px] bg-card border border-hairline shadow-[0_14px_34px_-12px_rgba(24,23,21,0.22)] py-1.5 z-40"
                >
                  <div className="px-3 py-1 text-[10.5px] font-mono uppercase tracking-[0.06em] text-ink-muted">
                    {t.nav.switchBoard}
                  </div>

                  <div className="max-h-[220px] overflow-y-auto">
                    {boards.map((b) => {
                      const active = b.slug === data.board.slug;
                      return (
                        <Link
                          key={b.id}
                          href={`/${b.slug}`}
                          onClick={() => setSwitcherOpen(false)}
                          className={`flex items-center justify-between gap-2 px-3 py-2 text-[13px] transition-colors ${
                            active
                              ? "bg-paper-subtle font-semibold text-ink"
                              : "text-ink-secondary hover:bg-paper-hover hover:text-ink"
                          }`}
                        >
                          <span className="truncate">{b.name}</span>
                          {active && <Check className="w-3.5 h-3.5 text-decided-ink shrink-0" />}
                        </Link>
                      );
                    })}

                    {!boards.some((b) => b.slug === "demo") && (
                      <Link
                        href="/demo"
                        onClick={() => setSwitcherOpen(false)}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-[13px] text-ink-secondary hover:bg-paper-hover hover:text-ink transition-colors"
                      >
                        <span className="truncate">{t.nav.demo}</span>
                        <span className="font-mono text-[10.5px] text-ink-muted">/demo</span>
                      </Link>
                    )}
                  </div>

                  <div className="mt-1 pt-1 border-t border-hairline px-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSwitcherOpen(false);
                        setNewBoardOpen(true);
                      }}
                      className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-[7px] text-[13px] font-medium text-ink hover:bg-paper-subtle transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {t.nav.newBoard}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Center: Live Search & Conflict Input (Cmd+K) */}
          <div className="hidden md:flex flex-1 max-w-[300px] items-center relative">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setSearchQuery("");
                  e.currentTarget.blur();
                }
              }}
              placeholder={t.nav.searchPlaceholder}
              aria-label={t.nav.searchPlaceholder}
              className="w-full pl-8 pr-12 py-1.5 rounded-[8px] bg-paper-subtle/90 border border-hairline text-[13px] text-ink placeholder:text-ink-muted focus:bg-card focus:border-ink focus:outline-none transition-colors"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2 p-0.5 rounded text-ink-muted hover:text-ink"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <kbd className="absolute right-2.5 px-1.5 py-0.5 rounded bg-card border border-hairline font-mono text-[10px] text-ink-muted pointer-events-none">
                ⌘K
              </kbd>
            )}
          </div>

          {/* Right: Live Avatars + Invite + Sync to AI + History + Lang */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Teammate Stack + Identity Popover */}
            <div className="relative" ref={identityRef}>
              <button
                type="button"
                onClick={() => setIdentityOpen((v) => !v)}
                aria-expanded={identityOpen}
                title={`${actor.displayName} (${syncState === "live" ? t.nav.liveSynced : t.nav.offline})`}
                className="inline-flex items-center gap-1.5 px-1.5 sm:px-2 py-1 rounded-[8px] border border-hairline bg-card hover:bg-paper-hover transition-colors"
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    syncState === "offline"
                      ? "bg-open-ink"
                      : "bg-decided-ink"
                  }`}
                />
                <div className="flex items-center sm:-space-x-1">
                  {data.members.slice(0, 3).map((m, idx) => (
                    <span
                      key={m.user_id}
                      className={`w-[22px] h-[22px] rounded-full border ring-2 ring-card text-[10.5px] font-semibold items-center justify-center ${
                        idx === 0 ? "inline-flex" : "hidden sm:inline-flex"
                      } ${getAvatarTone(m.display_name)}`}
                    >
                      {getInitials(m.display_name)}
                    </span>
                  ))}
                  {data.members.length > 3 && (
                    <span className="hidden sm:inline-flex w-[22px] h-[22px] rounded-full border border-hairline ring-2 ring-card bg-paper-subtle text-[10px] font-mono text-ink-secondary items-center justify-center">
                      +{data.members.length - 3}
                    </span>
                  )}
                </div>
                <span className="hidden lg:inline text-[12px] font-medium text-ink max-w-[82px] truncate">
                  {getShortName(actor.displayName)}
                </span>
              </button>

              {identityOpen && (
                <div className="absolute right-0 mt-1.5 w-[270px] rounded-[11px] bg-card border border-hairline shadow-[0_14px_34px_-12px_rgba(24,23,21,0.22)] p-4 z-40">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[12.5px] font-semibold text-ink">
                      {t.identityModal.title}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-decided-ink">
                      <span className="w-1.5 h-1.5 rounded-full bg-decided-ink" />
                      {syncState === "offline" ? t.nav.offline : t.nav.liveSynced}
                    </span>
                  </div>
                  <p className="text-[12px] text-ink-muted mb-3">
                    {t.identityModal.subtitle}
                  </p>

                  <form onSubmit={handleSaveIdentity} className="space-y-2.5">
                    <input
                      type="text"
                      maxLength={60}
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      aria-label={t.identityModal.nameLabel}
                      className="w-full px-2.5 py-1.5 rounded-[7px] bg-paper border border-hairline-strong text-[13px] text-ink focus:bg-card focus:border-ink focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!nameDraft.trim() || savingIdentity}
                      className="w-full py-1.5 rounded-[7px] bg-ink text-paper text-[12.5px] font-medium hover:bg-[#2C2A27] disabled:opacity-50 transition-colors"
                    >
                      {t.identityModal.save}
                    </button>
                  </form>

                  {data.members.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-hairline">
                      <p className="font-mono text-[10.5px] uppercase tracking-[0.05em] text-ink-muted mb-1.5">
                        {t.join.membersCount(data.members.length)}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {data.members.map((m) => (
                          <span
                            key={m.user_id}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border ${
                              m.user_id === actor.userId
                                ? "bg-paper-subtle border-hairline-strong font-medium text-ink"
                                : "bg-paper border-hairline text-ink-secondary"
                            }`}
                          >
                            {getShortName(m.display_name)}
                            {m.user_id === actor.userId && (
                              <span className="text-ink-muted">
                                ({lang === "zh" ? "你" : "you"})
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 1-Click Invite Copy */}
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-[7px] bg-card border border-hairline-strong text-[12.5px] font-medium text-ink hover:bg-paper-hover transition-colors"
            >
              {inviteCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-decided-ink" />
                  <span className="hidden sm:inline text-decided-ink">{t.nav.copied}</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5 text-ink-secondary" />
                  <span className="hidden sm:inline">{t.nav.invite}</span>
                </>
              )}
            </button>

            {/* Sync to AI */}
            <button
              type="button"
              onClick={() => setSyncModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-[7px] bg-ink text-paper text-[12.5px] font-medium hover:bg-[#2C2A27] transition-colors"
            >
              <Cpu className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.nav.syncAi}</span>
            </button>

            {/* History Drawer */}
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              aria-label={t.nav.history}
              title={t.nav.history}
              className="relative inline-flex items-center gap-1 px-2 py-1.5 rounded-[7px] border border-hairline bg-card text-[12.5px] font-medium text-ink-secondary hover:text-ink hover:bg-paper-hover transition-colors"
            >
              <History className="w-3.5 h-3.5" />
              {archivedDecisions.length > 0 && (
                <span className="w-1.5 h-1.5 rounded-full bg-open-ink absolute top-1 right-1" />
              )}
            </button>

            <LangToggle lang={lang} onChange={handleLangChange} />
          </div>
        </div>
      </header>

      {/* Subtle Demo Bar (ONLY when slug === "demo") */}
      {isDemo && (
        <div className="border-b border-open-border bg-open-tint/75">
          <div className="max-w-[920px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.05em] text-open-ink">
                {t.board.demoBannerPrefix}
              </span>
              <span className="text-hairline-strong">·</span>
              <span className="text-ink-secondary">{t.board.demoPreviewAs}</span>
              <div className="inline-flex items-center gap-1">
                {(
                  [
                    { key: "lin" as const, id: "demo-lin", label: "Lin (Product)" },
                    { key: "chen" as const, id: "demo-chen", label: "Chen (Eng)" },
                    { key: "maya" as const, id: "demo-maya", label: "Maya (Design)" },
                  ] as const
                ).map((preset) => {
                  const active = actor.userId === preset.id;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      disabled={switchingPreset !== null}
                      onClick={() => void handleDemoPreset(preset.key)}
                      className={`px-2 py-0.5 rounded-full text-[11.5px] font-medium border transition-colors ${
                        active
                          ? "bg-ink text-paper border-ink"
                          : "bg-card/90 text-ink-secondary border-open-border hover:text-ink"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <Link
              href="/new"
              className="font-medium text-open-ink hover:underline whitespace-nowrap"
            >
              {t.board.demoCreateOwn}
            </Link>
          </div>
        </div>
      )}

      {/* Main Centered Editorial Canvas (max-w-[920px]) */}
      <main className="flex-1 w-full max-w-[920px] mx-auto px-4 sm:px-6 py-7 sm:py-9 space-y-7">
        {/* Mobile Search Bar */}
        <div className="md:hidden relative">
          <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.nav.searchPlaceholder}
            aria-label={t.nav.searchPlaceholder}
            className="w-full pl-8 pr-8 py-2 rounded-[9px] bg-card border border-hairline text-[13.5px] text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-ink-muted hover:text-ink"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Inline-Editable Board Header (Title + North Star) */}
        <section>
          {editingHeader ? (
            <form
              onSubmit={handleSaveHeader}
              onKeyDown={(e) => {
                if (e.key === "Escape") handleCancelEditHeader();
              }}
              className="p-4 rounded-[12px] bg-card border border-hairline-strong shadow-xs space-y-3"
            >
              <input
                type="text"
                autoFocus
                required
                maxLength={80}
                value={headerNameDraft}
                onChange={(e) => setHeaderNameDraft(e.target.value)}
                aria-label={t.newBoardModal.nameLabel}
                className="w-full font-serif text-[1.75rem] leading-tight tracking-[-0.02em] text-ink bg-paper px-3 py-1.5 rounded-[8px] border border-hairline focus:bg-card focus:border-ink focus:outline-none"
              />
              <input
                type="text"
                maxLength={400}
                value={headerStarDraft}
                onChange={(e) => setHeaderStarDraft(e.target.value)}
                placeholder={t.board.northStarPlaceholder}
                aria-label={t.newBoardModal.northStarLabel}
                className="w-full text-[14.5px] text-ink-secondary bg-paper px-3 py-2 rounded-[8px] border border-hairline placeholder:text-ink-muted focus:bg-card focus:border-ink focus:outline-none"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCancelEditHeader}
                  className="px-3 py-1.5 rounded-[7px] text-[12.5px] font-medium text-ink-secondary hover:text-ink hover:bg-paper-subtle"
                >
                  {lang === "zh" ? "取消" : "Cancel"}
                </button>
                <button
                  type="submit"
                  disabled={!headerNameDraft.trim() || savingHeader}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[7px] bg-ink text-paper text-[12.5px] font-medium hover:bg-[#2C2A27] disabled:opacity-50"
                >
                  {savingHeader && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {t.inspector.save}
                </button>
              </div>
            </form>
          ) : (
            <div className="group">
              <div className="flex items-start justify-between gap-3">
                <h1
                  onClick={handleStartEditHeader}
                  className="font-serif text-[1.9rem] sm:text-[2.25rem] leading-[1.12] tracking-[-0.025em] text-ink cursor-text hover:text-[#33302B] transition-colors"
                >
                  {data.board.name}
                </h1>
                <button
                  type="button"
                  onClick={handleStartEditHeader}
                  aria-label={lang === "zh" ? "编辑看板标题与目标" : "Edit board title and north star"}
                  className="mt-1 p-1.5 rounded-[7px] text-ink-muted hover:text-ink hover:bg-paper-subtle transition-colors shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>

              <p
                onClick={handleStartEditHeader}
                className={`mt-2 text-[15px] leading-relaxed cursor-text ${
                  data.board.north_star
                    ? "text-ink-secondary"
                    : "text-ink-muted italic"
                }`}
              >
                {data.board.north_star || t.board.northStarPlaceholder}
              </p>

              {/* Compact semantic stats bar */}
              <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] font-mono tabular-nums text-ink-muted">
                <span className="inline-flex items-center gap-1.5 text-open-ink">
                  <span className="w-1.5 h-1.5 rounded-full bg-open-ink" />
                  {activeDecisions.filter((d) => d.status === "open").length}{" "}
                  {t.status.open}
                </span>
                <span className="inline-flex items-center gap-1.5 text-decided-ink">
                  <span className="w-1.5 h-1.5 rounded-full bg-decided-ink" />
                  {activeDecisions.filter((d) => d.status === "decided").length}{" "}
                  {t.status.decided}
                </span>
                <span className="inline-flex items-center gap-1.5 text-killed-ink">
                  <span className="w-1.5 h-1.5 rounded-full bg-killed-ink" />
                  {activeDecisions.filter((d) => d.status === "killed").length}{" "}
                  {t.status.killed}
                </span>
                <span className="text-ink-muted">v{data.board.version}</span>
              </div>
            </div>
          )}
        </section>

        {/* Universal Quick Capture Bar + Bulk Paste Detector + Live Conflict Radar */}
        <section>
          <form
            onSubmit={handleCaptureSubmit}
            className="rounded-[12px] bg-card border border-hairline-strong shadow-[0_1px_2px_rgba(24,23,21,0.04),0_8px_22px_-12px_rgba(24,23,21,0.1)] overflow-hidden"
          >
            <div className="p-3 sm:px-4 sm:py-3 flex flex-col gap-2.5">
              <textarea
                rows={isBulkMode ? Math.min(5, bulkLines.length) : 1}
                value={captureText}
                onChange={(e) => setCaptureText(e.target.value)}
                onKeyDown={handleCaptureKeyDown}
                placeholder={t.board.quickCapturePlaceholder}
                aria-label={t.board.quickCapturePlaceholder}
                className="w-full resize-none bg-transparent text-[14.5px] leading-snug text-ink placeholder:text-ink-muted focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline">
                {/* Inline 3-State Pill Selector */}
                <div
                  role="radiogroup"
                  aria-label={t.inspector.statusLabel}
                  className="inline-flex items-center gap-1"
                >
                  {(
                    [
                      {
                        value: "open" as const,
                        label: t.status.open,
                        active: "bg-open-tint text-open-ink border-open-border",
                      },
                      {
                        value: "decided" as const,
                        label: t.status.decided,
                        active: "bg-decided-tint text-decided-ink border-decided-border",
                      },
                      {
                        value: "killed" as const,
                        label: t.status.killed,
                        active: "bg-killed-tint text-killed-ink border-killed-border",
                      },
                    ] as const
                  ).map((pill) => {
                    const selected = captureStatus === pill.value;
                    return (
                      <button
                        key={pill.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setCaptureStatus(pill.value)}
                        className={`px-2.5 py-1 rounded-full text-[12px] font-medium border transition-colors ${
                          selected
                            ? pill.active
                            : "bg-paper border-transparent text-ink-muted hover:text-ink hover:bg-paper-subtle"
                        }`}
                      >
                        {pill.label}
                      </button>
                    );
                  })}
                </div>

                {!isBulkMode && (
                  <button
                    type="submit"
                    disabled={!captureText.trim() || submittingCapture}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] bg-ink text-paper text-[12.5px] font-medium hover:bg-[#2C2A27] disabled:opacity-40 transition-colors"
                  >
                    {submittingCapture ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CornerDownLeft className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {submittingCapture ? t.board.addingButton : t.board.addButton}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Multi-Line Bulk Paste Bar */}
            {isBulkMode && (
              <div className="px-4 py-2.5 border-t border-open-border bg-open-tint/80 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium text-open-ink">
                  {t.board.bulkDetected(bulkLines.length)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleKeepAsSingle}
                    disabled={submittingCapture}
                    className="px-2.5 py-1 rounded-[7px] bg-card border border-open-border text-[12px] font-medium text-ink hover:bg-paper transition-colors"
                  >
                    {t.board.bulkKeepSingle}
                  </button>
                  <button
                    type="button"
                    disabled={submittingCapture}
                    onClick={() => void submitNewDecisions(bulkLines)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[7px] bg-ink text-paper text-[12px] font-medium hover:bg-[#2C2A27] disabled:opacity-50 transition-colors"
                  >
                    {submittingCapture && <Loader2 className="w-3 h-3 animate-spin" />}
                    {t.board.bulkAddAll(Math.min(bulkLines.length, 30))}
                  </button>
                </div>
              </div>
            )}

            {/* Live Inline Conflict Radar (<1ms) */}
            {conflictMatches.length > 0 && (
              <div className="px-4 py-2.5 border-t border-killed-border bg-killed-tint/70 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-killed-ink">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.board.conflictBannerPrefix}:</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {conflictMatches.map(({ decision: match }) => {
                    const isKilled = match.status === "killed";
                    return (
                      <button
                        key={match.id}
                        type="button"
                        onClick={() => setSelectedDecisionId(match.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] border text-left text-[12px] transition-colors max-w-full ${
                          isKilled
                            ? "bg-card border-killed-border text-killed-ink hover:bg-killed-tint"
                            : "bg-card border-decided-border text-decided-ink hover:bg-decided-tint"
                        }`}
                      >
                        <span className="font-mono font-semibold tabular-nums shrink-0">
                          {formatDecisionCode(match.seq)}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase border border-current/25 shrink-0">
                          {isKilled ? t.status.killed : t.status.decided}
                        </span>
                        <span className="text-ink truncate max-w-[340px]">
                          {match.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </form>
        </section>

        {/* Active Search Indicator */}
        {trimmedSearch && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-[9px] bg-paper-subtle border border-hairline text-[13px]">
            <span className="text-ink-secondary">
              {lang === "zh"
                ? `搜索 “${trimmedSearch}” 找到 ${visibleDecisions.length} 条匹配决策`
                : `${visibleDecisions.length} ${visibleDecisions.length === 1 ? "match" : "matches"} for "${trimmedSearch}"`}
            </span>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="text-[12px] font-medium text-ink hover:underline"
            >
              {lang === "zh" ? "清除筛选" : "Clear filter"}
            </button>
          </div>
        )}

        {/* 01 · DECIDING (Amber Ochre — Always-Visible 1-Click Voting & Resolution) */}
        <section aria-labelledby="zone-open-heading">
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-open-ink" />
              <h2
                id="zone-open-heading"
                className="font-mono text-[12px] font-semibold uppercase tracking-[0.07em] text-open-ink"
              >
                01 · {t.status.open}
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-open-tint border border-open-border font-mono text-[11px] font-semibold tabular-nums text-open-ink">
                {openDecisions.length}
              </span>
            </div>
            <span className="hidden sm:inline text-[12.5px] text-ink-muted">
              {t.status.openSub}
            </span>
          </div>

          {openDecisions.length === 0 ? (
            <div className="px-4 py-3 rounded-[10px] border border-dashed border-hairline bg-card/60 text-[13px] text-ink-muted">
              {trimmedSearch
                ? lang === "zh"
                  ? "此分区无搜索匹配项。"
                  : "No matching decisions in Deciding."
                : t.board.emptyOpen}
            </div>
          ) : (
            <div className="space-y-3">
              {openDecisions.map((d) => {
                const myVote =
                  d.votes.find((v) => v.user_id === actor.userId)?.stance ?? null;
                const agreeCount = d.votes.filter((v) => v.stance === "agree").length;
                const concernCount = d.votes.filter((v) => v.stance === "concern").length;
                const cat = categoryLabel(d.category);
                const flashed = flashedCardIds.has(d.id);

                return (
                  <article
                    key={d.id}
                    className={`rounded-[11px] bg-card border border-open-border border-l-[4px] border-l-open-ink shadow-[0_1px_2px_rgba(24,23,21,0.03)] hover:shadow-[0_4px_14px_-8px_rgba(194,106,10,0.22)] transition-shadow ${
                      flashed ? "card-live-flash" : ""
                    }`}
                  >
                    <div
                      onClick={() => setSelectedDecisionId(d.id)}
                      className="px-4 pt-3.5 pb-2.5 cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        <span className="font-mono text-[12px] font-semibold tabular-nums text-open-ink">
                          {formatDecisionCode(d.seq)}
                        </span>
                        {cat && (
                          <span className="px-1.5 py-0.5 rounded bg-paper-subtle border border-hairline text-[10.5px] font-medium text-ink-secondary">
                            {cat}
                          </span>
                        )}
                        {d.source === "ai" && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-open-tint border border-open-border font-mono text-[10.5px] text-open-ink">
                            <Sparkles className="w-2.5 h-2.5" />
                            {t.board.viaAi}
                          </span>
                        )}
                        <span className="text-[11.5px] text-ink-muted ml-auto">
                          {getShortName(d.author_name)}
                        </span>
                      </div>

                      <h3 className="text-[15.5px] font-semibold text-ink leading-snug">
                        {d.title}
                      </h3>

                      {d.rationale && (
                        <p className="mt-1 text-[13.5px] text-ink-secondary leading-relaxed line-clamp-2">
                          {d.rationale}
                        </p>
                      )}

                      {/* Live Teammate Stance Chips */}
                      {(d.votes.length > 0 || d.comments.length > 0) && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {d.votes.map((v) => (
                            <span
                              key={v.user_id}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-medium border ${
                                v.stance === "agree"
                                  ? "bg-decided-tint text-decided-ink border-decided-border"
                                  : "bg-open-tint text-open-ink border-open-border"
                              }`}
                            >
                              <span>{v.stance === "agree" ? "✓" : "⚠"}</span>
                              <span>{getShortName(v.name)}</span>
                            </span>
                          ))}
                          {d.comments.length > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-paper-subtle text-[11.5px] font-mono tabular-nums text-ink-secondary">
                              <MessageSquare className="w-3 h-3" />
                              {d.comments.length}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Always-Visible Touch-Friendly Action Bar (Zero opacity-0!) */}
                    <div className="px-4 py-2.5 border-t border-open-border/60 bg-open-tint/35 rounded-b-[10px] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleVote(d.id, "agree")}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] text-[12px] font-medium border transition-colors ${
                            myVote === "agree"
                              ? "bg-decided-ink text-white border-decided-ink"
                              : "bg-card text-ink border-hairline-strong hover:border-decided-ink hover:text-decided-ink"
                          }`}
                        >
                          <Check className="w-3 h-3" />
                          <span>{t.board.agree}</span>
                          {agreeCount > 0 && (
                            <span className="font-mono tabular-nums opacity-85">
                              {agreeCount}
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleVote(d.id, "concern")}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] text-[12px] font-medium border transition-colors ${
                            myVote === "concern"
                              ? "bg-open-ink text-white border-open-ink"
                              : "bg-card text-ink border-hairline-strong hover:border-open-ink hover:text-open-ink"
                          }`}
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>{t.board.concern}</span>
                          {concernCount > 0 && (
                            <span className="font-mono tabular-nums opacity-85">
                              {concernCount}
                            </span>
                          )}
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void handleUpdateDecision(d.id, { status: "decided" })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] bg-decided-tint border border-decided-border text-decided-ink text-[12px] font-medium hover:bg-[#E1F3E8] transition-colors"
                        >
                          → {t.board.lockDecided}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleUpdateDecision(d.id, { status: "killed" })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] bg-killed-tint border border-killed-border text-killed-ink text-[12px] font-medium hover:bg-[#FCE4DF] transition-colors"
                        >
                          × {t.board.markNotDoing}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 02 · DECIDED (Forest Slate — Locked Source of Truth) */}
        <section aria-labelledby="zone-decided-heading">
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-decided-ink" />
              <h2
                id="zone-decided-heading"
                className="font-mono text-[12px] font-semibold uppercase tracking-[0.07em] text-decided-ink"
              >
                02 · {t.status.decided}
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-decided-tint border border-decided-border font-mono text-[11px] font-semibold tabular-nums text-decided-ink">
                {decidedDecisions.length}
              </span>
            </div>
            <span className="hidden sm:inline text-[12.5px] text-ink-muted">
              {t.status.decidedSub}
            </span>
          </div>

          {decidedDecisions.length === 0 ? (
            <div className="px-4 py-4 rounded-[10px] border border-dashed border-hairline bg-card/60 text-[13px] text-ink-muted">
              {trimmedSearch
                ? lang === "zh"
                  ? "此分区无搜索匹配项。"
                  : "No matching decisions in Decided."
                : t.board.emptyDecided}
            </div>
          ) : (
            <div className="space-y-2.5">
              {decidedDecisions.map((d) => {
                const myVote =
                  d.votes.find((v) => v.user_id === actor.userId)?.stance ?? null;
                const agreeCount = d.votes.filter((v) => v.stance === "agree").length;
                const totalMembers = Math.max(data.members.length, agreeCount, 1);
                const cat = categoryLabel(d.category);
                const flashed = flashedCardIds.has(d.id);

                return (
                  <article
                    key={d.id}
                    className={`rounded-[11px] bg-card border border-hairline border-l-[4px] border-l-decided-ink hover:border-decided-border shadow-[0_1px_2px_rgba(24,23,21,0.025)] transition-all ${
                      flashed ? "card-live-flash" : ""
                    }`}
                  >
                    <div className="px-4 py-3.5 flex items-start justify-between gap-3">
                      <div
                        onClick={() => setSelectedDecisionId(d.id)}
                        className="min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="font-mono text-[12px] font-semibold tabular-nums text-decided-ink">
                            {formatDecisionCode(d.seq)}
                          </span>
                          {cat && (
                            <span className="px-1.5 py-0.5 rounded bg-paper-subtle border border-hairline text-[10.5px] font-medium text-ink-secondary">
                              {cat}
                            </span>
                          )}
                          {d.source === "ai" && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-decided-tint border border-decided-border font-mono text-[10.5px] text-decided-ink">
                              <Sparkles className="w-2.5 h-2.5" />
                              {t.board.viaAi}
                            </span>
                          )}
                        </div>

                        <h3 className="text-[15px] font-semibold text-ink leading-snug">
                          {d.title}
                        </h3>

                        {d.rationale && (
                          <p className="mt-1 text-[13.5px] text-ink-secondary leading-relaxed line-clamp-2">
                            {d.rationale}
                          </p>
                        )}
                      </div>

                      {/* Right meta: Clickable 1-click optimistic consensus pill + comments */}
                      <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                        {d.comments.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedDecisionId(d.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-paper-subtle text-[11.5px] font-mono tabular-nums text-ink-secondary hover:text-ink transition-colors"
                          >
                            <MessageSquare className="w-3 h-3" />
                            {d.comments.length}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleVote(d.id, "agree")}
                          title={t.board.agree}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-mono tabular-nums font-medium border transition-colors ${
                            myVote === "agree"
                              ? "bg-decided-ink text-white border-decided-ink"
                              : "bg-decided-tint text-decided-ink border-decided-border hover:bg-[#E1F3E8]"
                          }`}
                        >
                          <span>✓</span>
                          <span>
                            {agreeCount > 0
                              ? `${agreeCount}/${totalMembers}`
                              : t.board.agree}
                          </span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 03 · NOT DOING (Vermilion Oxblood — Guardrail Wall + Revisit Tripwire) */}
        <section aria-labelledby="zone-killed-heading" className="pb-12">
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-killed-ink" />
              <h2
                id="zone-killed-heading"
                className="font-mono text-[12px] font-semibold uppercase tracking-[0.07em] text-killed-ink"
              >
                03 · {t.status.killed}
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-killed-tint border border-killed-border font-mono text-[11px] font-semibold tabular-nums text-killed-ink">
                {killedDecisions.length}
              </span>
            </div>
            <span className="hidden sm:inline text-[12.5px] text-ink-muted">
              {t.status.killedSub}
            </span>
          </div>

          {killedDecisions.length === 0 ? (
            <div className="px-4 py-4 rounded-[10px] border border-dashed border-hairline bg-card/60 text-[13px] text-ink-muted">
              {trimmedSearch
                ? lang === "zh"
                  ? "此分区无搜索匹配项。"
                  : "No matching decisions in Not Doing."
                : t.board.emptyKilled}
            </div>
          ) : (
            <div className="space-y-2.5">
              {killedDecisions.map((d) => {
                const myVote =
                  d.votes.find((v) => v.user_id === actor.userId)?.stance ?? null;
                const agreeCount = d.votes.filter((v) => v.stance === "agree").length;
                const cat = categoryLabel(d.category);
                const flashed = flashedCardIds.has(d.id);

                return (
                  <article
                    key={d.id}
                    className={`rounded-[11px] bg-card border border-killed-border/80 border-l-[4px] border-l-killed-ink shadow-[0_1px_2px_rgba(24,23,21,0.025)] hover:border-killed-border transition-all ${
                      flashed ? "card-live-flash" : ""
                    }`}
                  >
                    <div className="px-4 py-3.5 flex items-start justify-between gap-3">
                      <div
                        onClick={() => setSelectedDecisionId(d.id)}
                        className="min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="font-mono text-[12px] font-semibold tabular-nums text-killed-ink">
                            {formatDecisionCode(d.seq)}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-killed-tint border border-killed-border font-mono text-[10px] font-semibold tracking-[0.06em] uppercase text-killed-ink">
                            {t.status.ruledOutStamp}
                          </span>
                          {cat && (
                            <span className="px-1.5 py-0.5 rounded bg-paper-subtle border border-hairline text-[10.5px] font-medium text-ink-secondary">
                              {cat}
                            </span>
                          )}
                          {d.source === "ai" && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-paper-subtle border border-hairline font-mono text-[10.5px] text-ink-secondary">
                              <Sparkles className="w-2.5 h-2.5 text-killed-ink" />
                              {t.board.viaAi}
                            </span>
                          )}
                        </div>

                        <h3 className="text-[15px] font-semibold text-ink leading-snug">
                          {d.title}
                        </h3>

                        {d.rationale && (
                          <p className="mt-1 text-[13.5px] text-ink-secondary leading-relaxed line-clamp-2">
                            {d.rationale}
                          </p>
                        )}

                        {d.revisit_when && (
                          <div className="mt-2.5 inline-flex flex-wrap items-baseline gap-1.5 px-2.5 py-1.5 rounded-[8px] bg-killed-tint border border-killed-border/80 text-[12.5px]">
                            <span className="font-mono text-[11px] font-semibold text-killed-ink shrink-0">
                              {t.board.revisitOnlyIf}:
                            </span>
                            <span className="text-ink-secondary">{d.revisit_when}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                        {d.comments.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedDecisionId(d.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-paper-subtle text-[11.5px] font-mono tabular-nums text-ink-secondary hover:text-ink transition-colors"
                          >
                            <MessageSquare className="w-3 h-3" />
                            {d.comments.length}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleVote(d.id, "agree")}
                          title={t.board.agree}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-mono tabular-nums font-medium border transition-colors ${
                            myVote === "agree"
                              ? "bg-killed-ink text-white border-killed-ink"
                              : "bg-killed-tint text-killed-ink border-killed-border hover:bg-[#FCE4DF]"
                          }`}
                        >
                          <span>✓</span>
                          <span>{agreeCount > 0 ? agreeCount : t.board.agree}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Slide-Over Decision Inspector */}
      <DecisionInspector
        decision={selectedDecision}
        activities={data.activities}
        actor={actor}
        lang={lang}
        onClose={() => setSelectedDecisionId(null)}
        onSave={handleUpdateDecision}
        onVote={handleVote}
        onComment={handleAddComment}
        onArchive={handleArchiveDecision}
        onRevertActivity={handleRevertActivity}
      />

      {/* Slide-Over History & Archived Drawer */}
      <ActivityDrawer
        open={historyOpen}
        activities={data.activities}
        archivedDecisions={archivedDecisions}
        lang={lang}
        onClose={() => setHistoryOpen(false)}
        onRevertActivity={async (activityId) => {
          await handleRevertActivity(activityId);
        }}
        onRestoreDecision={handleRestoreDecision}
        onSelectDecision={(id) => setSelectedDecisionId(id)}
      />

      {/* Sync to AI Modal */}
      <SyncAiModal
        open={syncModalOpen}
        data={data}
        isDemo={isDemo}
        lang={lang}
        onClose={() => setSyncModalOpen(false)}
        onErrorToast={(msg) => showToast("error", msg)}
      />

      {/* New Board Modal (from Switcher) */}
      <NewBoardModal
        open={newBoardOpen}
        lang={lang}
        defaultCreatorName={defaultModalCreator}
        onClose={() => setNewBoardOpen(false)}
      />

      {/* Bottom Toast (Error / Live Update / 6s Archive Undo) */}
      {toast && (
        <div
          role={toast.tone === "error" ? "alert" : "status"}
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] animate-toast-in"
        >
          <div
            className={`flex items-center gap-3 px-4 py-2.5 rounded-[10px] border shadow-[0_14px_34px_-12px_rgba(24,23,21,0.3)] text-[13px] font-medium ${
              toast.tone === "error"
                ? "bg-killed-tint border-killed-border text-killed-ink"
                : "bg-ink border-[#2E2C28] text-paper"
            }`}
          >
            <span>{toast.text}</span>
            {toast.tone === "undo" && toast.undoDecisionId && (
              <button
                type="button"
                onClick={() => void handleRestoreDecision(toast.undoDecisionId!)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-white/15 hover:bg-white/25 text-paper text-[12px] font-semibold transition-colors shrink-0"
              >
                <Undo2 className="w-3 h-3" />
                {t.inspector.undo}
              </button>
            )}
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label={t.inspector.close}
              className="p-0.5 rounded opacity-70 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
