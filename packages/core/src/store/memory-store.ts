import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { billingPeriodKey } from "../billing/cost-core";
import {
  computeProposalContentHash,
  validateImpactedNodes,
} from "../reducer/reducer";
import {
  classifyReviewTier,
  type DecisionEvent,
  type DecisionNode,
  type DecisionProposal,
  DEFAULT_PAUSE_TRIGGER,
  MAX_ACTIVE_BETS,
  type NodeApproval,
  type NodeComment,
  type Project,
  type ProjectMember,
  type ProposalComment,
  type StageProposalInput,
  type Subscription,
  type UpdateNodeDirectInput,
} from "../types";
import {
  type CommitDirectParams,
  type CommitProposalParams,
  type ProjectBundle,
  type RollbackEventParams,
  ZenoDomainError,
  type ZenoStore,
} from "./types";

export const DEMO_USERS = {
  lin: {
    id: "11111111-1111-4111-8111-111111111111",
    display_name: "Lin (Product)",
    role: "owner" as const,
  },
  chen: {
    id: "22222222-2222-4222-8222-222222222222",
    display_name: "Chen (Eng)",
    role: "member" as const,
  },
  maya: {
    id: "33333333-3333-4333-8333-333333333333",
    display_name: "Maya (Design)",
    role: "member" as const,
  },
};

export const DEMO_PROJECT_SLUG = "zeno-demo";

function slugifyProjectName(name: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  return ascii || `team-${randomBytes(3).toString("hex")}`;
}

interface PersistedSnapshot {
  subscriptions: Array<[string, Subscription]>;
  projects: Array<[string, Project]>;
  members: Array<[string, ProjectMember[]]>;
  nodes: Array<[string, DecisionNode[]]>;
  proposals: Array<[string, DecisionProposal[]]>;
  events: Array<[string, DecisionEvent[]]>;
  usageByOwnerPeriod: Array<[string, number]>;
  eventSeq: number;
}

/**
 * Full-fidelity in-memory (+ optional disk-persisted) ZenoStore enforcing EVERY
 * invariant of the Postgres 16 8-table schema & atomic RPCs. Powers instant
 * zero-config multiplayer local dev, live UI verification, and unit tests.
 */
export class MemoryStore implements ZenoStore {
  private subscriptions = new Map<string, Subscription>();
  private projects = new Map<string, Project>();
  private members = new Map<string, ProjectMember[]>();
  private nodes = new Map<string, DecisionNode[]>();
  private proposals = new Map<string, DecisionProposal[]>();
  private events = new Map<string, DecisionEvent[]>();
  private usageByOwnerPeriod = new Map<string, number>();
  private eventSeq = 100;
  private persistFilePath?: string;

  constructor(seedDemo = true, persistFilePath?: string) {
    this.persistFilePath = persistFilePath;
    if (persistFilePath && this.tryLoadFromDisk(persistFilePath)) {
      return;
    }
    if (seedDemo) {
      this.seedDemoWorkspace();
      this.trySaveToDisk();
    }
  }

  private tryLoadFromDisk(filePath: string): boolean {
    try {
      if (!existsSync(filePath)) return false;
      const parsed = JSON.parse(readFileSync(filePath, "utf8")) as PersistedSnapshot;
      this.subscriptions = new Map(parsed.subscriptions ?? []);
      this.projects = new Map(parsed.projects ?? []);
      this.members = new Map(parsed.members ?? []);
      this.nodes = new Map(parsed.nodes ?? []);
      this.proposals = new Map(parsed.proposals ?? []);
      this.events = new Map(parsed.events ?? []);
      this.usageByOwnerPeriod = new Map(parsed.usageByOwnerPeriod ?? []);
      this.eventSeq = parsed.eventSeq ?? 100;
      return this.projects.size > 0;
    } catch {
      return false;
    }
  }

  private trySaveToDisk(): void {
    if (!this.persistFilePath) return;
    try {
      mkdirSync(dirname(this.persistFilePath), { recursive: true });
      const snap: PersistedSnapshot = {
        subscriptions: [...this.subscriptions.entries()],
        projects: [...this.projects.entries()],
        members: [...this.members.entries()],
        nodes: [...this.nodes.entries()],
        proposals: [...this.proposals.entries()],
        events: [...this.events.entries()],
        usageByOwnerPeriod: [...this.usageByOwnerPeriod.entries()],
        eventSeq: this.eventSeq,
      };
      writeFileSync(this.persistFilePath, JSON.stringify(snap, null, 2), "utf8");
    } catch {
      // Gracefully fall back to memory on read-only serverless filesystems (e.g. Vercel)
    }
  }

