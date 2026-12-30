import { DEMO_PROJECT_SLUG, isZenoDomainError } from "@zeno/core";
import { NextResponse } from "next/server";
import { ensureDemoSandboxMembership, resolveActorFromRequest } from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const actor = await resolveActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { slug?: string } | null;
  const store = getZenoStore();
  if (body?.slug === DEMO_PROJECT_SLUG) {
    const bundle = await store.getProjectBundleBySlug(DEMO_PROJECT_SLUG);
    if (bundle) {
      await ensureDemoSandboxMembership({
        store,
        projectId: bundle.project.id,
        projectSlug: bundle.project.slug,
        members: bundle.members,
        actor,
      });
    }
  }

  try {
    await store.dismissProposal({
      proposalId: id,
      actorUserId: actor.userId,
    });
    return NextResponse.json({ dismissed: true });
  } catch (err) {
    if (isZenoDomainError(err)) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.code === "FORBIDDEN_NOT_MEMBER" ? 403 : 404 }
      );
    }
    throw err;
  }
}
