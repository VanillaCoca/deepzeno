import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { billingPeriodKey } from "../billing/cost-core";
import {
  computeProposalContentHash,
  validateImpactedNodes,
} from "../reducer/reducer";
import { isBlockedHost } from "../security/url-guard";
import {
  classifyReviewTier,
  type DecisionEvent,
  type DecisionNode,
  type DecisionProposal,
  type Project,
  type ProjectMember,
  type ProposalComment,
  type StageProposalInput,
  type Subscription,
} from "../types";
import {
  type CommitDirectParams,
  type CommitProposalParams,
  type ProjectBundle,
  type RollbackEventParams,
  ZenoDomainError,
  type ZenoStore,
} from "./types";

function mapPgError(error: { message?: string; details?: string }): ZenoDomainError {
  const msg = error.message ?? "Database error";
  let parsedDetail: Record<string, unknown> | undefined;
  if (error.details) {
    try {
      parsedDetail = JSON.parse(error.details) as Record<string, unknown>;
    } catch {
      parsedDetail = { raw: error.details };
    }
  }
  if (msg.includes("TRUNK_CONFLICT")) {
    return new ZenoDomainError("TRUNK_CONFLICT", msg, parsedDetail);
  }
  if (msg.includes("ACTIVE_SLOTS_FULL")) {
    return new ZenoDomainError("ACTIVE_SLOTS_FULL", msg, parsedDetail);
  }
  if (msg.includes("PROPOSAL_NOT_OPEN")) {
    return new ZenoDomainError("PROPOSAL_NOT_OPEN", msg, parsedDetail);
  }
  if (msg.includes("FORBIDDEN_NOT_MEMBER")) {
    return new ZenoDomainError("FORBIDDEN_NOT_MEMBER", msg, parsedDetail);
  }
  return new ZenoDomainError("VALIDATION_ERROR", msg, parsedDetail);
}

/**
 * Production Supabase Postgres 16 ZenoStore calling the 4 atomic PL/pgSQL RPCs
 * in `packages/db/supabase/migrations/0001_zeno_v2_schema.sql`.
 */
export class SupabaseStore implements ZenoStore {
  private client: SupabaseClient;

