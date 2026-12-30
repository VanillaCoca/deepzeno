"use client";

import { ArrowRight, ArrowUpRight, Check, Copy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { type Lang, useLang } from "@/lib/i18n";

interface GuardrailDemo {
  id: string;
  index: string;
  label: string;
  ruleId: string;
  ruleState: string;
  ruleText: string;
  quote: string;
  wireLabel: string;
  wireMetric: string;
  surface: string;
  command: string;
  verdict: string;
  detail: string;
}

const HOME_COPY = {
  en: {
    rev: "REV 2.1",
    nav: {
      system: "How it works",
      boundaries: "Philosophy",
      pricing: "Pricing",
      demo: "Live demo",
      create: "New ledger",
    },
    folio: "FOR 2–5 PERSON PRODUCT & ENGINEERING TEAMS",
    h1Start: "One ",
    h1Italic: "quiet ledger",
    h1End: " for your team and AI agents.",
    lead: "Keep Open, Decided, and Not Doing on a single calm page. Share an invite link so co-founders can align, vote, and comment in seconds — and sync live rules straight into Claude Code and Cursor.",
    primaryCta: "Create your ledger",
    secondaryCta: "Explore live demo",
    specs: [
      { k: "STRUCTURE", v: "Open · Decided · Not doing" },
      { k: "MULTIPLAYER", v: "Invite link · Consensus" },
      { k: "AGENT SYNC", v: "DECISIONS.md · MCP" },
    ],
    demos: [
      {
        id: "decided",
        index: "01",
        label: "Decided",
        ruleId: "D-1",
        ruleState: "DECIDED · ✓ 3/3 AGREED",
        ruleText: "Single Supabase Postgres 16 store — zero Neo4j or pgvector.",
        quote: "Keeps deploys simple and stops coding agents from adding graph databases.",
        wireLabel: "DECISIONS.md / Hook",
        wireMetric: "<5ms local",
        surface: "CLAUDE CODE / CURSOR",
        command: "$ pnpm add neo4j-driver pgvector",
        verdict: "INTERCEPTED BY D-1",
        detail: "Already ruled out by your team. Review D-1 before installing.",
      },
      {
        id: "open",
        index: "02",
        label: "Team alignment",
        ruleId: "D-2",
        ruleState: "OPEN · 2/3 AGREED",
        ruleText: "Flat $29/mo team plan (up to 5 members) — no per-seat tax.",
        quote: "Lin ✓ Agreed · Maya ✓ Agreed · Chen reviewing diff via invite link.",
        wireLabel: "Multiplayer Ledger",
        wireMetric: "/join/demo-team",
        surface: "INLINE CONSENSUS & REDLINE",
        command: "Lin changed $19/seat → $29/mo flat team",
        verdict: "1-CLICK AGREE OR REVERT",
        detail: "Every edit is versioned with redline diff, discussion, and instant rollback.",
      },
      {
        id: "not_doing",
        index: "03",
        label: "Not doing",
        ruleId: "D-12",
        ruleState: "NOT DOING · RULED OUT",
        ruleText: "No built-in multi-turn Web Chat, War Room, or custom LLM UI.",
        quote: "Revisit only if ≥30% of paying teams ask for in-app deliberation.",
        wireLabel: "Idea Check (⌘K)",
        wireMetric: "Bilingual · 0ms",
        surface: "INSTANT CONFLICT CHECK",
        command: 'Check idea: "Build an internal AI chat room"',
        verdict: "CLASHES WITH D-12",
        detail: "Saves teammates and AI agents from re-proposing dead ends weeks later.",
      },
    ] as GuardrailDemo[],
    sec2Tag: "FOLIO 02 · HOW IT WORKS",
    sec2Start: "Readable in ten seconds, ",
    sec2Italic: "shared by everyone",
    sec2End: ".",
    capabilities: [
      {
        num: "01",
        spec: "3 HUMAN STATES",
        title: "One calm page",
        body: "Open, Decided, and Not Doing — zero Kanban clutter or invented workflow jargon. Type one line and press Enter to record a decision in two seconds.",
      },
      {
        num: "02",
        spec: "REAL MULTIPLAYER",
        title: "Built for teams, not solo notes",
        body: "Share an invite link so teammates enter their name and jump right in. Collect ✓ Agree or ▲ Concern votes, discuss inline, and revert any change in one click.",
      },
      {
        num: "03",
        spec: "PREVIEW FIRST",
        title: "Paste messy chats safely",
        body: "Stay in WeChat, Slack, and Claude.ai. Paste a thread to preview extracted decisions before saving — Zeno never overwrites silently or discards your text.",
      },
      {
        num: "04",
        spec: "LIVE SYNC",
        title: "Wired directly to AI coding agents",
        body: "Pull live DECISIONS.md with one curl command, drop into CLAUDE.md or Cursor rules, or connect via stateless Remote MCP — zero commits to main.",
      },
    ],
    sec3Tag: "FOLIO 03 · RULED OUT BY DESIGN",
    sec3Start: "What Zeno ",
    sec3Italic: "refuses",
    sec3End: " to become.",
    refusals: [
      {
        num: "×01",
        title: "No built-in chat",
        note: "Keep discussing in WeChat, Slack, Claude.ai, and Cursor.",
      },
      {
        num: "×02",
        title: "No Kanban maze",
        note: "Three plain states anyone understands on first glance.",
      },
      {
        num: "×03",
        title: "No blocking popups",
        note: "Quiet 1-line unread strip instead of modal walls.",
      },
      {
        num: "×04",
        title: "No per-seat tax",
        note: "Flat team pricing for 2–5 founding partners.",
      },
    ],
    sec4Tag: "FOLIO 04 · FLAT TEAM PRICING · 14-DAY FREE TRIAL",
    sec4Start: "Never pay extra to invite a ",
    sec4Italic: "co-founder",
    sec4End: ".",
    tiers: {
      soloTag: "FREE FOREVER",
      soloDesc: "Start immediately with zero credit card or API-key wall.",
      soloList: [
        "1 member · 1 workspace",
        "All 3 states, ⌘K check & history",
        "Live DECISIONS.md & Remote MCP",
      ],
      soloCta: "Create free ledger",
      teamTag: "MOST POPULAR",
      teamDesc: "$24/mo billed annually. Flat price for your whole founding pod.",
      teamList: [
        "Up to 5 teammates · Unlimited ledgers",
        "Invite links, consensus votes & comments",
        "Redline diffs, 1-click revert & Paste-to-Extract",
      ],
      teamCta: "Start a team ledger",
      studioTag: "SELF-HOST / MULTI-POD",
      studioDesc: "For product studios running parallel workspaces or self-hosting.",
      studioList: [
        "Up to 15 teammates · Unlimited ledgers",
        "Higher shared AI extraction pool",
        "Open-core Docker & Supabase Postgres ready",
      ],
      studioCta: "Self-host on GitHub",
    },
    footerMuted: "· Open Core (AGPL-3.0)",
  },
  zh: {
    rev: "REV 2.1",
    nav: {
      system: "核心能力",
      boundaries: "克制哲学",
      pricing: "定价",
      demo: "在线演示",
      create: "新建账本",
    },
    folio: "为 2–5 人产品与研发团队打造",
    h1Start: "团队与 AI 共享的一本 ",
    h1Italic: "极简决策账本",
    h1End: "。",
    lead: "一页纸管清「待对齐」「已定」与「不做」。发一条邀请链接，队友几秒钟就能进来表态、评论和修改，同时实时同步给 Claude Code 与 Cursor。",
    primaryCta: "新建团队账本",
    secondaryCta: "体验演示空间",
    specs: [
      { k: "三态结构", v: "待对齐 · 已定 · 不做" },
      { k: "多人协作", v: "邀请链接 · 共识投票" },
      { k: "AI 同步", v: "DECISIONS.md · MCP" },
    ],
    demos: [
      {
        id: "decided",
        index: "01",
        label: "已定规则",
        ruleId: "D-1",
        ruleState: "已定 · ✓ 3/3 同意",
        ruleText: "只用一套 Supabase Postgres 16，不上 Neo4j 或向量数据库。",
        quote: "部署简单，防止 AI 编程助手随手引入复杂图数据库依赖。",
        wireLabel: "DECISIONS.md / Hook",
        wireMetric: "本地 <5ms",
        surface: "CLAUDE CODE / CURSOR",
        command: "$ pnpm add neo4j-driver pgvector",
        verdict: "触发 D-1 提醒",
        detail: "该方向已被团队明确排除，安装前请先确认是否要推翻 D-1。",
      },
      {
        id: "open",
        index: "02",
        label: "多人对齐",
        ruleId: "D-2",
        ruleState: "待对齐 · 2/3 同意",
        ruleText: "团队统一价 $29/月（最多 5 人），绝不按人头收费。",
        quote: "Lin ✓ 已同意 · Maya ✓ 已同意 · Chen 正在通过邀请链接查看改动。",
        wireLabel: "多人决策账本",
        wireMetric: "/join/demo-team",
        surface: "行内共识与红线对比",
        command: "Lin 将 $19/人/月 修改为 $29/月团队打包价",
        verdict: "一键同意或回退",
        detail: "每次修改自动留痕，支持逐句红线对比、行内评论与一键回退。",
      },
      {
        id: "not_doing",
        index: "03",
        label: "明确不做",
        ruleId: "D-12",
        ruleState: "不做 · 已排除",
        ruleText: "不做内置多轮 Web 聊天室，不造第二个套壳对话界面。",
        quote: "仅当超过 30% 付费团队明确要求站内讨论时再重新评估。",
        wireLabel: "想法查重 (⌘K)",
        wireMetric: "中英双语 · 0ms",
        surface: "即时冲突扫描",
        command: '检查想法："做一个内置 AI 聊天讨论室"',
        verdict: "与 D-12 冲突",
        detail: "避免队友或 AI 几周后反复重提早已否决的死胡同。",
      },
    ] as GuardrailDemo[],
    sec2Tag: "FOLIO 02 · 核心设计",
    sec2Start: "十秒读懂全局，",
    sec2Italic: "全员随时对齐",
    sec2End: "。",
    capabilities: [
      {
        num: "01",
        spec: "三种人话状态",
        title: "一页极简账本",
        body: "只有「待对齐」「已定」「不做」三个分区，没有任何花哨看板和生造术语。敲一行字按回车，两秒就能记下一条决策。",
      },
      {
        num: "02",
        spec: "真正多人协作",
        title: "发链接就能一起用",
        body: "一键复制邀请链接发给队友，填上名字立刻协作。支持「✓ 同意 / ▲ 有顾虑」表态、单条讨论串、红线对比以及一键回退。",
      },
      {
        num: "03",
        spec: "先预览再保存",
        title: "放心粘贴聊天记录",
        body: "继续在微信、Slack 和 Claude.ai 聊天。粘贴长对话后先预览勾选、任意修改再写入，绝不会吞掉你的原文。",
      },
      {
        num: "04",
        spec: "实时同步 AI",
        title: "直连你的编程助手",
        body: "一行 curl 立刻拉取最新 DECISIONS.md，或复制进 CLAUDE.md / Cursor Rules，也原生支持无状态 Remote MCP，零污染主分支提交记录。",
      },
    ],
    sec3Tag: "FOLIO 03 · 设计上的克制",
    sec3Start: "Zeno ",
    sec3Italic: "坚决不做",
    sec3End: " 的四件事。",
    refusals: [
      {
        num: "×01",
        title: "不做内置聊天室",
        note: "继续用你们习惯的微信、Slack、Claude 与 Cursor。",
      },
      {
        num: "×02",
        title: "不做复杂看板",
        note: "三种人话状态，任何人打开第一眼就能看懂。",
      },
      {
        num: "×03",
        title: "不做遮屏弹窗",
        note: "用安静的一行未读提示代替打断式黑屏弹窗。",
      },
      {
        num: "×04",
        title: "不按人头收税",
        note: "2–5 人创始小团队打包一口价，邀请队友零负担。",
      },
    ],
    sec4Tag: "FOLIO 04 · 团队一口价 · 14 天免费试用",
    sec4Start: "邀请合伙人，",
    sec4Italic: "绝不额外加价",
    sec4End: "。",
    tiers: {
      soloTag: "永久免费",
      soloDesc: "无需绑卡，无需先填 API Key，打开即用。",
      soloList: [
        "1 人 · 1 个项目账本",
        "三态账本、⌘K 查冲突与历史回退",
        "实时 DECISIONS.md 与 Remote MCP",
      ],
      soloCta: "免费创建账本",
      teamTag: "最适合小团队",
      teamDesc: "年付折合 $24/月，覆盖整个创始小团队。",
      teamList: [
        "最多 5 位成员 · 无限个项目账本",
        "邀请链接、团队共识表态与单条讨论",
        "红线差异对比、一键回退与聊天提炼",
      ],
      teamCta: "创建团队账本",
      studioTag: "工作室 / 自托管",
      studioDesc: "适合多项目并行或偏好私有部署的产品工作室。",
      studioList: [
        "最多 15 位成员 · 无限个项目账本",
        "更高共享 AI 提炼额度",
        "支持 Docker 与 Supabase Postgres 自托管",
      ],
      studioCta: "查看 GitHub 自托管",
    },
    footerMuted: "· 开源内核 (AGPL-3.0)",
  },
} as const;

export function LandingPage({
  demoSlug,
  initialLang,
}: {
  demoSlug: string;
  initialLang: Lang;
}) {
  const { lang, toggleLang } = useLang(initialLang);
  const copy = HOME_COPY[lang];
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [copiedCurl, setCopiedCurl] = useState(false);

  const active = copy.demos[selectedIdx] ?? copy.demos[0]!;
  const syncPreviewCmd = `curl -fsSL /api/projects/${demoSlug}/brief`;

  function handleCopyQuickSync() {
    if (typeof window !== "undefined" && navigator.clipboard) {
      const fullCmd = `mkdir -p .zeno && curl -fsSL "${window.location.origin}/api/projects/${demoSlug}/brief" -o .zeno/DECISIONS.md`;
      navigator.clipboard.writeText(fullCmd).catch(() => {});
    }
    setCopiedCurl(true);
    window.setTimeout(() => setCopiedCurl(false), 1800);
  }

  return (
    <div className="arch-canvas">
      <div className="arch-sheet">
        {/* ── Top Architectural Rail ─────────────────────────────────────── */}
        <header className="arch-nav">
          <Link href="/" className="arch-brand">
            <span className="arch-mark" aria-hidden="true">
              Z
            </span>
            <span className="arch-wordmark">Zeno</span>
            <span className="arch-rev">{copy.rev}</span>
          </Link>

          <nav className="arch-nav-links" aria-label="Primary">
            <a href="#system">{copy.nav.system}</a>
            <a href="#boundaries">{copy.nav.boundaries}</a>
            <a href="#pricing">{copy.nav.pricing}</a>
            <Link href={`/${demoSlug}`}>{copy.nav.demo}</Link>
            <button
              type="button"
              onClick={toggleLang}
              style={{
                border: "1px solid #e0e0da",
                background: "transparent",
                padding: "4px 9px",
                fontFamily: "var(--font-mono)",
                fontSize: "11px",
                color: "#55554f",
              }}
            >
              {lang === "en" ? "中文" : "EN"}
            </button>
            <Link href="/new" className="arch-nav-btn">
              {copy.nav.create}
              <ArrowRight size={13} />
            </Link>
          </nav>
        </header>

        {/* ── Hero: Asymmetric Swiss Folio + Precision Instrument ───────── */}
        <section className="arch-hero">
          <span className="arch-cross arch-cross-bl" aria-hidden="true" />
          <span className="arch-cross arch-cross-br" aria-hidden="true" />

          <div className="arch-hero-left">
            <div className="arch-folio">
              <span>FOLIO 01</span>
              <span className="arch-folio-sep" aria-hidden="true" />
              <span>{copy.folio}</span>
            </div>

            <h1 className="arch-h1">
              {copy.h1Start}
              <em className="arch-italic">{copy.h1Italic}</em>
              {copy.h1End}
            </h1>

            <p className="arch-lead">{copy.lead}</p>

            <div className="arch-cta-row">
              <Link href="/new" className="arch-btn-primary">
                {copy.primaryCta}
                <ArrowRight size={14} />
              </Link>

              <Link
                href={`/${demoSlug}`}
                className="arch-btn-cli"
                style={{ textDecoration: "none", fontFamily: "var(--font-sans)", fontWeight: 500 }}
              >
                <span>{copy.secondaryCta}</span>
                <ArrowUpRight size={13} />
              </Link>
            </div>

            <dl className="arch-specs">
              {copy.specs.map((s) => (
                <div key={s.k}>
                  <dt>{s.k}</dt>
                  <dd>{s.v}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Right Column: Precision Guardrail Instrument */}
          <div
            className="arch-instrument"
            aria-label="Interactive product demonstration"
          >
            <div className="arch-inst-tabs" role="tablist">
              {copy.demos.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedIdx === idx}
                  className={`arch-inst-tab ${selectedIdx === idx ? "is-active" : ""}`}
                  onClick={() => setSelectedIdx(idx)}
                >
                  <span className="arch-inst-idx">{item.index}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>

            <div className="arch-inst-stage">
              <div key={`slip-${lang}-${active.id}`} className="arch-slip arch-fade">
                <div className="arch-slip-meta">
                  <span className="arch-slip-id">
                    {active.ruleId} · {active.ruleState}
                  </span>
                  <span className="arch-slip-file">.zeno/DECISIONS.md</span>
                </div>
                <p className="arch-slip-title">{active.ruleText}</p>
                <p className="arch-slip-quote">“{active.quote}”</p>
              </div>

              <div className="arch-wire" aria-hidden="true">
                <div className="arch-wire-line" />
                <div className="arch-wire-pill">
                  <span className="arch-wire-pulse" />
                  <span>{active.wireLabel}</span>
                  <span className="arch-wire-dim">· {active.wireMetric}</span>
                </div>
                <div className="arch-wire-line" />
              </div>

              <div key={`term-${lang}-${active.id}`} className="arch-plate arch-fade">
                <div className="arch-plate-head">
                  <span>{active.surface}</span>
                  <span className="arch-plate-status">{active.verdict}</span>
                </div>
                <div className="arch-plate-cmd">{active.command}</div>
                <div className="arch-plate-detail">{active.detail}</div>
              </div>

              <button
                type="button"
                onClick={handleCopyQuickSync}
                style={{
                  marginTop: "10px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  width: "100%",
                  border: "1px solid #e4e4de",
                  background: "#ffffff",
                  borderRadius: "8px",
                  padding: "8px 12px",
                  fontFamily: "var(--font-mono)",
                  fontSize: "11px",
                  color: "#55554f",
                }}
                title="Copy real curl command for demo DECISIONS.md"
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  $ {syncPreviewCmd}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", color: "#121210", flexShrink: 0, marginLeft: "8px" }}>
                  {copiedCurl ? <Check size={12} /> : <Copy size={12} />}
                  {copiedCurl ? (lang === "zh" ? "已复制" : "Copied") : (lang === "zh" ? "复制" : "Copy")}
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* ── Section 2: 2×2 Swiss Hairline Capability Grid ──────────────── */}
        <section id="system" className="arch-section">
          <span className="arch-cross arch-cross-bl" aria-hidden="true" />
          <span className="arch-cross arch-cross-br" aria-hidden="true" />

          <div className="arch-sec-head">
            <span className="arch-folio-tag">{copy.sec2Tag}</span>
            <h2 className="arch-h2">
              {copy.sec2Start}
              <em className="arch-italic">{copy.sec2Italic}</em>
              {copy.sec2End}
            </h2>
          </div>

          <div className="arch-grid-2x2">
            {copy.capabilities.map((cap) => (
              <article key={cap.num} className="arch-cell">
                <div className="arch-cell-top">
                  <span className="arch-cell-num">{cap.num}</span>
                  <span className="arch-cell-spec">{cap.spec}</span>
                </div>
                <h3 className="arch-h3">{cap.title}</h3>
                <p className="arch-cell-body">{cap.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* ── Section 3: Inverted Matte-Ink Refusal Band (Visual Anchor) ─── */}
        <section id="boundaries" className="arch-dark-band">
          <div className="arch-dark-head">
            <span className="arch-dark-kicker">{copy.sec3Tag}</span>
            <h2 className="arch-dark-h2">
              {copy.sec3Start}
              <em className="arch-italic">{copy.sec3Italic}</em>
              {copy.sec3End}
            </h2>
          </div>

          <div className="arch-refusal-grid">
            {copy.refusals.map((r) => (
              <div key={r.num} className="arch-refusal-cell">
                <span className="arch-refusal-num">{r.num}</span>
                <div className="arch-refusal-title">{r.title}</div>
                <p className="arch-refusal-note">{r.note}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ── Section 4: Unified Architectural Pricing Ledger ────────────── */}
        <section id="pricing" className="arch-section arch-section-last">
          <div className="arch-sec-head">
            <span className="arch-folio-tag">{copy.sec4Tag}</span>
            <h2 className="arch-h2">
              {copy.sec4Start}
              <em className="arch-italic">{copy.sec4Italic}</em>
              {copy.sec4End}
            </h2>
          </div>

          <div className="arch-pricing-ledger">
            <div className="arch-tier">
              <div className="arch-tier-top">
                <span className="arch-tier-name">Solo</span>
                <span className="arch-tier-tag">{copy.tiers.soloTag}</span>
              </div>
              <div className="arch-tier-price">
                $0<span>/mo</span>
              </div>
              <p className="arch-tier-desc">{copy.tiers.soloDesc}</p>
              <ul className="arch-tier-list">
                {copy.tiers.soloList.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <Link href="/new" className="arch-tier-link">
                {copy.tiers.soloCta} <ArrowRight size={13} />
              </Link>
            </div>

            <div className="arch-tier is-primary">
              <div className="arch-tier-top">
                <span className="arch-tier-name">Team Flat</span>
                <span className="arch-tier-tag is-solid">{copy.tiers.teamTag}</span>
              </div>
              <div className="arch-tier-price">
                $29<span>/mo</span>
              </div>
              <p className="arch-tier-desc">{copy.tiers.teamDesc}</p>
              <ul className="arch-tier-list">
                {copy.tiers.teamList.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <Link href="/new" className="arch-btn-primary arch-tier-cta">
                {copy.tiers.teamCta}
                <ArrowRight size={14} />
              </Link>
            </div>

            <div className="arch-tier">
              <div className="arch-tier-top">
                <span className="arch-tier-name">Studio</span>
                <span className="arch-tier-tag">{copy.tiers.studioTag}</span>
              </div>
              <div className="arch-tier-price">
                $79<span>/mo</span>
              </div>
              <p className="arch-tier-desc">{copy.tiers.studioDesc}</p>
              <ul className="arch-tier-list">
                {copy.tiers.studioList.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <a
                href="https://github.com/VanillaCoca/deepzeno"
                target="_blank"
                rel="noreferrer"
                className="arch-tier-link"
              >
                {copy.tiers.studioCta} <ArrowUpRight size={13} />
              </a>
            </div>
          </div>
        </section>

        {/* ── Single-Line Folio Footer ───────────────────────────────────── */}
        <footer className="arch-footer">
          <div className="arch-footer-left">
            <span className="arch-mark" aria-hidden="true">
              Z
            </span>
            <span>Zeno v2.1</span>
            <span className="arch-footer-muted">{copy.footerMuted}</span>
          </div>
          <div className="arch-footer-links">
            <Link href="/new">{copy.nav.create}</Link>
            <Link href={`/${demoSlug}`}>{copy.nav.demo}</Link>
            <a
              href={`/api/projects/${demoSlug}/brief`}
              target="_blank"
              rel="noreferrer"
            >
              DECISIONS.md
            </a>
            <a
              href="https://github.com/VanillaCoca/deepzeno"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}
