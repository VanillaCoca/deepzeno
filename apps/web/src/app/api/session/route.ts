import { randomUUID } from "node:crypto";
import { DEMO_USERS } from "@zeno/core";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  isPresetDemoUserId,
  resolveActorFromRequest,
  setActorCookieOnResponse,
} from "@/lib/auth";
import { getZenoStore, isSupabaseConfigured } from "@/lib/runtime";

export const dynamic = "force-dynamic";

const sessionSchema = z.object({
  preset: z.enum(["lin", "chen", "maya"]).optional(),
  displayName: z.string().trim().min(1).max(60).optional(),
  projectSlug: z.string().min(1).optional(),
});

export async function GET(request: Request) {
  const actor = await resolveActorFromRequest(request);
  return NextResponse.json({
    actor,
    supabaseEnabled: isSupabaseConfigured(),
  });
}

export async function POST(request: Request) {
  const parsed = sessionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const current = await resolveActorFromRequest(request);

  if (parsed.data.preset) {
    const presetUser = DEMO_USERS[parsed.data.preset];
    const nextActor = {
      userId: presetUser.id,
      displayName: presetUser.display_name,
      authMode: "demo" as const,
    };
    const res = NextResponse.json({ actor: nextActor });
    setActorCookieOnResponse(res, nextActor);
    return res;
  }

  if (parsed.data.displayName) {
    const reuseId =
      current && !isPresetDemoUserId(current.userId)
        ? current.userId
        : randomUUID();
    const nextActor = {
      userId: reuseId,
      displayName: parsed.data.displayName,
      authMode: "session" as const,
    };

    if (parsed.data.projectSlug) {
      const store = getZenoStore();
      const bundle = await store.getProjectBundleBySlug(parsed.data.projectSlug);
      if (
        bundle &&
        (bundle.members.some((m) => m.user_id === nextActor.userId) ||
          bundle.project.slug === "zeno-demo")
      ) {
        await store.joinProject({
          projectId: bundle.project.id,
          userId: nextActor.userId,
          displayName: nextActor.displayName,
        });
      }
    }

    const res = NextResponse.json({ actor: nextActor });
    setActorCookieOnResponse(res, nextActor);
    return res;
  }

  return NextResponse.json(
    { error: "VALIDATION_ERROR", message: "Provide displayName or preset." },
    { status: 400 }
  );
}
