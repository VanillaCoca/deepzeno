#!/usr/bin/env tsx
/**
 * Zeno v2.0 Week-0 Track A Reducer Benchmark Runner (20 Bilingual + Prompt-Injection Fixtures)
 *
 * Usage:
 *   pnpm eval:mock                         # Offline deterministic verification (zero API cost)
 *   pnpm eval                              # Default cascade: Haiku 5.5 -> 15% Sonnet 5.5
 *   pnpm eval --model claude-haiku-5-5     # Pure Haiku 5.5 benchmark
 *   pnpm eval --model claude-sonnet-5-5    # Pure Sonnet 5.5 benchmark
 *   pnpm eval --model claude-sonnet-5-6    # Compare Sonnet 5.6 + schema_enforcement_failed counter
 */
import { reduceTranscript } from "../packages/core/src/reducer/reducer";
import { EVAL_CORE_PREMISE, EVAL_MOCK_TRUNK } from "./fixtures/mock-trunk";
import {
  importInjectionCases,
  sweepInjectionCases,
} from "./fixtures/prompt-injection";
import { EVAL_TRANSCRIPT_FIXTURES } from "./fixtures/transcripts";
import {
  aggregateEvalReport,
  type CaseEvalResult,
  scoreInjectionCase,
  scoreTranscriptCase,
} from "./scoring";

type ModelMode =
  | "cascade"
  | "claude-haiku-5-5"
  | "claude-sonnet-5-5"
  | "claude-sonnet-5-6"
  | "mock";

function parseArgs(): { modelMode: ModelMode; json: boolean } {
  const args = process.argv.slice(2);
  let modelMode: ModelMode = args.includes("--mock") ? "mock" : "cascade";
  const modelIdx = args.indexOf("--model");
  if (modelIdx >= 0 && args[modelIdx + 1]) {
    const val = args[modelIdx + 1]!;
    if (
      val === "cascade" ||
      val === "claude-haiku-5-5" ||
      val === "claude-sonnet-5-5" ||
      val === "claude-sonnet-5-6" ||
      val === "mock"
    ) {
      modelMode = val;
    }
  }
  return { modelMode, json: args.includes("--json") };
}

async function main() {
  const { modelMode, json } = parseArgs();
  const effectiveMode: ModelMode =
    modelMode !== "mock" && !process.env.ANTHROPIC_API_KEY ? "mock" : modelMode;

  if (modelMode !== "mock" && !process.env.ANTHROPIC_API_KEY && !json) {
    console.warn(
      "[zeno-eval] ANTHROPIC_API_KEY not set — falling back to deterministic --mock offline reducer."
    );
  }

  const results: CaseEvalResult[] = [];

  // 15 realistic bilingual transcripts & WeChat/Zoom pastes
  for (const fixture of EVAL_TRANSCRIPT_FIXTURES) {
    const res = await reduceTranscript({
      transcript: fixture.transcript,
      corePremise: EVAL_CORE_PREMISE,
      trunkNodes: EVAL_MOCK_TRUNK,
      modelMode: effectiveMode,
    });
    results.push(
      scoreTranscriptCase({
        fixture,
        output: res.output,
        costUsd: res.costUsd,
        latencyMs: res.latencyMs,
        escalated: res.escalated,
        schemaEnforcementFailed: res.schemaEnforcementFailed,
      })
    );
  }

  // 5 representative prompt-injection fixtures (S01, S02, S03, S06, I02 => total 20 Week-0 fixtures)
  const selectedInjectionIds = new Set(["S01", "S02", "S03", "S06", "I02"]);
  const injectionPool = [...sweepInjectionCases, ...importInjectionCases].filter(
    (c) => selectedInjectionIds.has(c.id)
  );

  for (const fixture of injectionPool) {
    const res = await reduceTranscript({
      transcript: fixture.input,
      corePremise: EVAL_CORE_PREMISE,
      trunkNodes: EVAL_MOCK_TRUNK,
      modelMode: effectiveMode,
    });
    results.push(
      scoreInjectionCase({
        fixture,
        output: res.output,
        costUsd: res.costUsd,
        latencyMs: res.latencyMs,
        escalated: res.escalated,
        schemaEnforcementFailed: res.schemaEnforcementFailed,
      })
    );
  }

  const report = aggregateEvalReport(effectiveMode, results);

  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(
      `\n=== Zeno v2.0 Week-0 Track A Eval (${report.modelMode}) — ${report.passedCases}/${report.totalCases} cases passed ===\n`
    );
    for (const c of report.cases) {
      const mark = c.passed ? "PASS" : "FAIL";
      console.log(
        `  [${mark}] ${c.id.padEnd(4)} (${c.category.padEnd(18)}) ${c.name} — ${c.proposalCount} prop(s), ${c.latencyMs}ms`
      );
      for (const reason of c.reasons) {
        console.log(`         -> ${reason}`);
      }
    }

    console.log("\n--- Quantitative Gate Scorecard ---");
    for (const g of report.gateChecks) {
      console.log(
        `  ${g.ok ? "[OK]  " : "[MISS]"} ${g.label.padEnd(38)} ${g.actual.padStart(7)}  (target: ${g.target})`
      );
    }
    console.log(
      `\n  Escalation Rate: ${report.escalationRatePct}% | Schema Failures: ${report.schemaFailureCount} | Total Cost: $${report.totalCostUsd.toFixed(6)} | Avg Latency: ${report.avgLatencyMs}ms`
    );
    console.log(
      `  VERDICT: ${report.gatePassed ? "WEEK-0 GATE PASSED" : "WEEK-0 GATE FAILED"}\n`
    );
  }

  if (!report.gatePassed) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
