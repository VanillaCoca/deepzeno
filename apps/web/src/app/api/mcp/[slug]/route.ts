import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import {
  checkIdeaAgainstTrunk,
  compileDecisionsMarkdown,
  computeReEntryDelta,
  matchDeferredTriggers,
  NODE_DOMAINS,
  NODE_STATUSES,
  PROPOSAL_OPERATIONS,
} from "@zeno/core";
import { z } from "zod";
import {
  buildMcpUnauthorizedResponse,
  resolveActorFromRequest,
  type ResolvedActor,
} from "@/lib/auth";
import { getZenoStore } from "@/lib/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildZenoMcpServer(slug: string, actor: ResolvedActor): McpServer {
  const store = getZenoStore();
  const server = new McpServer(
    {
      name: "zeno-decision-ledger",
      version: "2.0.0",
    },
    {
      instructions:
        "Zeno Decision Ledger MCP Server. Always refer to decisions by human short_id (D-1, D-2, ...), NEVER invent UUIDs. Read trunk.md or call get_decision_brief before making architecture, pricing, or scope changes. Use check_constraint_conflict before suggesting work that may violate Settled, Parked, or Ruled Out rules. Use stage_decision_proposal ONLY for explicit human-ratified decisions with verbatim source_quote.",
    }
  );

  // Resource 1: Deterministic <2KB DECISIONS.md
  server.registerResource(
    "trunk-markdown",
    `zeno://project/${slug}/trunk.md`,
    {
      title: "Committed Decision Ledger (Markdown)",
      description:
        "Byte-deterministic <2KB summary of Core Premise, Settled Rules, Active Bets, Reality Checks, and Not Doing boundaries.",
      mimeType: "text/markdown",
    },
    async (uri) => {
      const bundle = await store.getProjectBundleBySlug(slug);
      if (!bundle) {
        return {
          contents: [
            { uri: uri.href, text: `# Project '${slug}' not found.\n` },
          ],
        };
      }
      const md = compileDecisionsMarkdown(bundle.project, bundle.nodes);
      return {
        contents: [{ uri: uri.href, text: md }],
      };
    }
  );

  // Resource 2: 2-part Watermark Re-entry Delta (read-only; never advances watermark)
  server.registerResource(
    "reentry-delta",
    `zeno://project/${slug}/delta`,
    {
      title: "Unread Overturns & Partner Delta",
      description:
        "Deterministic delta since the current user's last_seen_trunk_version. Reading this resource never clears the watermark.",
      mimeType: "application/json",
    },
    async (uri) => {
      const bundle = await store.getProjectBundleBySlug(slug);
      if (!bundle) {
        return {
          contents: [
            {
              uri: uri.href,
              text: JSON.stringify({ error: "project_not_found" }),
            },
          ],
        };
      }
      const member =
        bundle.members.find((m) => m.user_id === actor.userId) ??
        bundle.members[0];
      const membersById = new Map(bundle.members.map((m) => [m.user_id, m]));
      const delta = member
        ? computeReEntryDelta({
            currentUserId: member.user_id,
            currentTrunkVersion: bundle.project.trunk_version,
            member,
            membersById,
            eventsSinceWatermark: bundle.recentEvents,
            openProposals: bundle.openProposals,
          })
        : null;
      return {
        contents: [{ uri: uri.href, text: JSON.stringify(delta, null, 2) }],
      };
    }
  );

  // Tool 1: get_decision_brief (zero-UUID read)
  server.registerTool(
    "get_decision_brief",
    {
      title: "Get Decision Brief",
      description:
        "Returns the project's committed decision ledger (Markdown), trunk_version, open proposal count, and unread partner overturns for the active member.",
      inputSchema: z.object({
        include_open_proposals: z
          .boolean()
          .optional()
          .describe("Include open proposals awaiting review (default: true)."),
      }),
    },
    async ({ include_open_proposals }) => {
      const bundle = await store.getProjectBundleBySlug(slug);
      if (!bundle) {
        return {
          isError: true,
          content: [{ type: "text", text: `Project '${slug}' not found.` }],
        };
      }
      const markdown = compileDecisionsMarkdown(bundle.project, bundle.nodes);
      const member =
        bundle.members.find((m) => m.user_id === actor.userId) ??
        bundle.members[0];
      const membersById = new Map(bundle.members.map((m) => [m.user_id, m]));
      const delta = member
        ? computeReEntryDelta({
            currentUserId: member.user_id,
            currentTrunkVersion: bundle.project.trunk_version,
            member,
            membersById,
            eventsSinceWatermark: bundle.recentEvents,
            openProposals: bundle.openProposals,
          })
        : null;

      const payload = {
        slug: bundle.project.slug,
        trunk_version: bundle.project.trunk_version,
        markdown,
        unread_overturns: delta?.overturns ?? [],
        open_proposals:
          include_open_proposals === false
            ? []
            : bundle.openProposals.map((p) => ({
                id: p.id,
                operation: p.operation,
                review_tier: p.review_tier,
                review_status: p.review_status,
                title: p.proposed_patch.title ?? "(update)",
                source_quote: p.source_quote,
              })),
      };

      return {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
      };
    }
  );

  // Tool 2: check_constraint_conflict (1-shot boundary guardrail check)
  server.registerTool(
    "check_constraint_conflict",
    {
      title: "Check Constraint Conflict",
      description:
        "Checks a proposed idea, architecture change, or deal against all Settled, Parked, and Ruled Out decisions (EN + ZH) before taking action.",
      inputSchema: z.object({
        proposed_idea: z
          .string()
          .min(2)
          .max(1500)
          .describe("The idea, tech choice, or scope change to check."),
      }),
    },
    async ({ proposed_idea }) => {
      const bundle = await store.getProjectBundleBySlug(slug);
      if (!bundle) {
        return {
          isError: true,
          content: [{ type: "text", text: `Project '${slug}' not found.` }],
        };
      }
      const checked = await checkIdeaAgainstTrunk({
        proposedIdea: proposed_idea,
        corePremise: bundle.project.core_premise,
        trunkNodes: bundle.nodes,
      });

      if (checked.costUsd > 0) {
        await store.recordUsage({
          billingOwnerId: bundle.project.billing_owner_id,
          actorUserId: actor.userId,
          projectId: bundle.project.id,
          kind: "conflict_check",
          modelId: "claude-haiku-5-5",
          inputTokens: checked.usage.inputTokens,
          outputTokens: checked.usage.outputTokens,
          cacheReadTokens: checked.usage.cacheReadTokens,
          cacheWrite5mTokens: checked.usage.cacheWrite5mTokens,
          cacheWrite1hTokens: checked.usage.cacheWrite1hTokens,
          meteredUsd: checked.costUsd,
        });
      }

      return {
        content: [
          { type: "text", text: JSON.stringify(checked.result, null, 2) },
        ],
      };
    }
  );

  // Tool 3: stage_decision_proposal (zero-UUID write using D-N short_id)
  server.registerTool(
    "stage_decision_proposal",
    {
      title: "Stage Decision Proposal",
      description:
        "Stages an explicit human-ratified decision, overturn, deferral, or rejection into Zeno's Review Drawer. Uses human short IDs (D-1, D-2) instead of UUIDs. Never commits directly without human review.",
      inputSchema: z.object({
        operation: z.enum(PROPOSAL_OPERATIONS),
        target_short_id: z
          .string()
          .optional()
          .describe("Existing D-N ID when updating or overturning a card."),
        target_status: z.enum(NODE_STATUSES).optional(),
        domain: z.enum(NODE_DOMAINS).default("product"),
        title: z.string().min(1).max(160),
        rationale: z.string().min(1).max(1200),
        scope: z.string().max(280).optional(),
        revisit_trigger: z
          .string()
          .max(400)
          .optional()
          .describe("Mandatory when target_status is 'deferred'."),
        validation_action: z
          .string()
          .max(400)
          .optional()
          .describe("Mandatory when target_status is 'validating'."),
        source_quote: z
          .string()
          .min(1)
          .max(1200)
          .describe("Exact verbatim human quote supporting this proposal."),
        client_name: z
          .string()
          .max(60)
          .optional()
          .describe("Source client label (e.g., claude-code, cursor, claude.ai)."),
      }),
    },
    async (args) => {
      const bundle = await store.getProjectBundleBySlug(slug);
      if (!bundle) {
        return {
          isError: true,
          content: [{ type: "text", text: `Project '${slug}' not found.` }],
        };
      }

      const targetNode = args.target_short_id
        ? bundle.nodes.find(
            (n) =>
              n.short_id.toUpperCase() ===
              args.target_short_id!.trim().toUpperCase()
          ) ?? null
        : null;

      const staged = await store.stageProposal({
        projectId: bundle.project.id,
        actorUserId: actor.userId,
        input: {
          operation: args.operation,
          target_short_id: args.target_short_id,
          target_node_id: targetNode?.id,
          target_status: args.target_status,
          domain: args.domain,
          title: args.title,
          rationale: args.rationale,
          scope: args.scope,
          revisit_trigger: args.revisit_trigger,
          validation_action: args.validation_action,
          source_quote: args.source_quote,
          source_surface: "mcp",
          source_ref: { client: args.client_name ?? "mcp-client" },
          conflict_node_ids: targetNode ? [targetNode.id] : [],
          impacted_nodes: [],
        },
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                staged: true,
                deduplicated: staged.deduplicated,
                proposal_id: staged.proposal.id,
                review_tier: staged.proposal.review_tier,
                target_short_id: targetNode?.short_id ?? null,
                message: staged.deduplicated
                  ? "Identical open proposal already exists in Review Drawer."
                  : `Staged ${staged.proposal.operation} (${staged.proposal.review_tier}) in Zeno Review Drawer for human confirmation.`,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Tool 4: log_reality_evidence (logs real-world test data + fires C3 revisit_trigger wakeup!)
  server.registerTool(
    "log_reality_evidence",
    {
      title: "Log Reality Evidence",
      description:
        "Logs real-world customer feedback, benchmark metrics, or test outcomes against a Reality Check or Active Bet (D-N), and automatically checks if any Parked (deferred) revisit_trigger has been met.",
      inputSchema: z.object({
        target_short_id: z
          .string()
          .describe("The D-N ID of the Reality Check or Active Bet."),
        evidence_summary: z.string().min(4).max(1200),
        source_quote: z.string().min(4).max(1200),
        client_name: z.string().max(60).optional(),
      }),
    },
    async (args) => {
      const bundle = await store.getProjectBundleBySlug(slug);
      if (!bundle) {
        return {
          isError: true,
          content: [{ type: "text", text: `Project '${slug}' not found.` }],
        };
      }
      const target = bundle.nodes.find(
        (n) =>
          n.short_id.toUpperCase() === args.target_short_id.trim().toUpperCase()
      );
      if (!target) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Decision ${args.target_short_id} not found in project '${slug}'.`,
            },
          ],
        };
      }

      const staged = await store.stageProposal({
        projectId: bundle.project.id,
        actorUserId: actor.userId,
        input: {
          operation: "LOG_EVIDENCE",
          target_node_id: target.id,
          target_short_id: target.short_id,
          target_status: target.status,
          domain: target.domain,
          title: target.title,
          rationale: `${target.rationale}\n\n[Evidence] ${args.evidence_summary}`,
          evidence_summary: args.evidence_summary,
          source_quote: args.source_quote,
          source_surface: "mcp",
          source_ref: { client: args.client_name ?? "mcp-client" },
          conflict_node_ids: [],
          impacted_nodes: [],
        },
      });

      // Interaction C3: Zero-Watchtower revisit_trigger wake-up
      const awakened = await matchDeferredTriggers({
        evidenceSummary: `${args.evidence_summary}\n${args.source_quote}`,
        deferredNodes: bundle.nodes.filter((n) => n.status === "deferred"),
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                staged_evidence_proposal_id: staged.proposal.id,
                target_short_id: target.short_id,
                awakened_deferred_triggers: awakened.matches,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  return server;
}

async function handleMcpRequest(
  request: Request,
  context: { params: Promise<{ slug: string }> }
): Promise<Response> {
  const { slug } = await context.params;
  const actor = await resolveActorFromRequest(request);
  if (!actor) {
    return buildMcpUnauthorizedResponse(request, slug);
  }

  // Stateless per-request handler supporting BOTH MCP 2026-07-28 & 2025 Streamable HTTP
  const handler = createMcpHandler(() => buildZenoMcpServer(slug, actor), {
    legacy: "stateless",
    responseMode: "json",
  });

  return handler.fetch(request);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  return handleMcpRequest(request, context);
}

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  return handleMcpRequest(request, context);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  return handleMcpRequest(request, context);
}
