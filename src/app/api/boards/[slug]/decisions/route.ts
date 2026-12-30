import type { NextRequest } from "next/server";
import { setSessionCookie } from "@/lib/session";
import { getStore, type CreateDecisionInput } from "@/lib/store";
import {
  bulkCreateDecisionsSchema,
  createDecisionSchema,
  ZenoError,
} from "@/lib/types";
import {
  formatZodError,
  handleApiError,
  jsonNoStore,
  normalizeDecisionPayload,
  parseJsonBody,
  requireBoardWriteAccess,
} from "../../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ slug: string }>;
};

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const { slug } = await context.params;
    const { actor, shouldSetCookie } = await requireBoardWriteAccess(req, slug);

    const raw = await parseJsonBody(req);
    let items: CreateDecisionInput[];

    if ("items" in raw) {
      const normalizedItems = Array.isArray(raw.items)
        ? raw.items.map((item) =>
            typeof item === "object" && item !== null && !Array.isArray(item)
              ? normalizeDecisionPayload(item as Record<string, unknown>)
              : item,
          )
        : raw.items;
      const parsed = bulkCreateDecisionsSchema.safeParse({
        items: normalizedItems,
      });
      if (!parsed.success) {
        throw new ZenoError("VALIDATION", formatZodError(parsed.error));
      }
      items = parsed.data.items;
    } else {
      const parsed = createDecisionSchema.safeParse(
        normalizeDecisionPayload(raw),
      );
      if (!parsed.success) {
        throw new ZenoError("VALIDATION", formatZodError(parsed.error));
      }
      items = [parsed.data];
    }

    const result = await getStore().createDecisions(slug, actor, items);
    const res = jsonNoStore(
      {
        board: result.board,
        created: result.created,
        actor,
      },
      { status: 201 },
    );
    return shouldSetCookie ? setSessionCookie(res, actor) : res;
  } catch (err) {
    return handleApiError(err);
  }
}
