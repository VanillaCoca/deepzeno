import { z } from "zod";

export const DECISION_STATUSES = ["open", "decided", "killed"] as const;
export type DecisionStatus = (typeof DECISION_STATUSES)[number];

export const DECISION_CATEGORIES = ["product", "tech", "gtm"] as const;
export type DecisionCategory = (typeof DECISION_CATEGORIES)[number];

export const VOTE_STANCES = ["agree", "concern"] as const;
export type VoteStance = (typeof VOTE_STANCES)[number];

export const DECISION_SOURCES = ["human", "ai"] as const;
export type DecisionSource = (typeof DECISION_SOURCES)[number];

export const MEMBER_ROLES = ["owner", "member"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const ACTIVITY_ACTIONS = [
  "created",
  "updated",
  "moved",
  "archived",
  "restored",
  "reverted",
  "board_updated",
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

export interface Actor {
  userId: string;
  displayName: string;
}

export interface Board {
  id: string;
  slug: string;
  name: string;
  north_star: string;
  invite_code: string;
  sync_token: string;
  version: number;
  next_seq: number;
  created_at: string;
  updated_at: string;
}

export type BoardSummary = Pick<Board, "id" | "slug" | "name" | "version" | "updated_at">;

export interface BoardMember {
  user_id: string;
  display_name: string;
  role: MemberRole;
  joined_at: string;
  last_active_at: string;
}

export interface DecisionVote {
  user_id: string;
  name: string;
  stance: VoteStance;
  at: string;
}

export interface DecisionComment {
  id: string;
  user_id: string;
  name: string;
  text: string;
  at: string;
}

export interface Decision {
  id: string;
  seq: number;
  status: DecisionStatus;
  category: DecisionCategory | null;
  title: string;
  rationale: string;
  revisit_when: string;
  author_id: string;
  author_name: string;
  source: DecisionSource;
  votes: DecisionVote[];
  comments: DecisionComment[];
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BoardActivity {
  id: string;
  decision_id: string | null;
  decision_seq: number | null;
  actor_name: string;
  action: ActivityAction;
  summary: string;
  before: Partial<Decision> | null;
  after: Partial<Decision> | null;
  created_at: string;
}

export interface BoardData {
  board: Board;
  members: BoardMember[];
  decisions: Decision[];
  activities: BoardActivity[];
}

export const FIELD_LIMITS = {
  boardNameMin: 1,
  boardNameMax: 80,
  northStarMax: 400,
  displayNameMin: 1,
  displayNameMax: 60,
  titleMin: 1,
  titleMax: 200,
  rationaleMax: 2000,
  revisitWhenMax: 400,
  commentMin: 1,
  commentMax: 1000,
  bulkMaxItems: 30,
} as const;

export const decisionStatusSchema = z.enum(DECISION_STATUSES);
export const decisionCategorySchema = z.enum(DECISION_CATEGORIES);
export const voteStanceSchema = z.enum(VOTE_STANCES);
export const decisionSourceSchema = z.enum(DECISION_SOURCES);

export const createDecisionSchema = z.object({
  title: z
    .string()
    .trim()
    .min(FIELD_LIMITS.titleMin, "Title is required")
    .max(FIELD_LIMITS.titleMax, `Title must be ${FIELD_LIMITS.titleMax} characters or fewer`),
  status: decisionStatusSchema.optional().default("open"),
  category: decisionCategorySchema.nullable().optional().default(null),
  rationale: z
    .string()
    .trim()
    .max(FIELD_LIMITS.rationaleMax, `Rationale must be ${FIELD_LIMITS.rationaleMax} characters or fewer`)
    .optional()
    .default(""),
  revisit_when: z
    .string()
    .trim()
    .max(FIELD_LIMITS.revisitWhenMax, `Revisit condition must be ${FIELD_LIMITS.revisitWhenMax} characters or fewer`)
    .optional()
    .default(""),
  source: decisionSourceSchema.optional().default("human"),
});

export type CreateDecisionSchemaInput = z.input<typeof createDecisionSchema>;
export type CreateDecisionParsed = z.output<typeof createDecisionSchema>;

export const bulkCreateDecisionsSchema = z.object({
  items: z
    .array(createDecisionSchema)
    .min(1, "At least one decision is required")
    .max(FIELD_LIMITS.bulkMaxItems, `At most ${FIELD_LIMITS.bulkMaxItems} decisions can be added at once`),
});

export type BulkCreateDecisionsInput = z.input<typeof bulkCreateDecisionsSchema>;

export const updateDecisionSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(FIELD_LIMITS.titleMin, "Title is required")
      .max(FIELD_LIMITS.titleMax, `Title must be ${FIELD_LIMITS.titleMax} characters or fewer`)
      .optional(),
    status: decisionStatusSchema.optional(),
    category: decisionCategorySchema.nullable().optional(),
    rationale: z
      .string()
      .trim()
      .max(FIELD_LIMITS.rationaleMax, `Rationale must be ${FIELD_LIMITS.rationaleMax} characters or fewer`)
      .optional(),
    revisit_when: z
      .string()
      .trim()
      .max(FIELD_LIMITS.revisitWhenMax, `Revisit condition must be ${FIELD_LIMITS.revisitWhenMax} characters or fewer`)
      .optional(),
  })
  .refine(
    (v) =>
      v.title !== undefined ||
      v.status !== undefined ||
      v.category !== undefined ||
      v.rationale !== undefined ||
      v.revisit_when !== undefined,
    { message: "At least one field must be provided" },
  );

export type UpdateDecisionInput = z.input<typeof updateDecisionSchema>;

export const createBoardSchema = z.object({
  name: z
    .string()
    .trim()
    .min(FIELD_LIMITS.boardNameMin, "Board name is required")
    .max(FIELD_LIMITS.boardNameMax, `Board name must be ${FIELD_LIMITS.boardNameMax} characters or fewer`),
  north_star: z
    .string()
    .trim()
    .max(FIELD_LIMITS.northStarMax, `North star must be ${FIELD_LIMITS.northStarMax} characters or fewer`)
    .optional()
    .default(""),
  creator_name: z
    .string()
    .trim()
    .min(FIELD_LIMITS.displayNameMin, "Name is required")
    .max(FIELD_LIMITS.displayNameMax, `Name must be ${FIELD_LIMITS.displayNameMax} characters or fewer`)
    .optional(),
  initial_decisions: z
    .array(createDecisionSchema)
    .max(FIELD_LIMITS.bulkMaxItems)
    .optional()
    .default([]),
});

export type CreateBoardSchemaInput = z.input<typeof createBoardSchema>;

export const updateBoardSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(FIELD_LIMITS.boardNameMin, "Board name is required")
      .max(FIELD_LIMITS.boardNameMax, `Board name must be ${FIELD_LIMITS.boardNameMax} characters or fewer`)
      .optional(),
    north_star: z
      .string()
      .trim()
      .max(FIELD_LIMITS.northStarMax, `North star must be ${FIELD_LIMITS.northStarMax} characters or fewer`)
      .optional(),
  })
  .refine((v) => v.name !== undefined || v.north_star !== undefined, {
    message: "Provide name or north_star to update",
  });

