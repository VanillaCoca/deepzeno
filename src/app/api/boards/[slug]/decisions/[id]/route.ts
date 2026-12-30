import type { NextRequest } from "next/server";
import { setSessionCookie } from "@/lib/session";
import { getStore } from "@/lib/store";
import { updateDecisionSchema, ZenoError } from "@/lib/types";
import {
  formatZodError,
  handleApiError,
  jsonNoStore,
  normalizeDecisionPayload,
  parseJsonBody,
  requireBoardWriteAccess,
} from "../../../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ slug: string; id: string }>;
};

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const { slug, id } = await context.params;
    const { actor, shouldSetCookie } = await requireBoardWriteAccess(req, slug);

    const raw = await parseJsonBody(req);
    if (raw.restore === true) {
      const result = await getStore().restoreDecision(slug, id, actor);
      const res = jsonNoStore({
        board: result.board,
        decision: result.decision,
        actor,
      });
      return shouldSetCookie ? setSessionCookie(res, actor) : res;
    }

    const parsed = updateDecisionSchema.safeParse(
      normalizeDecisionPayload(raw),
    );
    if (!parsed.success) {
      throw new ZenoError("VALIDATION", formatZodError(parsed.error));
    }

    const result = await getStore().updateDecision(slug, id, actor, parsed.data);
    const res = jsonNoStore({
      board: result.board,
      decision: result.decision,
      actor,
    });
    return shouldSetCookie ? setSessionCookie(res, actor) : res;
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const { slug, id } = await context.params;
    const { actor, shouldSetCookie } = await requireBoardWriteAccess(req, slug);

    const result = await getStore().archiveDecision(slug, id, actor);
    const res = jsonNoStore({
      board: result.board,
      decision: result.decision,
      actor,
    });
    return shouldSetCookie ? setSessionCookie(res, actor) : res;
  } catch (err) {
    return handleApiError(err);
  }
}
