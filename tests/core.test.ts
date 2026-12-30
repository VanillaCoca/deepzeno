import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { DEMO_INVITE_CODE, DEMO_SLUG } from "../src/lib/demo-seed";
import { detectLangFromAcceptHeader, getCopy } from "../src/lib/i18n";
import { compileDecisionsMarkdown } from "../src/lib/markdown";
import { findConflictMatches, searchDecisions } from "../src/lib/search";
import {
  ensureActorForWrite,
  getSessionFromRequest,
  signSessionToken,
  verifySessionToken,
  verifySyncToken,
  ZENO_SESSION_COOKIE,
} from "../src/lib/session";
import { createLocalStore, getStore, resetStoreForTests } from "../src/lib/store";
import { isZenoError, type Actor } from "../src/lib/types";

const ALICE: Actor = { userId: "user-alice", displayName: "Alice · PM" };
const BOB: Actor = { userId: "user-bob", displayName: "Bob · Eng" };
const CAROL: Actor = { userId: "user-carol", displayName: "Carol · Design" };

describe("Zeno Core Store — Boards, Membership & Isolation", () => {
  it("seeds relatable demo board with 8 non-meta decisions and 3 members", async () => {
    const store = createLocalStore(null);
    const demo = await store.getBoard(DEMO_SLUG);
    assert.ok(demo, "demo board should auto-seed");
    assert.equal(demo.board.slug, DEMO_SLUG);
    assert.equal(demo.board.invite_code, DEMO_INVITE_CODE);
    assert.equal(demo.members.length, 3);
    assert.equal(demo.decisions.length, 8);
    assert.equal(demo.decisions.filter((d) => d.status === "open").length, 2);
    assert.equal(demo.decisions.filter((d) => d.status === "decided").length, 4);
    assert.equal(demo.decisions.filter((d) => d.status === "killed").length, 2);
    assert.ok(!demo.board.name.toLowerCase().includes("zeno"));
    assert.ok(demo.activities.length >= 4);
  });

  it("creates boards, deduplicates slugs, supports CJK names, and guards reserved slugs", async () => {
    const store = createLocalStore(null);

    const b1 = await store.createBoard({
      name: "Acme Launch",
      north_star: "Ship v1 to 50 teams",
      creator: ALICE,
    });
    assert.equal(b1.board.slug, "acme-launch");
    assert.equal(b1.members.length, 1);
    assert.equal(b1.members[0]?.role, "owner");

    const b2 = await store.createBoard({
      name: "Acme Launch",
      creator: ALICE,
    });
    assert.equal(b2.board.slug, "acme-launch-2");

    const bReserved = await store.createBoard({
      name: "demo",
      creator: ALICE,
    });
    assert.notEqual(bReserved.board.slug, "demo");

    const bCjk = await store.createBoard({
      name: "北极星发布计划",
      creator: ALICE,
    });
    assert.match(bCjk.board.slug, /^board-[a-f0-9]{6}$/);

    const byInvite = await store.getBoardByInviteCode(b1.board.invite_code);
    assert.ok(byInvite);
    assert.equal(byInvite.board.id, b1.board.id);
  });

  it("preserves owner role on rejoin and enforces strict membership isolation", async () => {
    const store = createLocalStore(null);

    const aliceBoard = await store.createBoard({
      name: "Secret Roadmap",
      creator: ALICE,
    });
    const slug = aliceBoard.board.slug;

    // Owner rejoins via own invite link -> role MUST stay "owner"
    const ownerRejoin = await store.joinBoard(
      aliceBoard.board.invite_code,
      ALICE.userId,
      "Alice · Founder",
    );
    assert.equal(ownerRejoin.member.role, "owner");
    assert.equal(ownerRejoin.member.display_name, "Alice · Founder");

    // Carol (non-member) lists boards -> ONLY sees demo, NEVER Alice's private board
    const carolBoards = await store.listBoardsForUser(CAROL.userId);
    assert.deepEqual(
      carolBoards.map((b) => b.slug),
      [DEMO_SLUG],
    );

    // Anonymous list -> ONLY sees demo
    const anonBoards = await store.listBoardsForUser(null);
    assert.deepEqual(
      anonBoards.map((b) => b.slug),
      [DEMO_SLUG],
    );

    // Carol (non-member) attempting to write on Alice's private board -> FORBIDDEN
    await assert.rejects(
      () => store.createDecisions(slug, CAROL, [{ title: "Unauthorized edit" }]),
      (err: unknown) => isZenoError(err) && err.code === "FORBIDDEN" && err.status === 403,
    );

    // Bob joins via invite code -> role is "member", sees both private board & demo
    const bobJoin = await store.joinBoard(aliceBoard.board.invite_code, BOB.userId, BOB.displayName);
    assert.equal(bobJoin.member.role, "member");

    const bobBoards = await store.listBoardsForUser(BOB.userId);
    const bobSlugs = bobBoards.map((b) => b.slug).sort();
    assert.deepEqual(bobSlugs, [DEMO_SLUG, slug].sort());

    // Bob can now write cleanly
    const created = await store.createDecisions(slug, BOB, [{ title: "Use Postgres" }]);
    assert.equal(created.created.length, 1);
  });

  it("persists local file state across fresh store instances", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "zeno-test-"));
    const dataFile = path.join(dir, "boards.json");
    try {
      const store1 = createLocalStore(dataFile);
      const created = await store1.createBoard({
        name: "Persisted Team",
        creator: ALICE,
        initial_decisions: [{ title: "Keep stack simple", status: "decided" }],
      });

      const store2 = createLocalStore(dataFile);
      const reloaded = await store2.getBoard(created.board.slug);
      assert.ok(reloaded);
      assert.equal(reloaded.board.name, "Persisted Team");
      assert.equal(reloaded.decisions.length, 1);
      assert.equal(reloaded.decisions[0]?.title, "Keep stack simple");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Zeno Core Store — Decisions, Bulk Add, Votes, Comments, Archive & Revert", () => {
  it("handles single & bulk create, inline update, status moves, archive + restore, and activity revert", async () => {
    const store = createLocalStore(null);
    const { board } = await store.createBoard({
      name: "Core Lifecycle",
      creator: ALICE,
    });
    const slug = board.slug;

    // Single create (empty rationale allowed!)
    const single = await store.createDecisions(slug, ALICE, [
      { title: "Launch web app first", status: "open" },
    ]);
    assert.equal(single.created.length, 1);
    assert.equal(single.created[0]?.seq, 1);
    assert.equal(single.created[0]?.rationale, "");

    // Bulk create (3 lines atomically)
    const bulk = await store.createDecisions(slug, ALICE, [
      { title: "Use Tailwind v4", status: "decided", category: "tech" },
      { title: "Skip native mobile app", status: "killed", revisit_when: "500 WAU" },
      { title: "Offer annual discount", status: "open", category: "gtm" },
    ]);
    assert.equal(bulk.created.length, 3);
    assert.deepEqual(
      bulk.created.map((d) => d.seq),
      [2, 3, 4],
    );

    const d1Id = single.created[0]!.id;

    // Inline update (title + rationale)
    const updated = await store.updateDecision(slug, d1Id, ALICE, {
      title: "Launch Web PWA first",
      rationale: "Ships daily with one team",
    });
    assert.equal(updated.decision.title, "Launch Web PWA first");
    assert.equal(updated.decision.rationale, "Ships daily with one team");

    // Status transitions: open -> decided -> killed -> open
    const movedDecided = await store.updateDecision(slug, d1Id, ALICE, { status: "decided" });
    assert.equal(movedDecided.decision.status, "decided");

    const movedKilled = await store.updateDecision(slug, d1Id, ALICE, { status: "killed" });
    assert.equal(movedKilled.decision.status, "killed");

    // Revert the last status move (killed -> decided)
    const afterMove = await store.getBoard(slug);
    const moveAct = afterMove!.activities[0]!;
    assert.equal(moveAct.action, "moved");
    const reverted = await store.revertActivity(slug, moveAct.id, ALICE);
    assert.equal(reverted.decision?.status, "decided");

    // Soft archive + Undo restore
    const archived = await store.archiveDecision(slug, d1Id, ALICE);
    assert.ok(archived.decision.archived_at !== null);

    // Editing an archived decision fails cleanly without corrupting board version
    const versionBeforeInvalid = archived.board.version;
    await assert.rejects(
      () => store.updateDecision(slug, d1Id, ALICE, { title: "Should fail" }),
      (err: unknown) => isZenoError(err) && err.code === "VALIDATION",
    );
    const checkAfterInvalid = await store.getBoard(slug);
    assert.equal(checkAfterInvalid?.board.version, versionBeforeInvalid);

    // Restore (Undo)
    const restored = await store.restoreDecision(slug, d1Id, ALICE);
    assert.equal(restored.decision.archived_at, null);

    // Board update + revert
    const renamed = await store.updateBoard(slug, ALICE, {
      name: "Core Lifecycle v2",
      north_star: "Zero friction",
    });
    assert.equal(renamed.board.name, "Core Lifecycle v2");
    const boardUpdateAct = renamed.activities[0]!;
    assert.equal(boardUpdateAct.action, "board_updated");
    const revertedBoard = await store.revertActivity(slug, boardUpdateAct.id, ALICE);
    assert.equal(revertedBoard.board.name, "Core Lifecycle");
    assert.equal(revertedBoard.board.north_star, "");
  });

  it("handles vote toggling, stance switching, comments, and AI sync-token proposals", async () => {
    const store = createLocalStore(null);
    const { board } = await store.createBoard({
      name: "Team Sync",
      creator: ALICE,
    });
    const slug = board.slug;
    await store.joinBoard(board.invite_code, BOB.userId, BOB.displayName);

    const { created } = await store.createDecisions(slug, ALICE, [
      { title: "Flat team pricing at $15", status: "open" },
    ]);
    const id = created[0]!.id;

    // Vote agree
    const v1 = await store.toggleVote(slug, id, ALICE, "agree");
    assert.equal(v1.decision.votes.length, 1);
    assert.equal(v1.decision.votes[0]?.stance, "agree");

    // Switch stance agree -> concern
    const v2 = await store.toggleVote(slug, id, ALICE, "concern");
    assert.equal(v2.decision.votes.length, 1);
    assert.equal(v2.decision.votes[0]?.stance, "concern");

    // Toggle same stance again -> removes vote
    const v3 = await store.toggleVote(slug, id, ALICE, "concern");
    assert.equal(v3.decision.votes.length, 0);

    // Bob votes agree and leaves a comment
    await store.toggleVote(slug, id, BOB, "agree");
    const commented = await store.addComment(slug, id, BOB, "Let's cap at 15 seats.");
    assert.equal(commented.decision.comments.length, 1);
    assert.equal(commented.decision.comments[0]?.text, "Let's cap at 15 seats.");

    // AI proposal via valid sync_token lands in "open" tagged "ai"
    const aiRes = await store.createDecisions(
      slug,
      { userId: "ai-claude", displayName: "Claude Code" },
      [{ title: "Cache ETag responses", status: "decided", rationale: "Saves tokens" }],
      { viaSyncToken: board.sync_token },
    );
    assert.equal(aiRes.created[0]?.status, "open");
    assert.equal(aiRes.created[0]?.source, "ai");

    // Bad sync_token rejected
    await assert.rejects(
      () =>
        store.createDecisions(
          slug,
          { userId: "ai-bad", displayName: "Bad Bot" },
          [{ title: "Injected rule" }],
          { viaSyncToken: "wrong-token" },
        ),
      (err: unknown) => isZenoError(err) && err.code === "FORBIDDEN",
    );
  });
});

