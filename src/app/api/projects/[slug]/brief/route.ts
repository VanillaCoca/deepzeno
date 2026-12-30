import {
  compileDecisionsMarkdown,
  compileLocalConstraints,
  computeReEntryDelta,
} from "@zeno/core";
import { NextResponse } from "next/server";
import { resolveActorFromRequest } from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

export const dynamic = "force-dynamic";

/**
 * ETag-cached brief endpoint used by `SessionStart` hooks (<250ms budget).
 * NEVER advances `last_seen_trunk_version` — reading or printing in terminal
 * must not clear unread overturn banners!
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const actor = await resolveActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const store = getZenoStore();
  const bundle = await store.getProjectBundleBySlug(slug);
  if (!bundle) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const etag = `"v${bundle.project.trunk_version}"`;
  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch && ifNoneMatch.trim() === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "private, no-cache",
      },
    });
  }

  const markdown = compileDecisionsMarkdown(bundle.project, bundle.nodes);
  const url = new URL(request.url);
  const wantsJson =
    url.searchParams.get("format") === "json" ||
    (request.headers.get("accept") ?? "").includes("application/json");

  if (!wantsJson) {
    return new Response(markdown, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        ETag: etag,
        "Cache-Control": "private, no-cache",
      },
    });
  }

  const member =
    bundle.members.find((m) => m.user_id === actor.userId) ?? bundle.members[0];
  const membersById = new Map(bundle.members.map((m) => [m.user_id, m]));
  const reEntry = member
    ? computeReEntryDelta({
        currentUserId: member.user_id,
        currentTrunkVersion: bundle.project.trunk_version,
        member,
        membersById,
        eventsSinceWatermark: bundle.recentEvents,
        openProposals: bundle.openProposals,
      })
    : null;

  return NextResponse.json(
    {
      slug: bundle.project.slug,
      trunk_version: bundle.project.trunk_version,
      markdown,
      constraints: compileLocalConstraints(bundle.project, bundle.nodes),
      re_entry: reEntry,
    },
    {
      headers: {
        ETag: etag,
        "Cache-Control": "private, no-cache",
      },
    }
  );
}
