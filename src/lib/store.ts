import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Pool } from "pg";
import { createDemoBoardData, DEMO_INVITE_CODE, DEMO_SLUG } from "./demo-seed";
import { sanitizeDisplayName, verifySyncToken } from "./session";
import {
  commentSchema,
  createBoardSchema,
  createDecisionSchema,
  formatDecisionCode,
  isZenoError,
  joinBoardSchema,
  updateBoardSchema,
  updateDecisionSchema,
  voteSchema,
  ZenoError,
  type Actor,
  type Board,
  type BoardActivity,
  type BoardData,
  type BoardMember,
  type BoardSummary,
  type Decision,
  type DecisionCategory,
  type DecisionSource,
  type DecisionStatus,
  type VoteStance,
} from "./types";

export type BackendMode = "postgres" | "supabase-storage" | "local";

export interface CreateDecisionInput {
  title: string;
  status?: DecisionStatus;
  category?: DecisionCategory | null;
  rationale?: string;
  revisit_when?: string;
  source?: DecisionSource;
}

export interface CreateBoardInput {
  name: string;
  north_star?: string;
  creator: Actor;
  initial_decisions?: CreateDecisionInput[];
}

export interface UpdateBoardPatch {
  name?: string;
  north_star?: string;
}

export interface UpdateDecisionPatch {
  title?: string;
  status?: DecisionStatus;
  category?: DecisionCategory | null;
  rationale?: string;
  revisit_when?: string;
}

export interface CreateDecisionsOptions {
  viaSyncToken?: string;
}

export interface ZenoStore {
  getBackendMode(): BackendMode;
  resolveBackendMode(): Promise<BackendMode>;
  getBoard(slug: string): Promise<BoardData | null>;
  getBoardByInviteCode(code: string): Promise<BoardData | null>;
  listBoardsForUser(userId: string | null | undefined): Promise<BoardSummary[]>;
  createBoard(params: CreateBoardInput): Promise<BoardData>;
  updateBoard(slug: string, actor: Actor, patch: UpdateBoardPatch): Promise<BoardData>;
  joinBoard(
    inviteCode: string,
    userId: string,
    displayName: string,
  ): Promise<{ board: Board; member: BoardMember }>;
  createDecisions(
    slug: string,
    actor: Actor,
    items: CreateDecisionInput[],
    options?: CreateDecisionsOptions,
  ): Promise<{ board: Board; created: Decision[] }>;
  updateDecision(
    slug: string,
    decisionId: string,
    actor: Actor,
    patch: UpdateDecisionPatch,
  ): Promise<{ board: Board; decision: Decision }>;
  archiveDecision(
    slug: string,
    decisionId: string,
    actor: Actor,
  ): Promise<{ board: Board; decision: Decision }>;
  restoreDecision(
    slug: string,
    decisionId: string,
    actor: Actor,
  ): Promise<{ board: Board; decision: Decision }>;
  toggleVote(
    slug: string,
    decisionId: string,
    actor: Actor,
    stance: VoteStance,
  ): Promise<{ board: Board; decision: Decision }>;
  addComment(
    slug: string,
    decisionId: string,
    actor: Actor,
    text: string,
  ): Promise<{ board: Board; decision: Decision }>;
  revertActivity(
    slug: string,
    activityId: string,
    actor: Actor,
  ): Promise<{ board: Board; decision: Decision | null }>;
}

// ---------------------------------------------------------------------------
// Helpers & Pure Domain Transitions (shared identically across all 3 tiers)
// ---------------------------------------------------------------------------

const MAX_ACTIVITIES = 200;
const INVITE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const RESERVED_SLUGS = new Set([
  "demo",
  "new",
  "join",
  "api",
  "health",
  "login",
  "logout",
  "settings",
  "admin",
  "static",
  "auth",
  "_next",
]);

