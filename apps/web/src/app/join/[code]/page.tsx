import { getActorFromServerCookies, isPresetDemoUserId } from "@/lib/auth";
import { getServerLang } from "@/lib/lang-server";
import { getZenoStore } from "@/lib/runtime";
import { JoinProjectClient } from "@/components/JoinProjectClient";

export const dynamic = "force-dynamic";

export default async function JoinProjectPage(props: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await props.params;
  const [lang, actor] = await Promise.all([
    getServerLang(),
    getActorFromServerCookies(),
  ]);

  const store = getZenoStore();
  const project = await store.getProjectByInviteCode(code);
  const bundle = project
    ? await store.getProjectBundleBySlug(project.slug)
    : null;

  const activeCount = (bundle?.nodes ?? []).filter(
    (n) => n.status !== "archived"
  ).length;

  return (
    <JoinProjectClient
      initialLang={lang}
      inviteCode={code}
      project={
        project
          ? {
              id: project.id,
              slug: project.slug,
              name: project.name,
              core_premise: project.core_premise,
            }
          : null
      }
      memberCount={bundle?.members.length ?? 0}
      decisionCount={activeCount}
      memberNames={(bundle?.members ?? []).map((m) => m.display_name)}
      defaultName={isPresetDemoUserId(actor.userId) ? "" : actor.displayName}
    />
  );
}
