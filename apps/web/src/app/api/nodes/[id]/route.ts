import { updateNodeDirectSchema, isZenoDomainError } from "@zeno/core";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDemoSandboxMembership, resolveActorFromRequest } from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

export const dynamic = "force-dynamic";

const patchBodySchema = updateNodeDirectSchema.extend({
  slug: z.string().min(1),
  expectedTrunkVersion: z.number().int().min(1),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const actor = await resolveActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = patchBodySchema.safeParse(await request.json().catch(() => null));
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
    const { slug: _slug, expectedTrunkVersion, ...patch } = parsed.data;
    const result = await store.updateNodeDirect({
      projectId: bundle.project.id,
      nodeId: id,
      expectedTrunkVersion,
      actorUserId: actor.userId,
      patch,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (isZenoDomainError(err)) {
      const status =
        err.code === "TRUNK_CONFLICT"
          ? 409
          : err.code === "FORBIDDEN_NOT_MEMBER"
            ? 403
            : err.code === "VALIDATION_ERROR"
              ? 400
              : 404;
      return NextResponse.json(
        { error: err.code, message: err.message, detail: err.detail ?? null },
        { status }
      );
    }
    throw err;
  }
}
