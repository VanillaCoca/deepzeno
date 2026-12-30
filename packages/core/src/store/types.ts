import type {
  DecisionEvent,
  DecisionNode,
  DecisionProposal,
  DirectNodeInput,
  NodeApproval,
  NodeComment,
  NodeStatus,
  Project,
  ProjectMember,
  ProposalComment,
  ProposedPatch,
  StageProposalInput,
  Subscription,
  UpdateNodeDirectInput,
} from "../types";

export class ZenoDomainError extends Error {
  constructor(
    public readonly code:
      | "TRUNK_CONFLICT"
      | "ACTIVE_SLOTS_FULL"
      | "PROPOSAL_NOT_OPEN"
      | "FORBIDDEN_NOT_MEMBER"
      | "PROJECT_NOT_FOUND"
      | "NODE_NOT_FOUND"
      | "EVENT_NOT_FOUND"
      | "VALIDATION_ERROR"
      | "QUOTA_EXCEEDED",
    message: string,
    public readonly detail?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ZenoDomainError";
  }
}

export function isZenoDomainError(err: unknown): err is ZenoDomainError {
  return (
    err instanceof ZenoDomainError ||
    (err instanceof Error &&
      err.name === "ZenoDomainError" &&
      typeof (err as { code?: unknown }).code === "string")
  );
}

export interface ProjectBundle {
  project: Project;
  members: ProjectMember[];
  nodes: DecisionNode[];
  openProposals: DecisionProposal[];
  recentEvents: DecisionEvent[];
  subscription: Subscription;
  spentUsdThisPeriod: number;
}

export interface CommitProposalParams {
  proposalId: string;
  expectedTrunkVersion: number;
  actorUserId: string;
  overridePatch?: ProposedPatch;
  displaceNodeId?: string;
  displaceToStatus?: NodeStatus;
  displaceReason?: string;
  requestCosignOnly?: boolean;
}

export interface CommitDirectParams {
  projectId: string;
  expectedTrunkVersion: number;
  actorUserId: string;
  payload: DirectNodeInput;
  displaceNodeId?: string;
  displaceToStatus?: NodeStatus;
  displaceReason?: string;
}

export interface RollbackEventParams {
  eventId: number;
  expectedTrunkVersion: number;
  actorUserId: string;
  displaceNodeId?: string;
  displaceToStatus?: NodeStatus;
  displaceReason?: string;
}

export interface ZenoStore {
  getProjectBundleBySlug(slug: string): Promise<ProjectBundle | null>;
  listProjectsForUser(userId: string): Promise<Project[]>;
  getNodeEvents(nodeId: string): Promise<DecisionEvent[]>;
  getEventsSinceVersion(projectId: string, sinceVersion: number): Promise<DecisionEvent[]>;
  stageProposal(params: {
    projectId: string;
    actorUserId: string | null;
    input: StageProposalInput;
  }): Promise<{ proposal: DecisionProposal; deduplicated: boolean }>;
  commitProposal(params: CommitProposalParams): Promise<{
    trunkVersion?: number;
    nodeId?: string | null;
    eventId?: number;
    isOverturn?: boolean;
    status: "committed" | "awaiting_cosign";
  }>;
  commitDirectNode(params: CommitDirectParams): Promise<{
    trunkVersion: number;
    node: DecisionNode;
    eventId: number;
  }>;
  rollbackEvent(params: RollbackEventParams): Promise<{
    trunkVersion: number;
    eventId: number;
  }>;
  dismissProposal(params: {
    proposalId: string;
    actorUserId: string;
  }): Promise<void>;
  appendProposalComment(params: {
    proposalId: string;
    actorUserId: string;
    displayName: string;
    text: string;
  }): Promise<ProposalComment[]>;
  acknowledgeWatermark(params: {
    projectId: string;
    userId: string;
    trunkVersion: number;
  }): Promise<ProjectMember>;
  recordUsage(params: {
    billingOwnerId: string;
    actorUserId: string;
    projectId: string | null;
    kind: "reduce" | "paste" | "conflict_check" | "trigger_match" | "impact_scan";
    modelId: string;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens?: number;
    cacheWrite5mTokens?: number;
    cacheWrite1hTokens?: number;
    meteredUsd: number;
  }): Promise<void>;
  updateCorePremiseDirect(params: {
    projectId: string;
    expectedTrunkVersion: number;
    actorUserId: string;
    corePremise: string;
  }): Promise<{ trunkVersion: number; eventId: number }>;
  updateSubscriptionFromCreem(params: {
    ownerUserId: string;
    planTier: Subscription["plan_tier"];
    status: Subscription["status"];
    creemCustomerId?: string;
    creemSubscriptionId?: string;
  }): Promise<Subscription>;
  createProject(params: {
    name: string;
    corePremise?: string;
    slug?: string;
    creatorUserId: string;
    creatorName: string;
  }): Promise<Project>;
  getProjectByInviteCode(inviteCode: string): Promise<Project | null>;
  joinProject(params: {
    projectId: string;
    userId: string;
    displayName: string;
  }): Promise<ProjectMember>;
  listAllProjects(userId?: string): Promise<Project[]>;
  updateNodeDirect(params: {
    projectId: string;
    nodeId: string;
    expectedTrunkVersion: number;
    actorUserId: string;
    patch: UpdateNodeDirectInput;
  }): Promise<{ trunkVersion: number; node: DecisionNode; eventId: number }>;
  toggleNodeApproval(params: {
    projectId: string;
    nodeId: string;
    userId: string;
    displayName: string;
    stance: "agree" | "concern";
  }): Promise<NodeApproval[]>;
  addNodeComment(params: {
    projectId: string;
    nodeId: string;
    userId: string;
    displayName: string;
    text: string;
  }): Promise<NodeComment[]>;
}
