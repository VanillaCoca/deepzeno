import { randomUUID } from "node:crypto";
import { isZenoDomainError } from "@zeno/core";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  isPresetDemoUserId,
  resolveActorFromRequest,
  setActorCookieOnResponse,
} from "@/lib/auth";
import { getZenoStore, isSupabaseConfigured } from "@/lib/runtime";

export const dynamic = "force-dynamic";

const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(100),
  corePremise: z.string().trim().max(600).optional(),
  slug: z.string().trim().max(48).optional(),
  creatorName: z.string().trim().min(1).max(60).optional(),
  initialDecisions: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        status: z.enum(["confirmed", "validating", "rejected", "deferred"]).default("confirmed"),
        rationale: z.string().trim().max(800).optional(),
        domain: z.enum(["product", "tech", "gtm"]).default("product"),
      })
    )
    .max(10)
    .optional(),
});

export async function GET(request: Request) {
  const actor = await resolveActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const store = getZenoStore();
  const projects = await store.listAllProjects(actor.userId);
  return NextResponse.json({
    projects: projects.map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      trunk_version: p.trunk_version,
      invite_code: p.invite_code ?? null,
    })),
    activeActor: actor,
  });
}

export async function POST(request: Request) {
  const actor = await resolveActorFromRequest(request);
  if (!actor && isSupabaseConfigured()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = createProjectSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  let effectiveActor = actor ?? {
    userId: randomUUID(),
    displayName: parsed.data.creatorName ?? "Founder",
    authMode: "session" as const,
  };
  let shouldSetCookie = false;

  // When a local visitor provides their real name, give them a dedicated session identity
  if (
    !isSupabaseConfigured() &&
    parsed.data.creatorName &&
    parsed.data.creatorName !== effectiveActor.displayName
  ) {
    const userId = isPresetDemoUserId(effectiveActor.userId)
      ? randomUUID()
      : effectiveActor.userId;
    effectiveActor = {
      userId,
      displayName: parsed.data.creatorName,
      authMode: "session",
    };
    shouldSetCookie = true;
  }

  const store = getZenoStore();
  try {
    const project = await store.createProject({
      name: parsed.data.name,
      corePremise: parsed.data.corePremise ?? "",
      slug: parsed.data.slug,
      creatorUserId: effectiveActor.userId,
      creatorName: parsed.data.creatorName ?? effectiveActor.displayName,
    });

    let trunkVersion = project.trunk_version;
    for (const seed of parsed.data.initialDecisions ?? []) {
      const committed = await store.commitDirectNode({
        projectId: project.id,
        expectedTrunkVersion: trunkVersion,
        actorUserId: effectiveActor.userId,
        payload: {
          status: seed.status,
          domain: seed.domain,
          title: seed.title,
          rationale: seed.rationale ?? "",
        },
      });
      trunkVersion = committed.trunkVersion;
    }

    const res = NextResponse.json(
      {
        project: { ...project, trunk_version: trunkVersion },
        slug: project.slug,
        inviteCode: project.invite_code ?? null,
        actor: effectiveActor,
      },
      { status: 201 }
    );
    if (shouldSetCookie) {
      setActorCookieOnResponse(res, effectiveActor);
    }
    return res;
  } catch (err) {
    if (isZenoDomainError(err)) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: 400 }
      );
    }
    throw err;
  }
}
