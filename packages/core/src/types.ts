import { z } from "zod";

export const NODE_STATUSES = [
  "confirmed",
  "active",
  "validating",
  "deferred",
  "rejected",
  "archived",
] as const;

export type NodeStatus = (typeof NODE_STATUSES)[number];

export const ACTIVE_TRUNK_STATUSES = [
  "confirmed",
  "active",
  "validating",
  "deferred",
  "rejected",
] as const;

export type ActiveTrunkStatus = (typeof ACTIVE_TRUNK_STATUSES)[number];

export const NODE_DOMAINS = ["product", "tech", "gtm"] as const;
export type NodeDomain = (typeof NODE_DOMAINS)[number];

export const SOURCE_SURFACES = ["mcp", "paste", "manual"] as const;
export type SourceSurface = (typeof SOURCE_SURFACES)[number];

export const PROPOSAL_OPERATIONS = [
  "CREATE",
  "UPDATE",
  "TRANSITION",
  "OVERTURN",
  "LOG_EVIDENCE",
  "UPDATE_PREMISE",
] as const;
export type ProposalOperation = (typeof PROPOSAL_OPERATIONS)[number];

export const REVIEW_TIERS = ["fast_5s", "deliberate_30s"] as const;
export type ReviewTier = (typeof REVIEW_TIERS)[number];

export const REVIEW_STATUSES = [
  "pending",
  "awaiting_cosign",
  "accepted",
  "dismissed",
  "superseded",
] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const EVENT_TYPES = [
  "COMMITTED_NEW",
  "STATUS_TRANSITIONED",
  "CONTENT_REFINED",
  "OVERTURNED",
  "EVIDENCE_LOGGED",
  "REOPENED_BY_TRIGGER",
  "PREMISE_UPDATED",
  "ROLLED_BACK",
] as const;
export type DecisionEventType = (typeof EVENT_TYPES)[number];

export const PLAN_TIERS = ["free", "trial", "team", "studio"] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

export interface Subscription {
  owner_user_id: string;
  plan_tier: PlanTier;
  trial_ends_at: string | null;
  creem_customer_id: string | null;
  creem_subscription_id: string | null;
  status: "active" | "past_due" | "canceled";
  monthly_ai_cap_usd: number;
  max_members_per_proj: number;
  updated_at: string;
}

export interface Project {
  id: string;
  slug: string;
  name: string;
  core_premise: string;
  trunk_version: number;
  next_node_seq: number;
  billing_owner_id: string;
  webhook_url: string | null;
  invite_code?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectMember {
  project_id: string;
  user_id: string;
  role: "owner" | "member";
  display_name: string;
  last_seen_trunk_version: number;
  last_seen_at: string;
  joined_at: string;
}

export interface SourceRef {
  client?: string;
  session_id?: string;
  file?: string;
  commit_sha?: string;
}

export interface NodeApproval {
  user_id: string;
  name: string;
  stance: "agree" | "concern";
  at: string;
}

export interface NodeComment {
  id: string;
  user_id: string;
  name: string;
  text: string;
  at: string;
}

export interface DecisionNode {
  id: string;
  project_id: string;
  short_id: string;
  status: NodeStatus;
  domain: NodeDomain;
  parent_bet_id: string | null;
  supersedes_id: string | null;
  title: string;
  rationale: string;
  scope: string | null;
  revisit_trigger: string | null;
  validation_action: string | null;
  source_quote: string | null;
  source_surface: SourceSurface;
  source_ref: SourceRef | null;
  evidence_count: number;
  last_evidence_at: string | null;
  needs_review_flag: boolean;
  committed_by: string;
  committed_at_version: number;
  approvals?: NodeApproval[];
  comments?: NodeComment[];
  created_at: string;
  updated_at: string;
}

export interface ImpactedNodeRef {
  node_id: string;
  short_id: string;
  title?: string;
  reason: string;
}

export interface ProposalComment {
  id: string;
  user_id: string;
  name: string;
  text: string;
  at: string;
}

export interface ProposedPatch {
  title?: string;
  rationale?: string;
  scope?: string | null;
  revisit_trigger?: string | null;
  validation_action?: string | null;
  domain?: NodeDomain;
  parent_bet_id?: string | null;
  target_status?: NodeStatus;
  core_premise?: string;
  change_summary?: string;
  evidence_summary?: string;
}

export interface DecisionProposal {
  id: string;
  project_id: string;
  operation: ProposalOperation;
  target_node_id: string | null;
  proposed_target_status: NodeStatus | null;
  proposed_patch: ProposedPatch;
  source_quote: string;
  source_surface: SourceSurface;
  source_ref: SourceRef | null;
  conflict_node_ids: string[];
  impacted_nodes: ImpactedNodeRef[];
  comments: ProposalComment[];
  review_tier: ReviewTier;
  review_status: ReviewStatus;
  base_trunk_version: number;
  content_hash: string;
  proposed_by_user_id: string | null;
  reviewed_by_user_id: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface DecisionEvent {
  id: number;
  project_id: string;
  entity_type: "node" | "premise";
  node_id: string | null;
  proposal_id: string | null;
  trunk_version: number;
  event_type: DecisionEventType;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown>;
  change_summary: string;
  is_overturn: boolean;
  overturned_user_id: string | null;
  actor_user_id: string;
  created_at: string;
}

export interface TriggeredDeferredMatch {
  node_id: string;
  short_id: string;
  title: string;
  revisit_trigger: string;
  scope: string | null;
  match_reason: string;
}

export interface ConflictCheckResult {
  verdict: "clear" | "caution" | "conflict";
  summary: string;
  matches: Array<{
    node_id: string;
    short_id: string;
    status: NodeStatus;
    title: string;
    rationale: string;
    scope: string | null;
    revisit_trigger: string | null;
    source_quote: string | null;
    conflict_reason: string;
  }>;
}

// ============================================================================
// Zod Schemas (strict JSON Schema compatible — zero nonstandard `nullable`)
// ============================================================================
export const directNodeInputSchema = z.object({
  status: z.enum(ACTIVE_TRUNK_STATUSES),
  domain: z.enum(NODE_DOMAINS).default("product"),
  title: z.string().trim().min(1).max(200),
  rationale: z.string().trim().max(1200).default(""),
  scope: z.string().trim().max(280).nullable().optional(),
  revisit_trigger: z.string().trim().max(400).nullable().optional(),
  validation_action: z.string().trim().max(400).nullable().optional(),
  source_quote: z.string().trim().max(800).nullable().optional(),
  parent_bet_id: z.string().uuid().nullable().optional(),
});

export type DirectNodeInput = z.infer<typeof directNodeInputSchema>;

export const updateNodeDirectSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  rationale: z.string().trim().max(1200).optional(),
  status: z.enum(NODE_STATUSES).optional(),
  domain: z.enum(NODE_DOMAINS).optional(),
  scope: z.string().trim().max(280).nullable().optional(),
  revisit_trigger: z.string().trim().max(400).nullable().optional(),
  validation_action: z.string().trim().max(400).nullable().optional(),
  source_quote: z.string().trim().max(800).nullable().optional(),
});

