import type { NextRequest } from "next/server";
import {
  createGuestActor,
  getSessionFromRequest,
  setSessionCookie,
} from "@/lib/session";
import { getStore } from "@/lib/store";
import { joinBoardSchema, ZenoError, type Actor } from "@/lib/types";
import {
  formatZodError,
  handleApiError,
  isDemoUserId,
  jsonNoStore,
  parseJsonBody,
} from "../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ code: string }>;
};

export async function GET(_req: NextRequest, context: RouteContext) {
  try {
    const { code } = await context.params;
    const data = await getStore().getBoardByInviteCode(code);
    if (!data) {
      throw new ZenoError("NOT_FOUND", "Invite link is invalid or not found.");
    }

    const activeDecisionCount = data.decisions.filter(
      (d) => d.archived_at === null,
    ).length;

    return jsonNoStore({
      board: {
        id: data.board.id,
        slug: data.board.slug,
        name: data.board.name,
        north_star: data.board.north_star,
      },
      memberCount: data.members.length,
      decisionCount: activeDecisionCount,
      memberNames: data.members.map((m) => m.display_name),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const { code } = await context.params;
    const raw = await parseJsonBody(req);
    const parsed = joinBoardSchema.safeParse({
      display_name: raw.display_name ?? raw.displayName,
    });
    if (!parsed.success) {
      throw new ZenoError("VALIDATION", formatZodError(parsed.error));
    }

    const store = getStore();
    const existingBoard = await store.getBoardByInviteCode(code);
    if (!existingBoard) {
      throw new ZenoError("NOT_FOUND", "Invite link is invalid or not found.");
    }

    const existingSession = getSessionFromRequest(req);
    const displayName = parsed.data.display_name;
    const baseActor: Actor =
      existingSession && !isDemoUserId(existingSession.userId)
        ? { userId: existingSession.userId, displayName }
        : createGuestActor(displayName);

    const joined = await store.joinBoard(code, baseActor.userId, displayName);
    const actor: Actor = {
      userId: baseActor.userId,
      displayName: joined.member.display_name,
    };

    const res = jsonNoStore({
      slug: joined.board.slug,
      board: joined.board,
      member: joined.member,
      actor,
    });
    return setSessionCookie(res, actor);
  } catch (err) {
    return handleApiError(err);
  }
}
