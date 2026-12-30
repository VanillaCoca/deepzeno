import type { NextRequest } from "next/server";
import { z } from "zod";
import {
  createGuestActor,
  DEFAULT_DEMO_ACTOR,
  findDemoUser,
  getSessionFromRequest,
  isDemoSlug,
  sanitizeDisplayName,
  setSessionCookie,
} from "@/lib/session";
import { getStore } from "@/lib/store";
import {
  FIELD_LIMITS,
  isBoardMember,
  ZenoError,
  type Actor,
} from "@/lib/types";
import {
  formatZodError,
  handleApiError,
  isDemoUserId,
  jsonNoStore,
  parseJsonBody,
} from "../_utils";

export const dynamic = "force-dynamic";

const sessionPostSchema = z
  .object({
    preset: z.string().trim().min(1).max(40).optional(),
    displayName: z
      .string()
      .trim()
      .min(FIELD_LIMITS.displayNameMin, "Display name is required")
      .max(
        FIELD_LIMITS.displayNameMax,
        `Display name must be ${FIELD_LIMITS.displayNameMax} characters or fewer`,
      )
      .optional(),
    slug: z.string().trim().min(1).max(80).optional(),
  })
  .refine((v) => v.preset !== undefined || v.displayName !== undefined, {
    message: "Provide preset or displayName.",
  });

export async function GET(req: NextRequest) {
  try {
    const existing = getSessionFromRequest(req);
    return jsonNoStore({
      actor: existing ?? DEFAULT_DEMO_ACTOR,
      isAuthenticated: Boolean(existing),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const raw = await parseJsonBody(req);
    const parsed = sessionPostSchema.safeParse({
      preset: raw.preset,
      displayName: raw.displayName ?? raw.display_name,
      slug: raw.slug,
    });
    if (!parsed.success) {
      throw new ZenoError("VALIDATION", formatZodError(parsed.error));
    }

    if (parsed.data.preset !== undefined) {
      const demoActor = findDemoUser(parsed.data.preset);
      if (!demoActor) {
        throw new ZenoError(
          "VALIDATION",
          "Unknown demo preset. Expected lin, chen, or maya.",
        );
      }
      const res = jsonNoStore({ actor: demoActor });
      return setSessionCookie(res, demoActor);
    }

    const cleanName = sanitizeDisplayName(parsed.data.displayName);
    const existing = getSessionFromRequest(req);
    const actor: Actor =
      existing && !isDemoUserId(existing.userId)
        ? { userId: existing.userId, displayName: cleanName }
        : createGuestActor(cleanName);

    if (parsed.data.slug) {
      const store = getStore();
      const boardData = await store.getBoard(parsed.data.slug);
      if (
        boardData &&
        (isDemoSlug(boardData.board.slug) ||
          isBoardMember(boardData, actor.userId))
      ) {
        await store.joinBoard(
          boardData.board.invite_code,
          actor.userId,
          actor.displayName,
        );
      }
    }

    const res = jsonNoStore({ actor });
    return setSessionCookie(res, actor);
  } catch (err) {
    return handleApiError(err);
  }
}
