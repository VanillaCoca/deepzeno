import { ZenoDomainError } from "@zeno/core";
import { NextResponse } from "next/server";
import { resolveActorFromRequest } from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const actor = await resolveActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await getZenoStore().dismissProposal({
      proposalId: id,
      actorUserId: actor.userId,
    });
    return NextResponse.json({ dismissed: true });
  } catch (err) {
    if (err instanceof ZenoDomainError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.code === "FORBIDDEN_NOT_MEMBER" ? 403 : 404 }
      );
    }
    throw err;
  }
}
