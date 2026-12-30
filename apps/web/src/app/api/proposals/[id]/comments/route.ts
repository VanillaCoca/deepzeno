import { DEMO_PROJECT_SLUG, isZenoDomainError } from "@zeno/core";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDemoSandboxMembership, resolveActorFromRequest } from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

const commentSchema = z.object({
  text: z.string().min(1).max(400),
  slug: z.string().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const actor = await resolveActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = commentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const store = getZenoStore();
  if (parsed.data.slug === DEMO_PROJECT_SLUG) {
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
    const comments = await store.appendProposalComment({
      proposalId: id,
      actorUserId: actor.userId,
      displayName: actor.displayName,
      text: parsed.data.text,
    });
    return NextResponse.json({ comments });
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