export type UpdateBoardInput = z.input<typeof updateBoardSchema>;

export const voteSchema = z.object({
  stance: voteStanceSchema,
});

export const commentSchema = z.object({
  text: z
    .string()
    .trim()
    .min(FIELD_LIMITS.commentMin, "Comment cannot be empty")
    .max(FIELD_LIMITS.commentMax, `Comment must be ${FIELD_LIMITS.commentMax} characters or fewer`),
});

export const joinBoardSchema = z.object({
  display_name: z
    .string()
    .trim()
    .min(FIELD_LIMITS.displayNameMin, "Name is required")
    .max(FIELD_LIMITS.displayNameMax, `Name must be ${FIELD_LIMITS.displayNameMax} characters or fewer`),
});

export type ZenoErrorCode = "NOT_FOUND" | "FORBIDDEN" | "VALIDATION" | "CONFLICT";

const ZENO_ERROR_STATUS: Record<ZenoErrorCode, number> = {
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  VALIDATION: 400,
  CONFLICT: 409,
};

export class ZenoError extends Error {
  readonly __zenoError = true as const;
  readonly code: ZenoErrorCode;
  readonly status: number;

  constructor(code: ZenoErrorCode, message: string, status?: number) {
    super(message);
    this.name = "ZenoError";
    this.code = code;
    this.status = status ?? ZENO_ERROR_STATUS[code];
  }
}

export function isZenoError(err: unknown): err is ZenoError {
  if (err instanceof ZenoError) return true;
  if (typeof err !== "object" || err === null) return false;
  const candidate = err as Partial<ZenoError>;
  return (
    candidate.__zenoError === true &&
    typeof candidate.code === "string" &&
    typeof candidate.status === "number" &&
    typeof candidate.message === "string"
  );
}

export function formatDecisionCode(seq: number): string {
  return `#${String(seq).padStart(2, "0")}`;
}

export function isBoardMember(
  data: Pick<BoardData, "members">,
  userId: string | null | undefined,
): boolean {
  if (!userId) return false;
  return data.members.some((m) => m.user_id === userId);
}
