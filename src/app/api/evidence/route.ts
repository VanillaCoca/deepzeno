import { matchDeferredTriggers, ZenoDomainError } from "@zeno/core";
import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveActorFromRequest } from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

const evidenceSchema = z.object({
  slug: z.string().min(1),
  nodeId: z.string().uuid(),
  expectedTrunkVersion: z.number().int().min(1),
  evidenceSummary: z.string().min(4).max(1200),
  sourceQuote: z.string().max(1200).optional(),
  promoteToStatus: z
    .enum(["validating", "active", "confirmed", "deferred", "rejected"])
    .optional(),
});

/**
 * Interaction C3: `[+ Log result]` on a Reality Check / Active Bet.
 * Commits evidence atomically AND runs zero-watchtower `revisit_trigger` wake-up
 * against all `deferred` cards!
 */
export async function POST(request: Request) {
  const actor = await resolveActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = evidenceSchema.safeParse(await request.json().catch(() => null));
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

  const target = bundle.nodes.find((n) => n.id === parsed.data.nodeId);
  if (!target) {
    return NextResponse.json({ error: "Node not found" }, { status: 404 });
  }

  try {
    const staged = await store.stageProposal({
      projectId: bundle.project.id,
      actorUserId: actor.userId,
      input: {
        operation: "LOG_EVIDENCE",
        target_node_id: target.id,
        target_short_id: target.short_id,
        target_status: parsed.data.promoteToStatus ?? target.status,
        domain: target.domain,
        title: target.title,
        rationale: `${target.rationale}\n\n[Evidence] ${parsed.data.evidenceSummary}`,
        validation_action: target.validation_action ?? undefined,
        revisit_trigger: target.revisit_trigger ?? undefined,
        scope: target.scope ?? undefined,
        evidence_summary: parsed.data.evidenceSummary,
        source_quote:
          parsed.data.sourceQuote?.trim() || parsed.data.evidenceSummary,
        source_surface: "manual",
        conflict_node_ids: [],
        impacted_nodes: [],
      },
    });

    const committed = await store.commitProposal({
      proposalId: staged.proposal.id,
      expectedTrunkVersion: parsed.data.expectedTrunkVersion,
      actorUserId: actor.userId,
      overridePatch: {
        change_summary: `Logged evidence on ${target.short_id}: ${parsed.data.evidenceSummary.slice(0, 110)}`,
      },
    });

    // Interaction C3: Zero-Watchtower trigger awakening against all deferred paths
    const awakened = await matchDeferredTriggers({
      evidenceSummary: `${parsed.data.evidenceSummary}\n${parsed.data.sourceQuote ?? ""}`,
      deferredNodes: bundle.nodes.filter((n) => n.status === "deferred"),
    });

    if (awakened.costUsd > 0) {
      await store.recordUsage({
        billingOwnerId: bundle.project.billing_owner_id,
        actorUserId: actor.userId,
        projectId: bundle.project.id,
        kind: "trigger_match",
        modelId: "claude-haiku-5-5",
        inputTokens: awakened.usage.inputTokens,
        outputTokens: awakened.usage.outputTokens,
        cacheReadTokens: awakened.usage.cacheReadTokens,
        cacheWrite5mTokens: awakened.usage.cacheWrite5mTokens,
        cacheWrite1hTokens: awakened.usage.cacheWrite1hTokens,
        meteredUsd: awakened.costUsd,
      });
    }

    return NextResponse.json({
      committed,
      awakenedTriggers: awakened.matches,
    });
  } catch (err) {
    if (err instanceof ZenoDomainError) {
      return NextResponse.json(
        { error: err.code, message: err.message, detail: err.detail ?? null },
        { status: err.code === "TRUNK_CONFLICT" ? 409 : 400 }
      );
    }
    throw err;
  }
}