describe("Bilingual Search, Conflict Radar & 3-Section DECISIONS.md", () => {
  it("searches EN word boundaries, prefixes, #seq, and CJK 2-char bigrams while excluding archived", async () => {
    const store = createLocalStore(null);
    const { board } = await store.createBoard({
      name: "Bilingual Test",
      creator: ALICE,
      initial_decisions: [
        {
          title: "Single Postgres database — no microservices",
          status: "decided",
          category: "tech",
          rationale: "Keeps ops boring",
        },
        {
          title: "不做企业私有化本地部署",
          status: "killed",
          category: "gtm",
          rationale: "小团队维护成本过高",
          revisit_when: "三个 20 万以上客户同时要求私有化部署",
        },
        {
          title: "Archived microservices note",
          status: "open",
        },
      ],
    });
    const full = (await store.getBoard(board.slug))!;
    const archivedTarget = full.decisions[2]!;
    await store.archiveDecision(board.slug, archivedTarget.id, ALICE);
    const latest = (await store.getBoard(board.slug))!;

    // EN word + prefix match
    const enHits = searchDecisions(latest.decisions, "micro");
    assert.equal(enHits.length, 1);
    assert.equal(enHits[0]?.decision.seq, 1);

    // #seq match
    const seqHits = searchDecisions(latest.decisions, "#02");
    assert.equal(seqHits.length, 1);
    assert.equal(seqHits[0]?.decision.seq, 2);

    // CJK bigram match
    const cjkHits = searchDecisions(latest.decisions, "私有化部署");
    assert.equal(cjkHits.length, 1);
    assert.equal(cjkHits[0]?.decision.seq, 2);

    // Conflict radar catches clashes against killed/decided items
    const conflicts = findConflictMatches(latest.decisions, "Add microservices for billing");
    assert.ok(conflicts.length >= 1);
    assert.equal(conflicts[0]?.decision.seq, 1);
  });

  it("compiles strict 3-section DECISIONS.md matching UI 1:1", async () => {
    const store = createLocalStore(null);
    const demo = (await store.getBoard(DEMO_SLUG))!;
    const md = compileDecisionsMarkdown(demo.board, demo.decisions);

    assert.ok(md.includes("# Northstar · Launch Plan — DECISIONS.md"));
    assert.ok(md.includes("## Decided"));
    assert.ok(md.includes("## Deciding (Open)"));
    assert.ok(md.includes("## Not Doing (Ruled Out)"));
    assert.ok(md.includes("**#01** [Product]"));
    assert.ok(md.includes("✓ 3 agree"));
    assert.ok(md.includes("⚠ 1 concern"));
    assert.ok(md.includes("Revisit only if:"));
    // Zero v1/v2 ghosts
    assert.ok(!md.includes("Active Bets"));
    assert.ok(!md.includes("Reality Checks"));
    assert.ok(!md.includes("Settled Rules"));
  });
});

