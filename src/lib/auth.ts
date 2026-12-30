import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { DEMO_USERS } from "@zeno/core";
import { isSupabaseConfigured } from "./runtime";

export interface ResolvedActor {
  userId: string;
  displayName: string;
  authMode: "oauth_bearer" | "api_key" | "demo";
}

function resolveDemoActor(raw: string | null | undefined): ResolvedActor {
  const val = (raw ?? "").trim().toLowerCase();
  if (val === "lin" || val === DEMO_USERS.lin.id) {
    return {
      userId: DEMO_USERS.lin.id,
      displayName: DEMO_USERS.lin.display_name,
      authMode: "demo",
    };
  }
  // Default demo actor is Chen (2 versions behind Lin's v15 overturn) so first-load Re-entry shines!
  return {
    userId: DEMO_USERS.chen.id,
    displayName: DEMO_USERS.chen.display_name,
    authMode: "demo",
  };
}

export function hashApiKey(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Resolves the calling actor via:
 * 1. `Authorization: Bearer zn_...` API key (SHA-256 lookup on `api_keys` when Supabase configured)
 * 2. `Authorization: Bearer <supabase-oauth-jwt>` (Supabase OAuth 2.1 `auth.getUser`)
 * 3. Demo mode (`X-Zeno-Actor` header or `?actor=lin|chen` query param) when running locally without Supabase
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

    return null;
  }

  // Local zero-config demo mode (MemoryStore)
  const url = new URL(request.url);
  const actorParam =
    request.headers.get("x-zeno-actor") ?? url.searchParams.get("actor");
  return resolveDemoActor(actorParam);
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
