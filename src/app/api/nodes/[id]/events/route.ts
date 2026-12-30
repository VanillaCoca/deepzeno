import { NextResponse } from "next/server";
import { resolveActorFromRequest } from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const actor = await resolveActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const events = await getZenoStore().getNodeEvents(id);
  return NextResponse.json({ events });
}
