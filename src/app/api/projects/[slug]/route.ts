import {
  compileDecisionsMarkdown,
  computeReEntryDelta,
  resolveEntitlements,
} from "@zeno/core";
import { NextResponse } from "next/server";
import { resolveActorFromRequest } from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

export const dynamic = "force-dynamic";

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

  const decisionsMarkdown = compileDecisionsMarkdown(
    bundle.project,
    bundle.nodes
  );
  const entitlements = resolveEntitlements(bundle.subscription);

  return NextResponse.json({
    ...bundle,
    activeActor: actor,
    reEntry,
    decisionsMarkdown,
    entitlements,
  });
}
