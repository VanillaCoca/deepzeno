import { checkIdeaAgainstTrunk } from "@zeno/core";
import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveActorFromRequest } from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

const checkSchema = z.object({
  slug: z.string().min(1),
  idea: z.string().min(2).max(1500),
});

export async function POST(request: Request) {
  const actor = await resolveActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = checkSchema.safeParse(await request.json().catch(() => null));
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

  const checked = await checkIdeaAgainstTrunk({
    proposedIdea: parsed.data.idea,
    corePremise: bundle.project.core_premise,
    trunkNodes: bundle.nodes,
  });

  if (checked.costUsd > 0) {
    await store.recordUsage({
      billingOwnerId: bundle.project.billing_owner_id,
      actorUserId: actor.userId,
      projectId: bundle.project.id,
      kind: "conflict_check",
      modelId: "claude-haiku-5-5",
      inputTokens: checked.usage.inputTokens,
      outputTokens: checked.usage.outputTokens,
      cacheReadTokens: checked.usage.cacheReadTokens,
      cacheWrite5mTokens: checked.usage.cacheWrite5mTokens,
      cacheWrite1hTokens: checked.usage.cacheWrite1hTokens,
      meteredUsd: checked.costUsd,
    });
  }

  return NextResponse.json({
    ...checked.result,
    costUsd: checked.costUsd,
  });
}
