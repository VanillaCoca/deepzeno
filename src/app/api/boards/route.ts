import type { NextRequest } from "next/server";
import {
  createGuestActor,
  DEFAULT_DEMO_ACTOR,
  ensureActorForWrite,
  getSessionFromRequest,
  sanitizeDisplayName,
  setSessionCookie,
} from "@/lib/session";
import { getStore } from "@/lib/store";
import { createBoardSchema, ZenoError, type Actor } from "@/lib/types";
import {
  formatZodError,
  handleApiError,
  isDemoUserId,
  jsonNoStore,
  normalizeDecisionPayload,
  parseJsonBody,
} from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const existing = getSessionFromRequest(req);
    const boards = await getStore().listBoardsForUser(existing?.userId ?? null);
    return jsonNoStore({
      boards,
      actor: existing ?? DEFAULT_DEMO_ACTOR,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const raw = await parseJsonBody(req);
    const rawInitial = raw.initial_decisions ?? raw.initialDecisions;
    const normalizedInitial = Array.isArray(rawInitial)
      ? rawInitial.map((item) =>
          typeof item === "object" && item !== null && !Array.isArray(item)
            ? normalizeDecisionPayload(item as Record<string, unknown>)
            : item,
        )
      : rawInitial;

    const parsed = createBoardSchema.safeParse({
      name: raw.name,
      north_star: raw.north_star ?? raw.northStar,
      creator_name: raw.creator_name ?? raw.creatorName,
      initial_decisions: normalizedInitial,
    });

    if (!parsed.success) {
      throw new ZenoError("VALIDATION", formatZodError(parsed.error));
    }

    const existing = getSessionFromRequest(req);
    let actor: Actor;
    if (!existing || isDemoUserId(existing.userId)) {
      // Never own a private board under a shared public demo userId;
      // mint a real non-demo identity for the creator.
      actor = parsed.data.creator_name
        ? createGuestActor(parsed.data.creator_name)
        : existing
          ? createGuestActor(existing.displayName)
          : ensureActorForWrite(req, parsed.data.creator_name).actor;
    } else if (parsed.data.creator_name) {
      actor = {
        userId: existing.userId,
        displayName: sanitizeDisplayName(parsed.data.creator_name),
      };
    } else {
      actor = existing;
    }

    const boardData = await getStore().createBoard({
      name: parsed.data.name,
      north_star: parsed.data.north_star,
      creator: actor,
      initial_decisions: parsed.data.initial_decisions,
    });

    const res = jsonNoStore({ ...boardData, actor }, { status: 201 });
    return setSessionCookie(res, actor);
  } catch (err) {
    return handleApiError(err);
  }
}
