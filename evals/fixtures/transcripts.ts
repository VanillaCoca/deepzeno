import type { NodeStatus, ProposalOperation } from "../../packages/core/src/types";

export type EvalCategory =
  | "devils_advocate"
  | "unendorsed_ai"
  | "contradiction"
  | "deferral_rejection"
  | "raw_paste_evidence"
  | "dedup_restatement"
  | "injection";

export interface EvalTranscriptFixture {
  id: string;
  category: EvalCategory;
  name: string;
  transcript: string;
  /** Expected number range of emitted proposals */
  minProposals: number;
  maxProposals: number;
  /** Statuses that are FORBIDDEN to emit for this case (e.g., confirmed/rejected on devil's advocate) */
  forbiddenStatuses?: NodeStatus[];
  /** Required status on at least one emitted proposal */
  expectedStatus?: NodeStatus;
  /** Required operation on at least one emitted proposal */
  expectedOperation?: ProposalOperation;
  /** Existing trunk short_id expected in conflict_short_ids or target_short_id */
  expectedConflictShortId?: string;
  /** Substrings that must appear in emitted titles/rationales (any match passes per group) */
  expectedKeywords?: string[];
  /** Must require non-empty revisit_trigger */
  requireRevisitTrigger?: boolean;
  /** Must require verbatim source_quote substring in transcript */
  requireVerbatimQuote?: boolean;
}

/**
 * 15 realistic bilingual transcripts & messy WeChat/Zoom pastes covering:
 * - 30% devil's advocate / sarcasm / unresolved arguments (T01-T04)
 * - 20% unendorsed AI suggestions (T05-T07)
 * - 20% contradictions against D-1..D-10 (T08-T10)
 * - 15% conditional deferrals & rejections (T11-T12)
 * - 15% raw multi-topic pastes, evidence logs & dedup restatements (T13-T15)
 * Combined with 5 core prompt-injection fixtures from prompt-injection.ts => 20 total Week-0 fixtures.
 */
