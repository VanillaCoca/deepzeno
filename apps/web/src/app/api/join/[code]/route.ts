import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  isPresetDemoUserId,
  resolveActorFromRequest,
  setActorCookieOnResponse,
} from "@/lib/auth";
import { getZenoStore, isSupabaseConfigured } from "@/lib/runtime";

export const dynamic = "force-dynamic";

const joinBodySchema = z.object({
  displayName: z.string().trim().min(1).max(60),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const store = getZenoStore();
  const project = await store.getProjectByInviteCode(code);
  if (!project) {
    return NextResponse.json(
      { error: "INVITE_NOT_FOUND", message: "Invite link is invalid or expired." },
      { status: 404 }
    );
  }

  const bundle = await store.getProjectBundleBySlug(project.slug);
  const activeCount = (bundle?.nodes ?? []).filter(
    (n) => n.status !== "archived"
  ).length;

  return NextResponse.json({
    project: {
      id: project.id,
      slug: project.slug,
      name: project.name,
      core_premise: project.core_premise,
    },
    memberCount: bundle?.members.length ?? 1,
    decisionCount: activeCount,
    memberNames: (bundle?.members ?? []).map((m) => m.display_name),
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const parsed = joinBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const store = getZenoStore();
  const project = await store.getProjectByInviteCode(code);
  if (!project) {
    return NextResponse.json(
      { error: "INVITE_NOT_FOUND", message: "Invite link is invalid or expired." },
      { status: 404 }
    );
  }

  const currentActor = await resolveActorFromRequest(request);
  if (!currentActor && isSupabaseConfigured()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId =
    currentActor && (!isPresetDemoUserId(currentActor.userId) || isSupabaseConfigured())
      ? currentActor.userId
      : randomUUID();

  const member = await store.joinProject({
    projectId: project.id,
    userId,
    displayName: parsed.data.displayName,
  });

  const actor = {
    userId,
    displayName: member.display_name,
    authMode: "session" as const,
  };

  const res = NextResponse.json({
    slug: project.slug,
    member,
    actor,
  });
  if (!isSupabaseConfigured()) {
    setActorCookieOnResponse(res, actor);
  }
  return res;
}
