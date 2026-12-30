import type { NextRequest } from "next/server";
import { z } from "zod";
import { setSessionCookie } from "@/lib/session";
import { getStore } from "@/lib/store";
import { ZenoError } from "@/lib/types";
import {
  formatZodError,
  handleApiError,
  jsonNoStore,
  parseJsonBody,
  requireBoardWriteAccess,
} from "../../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ slug: string }>;
};

const revertSchema = z.object({
  activityId: z.string().trim().min(1, "activityId is required"),
});

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const { slug } = await context.params;
    const { actor, shouldSetCookie } = await requireBoardWriteAccess(req, slug);

    const raw = await parseJsonBody(req);
    const parsed = revertSchema.safeParse({
      activityId: raw.activityId ?? raw.activity_id,
    });
    if (!parsed.success) {
      throw new ZenoError("VALIDATION", formatZodError(parsed.error));
    }

    const result = await getStore().revertActivity(
      slug,
      parsed.data.activityId,
      actor,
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
