import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  compileLocalConstraints,
  DEMO_PROJECT_SLUG,
  MemoryStore,
} from "@zeno/core";
import {
  evaluateLocalPreToolUse,
  formatSessionStartBanner,
  normalizeHookPayload,
} from "../src/normalizer";
import { scaffoldZenoWorkspace } from "../src/templates";

describe("@zeno/init hook payload normalizer (Claude Code + Cursor)", () => {
  it("normalizes Claude Code PascalCase & snake_case PreToolUse payloads", () => {
    const res = normalizeHookPayload({
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: { command: "pnpm add neo4j-driver" },
      cwd: "/tmp/repo",
      session_id: "sess-cc-1",
    });
    assert.equal(res.ide, "claude-code");
    assert.equal(res.event, "pre-tool-use");
    assert.equal(res.toolName, "Bash");
    assert.equal(res.command, "pnpm add neo4j-driver");
  });

  it("normalizes Cursor camelCase preToolUse payloads", () => {
    const res = normalizeHookPayload({
      hookEventName: "preToolUse",
      toolName: "shell",
      input: { command: "npm install pgvector" },
      workspace_roots: ["/tmp/cursor-repo"],
      sessionId: "sess-cur-2",
    });
    assert.equal(res.ide, "cursor");
    assert.equal(res.event, "pre-tool-use");
    assert.equal(res.toolName, "shell");
    assert.equal(res.cwd, "/tmp/cursor-repo");
    assert.equal(res.command, "npm install pgvector");
  });
});

describe("<5ms local PreToolUse guardrail fast-path", () => {
  it("intercepts installing ruled-out Neo4j / pgvector against D-1 under 5ms", async () => {
    const store = new MemoryStore(true);
    const bundle = await store.getProjectBundleBySlug(DEMO_PROJECT_SLUG);
    assert.ok(bundle);
    const localConstraints = compileLocalConstraints(bundle.project, bundle.nodes);

    const payload = normalizeHookPayload({
      hookEventName: "preToolUse",
      toolName: "shell",
      input: { command: "pnpm add neo4j-driver pgvector" },
    });

    const result = evaluateLocalPreToolUse(payload, localConstraints);
    assert.equal(result.triggered, true);
    assert.ok(result.matches.some((m) => m.constraint.short_id === "D-1"));
    assert.ok(
      result.latencyMs < 5,
      `Expected <5ms local check, got ${result.latencyMs}ms`
    );
  });

  it("stays silent on benign everyday commands", async () => {
    const store = new MemoryStore(true);
    const bundle = await store.getProjectBundleBySlug(DEMO_PROJECT_SLUG);
    assert.ok(bundle);
    const localConstraints = compileLocalConstraints(bundle.project, bundle.nodes);

    const payload = normalizeHookPayload({
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: { command: "git status && pnpm test" },
    });
    const result = evaluateLocalPreToolUse(payload, localConstraints);
    assert.equal(result.triggered, false);
    assert.ok(result.latencyMs < 5);
  });
});

describe("scaffoldZenoWorkspace & SessionStart banner", () => {
  it("scaffolds all Claude Code + Cursor files idempotently and gitignores .zeno/", () => {
    const dir = mkdtempSync(join(tmpdir(), "zeno-init-test-"));
    try {
      const first = scaffoldZenoWorkspace({
        cwd: dir,
        slug: "zeno-demo",
        apiBaseUrl: "http://localhost:3000",
      });
      assert.ok(existsSync(join(dir, ".zeno/config.json")));
      assert.ok(existsSync(join(dir, ".claude-plugin/plugin.json")));
      assert.ok(existsSync(join(dir, "hooks/hooks.json")));
      assert.ok(existsSync(join(dir, "skills/zeno-sync/SKILL.md")));
      assert.ok(existsSync(join(dir, ".cursor/hooks.json")));
      assert.ok(existsSync(join(dir, ".cursor/rules/zeno.mdc")));
      assert.ok(readFileSync(join(dir, ".gitignore"), "utf8").includes(".zeno/"));
      assert.ok(
        readFileSync(join(dir, "CLAUDE.md"), "utf8").includes("@.zeno/DECISIONS.md")
      );
      assert.ok(first.createdOrUpdated.length >= 7);

      // Second run must NOT duplicate lines in .gitignore or CLAUDE.md
      scaffoldZenoWorkspace({
        cwd: dir,
        slug: "zeno-demo",
        apiBaseUrl: "http://localhost:3000",
      });
      const gitignoreLines = readFileSync(join(dir, ".gitignore"), "utf8")
        .split("\n")
        .filter((l) => l.trim() === ".zeno/");
      assert.equal(gitignoreLines.length, 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("caps SessionStart Overturn Sync Banner at <=8 lines and includes zeno ack reminder", () => {
    const banner = formatSessionStartBanner({
      slug: "zeno-demo",
      trunkVersion: 15,
      overturns: [
        {
          short_id: "D-2",
          actor_name: "Lin (Product)",
          change_summary: "Overturned per-seat $19 -> Team Flat $29/mo",
          overturned_your_rule: true,
        },
      ],
      awaitingCosignCount: 1,
      pendingCount: 2,
      webUrl: "http://localhost:3000",
    });
    const lines = banner.split("\n");
    assert.ok(lines.length <= 8);
    assert.ok(banner.includes("YOUR RULE"));
    assert.ok(banner.includes("zeno ack"));
  });
});
