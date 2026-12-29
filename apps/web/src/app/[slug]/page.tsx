import {
  compileDecisionsMarkdown,
  computeReEntryDelta,
  DEMO_USERS,
  resolveEntitlements,
} from "@zeno/core";
import { notFound } from "next/navigation";
import { SuperMapWorkspace } from "@/components/SuperMapWorkspace";
import type { ClientProjectPayload } from "@/lib/client-types";
import { getZenoStore, isSupabaseConfigured } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ actor?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const store = getZenoStore();
  const bundle = await store.getProjectBundleBySlug(slug);
  if (!bundle) {
    notFound();
  }

  const demoActor =
    sp.actor?.toLowerCase() === "lin" ? DEMO_USERS.lin : DEMO_USERS.chen;
  const member =
    bundle.members.find((m) => m.user_id === demoActor.id) ?? bundle.members[0];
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

  const initialData: ClientProjectPayload = {
    ...bundle,
    activeActor: {
      userId: demoActor.id,
      displayName: demoActor.display_name,
      authMode: isSupabaseConfigured() ? "oauth_bearer" : "demo",
    },
    reEntry,
    decisionsMarkdown: compileDecisionsMarkdown(bundle.project, bundle.nodes),
    entitlements: resolveEntitlements(bundle.subscription),
  };

  return <SuperMapWorkspace initialData={initialData} />;
}
