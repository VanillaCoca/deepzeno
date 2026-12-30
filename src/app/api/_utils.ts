import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import {
  DEFAULT_DEMO_ACTOR,
  DEMO_USERS,
  ensureActorForWrite,
  getSessionFromRequest,
  isDemoSlug,
  verifySyncToken,
} from "@/lib/session";
import { getStore } from "@/lib/store";
import {
  isBoardMember,
  isZenoError,
  ZenoError,
  type Actor,
  type BoardData,
} from "@/lib/types";

const DEMO_USER_IDS = new Set<string>(DEMO_USERS.map((u) => u.userId));

export function isDemoUserId(userId: string | null | undefined): boolean {
  if (!userId) return false;
  return DEMO_USER_IDS.has(userId);
}

export function jsonNoStore<T>(
  body: T,
  init?: ResponseInit,
): NextResponse<T> {
  const headers = new Headers(init?.headers);
  if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", "no-store");
  }
  return NextResponse.json(body, { ...init, headers });
}

export async function parseJsonBody(
  req: Request,
): Promise<Record<string, unknown>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ZenoError("VALIDATION", "Invalid JSON request body.");
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new ZenoError("VALIDATION", "Request body must be a JSON object.");
  }
  return raw as Record<string, unknown>;
}

export function formatZodError(err: ZodError): string {
  const messages = err.issues.map((issue) => issue.message).filter(Boolean);
  return messages.length > 0 ? messages.join("; ") : "Invalid request payload.";
}

export function handleApiError(err: unknown): NextResponse {
  if (isZenoError(err)) {
    return jsonNoStore(
      { error: err.code, message: err.message },
      { status: err.status },
    );
  }
  if (err instanceof ZodError) {
    return jsonNoStore(
      { error: "VALIDATION", message: formatZodError(err) },
      { status: 400 },
    );
  }
  console.error("[zeno/api] Unexpected error:", err);
  return jsonNoStore(
    { error: "INTERNAL_ERROR", message: "An unexpected server error occurred." },
    { status: 500 },
  );
}

export function extractSyncToken(req: Request | NextRequest): string | null {
  try {
    const url = new URL(req.url);
    const queryToken = url.searchParams.get("token")?.trim();
    if (queryToken) return queryToken;
  } catch {
    // Ignore malformed URL fallback
  }

  const authHeader = req.headers.get("authorization");
  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match?.[1]) {
      const bearer = match[1].trim();
      if (bearer) return bearer;
    }
  }

  const headerToken = req.headers.get("x-zeno-token")?.trim();
  if (headerToken) return headerToken;

  return null;
}

export function makeBoardEtag(version: number): string {
  return `"v${version}"`;
}

export function etagMatches(
  ifNoneMatch: string | null,
  currentEtag: string,
): boolean {
  if (!ifNoneMatch) return false;
  const trimmed = ifNoneMatch.trim();
  if (!trimmed) return false;
  if (trimmed === "*") return true;

  const stripWeak = (tag: string): string =>
    tag.trim().replace(/^W\//i, "");
  const target = stripWeak(currentEtag);

  return trimmed
    .split(",")
    .some((candidate) => stripWeak(candidate) === target);
}

export interface BoardReadAccess {
  data: BoardData;
  actor: Actor;
  isAuthenticated: boolean;
}

export async function requireBoardAccess(
  req: NextRequest,
  slug: string,
): Promise<BoardReadAccess> {
  const store = getStore();
  const data = await store.getBoard(slug);
  if (!data) {
    throw new ZenoError("NOT_FOUND", "Board not found.");
  }

  const sessionActor = getSessionFromRequest(req);
  if (isDemoSlug(data.board.slug)) {
    return {
      data,
      actor: sessionActor ?? DEFAULT_DEMO_ACTOR,
      isAuthenticated: Boolean(sessionActor),
    };
  }

  if (!sessionActor || !isBoardMember(data, sessionActor.userId)) {
    throw new ZenoError(
      "FORBIDDEN",
      "This board is private. Ask a teammate for the invite link.",
    );
  }

  return {
    data,
    actor: sessionActor,
    isAuthenticated: true,
  };
}

export interface BoardWriteAccess {
  data: BoardData;
  actor: Actor;
  shouldSetCookie: boolean;
}

export async function requireBoardWriteAccess(
  req: NextRequest,
  slug: string,
): Promise<BoardWriteAccess> {
  const store = getStore();
  const data = await store.getBoard(slug);
  if (!data) {
    throw new ZenoError("NOT_FOUND", "Board not found.");
  }

  if (isDemoSlug(data.board.slug)) {
    const { actor, isNew } = ensureActorForWrite(req);
    return {
      data,
      actor,
      shouldSetCookie: isNew,
    };
  }

  const sessionActor = getSessionFromRequest(req);
  if (!sessionActor || !isBoardMember(data, sessionActor.userId)) {
    throw new ZenoError(
      "FORBIDDEN",
      "This board is private. Ask a teammate for the invite link.",
    );
  }

  return {
    data,
    actor: sessionActor,
    shouldSetCookie: false,
  };
}

export interface SyncOrMemberAccess {
  data: BoardData;
  viaSyncToken: string;
}

/**
 * Authorizes external agent endpoints (decisions.md and MCP):
 * - Demo board is publicly accessible.
 * - Private boards require EITHER a valid board sync_token (?token= or Bearer)
 *   OR a signed member session cookie.
 * Returns null (caller responds 401) if unauthorized, or throws NOT_FOUND if missing.
 */
export async function authorizeSyncOrMember(
  req: NextRequest,
  slug: string,
): Promise<SyncOrMemberAccess | null> {
  const store = getStore();
  const data = await store.getBoard(slug);
  if (!data) {
    throw new ZenoError("NOT_FOUND", "Board not found.");
  }

  const token = extractSyncToken(req);
  const actor = getSessionFromRequest(req);

  if (isDemoSlug(data.board.slug)) {
    return {
      data,
      viaSyncToken: data.board.sync_token,
    };
  }

  const hasValidToken = Boolean(token) && verifySyncToken(data.board, token);
  const hasValidMember = isBoardMember(data, actor?.userId);

  if (!hasValidToken && !hasValidMember) {
    return null;
  }

  return {
    data,
    viaSyncToken: hasValidToken && token ? token : data.board.sync_token,
  };
}

export function normalizeDecisionPayload(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...raw };
  if (out.revisit_when === undefined && out.revisitWhen !== undefined) {
    out.revisit_when = out.revisitWhen;
  }
  return out;
}
