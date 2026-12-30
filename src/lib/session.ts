import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { DEMO_INVITE_CODE, DEMO_SLUG, DEMO_SYNC_TOKEN, DEMO_USERS } from "./demo-seed";
import { FIELD_LIMITS, type Actor, type Board } from "./types";

export { DEMO_INVITE_CODE, DEMO_SLUG, DEMO_SYNC_TOKEN, DEMO_USERS };

export const ZENO_SESSION_COOKIE = "zeno_session";
const SESSION_VERSION = 3;
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 180; // 180 days

export const DEFAULT_DEMO_ACTOR: Actor = {
  userId: DEMO_USERS[0].userId,
  displayName: DEMO_USERS[0].displayName,
};

function getSessionSecret(): string {
  return (
    process.env.ZENO_SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "zeno-local-dev-session-secret"
  );
}

function hmacSign(payloadB64: string): string {
  return createHmac("sha256", getSessionSecret()).update(payloadB64).digest("base64url");
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function isDemoSlug(slug: string): boolean {
  return slug === DEMO_SLUG;
}

export function findDemoUser(keyOrId: string): Actor | null {
  const normalized = keyOrId.trim().toLowerCase();
  for (const user of DEMO_USERS) {
    if (
      user.userId === normalized ||
      user.shortName.toLowerCase() === normalized
    ) {
      return { userId: user.userId, displayName: user.displayName };
    }
  }
  return null;
}

export function sanitizeDisplayName(name: string | null | undefined, fallback = "Teammate"): string {
  const trimmed = (name ?? "").trim().replace(/\s+/g, " ");
  if (!trimmed) return fallback;
  return trimmed.slice(0, FIELD_LIMITS.displayNameMax);
}

export function createGuestActor(displayName?: string): Actor {
  const id = `u_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  return {
    userId: id,
    displayName: sanitizeDisplayName(displayName, "Teammate"),
  };
}

export function signSessionToken(actor: Actor): string {
  const userId = actor.userId.trim().slice(0, 80);
  const displayName = sanitizeDisplayName(actor.displayName, "Teammate");
  const payload = JSON.stringify({ u: userId, n: displayName, v: SESSION_VERSION });
  const payloadB64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = hmacSign(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string | null | undefined): Actor | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf(".")) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = hmacSign(payloadB64);
  if (!timingSafeStringEqual(providedSig, expectedSig)) return null;

  try {
    const raw = Buffer.from(payloadB64, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as { u?: unknown; n?: unknown; v?: unknown };
    if (parsed.v !== SESSION_VERSION) return null;
    if (typeof parsed.u !== "string" || typeof parsed.n !== "string") return null;
    const userId = parsed.u.trim();
    const displayName = parsed.n.trim();
    if (!userId || userId.length > 80) return null;
    if (!displayName || displayName.length > FIELD_LIMITS.displayNameMax) return null;
    return { userId, displayName };
  } catch {
    return null;
  }
}

function readCookieFromHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      const val = part.slice(eq + 1).trim();
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return null;
}

export function getSessionFromRequest(req: Request | NextRequest): Actor | null {
  if ("cookies" in req && req.cookies && typeof req.cookies.get === "function") {
    const fromNext = req.cookies.get(ZENO_SESSION_COOKIE)?.value;
    if (fromNext) return verifySessionToken(fromNext);
  }
  const rawCookie = readCookieFromHeader(req.headers.get("cookie"), ZENO_SESSION_COOKIE);
  return verifySessionToken(rawCookie);
}

export async function getSessionFromServerCookies(): Promise<Actor | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ZENO_SESSION_COOKIE)?.value;
  return verifySessionToken(token);
}

export function setSessionCookie<T extends NextResponse>(res: T, actor: Actor): T {
  const token = signSessionToken(actor);
  res.cookies.set(ZENO_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return res;
}

export function clearSessionCookie<T extends NextResponse>(res: T): T {
  res.cookies.set(ZENO_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}

/**
 * Guarantees a valid Actor for write operations (creating/joining a board, writing on demo, etc.).
 * Never returns 401 deadlock even when legacy v1 Supabase env vars exist on Vercel.
 */
export function ensureActorForWrite(
  req: Request | NextRequest,
  preferredDisplayName?: string,
): { actor: Actor; isNew: boolean } {
  const existing = getSessionFromRequest(req);
  if (existing) {
    return { actor: existing, isNew: false };
  }
  return {
    actor: createGuestActor(preferredDisplayName),
    isNew: true,
  };
}

/**
 * Constant-time check for a board's sync_token (used by DECISIONS.md pull URLs and MCP).
 */
export function verifySyncToken(
  board: Pick<Board, "slug" | "sync_token">,
  token: string | null | undefined,
): boolean {
  if (board.slug === DEMO_SLUG) return true;
  if (!token || typeof token !== "string") return false;
  return timingSafeStringEqual(token.trim(), board.sync_token);
}
