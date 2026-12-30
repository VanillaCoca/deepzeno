import {
  directNodeInputSchema,
  NODE_STATUSES,
  isZenoDomainError,
} from "@zeno/core";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDemoSandboxMembership, resolveActorFromRequest } from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

const commitBodySchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("proposal"),
    slug: z.string().min(1),
    proposalId: z.string().uuid(),
    expectedTrunkVersion: z.number().int().min(1),
    overridePatch: z.record(z.string(), z.unknown()).optional(),
    displaceNodeId: z.string().uuid().optional(),
    displaceToStatus: z.enum(NODE_STATUSES).optional(),
    displaceReason: z.string().max(400).optional(),
    requestCosignOnly: z.boolean().optional(),
  }),
  z.object({
    mode: z.literal("direct"),
    slug: z.string().min(1),
    expectedTrunkVersion: z.number().int().min(1),
    payload: directNodeInputSchema,
    displaceNodeId: z.string().uuid().optional(),
    displaceToStatus: z.enum(NODE_STATUSES).optional(),
    displaceReason: z.string().max(400).optional(),
  }),
  z.object({
    mode: z.literal("rollback"),
    slug: z.string().min(1),
    eventId: z.number().int().positive(),
    expectedTrunkVersion: z.number().int().min(1),
    displaceNodeId: z.string().uuid().optional(),
    displaceToStatus: z.enum(NODE_STATUSES).optional(),
    displaceReason: z.string().max(400).optional(),
  }),
  z.object({
    mode: z.literal("premise"),
    slug: z.string().min(1),
    expectedTrunkVersion: z.number().int().min(1),
    corePremise: z.string().max(600),
  }),
]);

export async function POST(request: Request) {
  const actor = await resolveActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = commitBodySchema.safeParse(await request.json().catch(() => null));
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
    if (parsed.data.mode === "proposal") {
      const res = await store.commitProposal({
        proposalId: parsed.data.proposalId,
        expectedTrunkVersion: parsed.data.expectedTrunkVersion,
        actorUserId: actor.userId,
        overridePatch: parsed.data.overridePatch as Record<string, never> | undefined,
        displaceNodeId: parsed.data.displaceNodeId,
        displaceToStatus: parsed.data.displaceToStatus,
        displaceReason: parsed.data.displaceReason,
        requestCosignOnly: parsed.data.requestCosignOnly,
      });
      return NextResponse.json(res);
    }

    if (parsed.data.mode === "direct") {
      const res = await store.commitDirectNode({
        projectId: bundle.project.id,
        expectedTrunkVersion: parsed.data.expectedTrunkVersion,
        actorUserId: actor.userId,
        payload: parsed.data.payload,
        displaceNodeId: parsed.data.displaceNodeId,
        displaceToStatus: parsed.data.displaceToStatus,
        displaceReason: parsed.data.displaceReason,
      });
      return NextResponse.json(res);
    }

    if (parsed.data.mode === "rollback") {
      const res = await store.rollbackEvent({
        eventId: parsed.data.eventId,
        expectedTrunkVersion: parsed.data.expectedTrunkVersion,
        actorUserId: actor.userId,
        displaceNodeId: parsed.data.displaceNodeId,
        displaceToStatus: parsed.data.displaceToStatus,
        displaceReason: parsed.data.displaceReason,
      });
      return NextResponse.json(res);
    }

    const res = await store.updateCorePremiseDirect({
      projectId: bundle.project.id,
      expectedTrunkVersion: parsed.data.expectedTrunkVersion,
      actorUserId: actor.userId,
      corePremise: parsed.data.corePremise,
    });
    return NextResponse.json(res);
  } catch (err) {
    if (isZenoDomainError(err)) {
      const status =
        err.code === "TRUNK_CONFLICT" || err.code === "ACTIVE_SLOTS_FULL"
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