  constructor(supabaseUrl: string, serviceRoleKey: string) {
    this.client = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async getProjectBundleBySlug(slug: string): Promise<ProjectBundle | null> {
    const { data: project, error } = await this.client
      .from("projects")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw mapPgError(error);
    if (!project) return null;

    const proj = project as Project;
    const period = billingPeriodKey();

    const [membersRes, nodesRes, propsRes, eventsRes, subRes, usageRes] =
      await Promise.all([
        this.client.from("project_members").select("*").eq("project_id", proj.id),
        this.client
          .from("decision_nodes")
          .select("*")
          .eq("project_id", proj.id)
          .order("committed_at_version", { ascending: false }),
        this.client
          .from("decision_proposals")
          .select("*")
          .eq("project_id", proj.id)
          .in("review_status", ["pending", "awaiting_cosign"])
          .order("created_at", { ascending: false }),
        this.client
          .from("decision_events")
          .select("*")
          .eq("project_id", proj.id)
          .order("id", { ascending: false })
          .limit(40),
        this.client
          .from("subscriptions")
          .select("*")
          .eq("owner_user_id", proj.billing_owner_id)
          .maybeSingle(),
        this.client
          .from("usage_ledger")
          .select("metered_usd")
          .eq("billing_owner_id", proj.billing_owner_id)
          .eq("billing_period", period)
          .eq("funding_source", "platform"),
      ]);

    const spent = ((usageRes.data ?? []) as Array<{ metered_usd: string | number }>).reduce(
      (sum, row) => sum + Number(row.metered_usd ?? 0),
      0
    );

    const subscription: Subscription = (subRes.data as Subscription | null) ?? {
      owner_user_id: proj.billing_owner_id,
      plan_tier: "free",
      trial_ends_at: null,
      creem_customer_id: null,
      creem_subscription_id: null,
      status: "active",
      monthly_ai_cap_usd: 0.3,
      max_members_per_proj: 1,
      updated_at: new Date().toISOString(),
    };

    return {
      project: proj,
      members: (membersRes.data ?? []) as ProjectMember[],
      nodes: (nodesRes.data ?? []) as DecisionNode[],
      openProposals: (propsRes.data ?? []) as DecisionProposal[],
      recentEvents: (eventsRes.data ?? []) as DecisionEvent[],
      subscription,
      spentUsdThisPeriod: Number(spent.toFixed(6)),
    };
  }

  async listProjectsForUser(userId: string): Promise<Project[]> {
    const { data, error } = await this.client
      .from("project_members")
      .select("projects(*)")
      .eq("user_id", userId);
    if (error) throw mapPgError(error);
    return ((data ?? []) as unknown as Array<{ projects: Project | null }>)
      .map((r) => r.projects)
      .filter((p): p is Project => p !== null);
  }

  async getNodeEvents(nodeId: string): Promise<DecisionEvent[]> {
    const { data, error } = await this.client
      .from("decision_events")
      .select("*")
      .eq("node_id", nodeId)
      .order("id", { ascending: false });
    if (error) throw mapPgError(error);
    return (data ?? []) as DecisionEvent[];
  }

  async getEventsSinceVersion(
    projectId: string,
    sinceVersion: number
  ): Promise<DecisionEvent[]> {
    const { data, error } = await this.client
      .from("decision_events")
      .select("*")
      .eq("project_id", projectId)
      .gt("trunk_version", sinceVersion)
      .order("id", { ascending: false });
    if (error) throw mapPgError(error);
    return (data ?? []) as DecisionEvent[];
  }

  async stageProposal(params: {
    projectId: string;
    actorUserId: string | null;
    input: StageProposalInput;
  }): Promise<{ proposal: DecisionProposal; deduplicated: boolean }> {
    const { data: projRow, error: projErr } = await this.client
      .from("projects")
      .select("id, trunk_version")
      .eq("id", params.projectId)
      .single();
    if (projErr || !projRow) {
      throw new ZenoDomainError("PROJECT_NOT_FOUND", "Project not found.");
    }

    const { data: nodesData } = await this.client
      .from("decision_nodes")
      .select("*")
      .eq("project_id", params.projectId)
      .neq("status", "archived");
    const projectNodes = (nodesData ?? []) as DecisionNode[];

    const targetNode = params.input.target_node_id
      ? projectNodes.find((n) => n.id === params.input.target_node_id) ?? null
      : params.input.target_short_id
        ? projectNodes.find(
            (n) =>
              n.short_id.toUpperCase() ===
              params.input.target_short_id?.trim().toUpperCase()
          ) ?? null
        : null;

    const hash = computeProposalContentHash({
      projectId: params.projectId,
      operation: params.input.operation,
      targetNodeId: targetNode?.id ?? null,
      title: params.input.title ?? targetNode?.title ?? "Untitled",
      targetStatus: params.input.target_status ?? null,
    });

    const { data: existing } = await this.client
      .from("decision_proposals")
      .select("*")
      .eq("project_id", params.projectId)
      .eq("content_hash", hash)
      .in("review_status", ["pending", "awaiting_cosign"])
      .maybeSingle();

    if (existing) {
      return { proposal: existing as DecisionProposal, deduplicated: true };
    }

    const validImpacted = validateImpactedNodes(
      params.input.impacted_nodes,
      projectNodes,
      targetNode?.id
    );
    const activeCount = projectNodes.filter((n) => n.status === "active").length;
    const reviewTier = classifyReviewTier({
      operation: params.input.operation,
      proposedTargetStatus: params.input.target_status ?? null,
      targetNode,
      conflictNodeIds: params.input.conflict_node_ids,
      activeBetCount: activeCount,
      proposerUserId: params.actorUserId,
    });

    const { data: inserted, error } = await this.client
      .from("decision_proposals")
      .insert({
        project_id: params.projectId,
        operation: params.input.operation,
        target_node_id: targetNode?.id ?? null,
        proposed_target_status: params.input.target_status ?? null,
        proposed_patch: {
          title: params.input.title,
          rationale: params.input.rationale,
          scope: params.input.scope ?? null,
          revisit_trigger: params.input.revisit_trigger ?? null,
          validation_action: params.input.validation_action ?? null,
          domain: params.input.domain,
          parent_bet_id: params.input.parent_bet_id ?? null,
          core_premise: params.input.core_premise,
          evidence_summary: params.input.evidence_summary,
        },
        source_quote: params.input.source_quote,
        source_surface: params.input.source_surface,
        source_ref: params.input.source_ref ?? null,
        conflict_node_ids: params.input.conflict_node_ids,
        impacted_nodes: validImpacted,
        review_tier: reviewTier,
        base_trunk_version: Number(projRow.trunk_version),
        content_hash: hash,
        proposed_by_user_id: params.actorUserId,
      })
      .select("*")
      .single();

    if (error) throw mapPgError(error);
    return { proposal: inserted as DecisionProposal, deduplicated: false };
  }

  async commitProposal(params: CommitProposalParams) {
    const { data, error } = await this.client.rpc("commit_decision_proposal", {
      p_proposal_id: params.proposalId,
      p_expected_trunk_ver: params.expectedTrunkVersion,
      p_actor_user_id: params.actorUserId,
      p_override_patch: params.overridePatch ?? null,
      p_displace_node_id: params.displaceNodeId ?? null,
      p_displace_to_status: params.displaceToStatus ?? "deferred",
      p_displace_reason: params.displaceReason ?? null,
      p_request_cosign_only: params.requestCosignOnly ?? false,
    });
    if (error) throw mapPgError(error);
    const out = data as Record<string, unknown>;
    if (out.status === "awaiting_cosign") {
      return { status: "awaiting_cosign" as const };
    }
    return {
      status: "committed" as const,
      trunkVersion: Number(out.trunk_version),
      nodeId: (out.node_id as string | null) ?? null,
      eventId: Number(out.event_id),
      isOverturn: Boolean(out.is_overturn),
    };
  }

  async commitDirectNode(params: CommitDirectParams) {
    const { data, error } = await this.client.rpc("commit_direct_node", {
      p_project_id: params.projectId,
      p_expected_trunk_ver: params.expectedTrunkVersion,
      p_actor_user_id: params.actorUserId,
      p_payload: params.payload,
      p_displace_node_id: params.displaceNodeId ?? null,
      p_displace_to_status: params.displaceToStatus ?? "deferred",
      p_displace_reason: params.displaceReason ?? null,
    });
    if (error) throw mapPgError(error);
    const out = data as Record<string, unknown>;
    const { data: nodeRow } = await this.client
      .from("decision_nodes")
      .select("*")
      .eq("id", out.node_id)
      .single();
    return {
      trunkVersion: Number(out.trunk_version),
      node: nodeRow as DecisionNode,
      eventId: Number(out.event_id),
    };
  }

  async rollbackEvent(params: RollbackEventParams) {
    const { data, error } = await this.client.rpc("rollback_trunk_event", {
      p_event_id: params.eventId,
      p_expected_trunk_ver: params.expectedTrunkVersion,
      p_actor_user_id: params.actorUserId,
      p_displace_node_id: params.displaceNodeId ?? null,
      p_displace_to_status: params.displaceToStatus ?? "deferred",
      p_displace_reason: params.displaceReason ?? null,
    });
    if (error) throw mapPgError(error);
    const out = data as Record<string, unknown>;
    return {
      trunkVersion: Number(out.trunk_version),
      eventId: Number(out.event_id),
    };
  }

  async dismissProposal(params: { proposalId: string; actorUserId: string }) {
    const { error } = await this.client
      .from("decision_proposals")
      .update({
        review_status: "dismissed",
        reviewed_by_user_id: params.actorUserId,
        resolved_at: new Date().toISOString(),
      })
      .eq("id", params.proposalId);
    if (error) throw mapPgError(error);
  }

  async appendProposalComment(params: {
    proposalId: string;
    actorUserId: string;
    displayName: string;
    text: string;
  }): Promise<ProposalComment[]> {
    const { data, error } = await this.client.rpc("append_proposal_comment", {
      p_proposal_id: params.proposalId,
      p_actor_user_id: params.actorUserId,
      p_display_name: params.displayName,
      p_text: params.text,
    });
    if (error) throw mapPgError(error);
    return (data ?? []) as ProposalComment[];
  }

  async acknowledgeWatermark(params: {
    projectId: string;
    userId: string;
    trunkVersion: number;
  }): Promise<ProjectMember> {
    const { data, error } = await this.client
      .from("project_members")
      .update({
        last_seen_trunk_version: params.trunkVersion,
        last_seen_at: new Date().toISOString(),
      })
      .eq("project_id", params.projectId)
      .eq("user_id", params.userId)
      .select("*")
      .single();
    if (error) throw mapPgError(error);
    return data as ProjectMember;
  }

  async recordUsage(params: {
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
  }): Promise<void> {
    await this.client.from("usage_ledger").insert({
      billing_owner_id: params.billingOwnerId,
      actor_user_id: params.actorUserId,
      project_id: params.projectId,
      kind: params.kind,
      funding_source: "platform",
      billing_period: billingPeriodKey(),
      model_id: params.modelId,
      input_tokens: params.inputTokens,
      output_tokens: params.outputTokens,
      cache_read_tokens: params.cacheReadTokens ?? 0,
      cache_write_5m_tokens: params.cacheWrite5mTokens ?? 0,
      cache_write_1h_tokens: params.cacheWrite1hTokens ?? 0,
      metered_usd: params.meteredUsd,
    });
  }

  async updateCorePremiseDirect(params: {
    projectId: string;
    expectedTrunkVersion: number;
    actorUserId: string;
    corePremise: string;
  }) {
    const staged = await this.stageProposal({
      projectId: params.projectId,
      actorUserId: params.actorUserId,
      input: {
        operation: "UPDATE_PREMISE",
        core_premise: params.corePremise,
        source_quote: params.corePremise,
        source_surface: "manual",
        conflict_node_ids: [],
        impacted_nodes: [],
      },
    });
    const res = await this.commitProposal({
      proposalId: staged.proposal.id,
      expectedTrunkVersion: params.expectedTrunkVersion,
      actorUserId: params.actorUserId,
    });
    return {
      trunkVersion: res.trunkVersion ?? params.expectedTrunkVersion + 1,
      eventId: res.eventId ?? 0,
    };
  }

  async updateSubscriptionFromCreem(params: {
    ownerUserId: string;
    planTier: Subscription["plan_tier"];
    status: Subscription["status"];
    creemCustomerId?: string;
    creemSubscriptionId?: string;
  }): Promise<Subscription> {
    const cap =
      params.planTier === "studio"
        ? 12.0
        : params.planTier === "team" || params.planTier === "trial"
          ? 4.0
          : 0.3;
    const maxMembers =
      params.planTier === "studio"
        ? 15
        : params.planTier === "team" || params.planTier === "trial"
          ? 5
          : 1;
    const { data, error } = await this.client
      .from("subscriptions")
      .upsert({
        owner_user_id: params.ownerUserId,
        plan_tier: params.planTier,
        status: params.status,
        creem_customer_id: params.creemCustomerId ?? null,
        creem_subscription_id: params.creemSubscriptionId ?? null,
        monthly_ai_cap_usd: cap,
        max_members_per_proj: maxMembers,
        updated_at: new Date().toISOString(),
      })
      .select("*")
      .single();
    if (error) throw mapPgError(error);
    return data as Subscription;
  }
}

/**
 * SSRF-guarded webhook dispatch for co-founder overturn alerts (ports url-guard.ts).
 */
export async function dispatchSafeWebhook(
  webhookUrl: string | null,
  payload: Record<string, unknown>
): Promise<{ sent: boolean; reason?: string }> {
  if (!webhookUrl) return { sent: false, reason: "no_webhook" };
  let parsed: URL;
  try {
    parsed = new URL(webhookUrl);
  } catch {
    return { sent: false, reason: "invalid_url" };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { sent: false, reason: "blocked_protocol" };
  }
  if (isBlockedHost(parsed.hostname)) {
    return { sent: false, reason: "blocked_ssrf_host" };
  }
  try {
    const resp = await fetch(parsed.toString(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000),
    });
    return { sent: resp.ok, reason: resp.ok ? undefined : `http_${resp.status}` };
  } catch {
    return { sent: false, reason: "network_error" };
  }
}
