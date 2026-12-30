import { shouldAdvanceWatermark, type WatermarkTrigger } from "@zeno/core";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDemoSandboxMembership, resolveActorFromRequest } from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

const ackSchema = z.object({
  trigger: z
    .enum(["terminal_print", "panel_opened", "cli_ack", "overlay_dismissed"])
    .default("overlay_dismissed"),
  trunkVersion: z.number().int().positive().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const actor = await resolveActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = ackSchema.parse(await request.json().catch(() => ({})));
  if (!shouldAdvanceWatermark(body.trigger as WatermarkTrigger)) {
    return NextResponse.json(
      {
        error: "WATERMARK_GUARD",
        message: `Trigger '${body.trigger}' is read-only and must not advance last_seen_trunk_version.`,
      },
      { status: 400 }
    );
  }

  const store = getZenoStore();
  const bundle = await store.getProjectBundleBySlug(slug);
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

  const updated = await store.acknowledgeWatermark({
    projectId: bundle.project.id,
    userId: actor.userId,
    trunkVersion: body.trunkVersion ?? bundle.project.trunk_version,
  });

  return NextResponse.json(updated);
}
