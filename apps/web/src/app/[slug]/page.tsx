import {
  compileDecisionsMarkdown,
  computeReEntryDelta,
  resolveEntitlements,
} from "@zeno/core";
import { notFound } from "next/navigation";
import { LedgerWorkspace } from "@/components/LedgerWorkspace";
import { getActorFromServerCookies } from "@/lib/auth";
import type { ClientProjectPayload } from "@/lib/client-types";
import { getServerLang } from "@/lib/lang-server";
import { getZenoStore } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export default async function ProjectLedgerPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ actor?: string }>;
}) {
  const { slug } = await props.params;
  const { actor: actorParam } = await props.searchParams;

  const [lang, actor] = await Promise.all([
    getServerLang(),
    getActorFromServerCookies(actorParam),
  ]);

  const store = getZenoStore();
  const bundle = await store.getProjectBundleBySlug(slug);
  if (!bundle) {
    notFound();
  }

  const member = bundle.members.find((m) => m.user_id === actor.userId) ?? null;
  const isMember = Boolean(member);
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

  const allProjects = await store.listAllProjects(actor.userId);

  const initialData: ClientProjectPayload = {
    ...bundle,
    activeActor: actor,
    isMember,
    projects: allProjects.map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      trunk_version: p.trunk_version,
      invite_code: p.invite_code ?? null,
    })),
    reEntry,
    decisionsMarkdown: compileDecisionsMarkdown(bundle.project, bundle.nodes),
    entitlements: resolveEntitlements(bundle.subscription),
  };

  return <LedgerWorkspace initialData={initialData} initialLang={lang} />;
}
