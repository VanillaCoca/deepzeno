import type { NextRequest } from "next/server";
import {
  McpServer,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import { compileDecisionsMarkdown } from "@/lib/markdown";
import { findConflictMatches, searchDecisions } from "@/lib/search";
import { getStore } from "@/lib/store";
import {
  decisionCategorySchema,
  decisionStatusSchema,
  FIELD_LIMITS,
  formatDecisionCode,
  ZenoError,
  type Decision,
} from "@/lib/types";
import {
  authorizeSyncOrMember,
  handleApiError,
  jsonNoStore,
} from "../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ slug: string }>;
};

const getDecisionsInputSchema = z.object({
  query: z.string().trim().max(200).optional(),
  status: decisionStatusSchema.optional(),
});

const proposeDecisionInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(FIELD_LIMITS.titleMin, "Title is required")
    .max(FIELD_LIMITS.titleMax),
  rationale: z.string().trim().max(FIELD_LIMITS.rationaleMax).optional(),
  category: decisionCategorySchema.optional(),
  revisit_when: z.string().trim().max(FIELD_LIMITS.revisitWhenMax).optional(),
});

function summarizeDecisionForMcp(decision: Decision) {
  return {
    id: decision.id,
    code: formatDecisionCode(decision.seq),
    seq: decision.seq,
    status: decision.status,
    category: decision.category,
    title: decision.title,
    rationale: decision.rationale,
    revisit_when: decision.revisit_when,
    source: decision.source,
    author_name: decision.author_name,
    votes: {
      agree: decision.votes.filter((v) => v.stance === "agree").length,
      concern: decision.votes.filter((v) => v.stance === "concern").length,
    },
    updated_at: decision.updated_at,
  };
}

