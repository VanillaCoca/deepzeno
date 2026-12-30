import { isZenoDomainError } from "@zeno/core";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDemoSandboxMembership, resolveActorFromRequest } from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

export const dynamic = "force-dynamic";

const approveSchema = z.object({
  slug: z.string().min(1),
  stance: z.enum(["agree", "concern"]),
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

  const parsed = approveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const store = getZenoStore();
  const bundle = await store.getProjectBundleBySlug(parsed.data.slug);
  if (!bundle) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  await ensureDemoSandboxMembership({
    store,
    projectId: bundle.project.id,
    projectSlug: bundle.project.slug,
    members: bundle.members,
    actor,
  });

  try {
    const approvals = await store.toggleNodeApproval({
      projectId: bundle.project.id,
      nodeId: id,
      userId: actor.userId,
      displayName: actor.displayName,
      stance: parsed.data.stance,
    });
    return NextResponse.json({ approvals });
  } catch (err) {
    if (isZenoDomainError(err)) {
      const status = err.code === "FORBIDDEN_NOT_MEMBER" ? 403 : 404;
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status }
      );
    }
    throw err;
  }
}
