import type { NextRequest } from "next/server";
import { setSessionCookie } from "@/lib/session";
import { getStore } from "@/lib/store";
import { commentSchema, ZenoError } from "@/lib/types";
import {
  formatZodError,
  handleApiError,
  jsonNoStore,
  parseJsonBody,
  requireBoardWriteAccess,
} from "../../../../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ slug: string; id: string }>;
};

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const { slug, id } = await context.params;
    const { actor, shouldSetCookie } = await requireBoardWriteAccess(req, slug);

    const raw = await parseJsonBody(req);
    const parsed = commentSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ZenoError("VALIDATION", formatZodError(parsed.error));
    }

    const result = await getStore().addComment(
      slug,
      id,
      actor,
      parsed.data.text,
    );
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
