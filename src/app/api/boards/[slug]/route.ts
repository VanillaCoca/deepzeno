import { NextResponse, type NextRequest } from "next/server";
import { compileDecisionsMarkdown } from "@/lib/markdown";
import { setSessionCookie } from "@/lib/session";
import { getStore } from "@/lib/store";
import { updateBoardSchema, ZenoError } from "@/lib/types";
import {
  etagMatches,
  formatZodError,
  handleApiError,
  jsonNoStore,
  makeBoardEtag,
  parseJsonBody,
  requireBoardAccess,
  requireBoardWriteAccess,
} from "../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ slug: string }>;
};

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    const { slug } = await context.params;
    const { data, actor } = await requireBoardAccess(req, slug);

    const etag = makeBoardEtag(data.board.version);
    const ifNoneMatch = req.headers.get("if-none-match");
    const sinceParam = req.nextUrl.searchParams.get("sinceVersion");
    const sinceVersion =
      sinceParam !== null && sinceParam.trim() !== ""
        ? Number(sinceParam)
        : Number.NaN;

    if (
      etagMatches(ifNoneMatch, etag) ||
      (Number.isInteger(sinceVersion) && sinceVersion === data.board.version)
    ) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: etag,
          "Cache-Control": "private, no-cache",
        },
      });
    }

    const boards = await getStore().listBoardsForUser(actor.userId);
    const decisionsMarkdown = compileDecisionsMarkdown(
      data.board,
      data.decisions,
    );

    return NextResponse.json(
      {
        ...data,
        actor,
        boards,
        decisionsMarkdown,
      },
      {
        status: 200,
        headers: {
          ETag: etag,
          "Cache-Control": "private, no-cache",
        },
      },
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const { slug } = await context.params;
    const { actor, shouldSetCookie } = await requireBoardWriteAccess(req, slug);

    const raw = await parseJsonBody(req);
    const parsed = updateBoardSchema.safeParse({
      name: raw.name,
      north_star: raw.north_star ?? raw.northStar,
    });
    if (!parsed.success) {
      throw new ZenoError("VALIDATION", formatZodError(parsed.error));
    }

    const updated = await getStore().updateBoard(slug, actor, parsed.data);
    const res = jsonNoStore({
      board: updated.board,
      activities: updated.activities,
      actor,
    });
    return shouldSetCookie ? setSessionCookie(res, actor) : res;
  } catch (err) {
    return handleApiError(err);
  }
}
