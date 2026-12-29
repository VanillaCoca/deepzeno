import { NextResponse } from "next/server";

/**
 * RFC 9728 §3.1 path-suffixed OAuth Protected Resource Metadata endpoint for
 * `/api/mcp/[slug]`. Advertises Supabase OAuth 2.1 Server (or local dev origin)
 * so Claude.ai, ChatGPT, Claude Code, and Cursor discover auth automatically.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const origin = new URL(request.url).origin;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  const authServer = supabaseUrl
    ? `${supabaseUrl}/auth/v1`
    : `${origin}/auth`;

  return NextResponse.json(
    {
      resource: `${origin}/api/mcp/${encodeURIComponent(slug)}`,
      authorization_servers: [authServer],
      bearer_methods_supported: ["header"],
      scopes_supported: ["mcp:read", "mcp:write"],
      resource_name: `Zeno Decision Ledger (${slug})`,
      resource_documentation: `${origin}/${encodeURIComponent(slug)}`,
    },
    {
      headers: {
        "Cache-Control": "public, max-age=300",
      },
    }
  );
}