  private seedDemoWorkspace() {
    const projectId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const now = Date.now();
    const daysAgo = (d: number) =>
      new Date(now - d * 24 * 60 * 60 * 1000).toISOString();
    const hoursAgo = (h: number) =>
      new Date(now - h * 60 * 60 * 1000).toISOString();

    const sub: Subscription = {
      owner_user_id: DEMO_USERS.lin.id,
      plan_tier: "trial",
      trial_ends_at: new Date(now + 11 * 24 * 60 * 60 * 1000).toISOString(),
      creem_customer_id: null,
      creem_subscription_id: null,
      status: "active",
      monthly_ai_cap_usd: 4.0,
      max_members_per_proj: 5,
      updated_at: daysAgo(3),
    };
    this.subscriptions.set(sub.owner_user_id, sub);

    const project: Project = {
      id: projectId,
      slug: DEMO_PROJECT_SLUG,
      name: "Zeno v2 · Launch Ledger",
      core_premise:
        "Focus exclusively on 2–5 person split-role AI founding teams suffering async premise drift between strategy chats and coding agents. Headless MCP/Hooks + 1-page review board; zero built-in chat, zero Day-1 BYOK wall.",
      trunk_version: 15,
      next_node_seq: 13,
      billing_owner_id: DEMO_USERS.lin.id,
      webhook_url: null,
      invite_code: "demo-team",
      created_by: DEMO_USERS.lin.id,
      created_at: daysAgo(21),
      updated_at: hoursAgo(9),
    };
    this.projects.set(projectId, project);

    this.members.set(projectId, [
      {
        project_id: projectId,
        user_id: DEMO_USERS.lin.id,
        role: "owner",
        display_name: DEMO_USERS.lin.display_name,
        last_seen_trunk_version: 15,
        last_seen_at: hoursAgo(2),
        joined_at: daysAgo(21),
      },
      {
        project_id: projectId,
        user_id: DEMO_USERS.chen.id,
        role: "member",
        display_name: DEMO_USERS.chen.display_name,
        last_seen_trunk_version: 13,
        last_seen_at: hoursAgo(14),
        joined_at: daysAgo(21),
      },
      {
        project_id: projectId,
        user_id: DEMO_USERS.maya.id,
        role: "member",
        display_name: DEMO_USERS.maya.display_name,
        last_seen_trunk_version: 14,
        last_seen_at: hoursAgo(6),
        joined_at: daysAgo(18),
      },
    ]);

    const id = (n: number) =>
      `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

    const seededNodes: DecisionNode[] = [
      // Settled Rules (confirmed)
      {
        id: id(1),
        project_id: projectId,
        short_id: "D-1",
        status: "confirmed",
        domain: "tech",
        parent_bet_id: null,
        supersedes_id: null,
        title: "Single Supabase Postgres 16 store — zero Neo4j or pgvector",
        rationale:
          "Under 150 nodes per project (<2K tokens) fits whole in prompt context; Postgres 16 + bilingual FTS/trgm handles everything with zero dual-DB ops.",
        scope: null,
        revisit_trigger: null,
        validation_action: null,
        source_quote:
          "Cut Neo4j and pgvector completely. One Supabase Postgres schema ships in a day.",
        source_surface: "mcp",
        source_ref: { client: "claude-code" },
        evidence_count: 1,
        last_evidence_at: daysAgo(18),
        needs_review_flag: false,
        committed_by: DEMO_USERS.chen.id,
        committed_at_version: 3,
        approvals: [
          { user_id: DEMO_USERS.chen.id, name: DEMO_USERS.chen.display_name, stance: "agree", at: daysAgo(18) },
          { user_id: DEMO_USERS.lin.id, name: DEMO_USERS.lin.display_name, stance: "agree", at: daysAgo(17) },
          { user_id: DEMO_USERS.maya.id, name: DEMO_USERS.maya.display_name, stance: "agree", at: daysAgo(17) },
        ],
        comments: [
          {
            id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
            user_id: DEMO_USERS.chen.id,
            name: DEMO_USERS.chen.display_name,
            text: "Keeps deploys dead simple and prevents coding agents from adding graph DB packages.",
            at: daysAgo(18),
          },
        ],
        created_at: daysAgo(18),
        updated_at: daysAgo(18),
      },
      {
        id: id(2),
        project_id: projectId,
        short_id: "D-2",
        status: "confirmed",
        domain: "gtm",
        parent_bet_id: null,
        supersedes_id: null,
        title: "Team Flat $29/mo (up to 5 members) + 14-day zero-card trial",
        rationale:
          "Per-seat pricing taxes inviting non-technical co-founders and triggers 'just use Git' pushback. Headless COGS (<$1.20/team/mo) delivers ~91% blended GM.",
        scope: null,
        revisit_trigger: null,
        validation_action: null,
        source_quote:
          "Never punish a founder for inviting their co-founder — flat $29/mo for up to 5 people after a 14-day zero-card trial.",
        source_surface: "paste",
        source_ref: { client: "claude.ai" },
        evidence_count: 2,
        last_evidence_at: hoursAgo(9),
        needs_review_flag: false,
        committed_by: DEMO_USERS.lin.id,
        committed_at_version: 15,
        approvals: [
          { user_id: DEMO_USERS.lin.id, name: DEMO_USERS.lin.display_name, stance: "agree", at: hoursAgo(9) },
          { user_id: DEMO_USERS.maya.id, name: DEMO_USERS.maya.display_name, stance: "agree", at: hoursAgo(5) },
        ],
        comments: [
          {
            id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
            user_id: DEMO_USERS.maya.id,
            name: DEMO_USERS.maya.display_name,
            text: "Agreed — flat pricing makes inviting designers & PMs frictionless.",
            at: hoursAgo(5),
          },
        ],
        created_at: daysAgo(12),
        updated_at: hoursAgo(9),
      },
      {
        id: id(3),
        project_id: projectId,
        short_id: "D-3",
        status: "confirmed",
        domain: "product",
        parent_bet_id: null,
        supersedes_id: null,
        title: "Soft guardrail default with 1-click forward revert (no hard PR lock)",
        rationale:
          "Blocking a co-founder on Saturday night forces teams to route around Zeno. Show 30s redline diff + loud unreviewed alert + 1-click revert instead.",
        scope: null,
        revisit_trigger: null,
        validation_action: null,
        source_quote:
          "Never freeze a co-founder behind a sleeping partner's approval gate.",
        source_surface: "paste",
        source_ref: { client: "wechat" },
        evidence_count: 0,
        last_evidence_at: null,
        needs_review_flag: false,
        committed_by: DEMO_USERS.lin.id,
        committed_at_version: 6,
        created_at: daysAgo(15),
        updated_at: daysAgo(15),
      },
      {
        id: id(4),
        project_id: projectId,
        short_id: "D-4",
        status: "confirmed",
        domain: "tech",
        parent_bet_id: null,
        supersedes_id: null,
        title: "Local SessionStart hook pulls gitignored .zeno/DECISIONS.md",
        rationale:
          "Eliminates main-branch commit spam, wasted GitHub Actions minutes, local git pull conflicts, and protected-branch failures.",
        scope: null,
        revisit_trigger: null,
        validation_action: null,
        source_quote:
          "Never auto-push DECISIONS.md to main; pull locally on SessionStart with ETag 304.",
        source_surface: "mcp",
        source_ref: { client: "cursor" },
        evidence_count: 0,
        last_evidence_at: null,
        needs_review_flag: false,
        committed_by: DEMO_USERS.chen.id,
        committed_at_version: 8,
        created_at: daysAgo(10),
        updated_at: daysAgo(10),
      },
      {
        id: id(5),
        project_id: projectId,
        short_id: "D-5",
        status: "confirmed",
        domain: "gtm",
        parent_bet_id: null,
        supersedes_id: null,
        title: "Use Creem MoR + Vercel Pro once commercial billing starts",
        rationale:
          "Vercel Hobby bans commercial revenue and mainland CN individuals cannot connect Stripe directly without a US entity.",
        scope: null,
        revisit_trigger: null,
        validation_action: null,
        source_quote:
          "Zero checkout on Vercel Hobby; upgrade to Vercel Pro + Creem MoR on monetization day 1.",
        source_surface: "manual",
        source_ref: null,
        evidence_count: 1,
        last_evidence_at: daysAgo(9),
        needs_review_flag: false,
        committed_by: DEMO_USERS.chen.id,
        committed_at_version: 9,
        created_at: daysAgo(9),
        updated_at: daysAgo(9),
      },
      // Active Bets (3 / 3 full — ready to demonstrate 1-Step Atomic Swap-In!)
      {
        id: id(6),
        project_id: projectId,
        short_id: "D-6",
        status: "active",
        domain: "product",
        parent_bet_id: null,
        supersedes_id: null,
        title: "SessionStart + PreToolUse hooks keep dev teams active past Week 4",
        rationale:
          "Solves graduation churn once direction stabilizes: deterministic injection prevents overnight AI coding drift without opening a web dashboard.",
        scope: null,
        revisit_trigger: null,
        validation_action: null,
        source_quote:
          "Betting that deterministic IDE hooks keep engineers syncing past week 4.",
        source_surface: "mcp",
        source_ref: { client: "claude-code" },
        evidence_count: 1,
        last_evidence_at: daysAgo(4),
        needs_review_flag: false,
        committed_by: DEMO_USERS.chen.id,
        committed_at_version: 10,
        created_at: daysAgo(11),
        updated_at: daysAgo(4),
      },
      {
        id: id(7),
        project_id: projectId,
        short_id: "D-7",
        status: "active",
        domain: "product",
        parent_bet_id: null,
        supersedes_id: null,
        title: "Paste-to-Reduce + Remote MCP removes migration friction for product founders",
        rationale:
          "Founders keep Claude Max & WeChat while dropping messy threads into Zeno for 5-second diff staging.",
        scope: null,
        revisit_trigger: null,
        validation_action: null,
        source_quote:
          "Let Lin stay in Claude.ai and paste transcripts when something settles.",
        source_surface: "paste",
        source_ref: { client: "claude.ai" },
        evidence_count: 0,
        last_evidence_at: null,
        needs_review_flag: false,
        committed_by: DEMO_USERS.lin.id,
        committed_at_version: 11,
        created_at: daysAgo(8),
        updated_at: daysAgo(8),
      },
      {
        id: id(8),
        project_id: projectId,
        short_id: "D-8",
        status: "active",
        domain: "gtm",
        parent_bet_id: null,
        supersedes_id: null,
        title: "14-day zero-card Team Trial converts >=20% of active founding pairs to $29/mo",
        rationale:
          "Teams only pay once Zeno publicly prevents a 1–2 day drift mistake during the first two weeks.",
        scope: null,
        revisit_trigger: null,
        validation_action: null,
        source_quote:
          "Give duos 14 days free with zero card so they feel an actual save first.",
        source_surface: "paste",
        source_ref: { client: "wechat" },
        evidence_count: 0,
        last_evidence_at: null,
        needs_review_flag: true, // Flagged after D-2 pricing overturn!
        committed_by: DEMO_USERS.lin.id,
        committed_at_version: 14,
        created_at: daysAgo(5),
        updated_at: hoursAgo(9),
      },
      // Reality Checks (validating)
      {
        id: id(9),
        project_id: projectId,
        short_id: "D-9",
        status: "validating",
        domain: "product",
        parent_bet_id: id(6),
        supersedes_id: null,
        title: "Onboard 5 non-friend founding pairs onto SessionStart hook concierge",
        rationale:
          "External validation that both co-founders organically capture or hit a conflict intercept without nudging.",
        scope: null,
        revisit_trigger: null,
        validation_action:
          "Pass bar: >=3/5 non-friend pairs trigger >=3 organic captures or intercepts in 5 days with >=65% diff accept rate.",
        source_quote:
          "Recruit 5 non-friend 2-3 person founding pairs on X and Jike this week.",
        source_surface: "paste",
        source_ref: { client: "wechat" },
        evidence_count: 0,
        last_evidence_at: null,
        needs_review_flag: false,
        committed_by: DEMO_USERS.lin.id,
        committed_at_version: 12,
        created_at: daysAgo(11),
        updated_at: daysAgo(11),
      },
      {
        id: id(10),
        project_id: projectId,
        short_id: "D-10",
        status: "validating",
        domain: "tech",
        parent_bet_id: id(7),
        supersedes_id: null,
        title: "Benchmark Haiku 5.5 cascade vs pure Sonnet 5.5 low on 20 bilingual fixtures",
        rationale:
          "Confirm >=93% precision on devil's-advocate chatter and 0% injection false positives before locking production tier.",
        scope: null,
        revisit_trigger: null,
        validation_action:
          "Run `pnpm eval` with ANTHROPIC_API_KEY; require Precision >=93%, Recall >=78%, Injection FP = 0%.",
        source_quote:
          "Lock reducer model empirically on 20 real bilingual fixtures before Sprint 1.",
        source_surface: "mcp",
        source_ref: { client: "claude-code" },
        evidence_count: 1,
        last_evidence_at: daysAgo(1),
        needs_review_flag: false,
        committed_by: DEMO_USERS.chen.id,
        committed_at_version: 13,
        created_at: daysAgo(4),
        updated_at: daysAgo(1),
      },
      // Not Doing — Parked (deferred)
      {
        id: id(11),
        project_id: projectId,
        short_id: "D-11",
        status: "deferred",
        domain: "gtm",
        parent_bet_id: null,
        supersedes_id: null,
        title: "Enterprise self-hosted / custom on-prem deployments",
        rationale:
          "Maintaining custom Docker images and upgrade scripts for one-off enterprise pilots swallows 100% of a 2-person team's core iteration bandwidth.",
        scope: "First 100 paying teams (Seed phase)",
        revisit_trigger:
          ">=3 inbound prospects with >$15,000/yr ARR citing self-hosting as their sole procurement blocker",
        validation_action: null,
        source_quote:
          "We cannot touch custom or self-hosted deals right now — even $12k will kill velocity unless >=3 leads offer >$15k/yr ARR.",
        source_surface: "paste",
        source_ref: { client: "claude.ai" },
        evidence_count: 0,
        last_evidence_at: null,
        needs_review_flag: false,
        committed_by: DEMO_USERS.lin.id,
        committed_at_version: 4,
        created_at: daysAgo(17),
        updated_at: daysAgo(17),
      },
      // Not Doing — Ruled Out (rejected)
      {
        id: id(12),
        project_id: projectId,
        short_id: "D-12",
        status: "rejected",
        domain: "product",
        parent_bet_id: null,
        supersedes_id: null,
        title: "Built-in multi-turn Web Chat, War Room & @SecondOpinion",
        rationale:
          "Cannot out-feature founders' already-paid Claude Max / ChatGPT Pro; inflates LLM COGS 20x ($6–$22/seat) and forces Sonnet 5.6 thinking-history 400 fragility.",
        scope: "Zeno v2.0 Core",
        revisit_trigger:
          "Only revisit in v2.1 if >=30% of paying Team Flat customers explicitly request in-app deliberation",
        validation_action: null,
        source_quote:
          "Kill built-in Web Chat completely — stay headless where models already live.",
        source_surface: "mcp",
        source_ref: { client: "claude-code" },
        evidence_count: 1,
        last_evidence_at: daysAgo(2),
        needs_review_flag: false,
        committed_by: DEMO_USERS.chen.id,
        committed_at_version: 13,
        created_at: daysAgo(14),
        updated_at: daysAgo(2),
      },
    ];

    this.nodes.set(projectId, seededNodes);

    // Seed 2 realistic open proposals: 1 fast_5s + 1 deliberate_30s overturn w/ redline + impacts + PR comment
    const prop1Id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
    const prop2Id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";

    const seededProposals: DecisionProposal[] = [
      {
        id: prop1Id,
        project_id: projectId,
        operation: "OVERTURN",
        target_node_id: id(5),
        proposed_target_status: "confirmed",
        proposed_patch: {
          title:
            "Use Creem MoR for non-US checkout; keep Stripe adapter ready post-$5K MRR",
          rationale:
            "Confirmed Creem handles global VAT + local bank payout at 3.9%+$0.40 while keeping billing webhook abstracted behind BillingProvider for effortless US-entity migration.",
          domain: "gtm",
          change_summary: "Refined D-5 billing path with post-$5K MRR Stripe migration trigger",
        },
        source_quote:
          "Let's lock Creem MoR now so we can bill legally next month, and only swap to Stripe after we cross $5K MRR and form a US LLC.",
        source_surface: "mcp",
        source_ref: { client: "claude.ai" },
        conflict_node_ids: [id(5)],
        impacted_nodes: [
          {
            node_id: id(2),
            short_id: "D-2",
            title: "Team Flat $29/mo (up to 5 members) + 14-day zero-card trial",
            reason: "Creem 3.9%+$0.40 fee directly sets the $27.47 net revenue floor.",
          },
          {
            node_id: id(8),
            short_id: "D-8",
            title: "14-day zero-card Team Trial converts >=20% of active founding pairs to $29/mo",
            reason: "Checkout handoff at Day 14 routes through Creem hosted checkout.",
          },
        ],
        comments: [
          {
            id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
            user_id: DEMO_USERS.lin.id,
            name: DEMO_USERS.lin.display_name,
            text: "Verified Creem supports mainland CN payout with 0% fee on first €1,000.",
            at: hoursAgo(3),
          },
        ],
        review_tier: "deliberate_30s",
        review_status: "awaiting_cosign",
        base_trunk_version: 15,
        content_hash: "seed-hash-1",
        proposed_by_user_id: DEMO_USERS.lin.id,
        reviewed_by_user_id: null,
        created_at: hoursAgo(4),
        resolved_at: null,
      },
      {
        id: prop2Id,
        project_id: projectId,
        operation: "CREATE",
        target_node_id: null,
        proposed_target_status: "validating",
        proposed_patch: {
          title: "Verify Cursor camelCase PreToolUse hook fires under 5ms locally",
          rationale:
            "Cursor sends camelCase toolName/input payloads (unlike Claude Code PascalCase); must verify normalized local fast-path blocks neo4j-driver install.",
          validation_action:
            "Run `zeno hook pre-tool-use` against both Cursor and Claude Code fixtures; p99 < 5ms.",
          domain: "tech",
          parent_bet_id: id(6),
        },
        source_quote:
          "Before shipping @zeno/init we should test that our Cursor camelCase hook fires in under 5ms locally.",
        source_surface: "mcp",
        source_ref: { client: "claude-code" },
        conflict_node_ids: [],
        impacted_nodes: [],
        comments: [],
        review_tier: "fast_5s",
        review_status: "pending",
        base_trunk_version: 15,
        content_hash: "seed-hash-2",
        proposed_by_user_id: DEMO_USERS.chen.id,
        reviewed_by_user_id: null,
        created_at: hoursAgo(1),
        resolved_at: null,
      },
    ];
    this.proposals.set(projectId, seededProposals);

    // Seed immutable event history including v15 overturn of Chen's rule so Re-entry Overlay is rich
    const seededEvents: DecisionEvent[] = [
      {
        id: 98,
        project_id: projectId,
        entity_type: "node",
        node_id: id(12),
        proposal_id: null,
        trunk_version: 13,
        event_type: "COMMITTED_NEW",
        before_state: null,
        after_state: seededNodes[11] as unknown as Record<string, unknown>,
        change_summary: "Ruled out built-in multi-turn Web Chat & @SecondOpinion",
        is_overturn: false,
        overturned_user_id: null,
        actor_user_id: DEMO_USERS.chen.id,
        created_at: daysAgo(2),
      },
      {
        id: 99,
        project_id: projectId,
        entity_type: "node",
        node_id: id(8),
        proposal_id: null,
        trunk_version: 14,
        event_type: "COMMITTED_NEW",
        before_state: null,
        after_state: seededNodes[7] as unknown as Record<string, unknown>,
        change_summary: "Added active bet: 14-day zero-card Team Trial conversion",
        is_overturn: false,
        overturned_user_id: null,
        actor_user_id: DEMO_USERS.lin.id,
        created_at: hoursAgo(11),
      },
      {
        id: 100,
        project_id: projectId,
        entity_type: "node",
        node_id: id(2),
        proposal_id: null,
        trunk_version: 15,
        event_type: "OVERTURNED",
        before_state: {
          short_id: "D-2",
          status: "confirmed",
          title: "Charge $19/seat/mo Team Pod per member",
          rationale: "Standard SaaS per-seat billing.",
        },
        after_state: seededNodes[1] as unknown as Record<string, unknown>,
        change_summary:
          "Overturned per-seat $19 pricing -> Team Flat $29/mo (up to 5 members)",
        is_overturn: true,
        overturned_user_id: DEMO_USERS.chen.id,
        actor_user_id: DEMO_USERS.lin.id,
        created_at: hoursAgo(9),
      },
    ];
    this.events.set(projectId, seededEvents);
  }

  private getProjectOrThrow(projectId: string): Project {
    const p = this.projects.get(projectId);
    if (!p) throw new ZenoDomainError("PROJECT_NOT_FOUND", "Project not found.");
    return p;
  }

  private assertMember(projectId: string, userId: string): ProjectMember {
    const list = this.members.get(projectId) ?? [];
    const found = list.find((m) => m.user_id === userId);
    if (!found) {
      throw new ZenoDomainError(
        "FORBIDDEN_NOT_MEMBER",
        "User is not a member of this project."
      );
    }
    return found;
  }

  async getProjectBundleBySlug(slug: string): Promise<ProjectBundle | null> {
    const project = [...this.projects.values()].find((p) => p.slug === slug);
    if (!project) return null;
    const period = billingPeriodKey();
    const spent =
      this.usageByOwnerPeriod.get(`${project.billing_owner_id}:${period}`) ?? 0;
    const sub = this.subscriptions.get(project.billing_owner_id) ?? {
      owner_user_id: project.billing_owner_id,
      plan_tier: "free" as const,
      trial_ends_at: null,
      creem_customer_id: null,
      creem_subscription_id: null,
      status: "active" as const,
      monthly_ai_cap_usd: 0.3,
      max_members_per_proj: 1,
      updated_at: new Date().toISOString(),
    };

    return {
      project: { ...project },
      members: (this.members.get(project.id) ?? []).map((m) => ({ ...m })),
      nodes: (this.nodes.get(project.id) ?? []).map((n) => ({ ...n })),
      openProposals: (this.proposals.get(project.id) ?? [])
        .filter(
          (p) =>
            p.review_status === "pending" ||
            p.review_status === "awaiting_cosign"
        )
        .map((p) => ({ ...p })),
      recentEvents: [...(this.events.get(project.id) ?? [])]
        .sort((a, b) => b.id - a.id)
        .slice(0, 40),
      subscription: { ...sub },
      spentUsdThisPeriod: Number(spent.toFixed(6)),
    };
  }

  async listProjectsForUser(userId: string): Promise<Project[]> {
    const result: Project[] = [];
    for (const [projectId, list] of this.members.entries()) {
      if (list.some((m) => m.user_id === userId)) {
        const p = this.projects.get(projectId);
        if (p) result.push({ ...p });
      }
    }
    return result;
  }

  async getNodeEvents(nodeId: string): Promise<DecisionEvent[]> {
    for (const list of this.events.values()) {
      const matched = list.filter((e) => e.node_id === nodeId);
      if (matched.length > 0) {
        return [...matched].sort((a, b) => b.id - a.id);
      }
    }
    return [];
  }

  async getEventsSinceVersion(
    projectId: string,
    sinceVersion: number
  ): Promise<DecisionEvent[]> {
    const list = this.events.get(projectId) ?? [];
    return list
      .filter((e) => e.trunk_version > sinceVersion)
      .sort((a, b) => b.id - a.id);
  }

  async stageProposal(params: {
    projectId: string;
    actorUserId: string | null;
    input: StageProposalInput;
  }): Promise<{ proposal: DecisionProposal; deduplicated: boolean }> {
    const project = this.getProjectOrThrow(params.projectId);
    const projectNodes = this.nodes.get(project.id) ?? [];
    const openProps = this.proposals.get(project.id) ?? [];

    let targetNode: DecisionNode | null = null;
    if (params.input.target_node_id) {
      targetNode =
        projectNodes.find((n) => n.id === params.input.target_node_id) ?? null;
    } else if (params.input.target_short_id) {
      const code = params.input.target_short_id.trim().toUpperCase();
      targetNode =
        projectNodes.find((n) => n.short_id.toUpperCase() === code) ?? null;
    }

    const title =
      params.input.title ??
      targetNode?.title ??
      params.input.core_premise?.slice(0, 80) ??
      "Untitled proposal";

    const hash = computeProposalContentHash({
      projectId: project.id,
      operation: params.input.operation,
      targetNodeId: targetNode?.id ?? null,
      title,
      targetStatus: params.input.target_status ?? null,
    });

    const existing = openProps.find(
      (p) =>
        p.content_hash === hash &&
        (p.review_status === "pending" ||
          p.review_status === "awaiting_cosign")
    );
    if (existing) {
      return { proposal: { ...existing }, deduplicated: true };
    }

    const activeCount = projectNodes.filter((n) => n.status === "active").length;
    const validImpacted = validateImpactedNodes(
      params.input.impacted_nodes,
      projectNodes,
      targetNode?.id
    );

    const reviewTier = classifyReviewTier({
      operation: params.input.operation,
      proposedTargetStatus: params.input.target_status ?? null,
      targetNode,
      conflictNodeIds: params.input.conflict_node_ids,
      activeBetCount: activeCount,
      proposerUserId: params.actorUserId,
    });

    const proposal: DecisionProposal = {
      id: randomUUID(),
      project_id: project.id,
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
      comments: [],
      review_tier: reviewTier,
      review_status: "pending",
      base_trunk_version: project.trunk_version,
      content_hash: hash,
      proposed_by_user_id: params.actorUserId,
      reviewed_by_user_id: null,
      created_at: new Date().toISOString(),
      resolved_at: null,
    };

    openProps.unshift(proposal);
    this.proposals.set(project.id, openProps);
    this.trySaveToDisk();
    return { proposal: { ...proposal }, deduplicated: false };
  }

  private validateNodeConstraints(node: DecisionNode) {
    if (
      node.status === "deferred" &&
      node.source_surface !== "manual" &&
      (!node.revisit_trigger || !node.revisit_trigger.trim())
    ) {
      throw new ZenoDomainError(
        "VALIDATION_ERROR",
        "Parked (deferred) decisions require a revisit_trigger."
      );
    }
    if (
      node.status === "rejected" &&
      node.source_surface !== "manual" &&
      (!node.source_quote || !node.source_quote.trim())
    ) {
      throw new ZenoDomainError(
        "VALIDATION_ERROR",
        "MCP/Paste rejected decisions require a verbatim source_quote."
      );
    }
    if (
      node.status === "validating" &&
      node.source_surface !== "manual" &&
      (!node.validation_action || !node.validation_action.trim())
    ) {
      throw new ZenoDomainError(
        "VALIDATION_ERROR",
        "Reality Checks (validating) require a concrete validation_action."
      );
    }
  }

  private handleSwapIn(params: {
    project: Project;
    projectNodes: DecisionNode[];
    projectEvents: DecisionEvent[];
    newVer: number;
    actorUserId: string;
    proposalId: string | null;
    displaceNodeId?: string;
    displaceToStatus?: DecisionNode["status"];
    displaceReason?: string;
  }) {
    const activeNodes = params.projectNodes.filter((n) => n.status === "active");
    if (activeNodes.length < MAX_ACTIVE_BETS) return;

    if (!params.displaceNodeId) {
      throw new ZenoDomainError(
        "ACTIVE_SLOTS_FULL",
        "All 3 Active Bet slots are full. Select an existing bet to swap out.",
        {
          active_bets: activeNodes.map((n) => ({
            id: n.id,
            short_id: n.short_id,
            title: n.title,
          })),
        }
      );
    }

    const displaced = activeNodes.find((n) => n.id === params.displaceNodeId);
    if (!displaced) {
      throw new ZenoDomainError("VALIDATION_ERROR", "Invalid displaceNodeId.");
    }

    const toStatus = params.displaceToStatus ?? "deferred";
    const before = { ...displaced };
    displaced.status = toStatus;
    if (toStatus === "deferred") {
      displaced.revisit_trigger =
        params.displaceReason?.trim() ||
        displaced.revisit_trigger ||
        DEFAULT_PAUSE_TRIGGER;
    } else if (toStatus === "rejected" && params.displaceReason?.trim()) {
      displaced.rationale = params.displaceReason.trim();
      if (!displaced.source_quote) {
        displaced.source_surface = "manual";
      }
    }
    displaced.committed_by = params.actorUserId;
    displaced.committed_at_version = params.newVer;
    displaced.updated_at = new Date().toISOString();
    this.validateNodeConstraints(displaced);

    params.projectEvents.push({
      id: ++this.eventSeq,
      project_id: params.project.id,
      entity_type: "node",
      node_id: displaced.id,
      proposal_id: params.proposalId,
      trunk_version: params.newVer,
      event_type: "STATUS_TRANSITIONED",
      before_state: before as unknown as Record<string, unknown>,
      after_state: { ...displaced } as unknown as Record<string, unknown>,
      change_summary: `Swapped out ${displaced.short_id} -> ${toStatus} to open active slot`,
      is_overturn: false,
      overturned_user_id: null,
      actor_user_id: params.actorUserId,
      created_at: new Date().toISOString(),
    });
  }

  async commitProposal(params: CommitProposalParams) {
    let foundProp: DecisionProposal | null = null;
    for (const list of this.proposals.values()) {
      const p = list.find((item) => item.id === params.proposalId);
      if (p) {
        foundProp = p;
        break;
      }
    }
    if (
      !foundProp ||
      (foundProp.review_status !== "pending" &&
        foundProp.review_status !== "awaiting_cosign")
    ) {
      throw new ZenoDomainError("PROPOSAL_NOT_OPEN", "Proposal is no longer open.");
    }

    const member = this.assertMember(foundProp.project_id, params.actorUserId);
    const project = this.getProjectOrThrow(foundProp.project_id);

    if (params.requestCosignOnly) {
      foundProp.review_status = "awaiting_cosign";
      if (params.overridePatch) {
        foundProp.proposed_patch = {
          ...foundProp.proposed_patch,
          ...params.overridePatch,
        };
      }
      this.trySaveToDisk();
      return { status: "awaiting_cosign" as const };
    }

    if (project.trunk_version !== params.expectedTrunkVersion) {
      throw new ZenoDomainError("TRUNK_CONFLICT", "Trunk version changed concurrently.", {
        current_trunk_version: project.trunk_version,
      });
    }

    const patch = { ...foundProp.proposed_patch, ...(params.overridePatch ?? {}) };
    const newVer = project.trunk_version + 1;
    const projectNodes = this.nodes.get(project.id) ?? [];
    const projectEvents = this.events.get(project.id) ?? [];
    const nowIso = new Date().toISOString();

    let nodeId: string | null = null;
    let isOverturn = false;
    let eventId = 0;

    if (foundProp.operation === "UPDATE_PREMISE") {
      const before = { core_premise: project.core_premise };
      project.core_premise = patch.core_premise ?? project.core_premise;
      project.trunk_version = newVer;
      project.updated_at = nowIso;
      isOverturn = true;
      eventId = ++this.eventSeq;
      projectEvents.push({
        id: eventId,
        project_id: project.id,
        entity_type: "premise",
        node_id: null,
        proposal_id: foundProp.id,
        trunk_version: newVer,
        event_type: "PREMISE_UPDATED",
        before_state: before,
        after_state: { core_premise: project.core_premise },
        change_summary: patch.change_summary ?? "Updated project core premise",
        is_overturn: true,
        overturned_user_id: null,
        actor_user_id: params.actorUserId,
        created_at: nowIso,
      });
    } else {
      const targetNode = foundProp.target_node_id
        ? projectNodes.find((n) => n.id === foundProp.target_node_id) ?? null
        : null;
      const targetStatus =
        patch.target_status ?? foundProp.proposed_target_status ?? targetNode?.status ?? "confirmed";

      if (targetStatus === "active" && targetNode?.status !== "active") {
        this.handleSwapIn({
          project,
          projectNodes,
          projectEvents,
          newVer,
          actorUserId: params.actorUserId,
          proposalId: foundProp.id,
          displaceNodeId: params.displaceNodeId,
          displaceToStatus: params.displaceToStatus,
          displaceReason: params.displaceReason,
        });
      }

      if (foundProp.operation === "CREATE" || !targetNode) {
        const shortId = `D-${project.next_node_seq}`;
        project.next_node_seq += 1;
        project.trunk_version = newVer;
        project.updated_at = nowIso;

        const created: DecisionNode = {
          id: randomUUID(),
          project_id: project.id,
          short_id: shortId,
          status: targetStatus,
          domain: patch.domain ?? "product",
          parent_bet_id: patch.parent_bet_id ?? null,
          supersedes_id: null,
          title: patch.title ?? "Untitled decision",
          rationale: patch.rationale ?? foundProp.source_quote,
          scope: patch.scope ?? null,
          revisit_trigger: patch.revisit_trigger ?? null,
          validation_action: patch.validation_action ?? null,
          source_quote: foundProp.source_quote,
          source_surface: foundProp.source_surface,
          source_ref: foundProp.source_ref,
          evidence_count: 0,
          last_evidence_at: null,
          needs_review_flag: false,
          committed_by: params.actorUserId,
          committed_at_version: newVer,
          created_at: nowIso,
          updated_at: nowIso,
        };
        this.validateNodeConstraints(created);
        projectNodes.push(created);
        nodeId = created.id;
        eventId = ++this.eventSeq;
        projectEvents.push({
          id: eventId,
          project_id: project.id,
          entity_type: "node",
          node_id: created.id,
          proposal_id: foundProp.id,
          trunk_version: newVer,
          event_type: "COMMITTED_NEW",
          before_state: null,
          after_state: { ...created } as unknown as Record<string, unknown>,
          change_summary: patch.change_summary ?? created.title.slice(0, 160),
          is_overturn: false,
          overturned_user_id: null,
          actor_user_id: params.actorUserId,
          created_at: nowIso,
        });
      } else {
        const before = { ...targetNode };
        isOverturn =
          foundProp.operation === "OVERTURN" ||
          targetNode.status === "confirmed" ||
          targetNode.status === "rejected" ||
          foundProp.conflict_node_ids.length > 0;

        project.trunk_version = newVer;
        project.updated_at = nowIso;

        targetNode.status = targetStatus;
        if (patch.domain) targetNode.domain = patch.domain;
        if (patch.title) targetNode.title = patch.title;
        if (patch.rationale) targetNode.rationale = patch.rationale;
        if (patch.scope !== undefined) targetNode.scope = patch.scope;
        if (patch.revisit_trigger !== undefined) {
          targetNode.revisit_trigger = patch.revisit_trigger;
        }
        if (patch.validation_action !== undefined) {
          targetNode.validation_action = patch.validation_action;
        }
        if (foundProp.source_quote) targetNode.source_quote = foundProp.source_quote;
        if (foundProp.operation === "LOG_EVIDENCE") {
          targetNode.evidence_count += 1;
          targetNode.last_evidence_at = nowIso;
        }
        targetNode.needs_review_flag = false;
        targetNode.committed_by = params.actorUserId;
        targetNode.committed_at_version = newVer;
        targetNode.updated_at = nowIso;
        this.validateNodeConstraints(targetNode);

        if (isOverturn) {
          const impactedIds = new Set(
            foundProp.impacted_nodes.map((i) => i.node_id)
          );
          for (const candidate of projectNodes) {
            if (candidate.id === targetNode.id) continue;
            if (
              candidate.parent_bet_id === targetNode.id ||
              impactedIds.has(candidate.id)
            ) {
              candidate.needs_review_flag = true;
            }
          }
        }

        nodeId = targetNode.id;
        eventId = ++this.eventSeq;
        projectEvents.push({
          id: eventId,
          project_id: project.id,
          entity_type: "node",
          node_id: targetNode.id,
          proposal_id: foundProp.id,
          trunk_version: newVer,
          event_type:
            foundProp.operation === "LOG_EVIDENCE"
              ? "EVIDENCE_LOGGED"
              : isOverturn
                ? "OVERTURNED"
                : before.status !== targetNode.status
                  ? "STATUS_TRANSITIONED"
                  : "CONTENT_REFINED",
          before_state: before as unknown as Record<string, unknown>,
          after_state: { ...targetNode } as unknown as Record<string, unknown>,
          change_summary: patch.change_summary ?? targetNode.title.slice(0, 160),
          is_overturn: isOverturn,
          overturned_user_id:
            isOverturn && before.committed_by !== params.actorUserId
              ? before.committed_by
              : null,
          actor_user_id: params.actorUserId,
          created_at: nowIso,
        });
      }
    }

    foundProp.review_status = "accepted";
    foundProp.reviewed_by_user_id = params.actorUserId;
    foundProp.resolved_at = nowIso;

    if (member.last_seen_trunk_version >= params.expectedTrunkVersion) {
      member.last_seen_trunk_version = newVer;
      member.last_seen_at = nowIso;
    }

    this.nodes.set(project.id, projectNodes);
    this.events.set(project.id, projectEvents);
    this.trySaveToDisk();

    return {
      status: "committed" as const,
      trunkVersion: newVer,
      nodeId,
      eventId,
      isOverturn,
    };
  }

  async commitDirectNode(params: CommitDirectParams) {
    const member = this.assertMember(params.projectId, params.actorUserId);
    const project = this.getProjectOrThrow(params.projectId);
    if (project.trunk_version !== params.expectedTrunkVersion) {
      throw new ZenoDomainError("TRUNK_CONFLICT", "Trunk version changed concurrently.", {
        current_trunk_version: project.trunk_version,
      });
    }

    const newVer = project.trunk_version + 1;
    const projectNodes = this.nodes.get(project.id) ?? [];
    const projectEvents = this.events.get(project.id) ?? [];
    const nowIso = new Date().toISOString();

    if (params.payload.status === "active") {
      this.handleSwapIn({
        project,
        projectNodes,
        projectEvents,
        newVer,
        actorUserId: params.actorUserId,
        proposalId: null,
        displaceNodeId: params.displaceNodeId,
        displaceToStatus: params.displaceToStatus,
        displaceReason: params.displaceReason,
      });
    }

    const shortId = `D-${project.next_node_seq}`;
    project.next_node_seq += 1;
    project.trunk_version = newVer;
    project.updated_at = nowIso;

    const created: DecisionNode = {
      id: randomUUID(),
      project_id: project.id,
      short_id: shortId,
      status: params.payload.status,
      domain: params.payload.domain ?? "product",
      parent_bet_id: params.payload.parent_bet_id ?? null,
      supersedes_id: null,
      title: params.payload.title,
      rationale: params.payload.rationale,
      scope: params.payload.scope ?? null,
      revisit_trigger: params.payload.revisit_trigger ?? null,
      validation_action: params.payload.validation_action ?? null,
      source_quote: params.payload.source_quote?.trim() || null,
      source_surface: "manual",
      source_ref: null,
      evidence_count: 0,
      last_evidence_at: null,
      needs_review_flag: false,
      committed_by: params.actorUserId,
      committed_at_version: newVer,
      created_at: nowIso,
      updated_at: nowIso,
    };

    this.validateNodeConstraints(created);
    projectNodes.push(created);

    const eventId = ++this.eventSeq;
    projectEvents.push({
      id: eventId,
      project_id: project.id,
      entity_type: "node",
      node_id: created.id,
      proposal_id: null,
      trunk_version: newVer,
      event_type: "COMMITTED_NEW",
      before_state: null,
      after_state: { ...created } as unknown as Record<string, unknown>,
      change_summary: created.title.slice(0, 160),
      is_overturn: false,
      overturned_user_id: null,
      actor_user_id: params.actorUserId,
      created_at: nowIso,
    });

    if (member.last_seen_trunk_version >= params.expectedTrunkVersion) {
      member.last_seen_trunk_version = newVer;
      member.last_seen_at = nowIso;
    }

    this.nodes.set(project.id, projectNodes);
    this.events.set(project.id, projectEvents);
    this.trySaveToDisk();

    return { trunkVersion: newVer, node: { ...created }, eventId };
  }

  async rollbackEvent(params: RollbackEventParams) {
    let foundEvent: DecisionEvent | null = null;
    for (const list of this.events.values()) {
      const ev = list.find((e) => e.id === params.eventId);
      if (ev) {
        foundEvent = ev;
        break;
      }
    }
    if (!foundEvent) {
      throw new ZenoDomainError("EVENT_NOT_FOUND", "Event not found.");
    }

    this.assertMember(foundEvent.project_id, params.actorUserId);
    const project = this.getProjectOrThrow(foundEvent.project_id);
    if (project.trunk_version !== params.expectedTrunkVersion) {
      throw new ZenoDomainError("TRUNK_CONFLICT", "Trunk version changed concurrently.", {
        current_trunk_version: project.trunk_version,
      });
    }

    const newVer = project.trunk_version + 1;
    const projectNodes = this.nodes.get(project.id) ?? [];
    const projectEvents = this.events.get(project.id) ?? [];
    const nowIso = new Date().toISOString();

    if (foundEvent.entity_type === "premise") {
      const prev = project.core_premise;
      project.core_premise = String(foundEvent.before_state?.core_premise ?? "");
      project.trunk_version = newVer;
      project.updated_at = nowIso;
      const eventId = ++this.eventSeq;
      projectEvents.push({
        id: eventId,
        project_id: project.id,
        entity_type: "premise",
        node_id: null,
        proposal_id: null,
        trunk_version: newVer,
        event_type: "ROLLED_BACK",
        before_state: { core_premise: prev },
        after_state: { core_premise: project.core_premise },
        change_summary: `Rolled back premise to pre-v${foundEvent.trunk_version}`,
        is_overturn: false,
        overturned_user_id: null,
        actor_user_id: params.actorUserId,
        created_at: nowIso,
      });
      this.trySaveToDisk();
      return { trunkVersion: newVer, eventId };
    }

    const node = projectNodes.find((n) => n.id === foundEvent.node_id);
    if (!node) throw new ZenoDomainError("NODE_NOT_FOUND", "Node not found.");

    const restoreStatus =
      (foundEvent.before_state?.status as DecisionNode["status"] | undefined) ??
      "archived";

    if (restoreStatus === "active" && node.status !== "active") {
      this.handleSwapIn({
        project,
        projectNodes,
        projectEvents,
        newVer,
        actorUserId: params.actorUserId,
        proposalId: null,
        displaceNodeId: params.displaceNodeId,
        displaceToStatus: params.displaceToStatus,
        displaceReason: params.displaceReason,
      });
    }

    const before = { ...node };
    project.trunk_version = newVer;
    project.updated_at = nowIso;

    if (!foundEvent.before_state) {
      node.status = "archived";
    } else {
      node.status = restoreStatus;
      if (typeof foundEvent.before_state.title === "string") {
        node.title = foundEvent.before_state.title;
      }
      if (typeof foundEvent.before_state.rationale === "string") {
        node.rationale = foundEvent.before_state.rationale;
      }
      if (foundEvent.before_state.scope !== undefined) {
        node.scope = (foundEvent.before_state.scope as string | null) ?? null;
      }
      if (foundEvent.before_state.revisit_trigger !== undefined) {
        node.revisit_trigger =
          (foundEvent.before_state.revisit_trigger as string | null) ?? null;
      }
      if (foundEvent.before_state.validation_action !== undefined) {
        node.validation_action =
          (foundEvent.before_state.validation_action as string | null) ?? null;
      }
    }
    node.committed_by = params.actorUserId;
    node.committed_at_version = newVer;
    node.updated_at = nowIso;

    const eventId = ++this.eventSeq;
    projectEvents.push({
      id: eventId,
      project_id: project.id,
      entity_type: "node",
      node_id: node.id,
      proposal_id: null,
      trunk_version: newVer,
      event_type: "ROLLED_BACK",
      before_state: before as unknown as Record<string, unknown>,
      after_state: { ...node } as unknown as Record<string, unknown>,
      change_summary: `Rolled back ${node.short_id} (reverted v${foundEvent.trunk_version})`,
      is_overturn: false,
      overturned_user_id: null,
      actor_user_id: params.actorUserId,
      created_at: nowIso,
    });

    this.trySaveToDisk();
    return { trunkVersion: newVer, eventId };
  }

  async dismissProposal(params: { proposalId: string; actorUserId: string }) {
    for (const list of this.proposals.values()) {
      const p = list.find((item) => item.id === params.proposalId);
      if (p) {
        this.assertMember(p.project_id, params.actorUserId);
        p.review_status = "dismissed";
        p.reviewed_by_user_id = params.actorUserId;
        p.resolved_at = new Date().toISOString();
        this.trySaveToDisk();
        return;
      }
    }
    throw new ZenoDomainError("PROPOSAL_NOT_OPEN", "Proposal not found.");
  }

  async appendProposalComment(params: {
    proposalId: string;
    actorUserId: string;
    displayName: string;
    text: string;
  }): Promise<ProposalComment[]> {
    for (const list of this.proposals.values()) {
      const p = list.find((item) => item.id === params.proposalId);
      if (p) {
        this.assertMember(p.project_id, params.actorUserId);
        p.comments = [
          ...p.comments,
          {
            id: randomUUID(),
            user_id: params.actorUserId,
            name: params.displayName,
            text: params.text.trim().slice(0, 400),
            at: new Date().toISOString(),
          },
        ];
        this.trySaveToDisk();
        return [...p.comments];
      }
    }
    throw new ZenoDomainError("PROPOSAL_NOT_OPEN", "Proposal not found.");
  }

  async acknowledgeWatermark(params: {
    projectId: string;
    userId: string;
    trunkVersion: number;
  }): Promise<ProjectMember> {
    const member = this.assertMember(params.projectId, params.userId);
    member.last_seen_trunk_version = Math.max(
      member.last_seen_trunk_version,
      params.trunkVersion
    );
    member.last_seen_at = new Date().toISOString();
    this.trySaveToDisk();
    return { ...member };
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
    const key = `${params.billingOwnerId}:${billingPeriodKey()}`;
    const prev = this.usageByOwnerPeriod.get(key) ?? 0;
    this.usageByOwnerPeriod.set(key, prev + params.meteredUsd);
    this.trySaveToDisk();
  }

  async updateCorePremiseDirect(params: {
    projectId: string;
    expectedTrunkVersion: number;
    actorUserId: string;
    corePremise: string;
  }) {
    const member = this.assertMember(params.projectId, params.actorUserId);
    const project = this.getProjectOrThrow(params.projectId);
    if (project.trunk_version !== params.expectedTrunkVersion) {
      throw new ZenoDomainError("TRUNK_CONFLICT", "Trunk version changed concurrently.", {
        current_trunk_version: project.trunk_version,
      });
    }
    const before = { core_premise: project.core_premise };
    const newVer = project.trunk_version + 1;
    const nowIso = new Date().toISOString();
    project.core_premise = params.corePremise.trim().slice(0, 600);
    project.trunk_version = newVer;
    project.updated_at = nowIso;

    const eventId = ++this.eventSeq;
    const list = this.events.get(project.id) ?? [];
    list.push({
      id: eventId,
      project_id: project.id,
      entity_type: "premise",
      node_id: null,
      proposal_id: null,
      trunk_version: newVer,
      event_type: "PREMISE_UPDATED",
      before_state: before,
      after_state: { core_premise: project.core_premise },
      change_summary: "Updated project core premise",
      is_overturn: true,
      overturned_user_id: null,
      actor_user_id: params.actorUserId,
      created_at: nowIso,
    });
    this.events.set(project.id, list);

    if (member.last_seen_trunk_version >= params.expectedTrunkVersion) {
      member.last_seen_trunk_version = newVer;
      member.last_seen_at = nowIso;
    }
    this.trySaveToDisk();
    return { trunkVersion: newVer, eventId };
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
    const updated: Subscription = {
      owner_user_id: params.ownerUserId,
      plan_tier: params.planTier,
      trial_ends_at: null,
      creem_customer_id: params.creemCustomerId ?? null,
      creem_subscription_id: params.creemSubscriptionId ?? null,
      status: params.status,
      monthly_ai_cap_usd: cap,
      max_members_per_proj: maxMembers,
      updated_at: new Date().toISOString(),
    };
    this.subscriptions.set(params.ownerUserId, updated);
    this.trySaveToDisk();
    return updated;
  }

  async createProject(params: {
    name: string;
    corePremise?: string;
    slug?: string;
    creatorUserId: string;
    creatorName: string;
  }): Promise<Project> {
    const nowIso = new Date().toISOString();
    const baseSlug = params.slug
      ? slugifyProjectName(params.slug)
      : slugifyProjectName(params.name);

    let finalSlug = baseSlug;
    let suffix = 2;
    while ([...this.projects.values()].some((p) => p.slug === finalSlug)) {
      finalSlug = `${baseSlug}-${suffix++}`;
    }

    const projectId = randomUUID();
    const inviteCode = randomBytes(5).toString("hex");
    const project: Project = {
      id: projectId,
      slug: finalSlug,
      name: params.name.trim().slice(0, 100),
      core_premise: (params.corePremise ?? "").trim().slice(0, 600),
      trunk_version: 1,
      next_node_seq: 1,
      billing_owner_id: params.creatorUserId,
      webhook_url: null,
      invite_code: inviteCode,
      created_by: params.creatorUserId,
      created_at: nowIso,
      updated_at: nowIso,
    };

    if (!this.subscriptions.has(params.creatorUserId)) {
      this.subscriptions.set(params.creatorUserId, {
        owner_user_id: params.creatorUserId,
        plan_tier: "trial",
        trial_ends_at: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
        creem_customer_id: null,
        creem_subscription_id: null,
        status: "active",
        monthly_ai_cap_usd: 4.0,
        max_members_per_proj: 5,
        updated_at: nowIso,
      });
    }

    this.projects.set(projectId, project);
    this.members.set(projectId, [
      {
        project_id: projectId,
        user_id: params.creatorUserId,
        role: "owner",
        display_name: params.creatorName.trim().slice(0, 60) || "Founder",
        last_seen_trunk_version: 1,
        last_seen_at: nowIso,
        joined_at: nowIso,
      },
    ]);
    this.nodes.set(projectId, []);
    this.proposals.set(projectId, []);
    this.events.set(projectId, []);
    this.trySaveToDisk();
    return { ...project };
  }

  async getProjectByInviteCode(inviteCode: string): Promise<Project | null> {
    const clean = inviteCode.trim().toLowerCase();
    for (const p of this.projects.values()) {
      if ((p.invite_code ?? "").toLowerCase() === clean) {
        return { ...p };
      }
    }
    return null;
  }

  async joinProject(params: {
    projectId: string;
    userId: string;
    displayName: string;
  }): Promise<ProjectMember> {
    const project = this.getProjectOrThrow(params.projectId);
    const list = this.members.get(project.id) ?? [];
    const existing = list.find((m) => m.user_id === params.userId);
    if (existing) {
      if (params.displayName.trim()) {
        existing.display_name = params.displayName.trim().slice(0, 60);
      }
      this.trySaveToDisk();
      return { ...existing };
    }
    const nowIso = new Date().toISOString();
    const member: ProjectMember = {
      project_id: project.id,
      user_id: params.userId,
      role: "member",
      display_name: params.displayName.trim().slice(0, 60) || "Teammate",
      last_seen_trunk_version: project.trunk_version,
      last_seen_at: nowIso,
      joined_at: nowIso,
    };
    list.push(member);
    this.members.set(project.id, list);
    this.trySaveToDisk();
    return { ...member };
  }

  async listAllProjects(userId?: string): Promise<Project[]> {
    const all = [...this.projects.values()].sort(
      (a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)
    );
    if (!userId) return all.map((p) => ({ ...p }));
    const mine = all.filter((p) => {
      const m = this.members.get(p.id) ?? [];
      return m.some((x) => x.user_id === userId) || p.slug === DEMO_PROJECT_SLUG;
    });
    return (mine.length > 0 ? mine : all).map((p) => ({ ...p }));
  }

  async updateNodeDirect(params: {
    projectId: string;
    nodeId: string;
    expectedTrunkVersion: number;
    actorUserId: string;
    patch: UpdateNodeDirectInput;
  }): Promise<{ trunkVersion: number; node: DecisionNode; eventId: number }> {
    const member = this.assertMember(params.projectId, params.actorUserId);
    const project = this.getProjectOrThrow(params.projectId);
    if (project.trunk_version !== params.expectedTrunkVersion) {
      throw new ZenoDomainError(
        "TRUNK_CONFLICT",
        "Another teammate updated the ledger. Reloading latest version.",
        { current_trunk_version: project.trunk_version }
      );
    }

    const list = this.nodes.get(project.id) ?? [];
    const node = list.find((n) => n.id === params.nodeId);
    if (!node) {
      throw new ZenoDomainError("NODE_NOT_FOUND", "Decision not found.");
    }

    const before = { ...node };
    const newVer = project.trunk_version + 1;
    const nowIso = new Date().toISOString();

    if (params.patch.title !== undefined) node.title = params.patch.title;
    if (params.patch.rationale !== undefined) node.rationale = params.patch.rationale;
    if (params.patch.status !== undefined) node.status = params.patch.status;
    if (params.patch.domain !== undefined) node.domain = params.patch.domain;
    if (params.patch.scope !== undefined) node.scope = params.patch.scope;
    if (params.patch.revisit_trigger !== undefined) {
      node.revisit_trigger = params.patch.revisit_trigger;
    }
    if (params.patch.validation_action !== undefined) {
      node.validation_action = params.patch.validation_action;
    }
    if (params.patch.source_quote !== undefined) {
      node.source_quote = params.patch.source_quote;
    }

    node.needs_review_flag = false;
    node.committed_by = params.actorUserId;
    node.committed_at_version = newVer;
    node.updated_at = nowIso;

    project.trunk_version = newVer;
    project.updated_at = nowIso;

    const statusChanged = before.status !== node.status;
    const isOverturn =
      statusChanged &&
      (before.status === "confirmed" || before.status === "rejected");

    const eventsList = this.events.get(project.id) ?? [];
    const eventId = ++this.eventSeq;
    eventsList.push({
      id: eventId,
      project_id: project.id,
      entity_type: "node",
      node_id: node.id,
      proposal_id: null,
      trunk_version: newVer,
      event_type: isOverturn
        ? "OVERTURNED"
        : statusChanged
          ? "STATUS_TRANSITIONED"
          : "CONTENT_REFINED",
      before_state: before as unknown as Record<string, unknown>,
      after_state: { ...node } as unknown as Record<string, unknown>,
      change_summary: statusChanged
        ? `Moved ${node.short_id} (${before.status} → ${node.status}): ${node.title.slice(0, 100)}`
        : `Updated ${node.short_id}: ${node.title.slice(0, 110)}`,
      is_overturn: isOverturn,
      overturned_user_id:
        isOverturn && before.committed_by !== params.actorUserId
          ? before.committed_by
          : null,
      actor_user_id: params.actorUserId,
      created_at: nowIso,
    });
    this.events.set(project.id, eventsList);

    if (member.last_seen_trunk_version >= params.expectedTrunkVersion) {
      member.last_seen_trunk_version = newVer;
      member.last_seen_at = nowIso;
    }

    this.trySaveToDisk();
    return { trunkVersion: newVer, node: { ...node }, eventId };
  }

  async toggleNodeApproval(params: {
    projectId: string;
    nodeId: string;
    userId: string;
    displayName: string;
    stance: "agree" | "concern";
  }): Promise<NodeApproval[]> {
    this.assertMember(params.projectId, params.userId);
    const list = this.nodes.get(params.projectId) ?? [];
    const node = list.find((n) => n.id === params.nodeId);
    if (!node) throw new ZenoDomainError("NODE_NOT_FOUND", "Decision not found.");

    const current = [...(node.approvals ?? [])];
    const idx = current.findIndex((a) => a.user_id === params.userId);
    if (idx >= 0 && current[idx]!.stance === params.stance) {
      current.splice(idx, 1);
    } else if (idx >= 0) {
      current[idx] = {
        user_id: params.userId,
        name: params.displayName,
        stance: params.stance,
        at: new Date().toISOString(),
      };
    } else {
      current.push({
        user_id: params.userId,
        name: params.displayName,
        stance: params.stance,
        at: new Date().toISOString(),
      });
    }
    node.approvals = current;
    this.trySaveToDisk();
    return [...current];
  }

  async addNodeComment(params: {
    projectId: string;
    nodeId: string;
    userId: string;
    displayName: string;
    text: string;
  }): Promise<NodeComment[]> {
    this.assertMember(params.projectId, params.userId);
    const list = this.nodes.get(params.projectId) ?? [];
    const node = list.find((n) => n.id === params.nodeId);
    if (!node) throw new ZenoDomainError("NODE_NOT_FOUND", "Decision not found.");

    const next: NodeComment = {
      id: randomUUID(),
      user_id: params.userId,
      name: params.displayName,
      text: params.text.trim().slice(0, 600),
      at: new Date().toISOString(),
    };
    node.comments = [...(node.comments ?? []), next];
    this.trySaveToDisk();
    return [...node.comments];
  }
}