export type UpdateNodeDirectInput = z.infer<typeof updateNodeDirectSchema>;

export const stageProposalInputSchema = z.object({
  operation: z.enum(PROPOSAL_OPERATIONS),
  target_short_id: z.string().trim().min(1).max(20).optional(),
  target_node_id: z.string().uuid().optional(),
  target_status: z.enum(NODE_STATUSES).optional(),
  title: z.string().trim().min(1).max(160).optional(),
  rationale: z.string().trim().min(1).max(1200).optional(),
  scope: z.string().trim().max(280).optional(),
  revisit_trigger: z.string().trim().max(400).optional(),
  validation_action: z.string().trim().max(400).optional(),
  domain: z.enum(NODE_DOMAINS).optional(),
  parent_bet_id: z.string().uuid().optional(),
  core_premise: z.string().trim().min(1).max(600).optional(),
  evidence_summary: z.string().trim().min(1).max(800).optional(),
  source_quote: z.string().trim().min(1).max(1200),
  source_surface: z.enum(SOURCE_SURFACES).default("mcp"),
  source_ref: z
    .object({
      client: z.string().optional(),
      session_id: z.string().optional(),
      file: z.string().optional(),
      commit_sha: z.string().optional(),
    })
    .optional(),
  conflict_node_ids: z.array(z.string()).default([]),
  impacted_nodes: z
    .array(
      z.object({
        node_id: z.string(),
        short_id: z.string(),
        reason: z.string().max(240),
      })
    )
    .default([]),
});

export type StageProposalInput = z.infer<typeof stageProposalInputSchema>;

export const MAX_ACTIVE_BETS = 3;
export const DEFAULT_PAUSE_TRIGGER = "Revisit after current active bets conclude";

/**
 * Deterministic Dual-Speed Review classification (Zero LLM guessing).
 * Fast 5s ONLY for purely additive non-conflicting proposals that do not touch
 * confirmed/deferred/rejected/core_premise or a co-founder's committed card.
 */
export function classifyReviewTier(params: {
  operation: ProposalOperation;
  proposedTargetStatus: NodeStatus | null;
  targetNode: Pick<DecisionNode, "status" | "committed_by"> | null;
  conflictNodeIds: string[];
  activeBetCount: number;
  proposerUserId: string | null;
}): ReviewTier {
  if (params.operation === "OVERTURN" || params.operation === "UPDATE_PREMISE") {
    return "deliberate_30s";
  }
  if (params.conflictNodeIds.length > 0) {
    return "deliberate_30s";
  }
  if (params.targetNode) {
    if (
      params.targetNode.status === "confirmed" ||
      params.targetNode.status === "deferred" ||
      params.targetNode.status === "rejected"
    ) {
      return "deliberate_30s";
    }
    if (
      params.proposerUserId &&
      params.targetNode.committed_by !== params.proposerUserId &&
      params.operation !== "LOG_EVIDENCE"
    ) {
      return "deliberate_30s";
    }
  }
  if (
    params.proposedTargetStatus === "active" &&
    params.targetNode?.status !== "active" &&
    params.activeBetCount >= MAX_ACTIVE_BETS
  ) {
    return "deliberate_30s";
  }
  return "fast_5s";
}
