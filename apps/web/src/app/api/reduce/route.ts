import {
  decideAccountFunding,
  reduceTranscript,
} from "@zeno/core";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDemoSandboxMembership, resolveActorFromRequest } from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

const reduceBodySchema = z.object({
  slug: z.string().min(1),
  transcript: z.string().min(1).max(40_000),
  sourceSurface: z.enum(["paste", "mcp", "manual"]).default("paste"),
  sourceLabel: z.string().max(60).optional(),
  previewOnly: z.boolean().optional(),
});

export async function POST(request: Request) {
  const actor = await resolveActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = reduceBodySchema.safeParse(await request.json().catch(() => null));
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

  const funding = decideAccountFunding({
    subscription: bundle.subscription,
    spentUsdThisPeriod: bundle.spentUsdThisPeriod,
    hasOwnKey: false,
  });

  if (!funding.allowed) {
    return NextResponse.json(
      {
        error: "QUOTA_EXCEEDED",
        message: funding.reason,
        capUsd: funding.capUsd,
        spentUsd: funding.spentUsd,
      },
      { status: 402 }
    );
  }

  const reduced = await reduceTranscript({
    transcript: parsed.data.transcript,
    corePremise: bundle.project.core_premise,
    trunkNodes: bundle.nodes,
  });

  if (reduced.costUsd > 0) {
    await store.recordUsage({
      billingOwnerId: bundle.project.billing_owner_id,
      actorUserId: actor.userId,
      projectId: bundle.project.id,
      kind: parsed.data.sourceSurface === "paste" ? "paste" : "reduce",
      modelId: reduced.modelUsed,
      inputTokens: reduced.usage.inputTokens,
      outputTokens: reduced.usage.outputTokens,
      cacheReadTokens: reduced.usage.cacheReadTokens,
      cacheWrite5mTokens: reduced.usage.cacheWrite5mTokens,
      cacheWrite1hTokens: reduced.usage.cacheWrite1hTokens,
      meteredUsd: reduced.costUsd,
    });
  }

  // Preview mode lets users inspect, edit, or fall back to their raw note before saving — never losing text
  if (parsed.data.previewOnly) {
    return NextResponse.json({
      previewOnly: true,
      candidates: reduced.output.proposals,
      stagedCount: 0,
      proposals: [],
      modelUsed: reduced.modelUsed,
      mode: reduced.mode,
      escalated: reduced.escalated,
      costUsd: reduced.costUsd,
      latencyMs: reduced.latencyMs,
    });
  }

  const byShort = new Map(
    bundle.nodes
      .filter((n) => n.status !== "archived")
      .map((n) => [n.short_id.toUpperCase(), n])
  );

  const stagedProposals = [];
  for (const prop of reduced.output.proposals) {
    const target = prop.target_short_id
      ? byShort.get(prop.target_short_id.toUpperCase()) ?? null
      : null;
    const conflictIds = prop.conflict_short_ids
      .map((cid) => byShort.get(cid.toUpperCase())?.id)
      .filter((x): x is string => Boolean(x));

    const staged = await store.stageProposal({
      projectId: bundle.project.id,
      actorUserId: actor.userId,
      input: {
        operation: prop.operation,
        target_short_id: target?.short_id ?? prop.target_short_id ?? undefined,
        target_node_id: target?.id,
        target_status: prop.proposed_target_status ?? undefined,
        domain: prop.domain,
        title: prop.title,
        rationale: prop.rationale,
        scope: prop.scope ?? undefined,
        revisit_trigger: prop.revisit_trigger ?? undefined,
        validation_action: prop.validation_action ?? undefined,
        source_quote: prop.source_quote,
        source_surface: parsed.data.sourceSurface,
        source_ref: parsed.data.sourceLabel
          ? { client: parsed.data.sourceLabel }
          : { client: "paste-to-reduce" },
        conflict_node_ids: conflictIds,
        impacted_nodes: prop.impacted_items
          .map((item) => {
            const matched = byShort.get(item.short_id.toUpperCase());
            return matched
              ? {
                  node_id: matched.id,
                  short_id: matched.short_id,
                  reason: item.reason,
                }
              : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null),
      },
    });
    stagedProposals.push(staged);
  }

  return NextResponse.json({
    stagedCount: stagedProposals.length,
    proposals: stagedProposals.map((s) => s.proposal),
    deduplicatedCount: stagedProposals.filter((s) => s.deduplicated).length,
    modelUsed: reduced.modelUsed,
    mode: reduced.mode,
    escalated: reduced.escalated,
    costUsd: reduced.costUsd,
    latencyMs: reduced.latencyMs,
  });
}
