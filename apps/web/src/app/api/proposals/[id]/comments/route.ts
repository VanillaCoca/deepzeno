import { ZenoDomainError } from "@zeno/core";
import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveActorFromRequest } from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

const commentSchema = z.object({
  text: z.string().min(1).max(400),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const actor = await resolveActorFromRequest(request);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = commentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    const comments = await getZenoStore().appendProposalComment({
      proposalId: id,
      actorUserId: actor.userId,
      displayName: actor.displayName,
      text: parsed.data.text,
    });
    return NextResponse.json({ comments });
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
