import type { NextRequest } from "next/server";
import { compileDecisionsMarkdown } from "@/lib/markdown";
import {
  authorizeSyncOrMember,
  etagMatches,
  handleApiError,
  jsonNoStore,
  makeBoardEtag,
} from "../../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ slug: string }>;
};

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    const { slug } = await context.params;
    const access = await authorizeSyncOrMember(req, slug);

    if (!access) {
      return jsonNoStore(
        {
          error: "UNAUTHORIZED",
          message: "Valid board sync token or membership required.",
        },
        {
          status: 401,
          headers: {
            "WWW-Authenticate": 'Bearer realm="zeno"',
          },
        },
      );
    }

    const { data } = access;
    const etag = makeBoardEtag(data.board.version);

    if (etagMatches(req.headers.get("if-none-match"), etag)) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: etag,
          "Cache-Control": "private, no-cache",
        },
      });
    }

    const markdown = compileDecisionsMarkdown(data.board, data.decisions);
    return new Response(markdown, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        ETag: etag,
        "Cache-Control": "private, no-cache",
        "X-Zeno-Version": String(data.board.version),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
