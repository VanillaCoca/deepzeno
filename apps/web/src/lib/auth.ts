import { createHash } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { DEMO_PROJECT_SLUG, DEMO_USERS, type ZenoStore } from "@zeno/core";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { isSupabaseConfigured } from "./runtime";

export const ZENO_ACTOR_COOKIE = "zeno_actor";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ResolvedActor {
  userId: string;
  displayName: string;
  authMode: "oauth_bearer" | "api_key" | "session" | "demo";
}

export function isPresetDemoUserId(userId: string): boolean {
  return (
    userId === DEMO_USERS.lin.id ||
    userId === DEMO_USERS.chen.id ||
    userId === DEMO_USERS.maya.id
  );
}

function resolveDemoActor(
  raw: string | null | undefined,
  explicitName?: string | null
): ResolvedActor {
  const val = (raw ?? "").trim();
  const lower = val.toLowerCase();
  if (lower === "lin" || lower === DEMO_USERS.lin.id) {
    return {
      userId: DEMO_USERS.lin.id,
      displayName: DEMO_USERS.lin.display_name,
      authMode: "demo",
    };
  }
  if (lower === "maya" || lower === DEMO_USERS.maya.id) {
    return {
      userId: DEMO_USERS.maya.id,
      displayName: DEMO_USERS.maya.display_name,
      authMode: "demo",
    };
  }
  if (lower === "chen" || lower === DEMO_USERS.chen.id) {
    return {
      userId: DEMO_USERS.chen.id,
      displayName: DEMO_USERS.chen.display_name,
      authMode: "demo",
    };
  }
  if (UUID_RE.test(val)) {
    return {
      userId: val,
      displayName: (explicitName ?? "").trim().slice(0, 60) || "Teammate",
      authMode: "session",
    };
  }
  // Default demo actor is Chen so first-time visitors see a realistic active team state
  return {
    userId: DEMO_USERS.chen.id,
    displayName: DEMO_USERS.chen.display_name,
    authMode: "demo",
  };
}

function parseActorCookieValue(rawValue: string | undefined): ResolvedActor | null {
  if (!rawValue) return null;
  const attempts = [
    () => Buffer.from(rawValue, "base64url").toString("utf8"),
    () => decodeURIComponent(rawValue),
    () => decodeURIComponent(decodeURIComponent(rawValue)),
    () => rawValue,
  ];
  for (const decode of attempts) {
    try {
      const text = decode();
      if (!text.trim().startsWith("{")) continue;
      const parsed = JSON.parse(text) as {
        userId?: unknown;
        displayName?: unknown;
      };
      if (
        typeof parsed.userId === "string" &&
        UUID_RE.test(parsed.userId) &&
        typeof parsed.displayName === "string" &&
        parsed.displayName.trim().length > 0
      ) {
        return {
          userId: parsed.userId,
          displayName: parsed.displayName.trim().slice(0, 60),
          authMode: isPresetDemoUserId(parsed.userId) ? "demo" : "session",
        };
      }
    } catch {
      // try next decoding strategy
    }
  }
  return null;
}

function parseCookieHeader(cookieHeader: string | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) map.set(key, val);
  }
  return map;
}

export function setActorCookieOnResponse(
  response: NextResponse,
  actor: { userId: string; displayName: string }
): void {
  const payload = JSON.stringify({
    userId: actor.userId,
    displayName: actor.displayName.trim().slice(0, 60),
  });
  const encoded = Buffer.from(payload, "utf8").toString("base64url");
  response.cookies.set(ZENO_ACTOR_COOKIE, encoded, {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 180, // 180 days
  });
}