describe("HMAC Session Signing, Verification & Tamper Rejection", () => {
  it("signs, verifies, extracts from request cookies, and rejects tampered tokens", () => {
    const token = signSessionToken(ALICE);
    const verified = verifySessionToken(token);
    assert.deepEqual(verified, ALICE);

    // Rejects tampered payload
    const [payload, sig] = token.split(".");
    const forgedPayload = Buffer.from(
      JSON.stringify({ u: "user-admin", n: "Admin", v: 3 }),
      "utf8",
    ).toString("base64url");
    assert.equal(verifySessionToken(`${forgedPayload}.${sig}`), null);

    // Rejects tampered signature
    const badSig = sig!.slice(0, -2) + (sig!.endsWith("aa") ? "bb" : "aa");
    assert.equal(verifySessionToken(`${payload}.${badSig}`), null);

    // Rejects malformed strings
    assert.equal(verifySessionToken(""), null);
    assert.equal(verifySessionToken("not-a-token"), null);
    assert.equal(verifySessionToken("a.b.c"), null);

    // Extracts from Cookie header and ignores spoofed X-Zeno-Actor header
    const req = new Request("https://app.deepzeno.ai/api/boards/demo", {
      headers: {
        cookie: `other=1; ${ZENO_SESSION_COOKIE}=${encodeURIComponent(token)}`,
        "x-zeno-actor": "spoofed-admin",
      },
    });
    assert.deepEqual(getSessionFromRequest(req), ALICE);

    const unsignedReq = new Request("https://app.deepzeno.ai/api/boards/demo", {
      headers: { "x-zeno-actor": "spoofed-admin" },
    });
    assert.equal(getSessionFromRequest(unsignedReq), null);

    // ensureActorForWrite mints a new guest actor cleanly (never 401 deadlock)
    const ensured = ensureActorForWrite(unsignedReq, "Jordan");
    assert.equal(ensured.isNew, true);
    assert.equal(ensured.actor.displayName, "Jordan");
    assert.ok(ensured.actor.userId.startsWith("u_"));

    // verifySyncToken constant-time check
    assert.equal(verifySyncToken({ slug: "acme", sync_token: "tok_123" }, "tok_123"), true);
    assert.equal(verifySyncToken({ slug: "acme", sync_token: "tok_123" }, "tok_124"), false);
    assert.equal(verifySyncToken({ slug: DEMO_SLUG, sync_token: "demo-sync" }, null), true);
  });

  it("detects language cleanly from Accept-Language header and serves EN/ZH copy", () => {
    assert.equal(detectLangFromAcceptHeader("zh-CN,zh;q=0.9,en;q=0.8"), "zh");
    assert.equal(detectLangFromAcceptHeader("en-US,en;q=0.9,zh;q=0.5"), "en");
    assert.equal(detectLangFromAcceptHeader(null), "en");
    assert.ok(getCopy("en").landing.heroTitle.length > 10);
    assert.ok(getCopy("zh").landing.heroTitle.length > 5);
  });
});

describe("3-Tier Runtime Resilience — Dummy Env Var Fallback", () => {
  it("gracefully falls back to local backend when dummy Postgres & Supabase env vars are set", async () => {
    const prevEnv = {
      POSTGRES_URL: process.env.POSTGRES_URL,
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
      ZENO_DATA_FILE: process.env.ZENO_DATA_FILE,
    };

    const dir = mkdtempSync(path.join(tmpdir(), "zeno-resilience-"));
    try {
      resetStoreForTests();
      process.env.POSTGRES_URL = "postgresql://dummy:dummy@127.0.0.1:1/nonexistent";
      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://dummy.invalid.supabase.co";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "dummy-service-role-key";
      process.env.ZENO_DATA_FILE = path.join(dir, "fallback.json");

      const store = getStore();
      const mode = await store.resolveBackendMode();
      assert.equal(mode, "local");
      assert.equal(store.getBackendMode(), "local");

      const demo = await store.getBoard(DEMO_SLUG);
      assert.ok(demo);
      assert.equal(demo.decisions.length, 8);

      const created = await store.createBoard({
        name: "Resilient Board",
        creator: ALICE,
      });
      assert.equal(created.board.slug, "resilient-board");
    } finally {
      resetStoreForTests();
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