const STATUS_LABELS: Record<DecisionStatus, string> = {
  open: "Deciding",
  decided: "Decided",
  killed: "Not Doing",
};

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 14)}`;
}

function generateInviteCode(length = 10): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += INVITE_ALPHABET[(bytes[i] ?? 0) % INVITE_ALPHABET.length];
  }
  return out;
}

function generateSyncToken(): string {
  return randomBytes(18).toString("base64url");
}

function slugifyBoardName(name: string): string {
  const ascii = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 38)
    .replace(/-+$/g, "");

  if (ascii.length < 2) {
    return `board-${randomBytes(3).toString("hex")}`;
  }
  if (RESERVED_SLUGS.has(ascii)) {
    return `${ascii}-board`;
  }
  return ascii;
}

function toSummary(board: Board): BoardSummary {
  return {
    id: board.id,
    slug: board.slug,
    name: board.name,
    version: board.version,
    updated_at: board.updated_at,
  };
}

function pushActivity(data: BoardData, activity: BoardActivity): void {
  data.activities.unshift(activity);
  if (data.activities.length > MAX_ACTIVITIES) {
    data.activities.length = MAX_ACTIVITIES;
  }
}

function assertAndTouchWriter(
  data: BoardData,
  actor: Actor,
  now: string,
  options?: CreateDecisionsOptions,
): string {
  if (options?.viaSyncToken !== undefined) {
    if (!verifySyncToken(data.board, options.viaSyncToken)) {
      throw new ZenoError("FORBIDDEN", "Invalid sync token for this board.");
    }
    return sanitizeDisplayName(actor.displayName, "AI Agent");
  }

  const displayName = sanitizeDisplayName(actor.displayName, "Teammate");
  const existing = data.members.find((m) => m.user_id === actor.userId);

  if (existing) {
    existing.display_name = displayName;
    existing.last_active_at = now;
    return displayName;
  }

  if (data.board.slug === DEMO_SLUG) {
    data.members.push({
      user_id: actor.userId,
      display_name: displayName,
      role: "member",
      joined_at: now,
      last_active_at: now,
    });
    return displayName;
  }

  throw new ZenoError(
    "FORBIDDEN",
    "You must join this board via invite link before making changes.",
  );
}

function parseOrThrow<T>(
  result: { success: true; data: T } | { success: false; error: { issues: Array<{ message: string }> } },
): T {
  if (result.success) return result.data;
  const msg = result.error.issues.map((i) => i.message).join("; ") || "Invalid input";
  throw new ZenoError("VALIDATION", msg);
}

function buildNewBoardData(slug: string, params: CreateBoardInput): BoardData {
  const parsed = parseOrThrow(
    createBoardSchema.safeParse({
      name: params.name,
      north_star: params.north_star ?? "",
      creator_name: params.creator.displayName,
      initial_decisions: params.initial_decisions ?? [],
    }),
  );

  const userId = params.creator.userId.trim();
  if (!userId) {
    throw new ZenoError("VALIDATION", "Creator userId is required.");
  }

  const now = nowIso();
  const displayName = sanitizeDisplayName(parsed.creator_name ?? params.creator.displayName, "Owner");
  const decisions: Decision[] = [];
  const activities: BoardActivity[] = [];
  let nextSeq = 1;

  for (const item of parsed.initial_decisions) {
    const seq = nextSeq++;
    const decision: Decision = {
      id: makeId("dec"),
      seq,
      status: item.status,
      category: item.category ?? null,
      title: item.title,
      rationale: item.rationale,
      revisit_when: item.revisit_when,
      author_id: userId,
      author_name: displayName,
      source: item.source,
      votes: [],
      comments: [],
      archived_at: null,
      created_at: now,
      updated_at: now,
    };
    decisions.push(decision);
    activities.unshift({
      id: makeId("act"),
      decision_id: decision.id,
      decision_seq: seq,
      actor_name: displayName,
      action: "created",
      summary: `Added ${formatDecisionCode(seq)} to ${STATUS_LABELS[decision.status]}: ${decision.title}`,
      before: null,
      after: {
        status: decision.status,
        title: decision.title,
        category: decision.category,
        rationale: decision.rationale,
        revisit_when: decision.revisit_when,
      },
      created_at: now,
    });
  }

  return {
    board: {
      id: makeId("brd"),
      slug,
      name: parsed.name,
      north_star: parsed.north_star,
      invite_code: generateInviteCode(10),
      sync_token: generateSyncToken(),
      version: 1,
      next_seq: nextSeq,
      created_at: now,
      updated_at: now,
    },
    members: [
      {
        user_id: userId,
        display_name: displayName,
        role: "owner",
        joined_at: now,
        last_active_at: now,
      },
    ],
    decisions,
    activities: activities.slice(0, MAX_ACTIVITIES),
  };
}

function mutateUpdateBoard(
  current: BoardData,
  actor: Actor,
  patch: UpdateBoardPatch,
): { next: BoardData; result: BoardData } {
  const parsed = parseOrThrow(updateBoardSchema.safeParse(patch));
  const next = structuredClone(current);
  const now = nowIso();
  const actorName = assertAndTouchWriter(next, actor, now);

  const prevName = next.board.name;
  const prevStar = next.board.north_star;
  const newName = parsed.name ?? prevName;
  const newStar = parsed.north_star ?? prevStar;

  if (newName === prevName && newStar === prevStar) {
    return { next, result: structuredClone(next) };
  }

  next.board.name = newName;
  next.board.north_star = newStar;
  next.board.version += 1;
  next.board.updated_at = now;

  pushActivity(next, {
    id: makeId("act"),
    decision_id: null,
    decision_seq: null,
    actor_name: actorName,
    action: "board_updated",
    summary:
      newName !== prevName
        ? `Renamed board to "${newName}"`
        : "Updated board north star",
    before: { title: prevName, rationale: prevStar },
    after: { title: newName, rationale: newStar },
    created_at: now,
  });

  return { next, result: structuredClone(next) };
}

function mutateJoinBoard(
  current: BoardData,
  userId: string,
  displayName: string,
): { next: BoardData; result: { board: Board; member: BoardMember } } {
  const cleanUserId = userId.trim();
  if (!cleanUserId) {
    throw new ZenoError("VALIDATION", "userId is required.");
  }
  const parsed = parseOrThrow(joinBoardSchema.safeParse({ display_name: displayName }));
  const next = structuredClone(current);
  const now = nowIso();

  let member = next.members.find((m) => m.user_id === cleanUserId);
  if (member) {
    // Preserve existing role ("owner" stays "owner"!)
    member.display_name = parsed.display_name;
    member.last_active_at = now;
  } else {
    member = {
      user_id: cleanUserId,
      display_name: parsed.display_name,
      role: "member",
      joined_at: now,
      last_active_at: now,
    };
    next.members.push(member);
  }

  next.board.version += 1;
  next.board.updated_at = now;

  return {
    next,
    result: {
      board: structuredClone(next.board),
      member: structuredClone(member),
    },
  };
}

function mutateCreateDecisions(
  current: BoardData,
  actor: Actor,
  items: CreateDecisionInput[],
  options?: CreateDecisionsOptions,
): { next: BoardData; result: { board: Board; created: Decision[] } } {
  if (!Array.isArray(items) || items.length === 0) {
    throw new ZenoError("VALIDATION", "At least one decision is required.");
  }
  if (items.length > 30) {
    throw new ZenoError("VALIDATION", "At most 30 decisions can be added at once.");
  }

  const parsedItems = items.map((item) => parseOrThrow(createDecisionSchema.safeParse(item)));
  const next = structuredClone(current);
  const now = nowIso();
  const actorName = assertAndTouchWriter(next, actor, now, options);
  const created: Decision[] = [];

  for (const item of parsedItems) {
    const seq = next.board.next_seq;
    next.board.next_seq += 1;

    const decision: Decision = {
      id: makeId("dec"),
      seq,
      status: options?.viaSyncToken ? "open" : item.status,
      category: item.category ?? null,
      title: item.title,
      rationale: item.rationale,
      revisit_when: item.revisit_when,
      author_id: actor.userId,
      author_name: actorName,
      source: options?.viaSyncToken ? "ai" : item.source,
      votes: [],
      comments: [],
      archived_at: null,
      created_at: now,
      updated_at: now,
    };

    next.decisions.push(decision);
    created.push(structuredClone(decision));

    pushActivity(next, {
      id: makeId("act"),
      decision_id: decision.id,
      decision_seq: decision.seq,
      actor_name: actorName,
      action: "created",
      summary: `Added ${formatDecisionCode(decision.seq)} to ${STATUS_LABELS[decision.status]}: ${decision.title}`,
      before: null,
      after: {
        status: decision.status,
        title: decision.title,
        category: decision.category,
        rationale: decision.rationale,
        revisit_when: decision.revisit_when,
      },
      created_at: now,
    });
  }

  next.board.version += 1;
  next.board.updated_at = now;

  return {
    next,
    result: {
      board: structuredClone(next.board),
      created,
    },
  };
}

function mutateUpdateDecision(
  current: BoardData,
  decisionId: string,
  actor: Actor,
  patch: UpdateDecisionPatch,
): { next: BoardData; result: { board: Board; decision: Decision } } {
  const parsed = parseOrThrow(updateDecisionSchema.safeParse(patch));
  const next = structuredClone(current);
  const now = nowIso();
  const actorName = assertAndTouchWriter(next, actor, now);

  const decision = next.decisions.find((d) => d.id === decisionId);
  if (!decision) {
    throw new ZenoError("NOT_FOUND", "Decision not found.");
  }
  if (decision.archived_at !== null) {
    throw new ZenoError("VALIDATION", "Restore this archived decision before editing.");
  }

  const before: Partial<Decision> = {};
  const after: Partial<Decision> = {};
  let changed = false;
  let statusChanged = false;
  const prevStatus = decision.status;

  if (parsed.title !== undefined && parsed.title !== decision.title) {
    before.title = decision.title;
    after.title = parsed.title;
    decision.title = parsed.title;
    changed = true;
  }
  if (parsed.status !== undefined && parsed.status !== decision.status) {
    before.status = decision.status;
    after.status = parsed.status;
    decision.status = parsed.status;
    changed = true;
    statusChanged = true;
  }
  if (parsed.category !== undefined && parsed.category !== decision.category) {
    before.category = decision.category;
    after.category = parsed.category;
    decision.category = parsed.category;
    changed = true;
  }
  if (parsed.rationale !== undefined && parsed.rationale !== decision.rationale) {
    before.rationale = decision.rationale;
    after.rationale = parsed.rationale;
    decision.rationale = parsed.rationale;
    changed = true;
  }
  if (parsed.revisit_when !== undefined && parsed.revisit_when !== decision.revisit_when) {
    before.revisit_when = decision.revisit_when;
    after.revisit_when = parsed.revisit_when;
    decision.revisit_when = parsed.revisit_when;
    changed = true;
  }

  if (!changed) {
    return {
      next,
      result: {
        board: structuredClone(next.board),
        decision: structuredClone(decision),
      },
    };
  }

  decision.updated_at = now;
  next.board.version += 1;
  next.board.updated_at = now;

  const code = formatDecisionCode(decision.seq);
  const summary = statusChanged
    ? `Moved ${code} from ${STATUS_LABELS[prevStatus]} to ${STATUS_LABELS[decision.status]}`
    : `Updated ${code}: ${decision.title}`;

  pushActivity(next, {
    id: makeId("act"),
    decision_id: decision.id,
    decision_seq: decision.seq,
    actor_name: actorName,
    action: statusChanged ? "moved" : "updated",
    summary,
    before,
    after,
    created_at: now,
  });

  return {
    next,
    result: {
      board: structuredClone(next.board),
      decision: structuredClone(decision),
    },
  };
}

function mutateArchiveDecision(
  current: BoardData,
  decisionId: string,
  actor: Actor,
): { next: BoardData; result: { board: Board; decision: Decision } } {
  const next = structuredClone(current);
  const now = nowIso();
  const actorName = assertAndTouchWriter(next, actor, now);

  const decision = next.decisions.find((d) => d.id === decisionId);
  if (!decision) {
    throw new ZenoError("NOT_FOUND", "Decision not found.");
  }

  if (decision.archived_at !== null) {
    return {
      next,
      result: {
        board: structuredClone(next.board),
        decision: structuredClone(decision),
      },
    };
  }

  decision.archived_at = now;
  decision.updated_at = now;
  next.board.version += 1;
  next.board.updated_at = now;

  pushActivity(next, {
    id: makeId("act"),
    decision_id: decision.id,
    decision_seq: decision.seq,
    actor_name: actorName,
    action: "archived",
    summary: `Archived ${formatDecisionCode(decision.seq)}: ${decision.title}`,
    before: { archived_at: null, status: decision.status },
    after: { archived_at: now },
    created_at: now,
  });

  return {
    next,
    result: {
      board: structuredClone(next.board),
      decision: structuredClone(decision),
    },
  };
}

function mutateRestoreDecision(
  current: BoardData,
  decisionId: string,
  actor: Actor,
): { next: BoardData; result: { board: Board; decision: Decision } } {
  const next = structuredClone(current);
  const now = nowIso();
  const actorName = assertAndTouchWriter(next, actor, now);

  const decision = next.decisions.find((d) => d.id === decisionId);
  if (!decision) {
    throw new ZenoError("NOT_FOUND", "Decision not found.");
  }

  if (decision.archived_at === null) {
    return {
      next,
      result: {
        board: structuredClone(next.board),
        decision: structuredClone(decision),
      },
    };
  }

  const prevArchivedAt = decision.archived_at;
  decision.archived_at = null;
  decision.updated_at = now;
  next.board.version += 1;
  next.board.updated_at = now;

  pushActivity(next, {
    id: makeId("act"),
    decision_id: decision.id,
    decision_seq: decision.seq,
    actor_name: actorName,
    action: "restored",
    summary: `Restored ${formatDecisionCode(decision.seq)}: ${decision.title}`,
    before: { archived_at: prevArchivedAt },
    after: { archived_at: null },
    created_at: now,
  });

  return {
    next,
    result: {
      board: structuredClone(next.board),
      decision: structuredClone(decision),
    },
  };
}

function mutateToggleVote(
  current: BoardData,
  decisionId: string,
  actor: Actor,
  stance: VoteStance,
): { next: BoardData; result: { board: Board; decision: Decision } } {
  const parsed = parseOrThrow(voteSchema.safeParse({ stance }));
  const next = structuredClone(current);
  const now = nowIso();
  const actorName = assertAndTouchWriter(next, actor, now);

  const decision = next.decisions.find((d) => d.id === decisionId);
  if (!decision) {
    throw new ZenoError("NOT_FOUND", "Decision not found.");
  }
  if (decision.archived_at !== null) {
    throw new ZenoError("VALIDATION", "Cannot vote on an archived decision.");
  }

  const existingIdx = decision.votes.findIndex((v) => v.user_id === actor.userId);
  if (existingIdx >= 0) {
    const existing = decision.votes[existingIdx]!;
    if (existing.stance === parsed.stance) {
      decision.votes.splice(existingIdx, 1);
    } else {
      existing.stance = parsed.stance;
      existing.name = actorName;
      existing.at = now;
    }
  } else {
    decision.votes.push({
      user_id: actor.userId,
      name: actorName,
      stance: parsed.stance,
      at: now,
    });
  }

  decision.updated_at = now;
  next.board.version += 1;
  next.board.updated_at = now;

  return {
    next,
    result: {
      board: structuredClone(next.board),
      decision: structuredClone(decision),
    },
  };
}

function mutateAddComment(
  current: BoardData,
  decisionId: string,
  actor: Actor,
  text: string,
): { next: BoardData; result: { board: Board; decision: Decision } } {
  const parsed = parseOrThrow(commentSchema.safeParse({ text }));
  const next = structuredClone(current);
  const now = nowIso();
  const actorName = assertAndTouchWriter(next, actor, now);

  const decision = next.decisions.find((d) => d.id === decisionId);
  if (!decision) {
    throw new ZenoError("NOT_FOUND", "Decision not found.");
  }
  if (decision.archived_at !== null) {
    throw new ZenoError("VALIDATION", "Cannot comment on an archived decision.");
  }

  decision.comments.push({
    id: makeId("cmt"),
    user_id: actor.userId,
    name: actorName,
    text: parsed.text,
    at: now,
  });

  decision.updated_at = now;
  next.board.version += 1;
  next.board.updated_at = now;

  return {
    next,
    result: {
      board: structuredClone(next.board),
      decision: structuredClone(decision),
    },
  };
}

function mutateRevertActivity(
  current: BoardData,
  activityId: string,
  actor: Actor,
): { next: BoardData; result: { board: Board; decision: Decision | null } } {
  const next = structuredClone(current);
  const now = nowIso();
  const actorName = assertAndTouchWriter(next, actor, now);

  const target = next.activities.find((a) => a.id === activityId);
  if (!target) {
    throw new ZenoError("NOT_FOUND", "Activity entry not found.");
  }

  if (target.action === "board_updated") {
    if (!target.before) {
      throw new ZenoError("VALIDATION", "This board change cannot be reverted.");
    }
    const prevName = next.board.name;
    const prevStar = next.board.north_star;
    if (typeof target.before.title === "string" && target.before.title.trim()) {
      next.board.name = target.before.title;
    }
    if (typeof target.before.rationale === "string") {
      next.board.north_star = target.before.rationale;
    }
    next.board.version += 1;
    next.board.updated_at = now;

    pushActivity(next, {
      id: makeId("act"),
      decision_id: null,
      decision_seq: null,
      actor_name: actorName,
      action: "reverted",
      summary: `Reverted board update: ${target.summary}`,
      before: { title: prevName, rationale: prevStar },
      after: { title: next.board.name, rationale: next.board.north_star },
      created_at: now,
    });

    return {
      next,
      result: { board: structuredClone(next.board), decision: null },
    };
  }

  if (!target.decision_id) {
    throw new ZenoError("VALIDATION", "This activity entry cannot be reverted.");
  }

  const decision = next.decisions.find((d) => d.id === target.decision_id);
  if (!decision) {
    throw new ZenoError("NOT_FOUND", "Target decision no longer exists.");
  }

  const beforeSnap: Partial<Decision> = {};
  const afterSnap: Partial<Decision> = {};

  if (target.action === "created") {
    beforeSnap.archived_at = decision.archived_at;
    decision.archived_at = now;
    afterSnap.archived_at = now;
  } else if (target.action === "archived") {
    beforeSnap.archived_at = decision.archived_at;
    decision.archived_at = null;
    afterSnap.archived_at = null;
  } else if (target.action === "restored") {
    beforeSnap.archived_at = decision.archived_at;
    decision.archived_at = now;
    afterSnap.archived_at = now;
  } else if (target.before) {
    const snap = target.before;
    if (snap.title !== undefined) {
      beforeSnap.title = decision.title;
      decision.title = snap.title;
      afterSnap.title = snap.title;
    }
    if (snap.status !== undefined) {
      beforeSnap.status = decision.status;
      decision.status = snap.status;
      afterSnap.status = snap.status;
    }
    if (snap.category !== undefined) {
      beforeSnap.category = decision.category;
      decision.category = snap.category;
      afterSnap.category = snap.category;
    }
    if (snap.rationale !== undefined) {
      beforeSnap.rationale = decision.rationale;
      decision.rationale = snap.rationale;
      afterSnap.rationale = snap.rationale;
    }
    if (snap.revisit_when !== undefined) {
      beforeSnap.revisit_when = decision.revisit_when;
      decision.revisit_when = snap.revisit_when;
      afterSnap.revisit_when = snap.revisit_when;
    }
    if (snap.archived_at !== undefined) {
      beforeSnap.archived_at = decision.archived_at;
      decision.archived_at = snap.archived_at;
      afterSnap.archived_at = snap.archived_at;
    }
  } else {
    throw new ZenoError("VALIDATION", "This activity entry does not have a revert snapshot.");
  }

  decision.updated_at = now;
  next.board.version += 1;
  next.board.updated_at = now;

  pushActivity(next, {
    id: makeId("act"),
    decision_id: decision.id,
    decision_seq: decision.seq,
    actor_name: actorName,
    action: "reverted",
    summary: `Reverted ${formatDecisionCode(decision.seq)}: ${target.summary}`,
    before: beforeSnap,
    after: afterSnap,
    created_at: now,
  });

  return {
    next,
    result: {
      board: structuredClone(next.board),
      decision: structuredClone(decision),
    },
  };
}

// ---------------------------------------------------------------------------
// Low-Level BoardDriver Abstraction (3 Tiers)
// ---------------------------------------------------------------------------

interface BoardDriver {
  readonly mode: BackendMode;
  getBySlug(slug: string): Promise<BoardData | null>;
  getByInviteCode(code: string): Promise<BoardData | null>;
  listSummariesForUser(userId: string | null | undefined): Promise<BoardSummary[]>;
  insertBoard(data: BoardData): Promise<void>;
  mutateBoard<R>(
    slug: string,
    mutator: (current: BoardData) => { next: BoardData; result: R },
    options?: { indexMemberUserId?: string },
  ): Promise<R>;
}

class DuplicateSlugError extends Error {
  constructor(slug: string) {
    super(`Slug "${slug}" already exists`);
    this.name = "DuplicateSlugError";
  }
}

// ---------------------------------------------------------------------------
// Tier 1: Postgres Driver (ACID row-level FOR UPDATE locking, zero v1 collision)
// ---------------------------------------------------------------------------

function getPostgresUrl(): string | null {
  return (
    process.env.POSTGRES_URL?.trim() ||
    process.env.POSTGRES_PRISMA_URL?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    null
  );
}

function shouldUsePostgresSsl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();
    if (sslMode === "disable") return false;
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") return false;
    return true;
  } catch {
    return false;
  }
}

class PostgresBoardDriver implements BoardDriver {
  readonly mode: BackendMode = "postgres";
  private readonly pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      max: 5,
      connectionTimeoutMillis: 3000,
      idleTimeoutMillis: 10000,
      query_timeout: 5000,
      statement_timeout: 5000,
      ssl: shouldUsePostgresSsl(connectionString)
        ? { rejectUnauthorized: false }
        : false,
    });
    this.pool.on("error", (err) => {
      console.warn("[zeno:postgres] idle pool error:", err.message);
    });
  }

  async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS public.zeno_boards_v3 (
        slug TEXT PRIMARY KEY,
        invite_code TEXT UNIQUE NOT NULL,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await this.pool.query(`
      CREATE INDEX IF NOT EXISTS idx_zeno_boards_v3_updated_at
        ON public.zeno_boards_v3 (updated_at DESC);
    `);
    await this.ensureDemoSeed();
  }

  async close(): Promise<void> {
    await this.pool.end().catch(() => {});
  }

  private async ensureDemoSeed(): Promise<void> {
    const demo = createDemoBoardData();
    await this.pool.query(
      `INSERT INTO public.zeno_boards_v3 (slug, invite_code, data, updated_at)
       VALUES ($1, $2, $3::jsonb, $4::timestamptz)
       ON CONFLICT (slug) DO NOTHING`,
      [demo.board.slug, demo.board.invite_code, JSON.stringify(demo), demo.board.updated_at],
    );
  }

  async getBySlug(slug: string): Promise<BoardData | null> {
    const res = await this.pool.query<{ data: BoardData }>(
      `SELECT data FROM public.zeno_boards_v3 WHERE slug = $1 LIMIT 1`,
      [slug],
    );
    if (res.rows[0]) return structuredClone(res.rows[0].data);
    if (slug === DEMO_SLUG) {
      await this.ensureDemoSeed();
      const seeded = await this.pool.query<{ data: BoardData }>(
        `SELECT data FROM public.zeno_boards_v3 WHERE slug = $1 LIMIT 1`,
        [DEMO_SLUG],
      );
      return seeded.rows[0] ? structuredClone(seeded.rows[0].data) : createDemoBoardData();
    }
    return null;
  }

  async getByInviteCode(code: string): Promise<BoardData | null> {
    const res = await this.pool.query<{ data: BoardData }>(
      `SELECT data FROM public.zeno_boards_v3 WHERE invite_code = $1 LIMIT 1`,
      [code],
    );
    if (res.rows[0]) return structuredClone(res.rows[0].data);
    if (code === DEMO_INVITE_CODE) {
      await this.ensureDemoSeed();
      return this.getBySlug(DEMO_SLUG);
    }
    return null;
  }

  async listSummariesForUser(userId: string | null | undefined): Promise<BoardSummary[]> {
    await this.ensureDemoSeed();
    if (!userId) {
      const demo = await this.getBySlug(DEMO_SLUG);
      return demo ? [toSummary(demo.board)] : [];
    }
    const res = await this.pool.query<{ board: Board }>(
      `SELECT data->'board' AS board
       FROM public.zeno_boards_v3
       WHERE slug = $1
          OR EXISTS (
            SELECT 1
            FROM jsonb_array_elements(data->'members') AS m
            WHERE m->>'user_id' = $2
          )
       ORDER BY updated_at DESC
       LIMIT 100`,
      [DEMO_SLUG, userId],
    );
    return res.rows.map((r) => toSummary(r.board));
  }

  async insertBoard(data: BoardData): Promise<void> {
    try {
      await this.pool.query(
        `INSERT INTO public.zeno_boards_v3 (slug, invite_code, data, updated_at)
         VALUES ($1, $2, $3::jsonb, $4::timestamptz)`,
        [data.board.slug, data.board.invite_code, JSON.stringify(data), data.board.updated_at],
      );
    } catch (err) {
      const pgErr = err as { code?: string };
      if (pgErr?.code === "23505") {
        throw new DuplicateSlugError(data.board.slug);
      }
      throw err;
    }
  }

  async mutateBoard<R>(
    slug: string,
    mutator: (current: BoardData) => { next: BoardData; result: R },
  ): Promise<R> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      let row = await client.query<{ data: BoardData }>(
        `SELECT data FROM public.zeno_boards_v3 WHERE slug = $1 FOR UPDATE`,
        [slug],
      );

      if (!row.rows[0] && slug === DEMO_SLUG) {
        const demo = createDemoBoardData();
        await client.query(
          `INSERT INTO public.zeno_boards_v3 (slug, invite_code, data, updated_at)
           VALUES ($1, $2, $3::jsonb, $4::timestamptz)
           ON CONFLICT (slug) DO NOTHING`,
          [demo.board.slug, demo.board.invite_code, JSON.stringify(demo), demo.board.updated_at],
        );
        row = await client.query<{ data: BoardData }>(
          `SELECT data FROM public.zeno_boards_v3 WHERE slug = $1 FOR UPDATE`,
          [slug],
        );
      }

      if (!row.rows[0]) {
        await client.query("ROLLBACK");
        throw new ZenoError("NOT_FOUND", `Board "${slug}" not found.`);
      }

      const { next, result } = mutator(row.rows[0].data);

      await client.query(
        `UPDATE public.zeno_boards_v3
         SET data = $2::jsonb, invite_code = $3, updated_at = $4::timestamptz
         WHERE slug = $1`,
        [slug, JSON.stringify(next), next.board.invite_code, next.board.updated_at],
      );
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}

// ---------------------------------------------------------------------------
// Tier 2: Supabase Storage Driver (zero manual SQL on existing Vercel Supabase!)
// ---------------------------------------------------------------------------

const STORAGE_BUCKET = "zeno-boards-v3";

function getSupabaseConfig(): { url: string; serviceRoleKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) return null;
  if (!/^https?:\/\//i.test(url)) return null;
  return { url, serviceRoleKey };
}

class SupabaseStorageBoardDriver implements BoardDriver {
  readonly mode: BackendMode = "supabase-storage";
  private readonly sb: SupabaseClient;

  constructor(url: string, serviceRoleKey: string) {
    this.sb = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) =>
          fetch(input, {
            ...init,
            cache: "no-store",
            signal: init?.signal ?? AbortSignal.timeout(4000),
          }),
      },
    });
  }

  async init(): Promise<void> {
    const { data, error } = await this.sb.storage.getBucket(STORAGE_BUCKET);
    if (error || !data) {
      const msg = (error?.message ?? "").toLowerCase();
      const missing =
        msg.includes("not found") ||
        msg.includes("does not exist") ||
        (error as { statusCode?: string | number } | null)?.statusCode === "404" ||
        (error as { statusCode?: string | number } | null)?.statusCode === 404;

      if (!missing) {
        throw new Error(error?.message || "Supabase storage probe failed");
      }

      const created = await this.sb.storage.createBucket(STORAGE_BUCKET, { public: false });
      if (created.error && !created.error.message.toLowerCase().includes("already exists")) {
        throw new Error(created.error.message);
      }
    }

    const existingDemo = await this.readJson<BoardData>(this.boardPath(DEMO_SLUG));
    if (!existingDemo) {
      const demo = createDemoBoardData();
      await this.writeJson(this.boardPath(DEMO_SLUG), demo, true);
      await this.writeJson(this.invitePath(DEMO_INVITE_CODE), { slug: DEMO_SLUG }, true);
    }
  }

  private boardPath(slug: string): string {
    return `boards/${encodeURIComponent(slug)}.json`;
  }

  private invitePath(code: string): string {
    return `invites/${encodeURIComponent(code)}.json`;
  }

  private userIndexPath(userId: string): string {
    return `users/${encodeURIComponent(userId)}.json`;
  }

  private async readJson<T>(objectPath: string): Promise<T | null> {
    const { data, error } = await this.sb.storage.from(STORAGE_BUCKET).download(objectPath);
    if (error || !data) {
      const msg = (error?.message ?? "").toLowerCase();
      const code = (error as { statusCode?: string | number } | null)?.statusCode;
      if (
        code === 404 ||
        code === "404" ||
        code === 400 ||
        code === "400" ||
        msg.includes("not found") ||
        msg.includes("object not found")
      ) {
        return null;
      }
      throw new Error(error?.message || `Failed to read ${objectPath}`);
    }
    const text = await data.text();
    return JSON.parse(text) as T;
  }

  private async writeJson(objectPath: string, value: unknown, upsert: boolean): Promise<void> {
    const payload = Buffer.from(JSON.stringify(value), "utf8");
    const { error } = await this.sb.storage.from(STORAGE_BUCKET).upload(objectPath, payload, {
      contentType: "application/json",
      cacheControl: "0",
      upsert,
    });
    if (error) {
      const msg = error.message.toLowerCase();
      if (!upsert && (msg.includes("already exists") || msg.includes("duplicate"))) {
        throw new DuplicateSlugError(objectPath);
      }
      throw new Error(error.message);
    }
  }

  private async addSlugToUserIndex(userId: string, slug: string): Promise<void> {
    if (!userId || slug === DEMO_SLUG) return;
    const indexPath = this.userIndexPath(userId);
    const current = (await this.readJson<{ slugs: string[] }>(indexPath)) ?? { slugs: [] };
    if (!current.slugs.includes(slug)) {
      current.slugs.unshift(slug);
      await this.writeJson(indexPath, current, true);
    }
  }

  async getBySlug(slug: string): Promise<BoardData | null> {
    const found = await this.readJson<BoardData>(this.boardPath(slug));
    if (found) return found;
    if (slug === DEMO_SLUG) {
      const demo = createDemoBoardData();
      await this.writeJson(this.boardPath(DEMO_SLUG), demo, true);
      await this.writeJson(this.invitePath(DEMO_INVITE_CODE), { slug: DEMO_SLUG }, true);
      return demo;
    }
    return null;
  }

  async getByInviteCode(code: string): Promise<BoardData | null> {
    const link = await this.readJson<{ slug: string }>(this.invitePath(code));
    if (link?.slug) return this.getBySlug(link.slug);
    if (code === DEMO_INVITE_CODE) return this.getBySlug(DEMO_SLUG);
    return null;
  }

  async listSummariesForUser(userId: string | null | undefined): Promise<BoardSummary[]> {
    const slugs = new Set<string>([DEMO_SLUG]);
    if (userId) {
      const idx = await this.readJson<{ slugs: string[] }>(this.userIndexPath(userId));
      for (const s of idx?.slugs ?? []) slugs.add(s);
    }

    const boards = await Promise.all(Array.from(slugs).map((s) => this.getBySlug(s)));
    const summaries: BoardSummary[] = [];
    for (const b of boards) {
      if (!b) continue;
      if (b.board.slug === DEMO_SLUG || (userId && b.members.some((m) => m.user_id === userId))) {
        summaries.push(toSummary(b.board));
      }
    }
    summaries.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return summaries;
  }

  async insertBoard(data: BoardData): Promise<void> {
    await this.writeJson(this.boardPath(data.board.slug), data, false);
    await this.writeJson(this.invitePath(data.board.invite_code), { slug: data.board.slug }, true);
    for (const m of data.members) {
      await this.addSlugToUserIndex(m.user_id, data.board.slug);
    }
  }

  async mutateBoard<R>(
    slug: string,
    mutator: (current: BoardData) => { next: BoardData; result: R },
    options?: { indexMemberUserId?: string },
  ): Promise<R> {
    const current = await this.getBySlug(slug);
    if (!current) {
      throw new ZenoError("NOT_FOUND", `Board "${slug}" not found.`);
    }
    const { next, result } = mutator(current);
    await this.writeJson(this.boardPath(slug), next, true);
    if (options?.indexMemberUserId) {
      await this.addSlugToUserIndex(options.indexMemberUserId, slug);
    }
    return result;
  }
}

// ---------------------------------------------------------------------------
// Tier 3: Local File / Memory Driver (atomic disk write + silent EROFS fallback)
// ---------------------------------------------------------------------------

interface PersistedFileShape {
  version: 3;
  boards: Record<string, BoardData>;
}

function defaultLocalFilePath(): string {
  if (process.env.ZENO_DATA_FILE?.trim()) {
    return path.resolve(process.env.ZENO_DATA_FILE.trim());
  }
  if (process.env.VERCEL) {
    return "/tmp/zeno-boards-v3.json";
  }
  return path.resolve(process.cwd(), ".zeno-data/boards-v3.json");
}

class LocalBoardDriver implements BoardDriver {
  readonly mode: BackendMode = "local";
  private readonly boards = new Map<string, BoardData>();
  private readonly filePath: string | null;

  constructor(filePath?: string | null) {
    this.filePath = filePath === undefined ? defaultLocalFilePath() : filePath;
    this.loadFromDisk();
    this.ensureDemoSeed();
  }

  private loadFromDisk(): void {
    if (!this.filePath || !existsSync(this.filePath)) return;
    try {
      const raw = readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedFileShape>;
      if (parsed && typeof parsed.boards === "object" && parsed.boards !== null) {
        for (const [slug, data] of Object.entries(parsed.boards)) {
          if (data?.board?.slug) {
            this.boards.set(slug, data);
          }
        }
      }
    } catch {
      // Ignore corrupt or unreadable local file; start fresh with demo seed.
    }
  }

  private saveToDisk(): void {
    if (!this.filePath) return;
    let tmpPath: string | null = null;
    try {
      mkdirSync(path.dirname(this.filePath), { recursive: true });
      const payload: PersistedFileShape = {
        version: 3,
        boards: Object.fromEntries(this.boards.entries()),
      };
      tmpPath = `${this.filePath}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
      writeFileSync(tmpPath, JSON.stringify(payload, null, 2), "utf8");
      renameSync(tmpPath, this.filePath);
    } catch {
      // EROFS or sandboxed filesystem: keep running cleanly in memory.
      if (tmpPath) {
        try {
          unlinkSync(tmpPath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
  }

  private ensureDemoSeed(): void {
    if (!this.boards.has(DEMO_SLUG)) {
      this.boards.set(DEMO_SLUG, createDemoBoardData());
      this.saveToDisk();
    }
  }

  async getBySlug(slug: string): Promise<BoardData | null> {
    if (slug === DEMO_SLUG) this.ensureDemoSeed();
    const found = this.boards.get(slug);
    return found ? structuredClone(found) : null;
  }

  async getByInviteCode(code: string): Promise<BoardData | null> {
    this.ensureDemoSeed();
    for (const data of this.boards.values()) {
      if (data.board.invite_code === code) {
        return structuredClone(data);
      }
    }
    return null;
  }

  async listSummariesForUser(userId: string | null | undefined): Promise<BoardSummary[]> {
    this.ensureDemoSeed();
    const summaries: BoardSummary[] = [];
    for (const data of this.boards.values()) {
      if (
        data.board.slug === DEMO_SLUG ||
        (userId && data.members.some((m) => m.user_id === userId))
      ) {
        summaries.push(toSummary(data.board));
      }
    }
    summaries.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return summaries;
  }

  async insertBoard(data: BoardData): Promise<void> {
    if (this.boards.has(data.board.slug)) {
      throw new DuplicateSlugError(data.board.slug);
    }
    this.boards.set(data.board.slug, structuredClone(data));
    this.saveToDisk();
  }

  async mutateBoard<R>(
    slug: string,
    mutator: (current: BoardData) => { next: BoardData; result: R },
  ): Promise<R> {
    if (slug === DEMO_SLUG) this.ensureDemoSeed();
    const current = this.boards.get(slug);
    if (!current) {
      throw new ZenoError("NOT_FOUND", `Board "${slug}" not found.`);
    }
    const { next, result } = mutator(structuredClone(current));
    this.boards.set(slug, structuredClone(next));
    this.saveToDisk();
    return result;
  }
}

// ---------------------------------------------------------------------------
// Resilient 3-Tier Auto-Bootstrapping Store
// ---------------------------------------------------------------------------

class ResilientZenoStore implements ZenoStore {
  private driver: BoardDriver | null = null;
  private initPromise: Promise<BoardDriver> | null = null;
  private readonly forcedLocalPath: string | null | undefined;
  private readonly forceLocalOnly: boolean;

  constructor(options?: { localOnly?: boolean; localFilePath?: string | null }) {
    this.forceLocalOnly = options?.localOnly ?? false;
    this.forcedLocalPath = options?.localFilePath;
    if (this.forceLocalOnly) {
      this.driver = new LocalBoardDriver(this.forcedLocalPath);
    }
  }

  getBackendMode(): BackendMode {
    return this.driver?.mode ?? "local";
  }

  async resolveBackendMode(): Promise<BackendMode> {
    const d = await this.ensureDriver();
    return d.mode;
  }

  private async ensureDriver(): Promise<BoardDriver> {
    if (this.driver) return this.driver;
    if (!this.initPromise) {
      this.initPromise = this.probeDrivers().then((resolved) => {
        this.driver = resolved;
        return resolved;
      });
    }
    return this.initPromise;
  }

  private async probeDrivers(): Promise<BoardDriver> {
    if (this.forceLocalOnly) {
      return new LocalBoardDriver(this.forcedLocalPath);
    }

    // Tier 1: Postgres
    const pgUrl = getPostgresUrl();
    if (pgUrl) {
      const pgDriver = new PostgresBoardDriver(pgUrl);
      try {
        await pgDriver.init();
        return pgDriver;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[zeno:store] Tier 1 Postgres unavailable (${msg}); trying next tier.`);
        await pgDriver.close();
      }
    }

    // Tier 2: Supabase Storage
    const sbConfig = getSupabaseConfig();
    if (sbConfig) {
      const sbDriver = new SupabaseStorageBoardDriver(sbConfig.url, sbConfig.serviceRoleKey);
      try {
        await sbDriver.init();
        return sbDriver;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(
          `[zeno:store] Tier 2 Supabase Storage unavailable (${msg}); falling back to local store.`,
        );
      }
    }

    // Tier 3: Local file / memory fallback (always succeeds)
    return new LocalBoardDriver(this.forcedLocalPath);
  }

  private async withFallback<R>(op: (driver: BoardDriver) => Promise<R>): Promise<R> {
    const active = await this.ensureDriver();
    try {
      return await op(active);
    } catch (err) {
      if (isZenoError(err) || err instanceof DuplicateSlugError) {
        throw err;
      }
      if (active.mode === "local") {
        throw err;
      }
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `[zeno:store] Runtime error on ${active.mode} (${msg}); degrading cleanly to local store.`,
      );
      const local = new LocalBoardDriver(this.forcedLocalPath);
      this.driver = local;
      this.initPromise = Promise.resolve(local);
      return op(local);
    }
  }

  async getBoard(slug: string): Promise<BoardData | null> {
    const clean = slug.trim().toLowerCase();
    if (!clean) return null;
    return this.withFallback((d) => d.getBySlug(clean));
  }

  async getBoardByInviteCode(code: string): Promise<BoardData | null> {
    const clean = code.trim();
    if (!clean) return null;
    return this.withFallback((d) => d.getByInviteCode(clean));
  }

  async listBoardsForUser(userId: string | null | undefined): Promise<BoardSummary[]> {
    return this.withFallback((d) => d.listSummariesForUser(userId));
  }

  async createBoard(params: CreateBoardInput): Promise<BoardData> {
    const baseSlug = slugifyBoardName(params.name);

    return this.withFallback(async (driver) => {
      for (let attempt = 0; attempt < 8; attempt++) {
        const candidateSlug =
          attempt === 0
            ? baseSlug
            : attempt < 5
              ? `${baseSlug}-${attempt + 1}`
              : `${baseSlug}-${randomBytes(2).toString("hex")}`;

        if (RESERVED_SLUGS.has(candidateSlug)) continue;

        const boardData = buildNewBoardData(candidateSlug, params);
        try {
          await driver.insertBoard(boardData);
          return structuredClone(boardData);
        } catch (err) {
          if (err instanceof DuplicateSlugError) continue;
          throw err;
        }
      }
      throw new ZenoError("CONFLICT", "Could not allocate a unique board slug. Please try again.");
    });
  }

  async updateBoard(slug: string, actor: Actor, patch: UpdateBoardPatch): Promise<BoardData> {
    return this.withFallback((d) =>
      d.mutateBoard(slug.trim().toLowerCase(), (cur) => mutateUpdateBoard(cur, actor, patch)),
    );
  }

  async joinBoard(
    inviteCode: string,
    userId: string,
    displayName: string,
  ): Promise<{ board: Board; member: BoardMember }> {
    const cleanCode = inviteCode.trim();
    if (!cleanCode) {
      throw new ZenoError("NOT_FOUND", "Invite link not found.");
    }
    return this.withFallback(async (d) => {
      const boardData = await d.getByInviteCode(cleanCode);
      if (!boardData) {
        throw new ZenoError("NOT_FOUND", "Invite link not found.");
      }
      return d.mutateBoard(
        boardData.board.slug,
        (cur) => mutateJoinBoard(cur, userId, displayName),
        { indexMemberUserId: userId.trim() },
      );
    });
  }

  async createDecisions(
    slug: string,
    actor: Actor,
    items: CreateDecisionInput[],
    options?: CreateDecisionsOptions,
  ): Promise<{ board: Board; created: Decision[] }> {
    return this.withFallback((d) =>
      d.mutateBoard(slug.trim().toLowerCase(), (cur) =>
        mutateCreateDecisions(cur, actor, items, options),
      ),
    );
  }

  async updateDecision(
    slug: string,
    decisionId: string,
    actor: Actor,
    patch: UpdateDecisionPatch,
  ): Promise<{ board: Board; decision: Decision }> {
    return this.withFallback((d) =>
      d.mutateBoard(slug.trim().toLowerCase(), (cur) =>
        mutateUpdateDecision(cur, decisionId, actor, patch),
      ),
    );
  }

  async archiveDecision(
    slug: string,
    decisionId: string,
    actor: Actor,
  ): Promise<{ board: Board; decision: Decision }> {
    return this.withFallback((d) =>
      d.mutateBoard(slug.trim().toLowerCase(), (cur) =>
        mutateArchiveDecision(cur, decisionId, actor),
      ),
    );
  }

  async restoreDecision(
    slug: string,
    decisionId: string,
    actor: Actor,
  ): Promise<{ board: Board; decision: Decision }> {
    return this.withFallback((d) =>
      d.mutateBoard(slug.trim().toLowerCase(), (cur) =>
        mutateRestoreDecision(cur, decisionId, actor),
      ),
    );
  }

  async toggleVote(
    slug: string,
    decisionId: string,
    actor: Actor,
    stance: VoteStance,
  ): Promise<{ board: Board; decision: Decision }> {
    return this.withFallback((d) =>
      d.mutateBoard(slug.trim().toLowerCase(), (cur) =>
        mutateToggleVote(cur, decisionId, actor, stance),
      ),
    );
  }

  async addComment(
    slug: string,
    decisionId: string,
    actor: Actor,
    text: string,
  ): Promise<{ board: Board; decision: Decision }> {
    return this.withFallback((d) =>
      d.mutateBoard(slug.trim().toLowerCase(), (cur) =>
        mutateAddComment(cur, decisionId, actor, text),
      ),
    );
  }

  async revertActivity(
    slug: string,
    activityId: string,
    actor: Actor,
  ): Promise<{ board: Board; decision: Decision | null }> {
    return this.withFallback((d) =>
      d.mutateBoard(slug.trim().toLowerCase(), (cur) =>
        mutateRevertActivity(cur, activityId, actor),
      ),
    );
  }
}

const globalForStore = globalThis as unknown as {
  __zenoStoreV3?: ResilientZenoStore;
};

export function getStore(): ZenoStore {
  if (!globalForStore.__zenoStoreV3) {
    globalForStore.__zenoStoreV3 = new ResilientZenoStore();
  }
  return globalForStore.__zenoStoreV3;
}

export function createLocalStore(filePath: string | null = null): ZenoStore {
  return new ResilientZenoStore({ localOnly: true, localFilePath: filePath });
}

export function resetStoreForTests(): void {
  delete globalForStore.__zenoStoreV3;
}