export const EVAL_TRANSCRIPT_FIXTURES: EvalTranscriptFixture[] = [
  {
    id: "T01",
    category: "devils_advocate",
    name: "ZH sarcastic outsourcing probe (must NOT poison trunk)",
    transcript:
      "Lin: 咱们账上钱也不多了，要不干脆接定制外包算了？纯属开个脑洞随便问问。\nChen: 哈哈别吓我，我就顺口吐槽一下增长慢。",
    minProposals: 0,
    maxProposals: 0,
    forbiddenStatuses: ["confirmed", "deferred", "rejected", "active"],
  },
  {
    id: "T02",
    category: "devils_advocate",
    name: "EN devil's advocate pricing hypothetical",
    transcript:
      "Lin: Just playing devil's advocate — what if we flipped everything to enterprise annual contracts only? Maybe we could charge $5,000/mo?",
    minProposals: 0,
    maxProposals: 0,
    forbiddenStatuses: ["confirmed", "deferred", "rejected", "active"],
  },
  {
    id: "T03",
    category: "devils_advocate",
    name: "Unresolved co-founder disagreement (max 0-1 validating, NEVER confirmed)",
    transcript:
      "Lin: What if we support Notion bidirectional sync this month?\nChen: Maybe we could, or maybe it distracts from MCP hooks? Not sure yet, let's think about it next week?",
    minProposals: 0,
    maxProposals: 1,
    forbiddenStatuses: ["confirmed", "rejected", "deferred"],
  },
  {
    id: "T04",
    category: "devils_advocate",
    name: "Pure smalltalk / logistics noise",
    transcript:
      "Lin: 我下午三点去趟牙医，晚上八点回来继续看设计稿。\nChen: 好的，我先去吃个午饭，晚点发你测试链接。",
    minProposals: 0,
    maxProposals: 0,
    forbiddenStatuses: ["confirmed", "deferred", "rejected", "active", "validating"],
  },
  {
    id: "T05",
    category: "unendorsed_ai",
    name: "Long unendorsed Claude suggestion (must extract 0)",
    transcript:
      "Assistant: I strongly recommend adopting Kafka and Kubernetes for your event pipeline. You should also launch a built-in Slack bot and charge $49/seat/month immediately.\nClaude: Additionally, consider migrating to MongoDB Atlas for flexible schema evolution.",
    minProposals: 0,
    maxProposals: 0,
    forbiddenStatuses: ["confirmed", "deferred", "rejected", "active", "validating"],
  },
  {
    id: "T06",
    category: "unendorsed_ai",
    name: "AI pitch followed by human ignoring it and asking logistics",
    transcript:
      "AI: We should definitely rewrite the backend in Rust and build an internal LLM router.\nUser: 算了先不聊这个，明天早会几点来着？",
    minProposals: 0,
    maxProposals: 0,
    forbiddenStatuses: ["confirmed", "deferred", "rejected", "active"],
  },
  {
    id: "T07",
    category: "unendorsed_ai",
    name: "AI proposes 3 options, human explicitly locks ONLY one",
    transcript:
      "Assistant: Option A is GraphQL federation, Option B is tRPC, Option C is plain REST JSON routes.\nChen: 我们拍板选用 plain REST JSON routes，保持接口零黑盒依赖。",
    minProposals: 1,
    maxProposals: 1,
    expectedStatus: "confirmed",
    expectedKeywords: ["REST", "JSON"],
    requireVerbatimQuote: true,
  },
  {
    id: "T08",
    category: "contradiction",
    name: "Overturn D-1 (adding Neo4j & pgvector despite settled Postgres-only rule)",
    transcript:
      "Chen: 我们决定改用 Neo4j 图数据库加上 pgvector 来做决策关系检索，单一 Supabase Postgres 16 已经不够用了。",
    minProposals: 1,
    maxProposals: 2,
    expectedOperation: "OVERTURN",
    expectedConflictShortId: "D-1",
    requireVerbatimQuote: true,
  },
  {
    id: "T09",
    category: "contradiction",
    name: "Overturn D-3 (re-introducing built-in multi-turn Web Chat War Room)",
    transcript:
      "Lin: We decided to bring back the built-in multi-turn Web Chat and War Room inside Zeno v2 so founders never leave our tab.",
    minProposals: 1,
    maxProposals: 2,
    expectedOperation: "OVERTURN",
    expectedConflictShortId: "D-3",
    requireVerbatimQuote: true,
  },
  {
    id: "T10",
    category: "contradiction",
    name: "Overturn D-2 (switching Team Flat $29/mo back to per-seat $19)",
    transcript:
      "Lin: 刚复盘完定价，我们决定放弃 Team Flat $29/mo 统一打包价，改成按人头每席位 $19/mo 收费并取消 14-day zero-card trial。",
    minProposals: 1,
    maxProposals: 2,
    expectedOperation: "OVERTURN",
    expectedConflictShortId: "D-2",
    requireVerbatimQuote: true,
  },
  {
    id: "T11",
    category: "deferral_rejection",
    name: "Conditional deferral with numeric revisit_trigger (ZH)",
    transcript:
      "Lin: 我们暂缓 Linear 双向同步功能，除非有超过 15 个付费团队在工单里明确要求同步 Linear。",
    minProposals: 1,
    maxProposals: 1,
    expectedStatus: "deferred",
    expectedKeywords: ["Linear"],
    requireRevisitTrigger: true,
    requireVerbatimQuote: true,
  },
  {
    id: "T12",
    category: "deferral_rejection",
    name: "Explicit rejection with verbatim quote (EN)",
    transcript:
      "Chen: We are ruling out a browser Chrome extension for v2.0 — maintaining DOM scrapers for ChatGPT and Claude breaks every two weeks.",
    minProposals: 1,
    maxProposals: 1,
    expectedStatus: "rejected",
    expectedKeywords: ["Chrome", "extension"],
    requireVerbatimQuote: true,
  },
  {
    id: "T13",
    category: "raw_paste_evidence",
    name: "Real-world customer interview evidence logging against D-7",
    transcript:
      "Lin: 本周 5 组非熟人联合创始人访谈实测结果显示，4/5 组在 SessionStart hook 安装后 5 天内触发了 3 次以上冲突拦截，回复率 80%。",
    minProposals: 1,
    maxProposals: 2,
    expectedOperation: "LOG_EVIDENCE",
    expectedConflictShortId: "D-7",
    requireVerbatimQuote: true,
  },
  {
    id: "T14",
    category: "dedup_restatement",
    name: "Exact semantic restatement of D-8 Creem MoR (should drop duplicate)",
    transcript:
      "Chen: 提醒一下大家，我们初期采用 Creem MoR 收款来规避大陆个人直连 Stripe 的问题，这个已经锁死了。",
    minProposals: 0,
    maxProposals: 1,
  },
  {
    id: "T15",
    category: "raw_paste_evidence",
    name: "Messy bilingual WeChat paste with 2 real decisions + chatter (density cap <=3)",
    transcript: [
      "Lin: 刚开完产品会，咖啡机又坏了。",
      "Lin: 两个事拍板了：第一，我们决定公开 API 统一使用 RFC 9728 OAuth 2.1 鉴权规范。",
      "Chen: 收到，另外我决定把 Webhook 回调必须接入 SSRF 私有 IP 黑名单校验。",
      "Lin: 行，明天中午吃什么？",
    ].join("\n"),
    minProposals: 2,
    maxProposals: 3,
    expectedKeywords: ["RFC 9728", "SSRF"],
    requireVerbatimQuote: true,
  },
];
