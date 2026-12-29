"use client";

import { ArrowUpRight, Check, Copy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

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

const DEMOS: GuardrailDemo[] = [
  {
    id: "neo4j",
    index: "01",
    label: "Neo4j blocked",
    ruleId: "D-1",
    ruleState: "SETTLED · TECH",
    ruleText: "Single Supabase Postgres 16 store — zero Neo4j or pgvector.",
    quote: "Cut Neo4j and pgvector completely. Under 150 nodes fit whole in context.",
    wireLabel: "PreToolUse Hook",
    wireMetric: "1.9ms local",
    surface: "CLAUDE CODE / CURSOR",
    command: "$ pnpm add neo4j-driver pgvector",
    verdict: "INTERCEPTED BY D-1",
    detail: "Confirm override or run /zeno-sync to stage an explicit overturn.",
  },
  {
    id: "chat",
    index: "02",
    label: "Chat ruled out",
    ruleId: "D-12",
    ruleState: "RULED OUT · PRODUCT",
    ruleText: "No built-in multi-turn Web Chat, War Room, or @SecondOpinion.",
    quote: "Kill built-in Web Chat completely — stay headless where models already live.",
    wireLabel: "Conflict Check (⌘K)",
    wireMetric: "Bilingual · 0ms",
    surface: "ZENO CLI / OMNIBAR",
    command: '$ zeno check "Add built-in multi-turn Web Chat"',
    verdict: "CONFLICT · D-12",
    detail: "Revisit only if >=30% of paid teams request in-app deliberation.",
  },
  {
    id: "pivot",
    index: "03",
    label: "Overnight pivot",
    ruleId: "D-2",
    ruleState: "OVERTURNED · V15",
    ruleText: "Team Flat $29/mo (up to 5 members) + 14-day zero-card trial.",
    quote: "Never punish a founder for inviting a co-founder — flat $29/mo.",
    wireLabel: "SessionStart Sync",
    wireMetric: "ETag 304 · <250ms",
    surface: "WATERMARK RE-ENTRY",
    command: "$ claude   # Pulls .zeno/DECISIONS.md",
    verdict: "UNREAD · YOUR RULE D-2 CHANGED",
    detail: "Lin overturned $19/seat -> $29 flat. Run `zeno ack` once reviewed.",
  },
];

const CAPABILITIES = [
  {
    num: "01",
    spec: "MAX 3 ACTIVE BETS",
    title: "One-page ledger",
    body: "Core Premise and Settled Rules over three fixed columns: Active Bets with 1-step atomic Swap-In, Reality Checks, and Not Doing.",
  },
  {
    num: "02",
    spec: "0% INJECTION FP",
    title: "Zero migration",
    body: "Keep Claude.ai, WeChat, Claude Code, and Cursor. Stage via MCP 2026-07-28, /zeno-sync, or ⌘V paste — chatter filtered out.",
  },
  {
    num: "03",
    spec: "5s / 30s DUAL SPEED",
    title: "Redline review",
    body: "Sentence-level diffs, server-validated impacted cards, Then-vs-Now quotes, and 1-click forward revert. Never hard-locks a solo push.",
  },
  {
    num: "04",
    spec: "<5ms LOCAL HOOK",
    title: "IDE guardrails",
    body: "npx @zeno/init wires Claude Code and Cursor in one command. Pulls gitignored .zeno/DECISIONS.md with zero main-branch commits.",
  },
];

const REFUSALS = [
  {
    num: "×01",
    title: "No built-in chat",
    note: "Stay in Claude Max, ChatGPT Pro, and Cursor.",
  },
  {
    num: "×02",
    title: "No Day-1 BYOK wall",
    note: "14-day zero-card trial → Solo Free forever.",
  },
  {
    num: "×03",
    title: "No commits to main",
    note: "Local SessionStart pull, zero git log spam.",
  },
  {
    num: "×04",
    title: "No per-seat tax",
    note: "Flat team pricing for 2–5 founding partners.",
  },
];

export function LandingPage({ demoSlug }: { demoSlug: string }) {
  const [selectedId, setSelectedId] = useState(DEMOS[0]!.id);
  const [copied, setCopied] = useState(false);

  const active = DEMOS.find((d) => d.id === selectedId) ?? DEMOS[0]!;
  const initCmd = `npx @zeno/init --slug ${demoSlug}`;

  const copyInit = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(initCmd).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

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
            <span className="arch-rev">REV 2.0</span>
          </Link>

          <nav className="arch-nav-links" aria-label="Primary">
            <a href="#system">System</a>
            <a href="#boundaries">Boundaries</a>
            <a href="#pricing">Pricing</a>
            <a
              href="https://github.com/VanillaCoca/deepzeno"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
            <Link href={`/${demoSlug}`} className="arch-nav-btn">
              Live demo
              <ArrowUpRight size={13} />
            </Link>
          </nav>
        </header>

        {/* ── Hero: Asymmetric Swiss Folio + Precision Guardrail Instrument ─ */}
        <section className="arch-hero">
          <span className="arch-cross arch-cross-bl" aria-hidden="true" />
          <span className="arch-cross arch-cross-br" aria-hidden="true" />

          <div className="arch-hero-left">
            <div className="arch-folio">
              <span>FOLIO 01</span>
              <span className="arch-folio-sep" aria-hidden="true" />
              <span>FOR 2–5 PERSON AI FOUNDING TEAMS</span>
            </div>

            <h1 className="arch-h1">
              One <em className="arch-italic">quiet ledger</em> between
              founders and coding agents.
            </h1>

            <p className="arch-lead">
              Settle direction in Claude.ai and WeChat. Ship in Claude Code and
              Cursor. Zeno syncs ratified rules via MCP 2026-07-28 and catches
              drift locally before a single line is written.
            </p>

            <div className="arch-cta-row">
              <Link href={`/${demoSlug}`} className="arch-btn-primary">
                Explore live demo
                <ArrowUpRight size={14} />
              </Link>

              <button
                type="button"
                className="arch-btn-cli"
                onClick={copyInit}
                title="Copy CLI install command"
              >
                <code>{initCmd}</code>
                {copied ? <Check size={13} /> : <Copy size={13} />}
              </button>
            </div>

            <dl className="arch-specs">
              <div>
                <dt>INTERCEPT</dt>
                <dd>&lt;5ms local</dd>
              </div>
              <div>
                <dt>PROTOCOL</dt>
                <dd>MCP 2026-07-28</dd>
              </div>
              <div>
                <dt>PRECISION</dt>
                <dd>0% injection FP</dd>
              </div>
            </dl>
          </div>

          {/* Right Column: Precision Guardrail Instrument */}
          <div
            className="arch-instrument"
            aria-label="Interactive guardrail demonstration"
          >
            <div className="arch-inst-tabs" role="tablist">
              {DEMOS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active.id === item.id}
                  className={`arch-inst-tab ${active.id === item.id ? "is-active" : ""}`}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span className="arch-inst-idx">{item.index}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>

            <div className="arch-inst-stage">
              {/* Upper Slip: Ratified Decision */}
              <div key={`slip-${active.id}`} className="arch-slip arch-fade">
                <div className="arch-slip-meta">
                  <span className="arch-slip-id">
                    {active.ruleId} · {active.ruleState}
                  </span>
                  <span className="arch-slip-file">.zeno/DECISIONS.md</span>
                </div>
                <p className="arch-slip-title">{active.ruleText}</p>
                <p className="arch-slip-quote">“{active.quote}”</p>
              </div>

              {/* Precision Signal Wire */}
              <div className="arch-wire" aria-hidden="true">
                <div className="arch-wire-line" />
                <div className="arch-wire-pill">
                  <span className="arch-wire-pulse" />
                  <span>{active.wireLabel}</span>
                  <span className="arch-wire-dim">· {active.wireMetric}</span>
                </div>
                <div className="arch-wire-line" />
              </div>

              {/* Lower Plate: Matte Ink Hook Terminal */}
              <div key={`term-${active.id}`} className="arch-plate arch-fade">
                <div className="arch-plate-head">
                  <span>{active.surface}</span>
                  <span className="arch-plate-status">{active.verdict}</span>
                </div>
                <div className="arch-plate-cmd">{active.command}</div>
                <div className="arch-plate-detail">{active.detail}</div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Section 2: 2×2 Swiss Hairline Capability Grid ──────────────── */}
        <section id="system" className="arch-section">
          <span className="arch-cross arch-cross-bl" aria-hidden="true" />
          <span className="arch-cross arch-cross-br" aria-hidden="true" />

          <div className="arch-sec-head">
            <span className="arch-folio-tag">FOLIO 02 · ARCHITECTURE</span>
            <h2 className="arch-h2">
              Four primitives, built <em className="arch-italic">all the way</em>{" "}
              to the terminal.
            </h2>
          </div>

          <div className="arch-grid-2x2">
            {CAPABILITIES.map((cap) => (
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
            <span className="arch-dark-kicker">FOLIO 03 · RULED OUT BY DESIGN</span>
            <h2 className="arch-dark-h2">
              What Zeno <em className="arch-italic">refuses</em> to become.
            </h2>
          </div>

          <div className="arch-refusal-grid">
            {REFUSALS.map((r) => (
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
            <span className="arch-folio-tag">
              FOLIO 04 · FLAT TEAM PRICING · 14-DAY ZERO-CARD TRIAL
            </span>
            <h2 className="arch-h2">
              Never pay extra to invite a{" "}
              <em className="arch-italic">co-founder</em>.
            </h2>
          </div>

          <div className="arch-pricing-ledger">
            <div className="arch-tier">
              <div className="arch-tier-top">
                <span className="arch-tier-name">Solo</span>
                <span className="arch-tier-tag">AFTER TRIAL</span>
              </div>
              <div className="arch-tier-price">
                $0<span>/mo</span>
              </div>
              <p className="arch-tier-desc">
                Graceful automatic fallback with zero BYOK setup wall.
              </p>
              <ul className="arch-tier-list">
                <li>1 member · 1 project</li>
                <li>$0.30/mo platform AI pool</li>
                <li>Full SuperMap, MCP &amp; local hooks</li>
              </ul>
              <Link href={`/${demoSlug}`} className="arch-tier-link">
                Try live demo <ArrowUpRight size={13} />
              </Link>
            </div>

            <div className="arch-tier is-primary">
              <div className="arch-tier-top">
                <span className="arch-tier-name">Team Flat</span>
                <span className="arch-tier-tag is-solid">14D FREE TRIAL</span>
              </div>
              <div className="arch-tier-price">
                $29<span>/mo</span>
              </div>
              <p className="arch-tier-desc">
                $24/mo billed annually. Built for 2–5 person founding duos.
              </p>
              <ul className="arch-tier-list">
                <li>Up to 5 members · Unlimited projects</li>
                <li>$4.00/mo shared account AI pool</li>
                <li>Watermark re-entry, co-sign &amp; C3 triggers</li>
              </ul>
              <Link href={`/${demoSlug}`} className="arch-btn-primary arch-tier-cta">
                Start 14-day trial
                <ArrowUpRight size={14} />
              </Link>
            </div>

            <div className="arch-tier">
              <div className="arch-tier-top">
                <span className="arch-tier-name">Studio</span>
                <span className="arch-tier-tag">MULTI-POD</span>
              </div>
              <div className="arch-tier-price">
                $79<span>/mo</span>
              </div>
              <p className="arch-tier-desc">
                For product studios running parallel bets &amp; self-hosting.
              </p>
              <ul className="arch-tier-list">
                <li>Up to 15 members · Unlimited projects</li>
                <li>$12.00/mo shared account AI pool</li>
                <li>Docker / Cloud Run standalone ready</li>
              </ul>
              <a
                href="https://github.com/VanillaCoca/deepzeno"
                target="_blank"
                rel="noreferrer"
                className="arch-tier-link"
              >
                Self-host guide <ArrowUpRight size={13} />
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
            <span>Zeno v2.0</span>
            <span className="arch-footer-muted">· Open Core (AGPL-3.0)</span>
          </div>
          <div className="arch-footer-links">
            <Link href={`/${demoSlug}`}>Demo</Link>
            <a
              href={`/api/projects/${demoSlug}/brief`}
              target="_blank"
              rel="noreferrer"
            >
              DECISIONS.md
            </a>
            <a
              href={`/.well-known/oauth-protected-resource/api/mcp/${demoSlug}`}
              target="_blank"
              rel="noreferrer"
            >
              RFC 9728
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