export function hashApiKey(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Resolves the calling actor via:
 * 1. `Authorization: Bearer zn_...` API key (SHA-256 lookup on `api_keys` when Supabase configured)
 * 2. `Authorization: Bearer <supabase-oauth-jwt>` (Supabase OAuth 2.1 `auth.getUser`)
 * 3. Supabase SSR browser cookie session (when Supabase configured)
 * 4. Local multiplayer session cookie (`zeno_actor`) / `X-Zeno-Actor` header / demo persona
 */
export async function resolveActorFromRequest(
  request: Request
): Promise<ResolvedActor | null> {
  const authHeader = request.headers.get("authorization") ?? "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : null;

  if (isSupabaseConfigured()) {
    const sb = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } }
    );

    if (bearer && bearer.startsWith("zn_")) {
      const digest = hashApiKey(bearer);
      const { data } = await sb
        .from("api_keys")
        .select("user_id, label")
        .eq("key_hash", digest)
        .is("revoked_at", null)
        .maybeSingle();
      if (data?.user_id) {
        return {
          userId: String(data.user_id),
          displayName: String(data.label || "API Key"),
          authMode: "api_key",
        };
      }
      return null;
    }

    if (bearer) {
      const { data, error } = await sb.auth.getUser(bearer);
      if (!error && data.user) {
        const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
        return {
          userId: data.user.id,
          displayName: String(
            meta.full_name ?? meta.name ?? data.user.email ?? "Member"
          ),
          authMode: "oauth_bearer",
        };
      }
      return null;
    }

    // Browser cookie auth via @supabase/ssr
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (anonKey) {
      const cookieMap = parseCookieHeader(request.headers.get("cookie"));
      const ssrClient = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        anonKey,
        {
          cookies: {
            getAll: () =>
              [...cookieMap.entries()].map(([name, value]) => ({ name, value })),
            setAll: () => {
              // Read-only inside route handler actor check
            },
          },
        }
      );
      const { data, error } = await ssrClient.auth.getUser();
      if (!error && data.user) {
        const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
        return {
          userId: data.user.id,
          displayName: String(
            meta.full_name ?? meta.name ?? data.user.email ?? "Member"
          ),
          authMode: "session",
        };
      }
    }

    return null;
  }

  // Local / zero-config multiplayer mode (MemoryStore + disk persistence)
  const url = new URL(request.url);
  const explicitHeader =
    request.headers.get("x-zeno-actor") ?? url.searchParams.get("actor");
  const explicitName = request.headers.get("x-zeno-actor-name");
  if (explicitHeader) {
    return resolveDemoActor(explicitHeader, explicitName);
  }

  const cookieMap = parseCookieHeader(request.headers.get("cookie"));
  const cookieActor = parseActorCookieValue(cookieMap.get(ZENO_ACTOR_COOKIE));
  if (cookieActor) {
    return cookieActor;
  }

  return resolveDemoActor(null);
}

/**
 * Resolves the actor inside Next.js App Router Server Components using `cookies()`.
 */
export async function getActorFromServerCookies(
  actorParam?: string
): Promise<ResolvedActor> {
  if (isSupabaseConfigured()) {
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (anonKey) {
      const cookieStore = await cookies();
      const ssrClient = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        anonKey,
        {
          cookies: {
            getAll: () => cookieStore.getAll(),
            setAll: () => {},
          },
        }
      );
      const { data } = await ssrClient.auth.getUser();
      if (data.user) {
        const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
        return {
          userId: data.user.id,
          displayName: String(
            meta.full_name ?? meta.name ?? data.user.email ?? "Member"
          ),
          authMode: "session",
        };
      }
    }
  }

  if (actorParam) {
    return resolveDemoActor(actorParam);
  }

  const cookieStore = await cookies();
  const raw = cookieStore.get(ZENO_ACTOR_COOKIE)?.value;
  const fromCookie = parseActorCookieValue(raw);
  if (fromCookie) return fromCookie;

  return resolveDemoActor(null);
}

/**
 * On the public demo sandbox (`zeno-demo`) in local mode, automatically
 * enroll custom-named visitors when they interact so trying Zeno under
 * their own name works without a join wall. Real user-created projects
 * strictly enforce membership via invite link.
 */
export async function ensureDemoSandboxMembership(params: {
  store: ZenoStore;
  projectId: string;
  projectSlug: string;
  members: Array<{ user_id: string }>;
  actor: ResolvedActor;
}): Promise<void> {
  if (isSupabaseConfigured()) return;
  if (params.projectSlug !== DEMO_PROJECT_SLUG) return;
  if (params.members.some((m) => m.user_id === params.actor.userId)) return;
  await params.store.joinProject({
    projectId: params.projectId,
    userId: params.actor.userId,
    displayName: params.actor.displayName,
  });
}

export function buildMcpUnauthorizedResponse(
  request: Request,
  slug: string
): Response {
  const origin = new URL(request.url).origin;
  const metadataUrl = `${origin}/.well-known/oauth-protected-resource/api/mcp/${encodeURIComponent(slug)}`;
  return new Response(
    JSON.stringify({
      error: "unauthorized",
      message:
        "Valid OAuth 2.1 Bearer token or zn_ API key required for Zeno MCP endpoint.",
    }),
    {
      status: 401,
      headers: {
        "Content-Type": "application/json",
        "WWW-Authenticate": `Bearer resource_metadata="${metadataUrl}", scope="mcp:read mcp:write"`,
      },
    }
  );
}