function buildMcpServer(boardSlug: string, boardName: string, viaSyncToken: string): McpServer {
  const server = new McpServer({
    name: "zeno-decision-board",
    version: "3.0.0",
  });

  const resourceUri = `zeno://boards/${boardSlug}/decisions.md`;

  server.registerResource(
    "decisions_markdown",
    resourceUri,
    {
      title: `${boardName} — DECISIONS.md`,
      description:
        "Live compiled 3-section DECISIONS.md (Decided, Deciding, Not Doing) for this Zeno board.",
      mimeType: "text/markdown",
    },
    async (uri) => {
      const fresh = await getStore().getBoard(boardSlug);
      if (!fresh) {
        throw new ZenoError("NOT_FOUND", "Board not found.");
      }
      const markdown = compileDecisionsMarkdown(fresh.board, fresh.decisions);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/markdown",
            text: markdown,
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_decisions",
    {
      title: "Get Board Decisions",
      description:
        "Read this team's live decisions (Decided, Deciding, Not Doing). Omit query and status to receive the complete DECISIONS.md, or filter by status / search query.",
      inputSchema: getDecisionsInputSchema,
    },
    async ({ query, status }) => {
      const fresh = await getStore().getBoard(boardSlug);
      if (!fresh) {
        return {
          isError: true,
          content: [{ type: "text", text: "Board not found." }],
        };
      }

      const active = fresh.decisions.filter((d) => d.archived_at === null);
      const cleanQuery = query?.trim() ?? "";

      if (!cleanQuery && !status) {
        const markdown = compileDecisionsMarkdown(fresh.board, active);
        return {
          content: [{ type: "text", text: markdown }],
        };
      }

      const pool = status ? active.filter((d) => d.status === status) : active;

      if (cleanQuery) {
        const hits = searchDecisions(pool, cleanQuery, 20);
        const payload = {
          board: {
            slug: fresh.board.slug,
            name: fresh.board.name,
            version: fresh.board.version,
          },
          query: cleanQuery,
          status: status ?? null,
          count: hits.length,
          matches: hits.map((hit) => ({
            ...summarizeDecisionForMcp(hit.decision),
            score: hit.score,
            matchedTerms: hit.matchedTerms,
          })),
        };

        const summaryLines =
          hits.length === 0
            ? [`No active decisions matched "${cleanQuery}"${status ? ` (status: ${status})` : ""}.`]
            : [
                `Found ${hits.length} matching decision(s) on "${fresh.board.name}" (v${fresh.board.version}):`,
                ...hits.map(
                  (h) =>
                    `- ${formatDecisionCode(h.decision.seq)} [${h.decision.status.toUpperCase()}] ${h.decision.title}` +
                    (h.decision.revisit_when ? ` (Revisit only if: ${h.decision.revisit_when})` : ""),
                ),
              ];

        return {
          content: [
            {
              type: "text",
              text: `${summaryLines.join("\n")}\n\n\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\``,
            },
          ],
        };
      }

      // Filtered by status only (no query)
      const filteredMarkdown = compileDecisionsMarkdown(fresh.board, pool);
      const payload = {
        board: {
          slug: fresh.board.slug,
          name: fresh.board.name,
          version: fresh.board.version,
        },
        status,
        count: pool.length,
        decisions: pool
          .slice()
          .sort((a, b) => a.seq - b.seq)
          .map(summarizeDecisionForMcp),
      };

      return {
        content: [
          {
            type: "text",
            text: `${filteredMarkdown}\n\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\``,
          },
        ],
      };
    },
  );

  server.registerTool(
    "propose_decision",
    {
      title: "Propose a Decision",
      description:
        "Safely propose a new decision for human review. Proposals always land in 'Deciding' (open) tagged as AI-authored so the team can approve, edit, or rule it out.",
      inputSchema: proposeDecisionInputSchema,
    },
    async ({ title, rationale, category, revisit_when }) => {
      const store = getStore();
      const before = await store.getBoard(boardSlug);
      if (!before) {
        return {
          isError: true,
          content: [{ type: "text", text: "Board not found." }],
        };
      }

      const conflicts = findConflictMatches(before.decisions, title, 3);

      const { board, created } = await store.createDecisions(
        boardSlug,
        { userId: "ai-agent", displayName: "AI Agent" },
        [
          {
            title,
            rationale: rationale ?? "",
            category: category ?? null,
            revisit_when: revisit_when ?? "",
            status: "open",
            source: "ai",
          },
        ],
        { viaSyncToken },
      );

      const createdDecision = created[0];
      if (!createdDecision) {
        return {
          isError: true,
          content: [{ type: "text", text: "Failed to create proposed decision." }],
        };
      }

      const payload = {
        board: {
          slug: board.slug,
          name: board.name,
          version: board.version,
        },
        decision: summarizeDecisionForMcp(createdDecision),
        potential_conflicts: conflicts.map((c) => ({
          code: formatDecisionCode(c.decision.seq),
          status: c.decision.status,
          title: c.decision.title,
          revisit_when: c.decision.revisit_when,
          score: c.score,
        })),
      };

      const conflictNote =
        conflicts.length > 0
          ? `\n\nHeads up — existing board rules that may relate or conflict:\n${conflicts
              .map(
                (c) =>
                  `- ${formatDecisionCode(c.decision.seq)} [${c.decision.status.toUpperCase()}] ${c.decision.title}` +
                  (c.decision.revisit_when ? ` (Revisit only if: ${c.decision.revisit_when})` : ""),
              )
              .join("\n")}`
          : "";

      return {
        content: [
          {
            type: "text",
            text:
              `Proposed ${formatDecisionCode(createdDecision.seq)} in Deciding (open, source: ai): ${createdDecision.title}${conflictNote}\n\n` +
              `\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\``,
          },
        ],
      };
    },
  );

  return server;
}

function methodNotAllowedResponse() {
  return jsonNoStore(
    {
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed. Use POST for stateless MCP requests.",
      },
      id: null,
    },
    {
      status: 405,
      headers: {
        Allow: "POST",
      },
    },
  );
}

export async function GET() {
  return methodNotAllowedResponse();
}

export async function DELETE() {
  return methodNotAllowedResponse();
}

export async function POST(req: NextRequest, context: RouteContext) {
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

    const { data, viaSyncToken } = access;
    const server = buildMcpServer(data.board.slug, data.board.name, viaSyncToken);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    await server.connect(transport);
    try {
      return await transport.handleRequest(req);
    } finally {
      await transport.close().catch(() => {});
      await server.close().catch(() => {});
    }
  } catch (err) {
    return handleApiError(err);
  }
}
