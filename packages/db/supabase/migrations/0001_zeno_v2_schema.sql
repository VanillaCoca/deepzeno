-- ============================================================================
-- Zeno v2.0 Production Schema (Supabase / PostgreSQL 16+)
-- 8 Core Tables · Zero Graph DB · Zero pgvector · Zero Multi-Turn Chat Tables
-- Full Tenant-Safe Composite FKs · Optimistic Locking · Atomic Max-3 Swap-In
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ----------------------------------------------------------------------------
-- 1. Account-level Subscriptions & AI Pool Quotas (Creem MoR target)
-- ----------------------------------------------------------------------------
CREATE TABLE subscriptions (
  owner_user_id          UUID PRIMARY KEY,
  plan_tier              TEXT NOT NULL DEFAULT 'trial'
                           CHECK (plan_tier IN ('free', 'trial', 'team', 'studio')),
  trial_ends_at          TIMESTAMPTZ DEFAULT (now() + INTERVAL '14 days'),
  creem_customer_id      TEXT UNIQUE,
  creem_subscription_id  TEXT UNIQUE,
  status                 TEXT NOT NULL DEFAULT 'active'
                           CHECK (status IN ('active', 'past_due', 'canceled')),
  monthly_ai_cap_usd     NUMERIC(8, 2) NOT NULL DEFAULT 4.00,
  max_members_per_proj   INT NOT NULL DEFAULT 5,
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. Projects (trunk_version = optimistic lock + MCP ETag; next_node_seq = D-N)
-- ----------------------------------------------------------------------------
CREATE TABLE projects (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,48}$'),
  name              TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  core_premise      TEXT NOT NULL DEFAULT '' CHECK (length(core_premise) <= 600),
  trunk_version     BIGINT NOT NULL DEFAULT 1,
  next_node_seq     INT NOT NULL DEFAULT 1,
  billing_owner_id  UUID NOT NULL,
  webhook_url       TEXT CHECK (webhook_url IS NULL OR webhook_url ~ '^https?://'),
  created_by        UUID NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 3. Project Members & Deterministic Watermarks
-- ----------------------------------------------------------------------------
CREATE TABLE project_members (
  project_id               UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id                  UUID NOT NULL,
  role                     TEXT NOT NULL CHECK (role IN ('owner', 'member')),
  display_name             TEXT NOT NULL DEFAULT '',
  last_seen_trunk_version  BIGINT NOT NULL DEFAULT 0,
  last_seen_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  joined_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

CREATE INDEX idx_project_members_user ON project_members(user_id);

-- ----------------------------------------------------------------------------
-- 4. Committed Trunk Decision Nodes (NEVER holds staged proposals)
-- ----------------------------------------------------------------------------
CREATE TABLE decision_nodes (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id            UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  short_id              TEXT NOT NULL,
  status                TEXT NOT NULL CHECK (status IN (
                          'confirmed', 'active', 'validating', 'deferred', 'rejected', 'archived'
                        )),
  domain                TEXT NOT NULL DEFAULT 'product' CHECK (domain IN ('product', 'tech', 'gtm')),
  parent_bet_id         UUID,
  supersedes_id         UUID,
  title                 TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  rationale             TEXT NOT NULL CHECK (length(trim(rationale)) BETWEEN 1 AND 1200),
  scope                 TEXT CHECK (scope IS NULL OR length(scope) <= 280),
  revisit_trigger       TEXT CHECK (revisit_trigger IS NULL OR length(revisit_trigger) <= 400),
  validation_action     TEXT CHECK (validation_action IS NULL OR length(validation_action) <= 400),
  source_quote          TEXT CHECK (source_quote IS NULL OR length(source_quote) <= 800),
  source_surface        TEXT NOT NULL DEFAULT 'manual' CHECK (source_surface IN ('mcp', 'paste', 'manual')),
  source_ref            JSONB,
  evidence_count        INT NOT NULL DEFAULT 0,
  last_evidence_at      TIMESTAMPTZ,
  needs_review_flag     BOOLEAN NOT NULL DEFAULT false,
  committed_by          UUID NOT NULL,
  committed_at_version  BIGINT NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  search_text           TEXT GENERATED ALWAYS AS (
                          title || ' ' || rationale || ' ' || COALESCE(scope, '') || ' ' || COALESCE(revisit_trigger, '')
                        ) STORED,
  search_tsv            TSVECTOR GENERATED ALWAYS AS (
                          to_tsvector('english', title || ' ' || rationale || ' ' || COALESCE(scope, '') || ' ' || COALESCE(revisit_trigger, ''))
                        ) STORED,
  UNIQUE (project_id, id),
  UNIQUE (project_id, short_id),
  FOREIGN KEY (project_id, parent_bet_id)
    REFERENCES decision_nodes(project_id, id) ON DELETE SET NULL (parent_bet_id),
  FOREIGN KEY (project_id, supersedes_id)
    REFERENCES decision_nodes(project_id, id) ON DELETE SET NULL (supersedes_id),
  CONSTRAINT chk_no_self_ref       CHECK (parent_bet_id IS DISTINCT FROM id AND supersedes_id IS DISTINCT FROM id),
  CONSTRAINT chk_deferred_trigger  CHECK (status <> 'deferred'   OR length(trim(COALESCE(revisit_trigger, ''))) > 0),
  CONSTRAINT chk_rejected_quote    CHECK (status <> 'rejected'   OR source_surface = 'manual' OR length(trim(COALESCE(source_quote, ''))) > 0),
  CONSTRAINT chk_validating_action CHECK (status <> 'validating' OR length(trim(COALESCE(validation_action, ''))) > 0)
);

CREATE INDEX idx_nodes_project_status ON decision_nodes(project_id, status);
CREATE INDEX idx_nodes_project_active ON decision_nodes(project_id) WHERE status = 'active';
CREATE INDEX idx_nodes_parent_bet     ON decision_nodes(project_id, parent_bet_id) WHERE parent_bet_id IS NOT NULL;
CREATE INDEX idx_nodes_search_tsv     ON decision_nodes USING GIN (search_tsv);
CREATE INDEX idx_nodes_search_trgm    ON decision_nodes USING GIN (search_text gin_trgm_ops);

-- ----------------------------------------------------------------------------
-- 5. Concurrent Staged Proposals Queue (Redline Diff + Validated Impacts + Comments)
-- ----------------------------------------------------------------------------
CREATE TABLE decision_proposals (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id              UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  operation               TEXT NOT NULL CHECK (operation IN (
                            'CREATE', 'UPDATE', 'TRANSITION', 'OVERTURN', 'LOG_EVIDENCE', 'UPDATE_PREMISE'
                          )),
  target_node_id          UUID,
  proposed_target_status  TEXT CHECK (proposed_target_status IS NULL OR proposed_target_status IN (
                            'confirmed', 'active', 'validating', 'deferred', 'rejected', 'archived'
                          )),
  proposed_patch          JSONB NOT NULL,
  source_quote            TEXT NOT NULL CHECK (length(trim(source_quote)) BETWEEN 1 AND 1200),
  source_surface          TEXT NOT NULL CHECK (source_surface IN ('mcp', 'paste', 'manual')),
  source_ref              JSONB,
  conflict_node_ids       UUID[] NOT NULL DEFAULT '{}',
  impacted_nodes          JSONB NOT NULL DEFAULT '[]',
  comments                JSONB NOT NULL DEFAULT '[]',
  review_tier             TEXT NOT NULL DEFAULT 'fast_5s' CHECK (review_tier IN ('fast_5s', 'deliberate_30s')),
  review_status           TEXT NOT NULL DEFAULT 'pending' CHECK (review_status IN (
                            'pending', 'awaiting_cosign', 'accepted', 'dismissed', 'superseded'
                          )),
  base_trunk_version      BIGINT NOT NULL,
  content_hash            TEXT NOT NULL,
  proposed_by_user_id     UUID,
  reviewed_by_user_id     UUID,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at             TIMESTAMPTZ,
  FOREIGN KEY (project_id, target_node_id)
    REFERENCES decision_nodes(project_id, id) ON DELETE SET NULL (target_node_id)
);

CREATE INDEX idx_proposals_open ON decision_proposals(project_id, created_at DESC)
  WHERE review_status IN ('pending', 'awaiting_cosign');
CREATE UNIQUE INDEX idx_proposals_dedup ON decision_proposals(project_id, content_hash)
  WHERE review_status IN ('pending', 'awaiting_cosign');

-- ----------------------------------------------------------------------------
-- 6. Immutable Append-Only Decision Event Log (Nodes + Core Premise)
-- ----------------------------------------------------------------------------
CREATE TABLE decision_events (
  id                  BIGSERIAL PRIMARY KEY,
  project_id          UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  entity_type         TEXT NOT NULL CHECK (entity_type IN ('node', 'premise')),
  node_id             UUID REFERENCES decision_nodes(id) ON DELETE SET NULL,
  proposal_id         UUID REFERENCES decision_proposals(id) ON DELETE SET NULL,
  trunk_version       BIGINT NOT NULL,
  event_type          TEXT NOT NULL CHECK (event_type IN (
                        'COMMITTED_NEW', 'STATUS_TRANSITIONED', 'CONTENT_REFINED',
                        'OVERTURNED', 'EVIDENCE_LOGGED', 'REOPENED_BY_TRIGGER',
                        'PREMISE_UPDATED', 'ROLLED_BACK'
                      )),
  before_state        JSONB,
  after_state         JSONB NOT NULL,
  change_summary      TEXT NOT NULL CHECK (length(change_summary) <= 280),
  is_overturn         BOOLEAN NOT NULL DEFAULT false,
  overturned_user_id  UUID,
  actor_user_id       UUID NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_event_entity CHECK (
    (entity_type = 'premise' AND node_id IS NULL) OR (entity_type = 'node' AND node_id IS NOT NULL)
  )
);

CREATE INDEX idx_events_project_ver ON decision_events(project_id, trunk_version DESC);
CREATE INDEX idx_events_node_hist   ON decision_events(node_id, id DESC) WHERE node_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 7. Project API Keys (Local SessionStart Hooks & CI)
-- ----------------------------------------------------------------------------
CREATE TABLE api_keys (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id    UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL,
  key_hash      TEXT NOT NULL UNIQUE,
  key_prefix    TEXT NOT NULL,
  label         TEXT,
  last_used_at  TIMESTAMPTZ,
  revoked_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 8. Account-Level Append-Only USD Usage Ledger
-- ----------------------------------------------------------------------------
CREATE TABLE usage_ledger (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  billing_owner_id      UUID NOT NULL,
  actor_user_id         UUID NOT NULL,
  project_id            UUID REFERENCES projects(id) ON DELETE SET NULL,
  kind                  TEXT NOT NULL CHECK (kind IN ('reduce', 'paste', 'conflict_check', 'trigger_match', 'impact_scan')),
  funding_source        TEXT NOT NULL DEFAULT 'platform' CHECK (funding_source IN ('platform', 'byok')),
  billing_period        TEXT NOT NULL,
  model_id              TEXT NOT NULL,
  input_tokens          BIGINT NOT NULL DEFAULT 0,
  cache_read_tokens     BIGINT NOT NULL DEFAULT 0,
  cache_write_5m_tokens BIGINT NOT NULL DEFAULT 0,
  cache_write_1h_tokens BIGINT NOT NULL DEFAULT 0,
  output_tokens         BIGINT NOT NULL DEFAULT 0,
  metered_usd           NUMERIC(12, 6) NOT NULL DEFAULT 0,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_usage_owner_period ON usage_ledger(billing_owner_id, billing_period, funding_source);

-- ============================================================================
-- RLS Policies (Zero-Recursion, OAuth 2.1 aal1 Compatible)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_project_member(p_project_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM project_members
    WHERE project_id = p_project_id AND user_id = auth.uid()
  );
$$;

ALTER TABLE subscriptions      ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects           ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_members    ENABLE ROW LEVEL SECURITY;
ALTER TABLE decision_nodes     ENABLE ROW LEVEL SECURITY;
ALTER TABLE decision_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE decision_events    ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_keys           ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_ledger       ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner_read_subscriptions" ON subscriptions
  FOR SELECT USING (owner_user_id = auth.uid());
CREATE POLICY "members_read_projects" ON projects
  FOR SELECT USING (is_project_member(id));
CREATE POLICY "members_read_project_members" ON project_members
  FOR SELECT USING (is_project_member(project_id));
CREATE POLICY "members_read_nodes" ON decision_nodes
  FOR SELECT USING (is_project_member(project_id));
CREATE POLICY "members_rw_proposals" ON decision_proposals
  FOR ALL USING (is_project_member(project_id));
CREATE POLICY "members_read_events" ON decision_events
  FOR SELECT USING (is_project_member(project_id));
CREATE POLICY "members_rw_api_keys" ON api_keys
  FOR ALL USING (is_project_member(project_id));
CREATE POLICY "owner_read_usage" ON usage_ledger
  FOR SELECT USING (
    billing_owner_id = auth.uid()
    OR (project_id IS NOT NULL AND is_project_member(project_id))
  );

-- ============================================================================
-- Atomic PL/pgSQL RPC 1: commit_decision_proposal
-- ============================================================================
CREATE OR REPLACE FUNCTION public.commit_decision_proposal(
  p_proposal_id         UUID,
  p_expected_trunk_ver  BIGINT,
  p_actor_user_id       UUID,
  p_override_patch      JSONB   DEFAULT NULL,
  p_displace_node_id    UUID    DEFAULT NULL,
  p_displace_to_status  TEXT    DEFAULT 'deferred',
  p_displace_reason     TEXT    DEFAULT NULL,
  p_request_cosign_only BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prop        decision_proposals%ROWTYPE;
  v_proj        projects%ROWTYPE;
  v_target      decision_nodes%ROWTYPE;
  v_displaced   decision_nodes%ROWTYPE;
  v_patch       JSONB;
  v_new_ver     BIGINT;
  v_active_cnt  INT;
  v_target_st   TEXT;
  v_node_id     UUID;
  v_short_id    TEXT;
  v_is_overturn BOOLEAN := false;
  v_before      JSONB;
  v_after       JSONB;
  v_event_id    BIGINT;
BEGIN
  SELECT * INTO v_prop FROM decision_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF NOT FOUND OR v_prop.review_status NOT IN ('pending', 'awaiting_cosign') THEN
    RAISE EXCEPTION 'PROPOSAL_NOT_OPEN';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM project_members WHERE project_id = v_prop.project_id AND user_id = p_actor_user_id
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_NOT_MEMBER';
  END IF;

  IF p_request_cosign_only THEN
    UPDATE decision_proposals
    SET review_status = 'awaiting_cosign',
        proposed_patch = COALESCE(p_override_patch, proposed_patch)
    WHERE id = p_proposal_id;
    RETURN jsonb_build_object('status', 'awaiting_cosign', 'proposal_id', p_proposal_id);
  END IF;

  SELECT * INTO v_proj FROM projects WHERE id = v_prop.project_id FOR UPDATE;

  IF v_proj.trunk_version <> p_expected_trunk_ver THEN
    RAISE EXCEPTION 'TRUNK_CONFLICT'
      USING DETAIL = jsonb_build_object('current_trunk_version', v_proj.trunk_version)::TEXT;
  END IF;

  v_patch     := COALESCE(p_override_patch, v_prop.proposed_patch);
  v_new_ver   := v_proj.trunk_version + 1;
  v_target_st := COALESCE(v_patch->>'target_status', v_prop.proposed_target_status);

  IF v_prop.operation = 'UPDATE_PREMISE' THEN
    v_before := jsonb_build_object('core_premise', v_proj.core_premise);
    v_after  := jsonb_build_object('core_premise', v_patch->>'core_premise');

    UPDATE projects
    SET core_premise = v_patch->>'core_premise', trunk_version = v_new_ver, updated_at = now()
    WHERE id = v_proj.id;

    INSERT INTO decision_events(
      project_id, entity_type, node_id, proposal_id, trunk_version,
      event_type, before_state, after_state, change_summary, is_overturn, actor_user_id
    ) VALUES (
      v_proj.id, 'premise', NULL, v_prop.id, v_new_ver,
      'PREMISE_UPDATED', v_before, v_after,
      COALESCE(v_patch->>'change_summary', 'Updated project core premise'),
      true, p_actor_user_id
    ) RETURNING id INTO v_event_id;
  ELSE
    IF v_prop.target_node_id IS NOT NULL THEN
      SELECT * INTO v_target FROM decision_nodes WHERE id = v_prop.target_node_id FOR UPDATE;
    END IF;

    -- Atomic Max-3 Active Enforcement + 1-Step Swap-In
    IF v_target_st = 'active' AND (v_target.id IS NULL OR v_target.status <> 'active') THEN
      SELECT count(*) INTO v_active_cnt
      FROM decision_nodes WHERE project_id = v_proj.id AND status = 'active';

      IF v_active_cnt >= 3 THEN
        IF p_displace_node_id IS NULL THEN
          RAISE EXCEPTION 'ACTIVE_SLOTS_FULL'
            USING DETAIL = (
              SELECT jsonb_agg(jsonb_build_object('id', id, 'short_id', short_id, 'title', title))
              FROM decision_nodes WHERE project_id = v_proj.id AND status = 'active'
            )::TEXT;
        END IF;

        SELECT * INTO v_displaced FROM decision_nodes
        WHERE id = p_displace_node_id AND project_id = v_proj.id AND status = 'active' FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'DISPLACE_NODE_INVALID'; END IF;

        UPDATE decision_nodes
        SET status = p_displace_to_status,
            revisit_trigger = CASE
              WHEN p_displace_to_status = 'deferred'
              THEN COALESCE(NULLIF(trim(p_displace_reason), ''), revisit_trigger, 'Revisit after current active bets conclude')
              ELSE revisit_trigger
            END,
            rationale = CASE
              WHEN p_displace_to_status = 'rejected' AND NULLIF(trim(p_displace_reason), '') IS NOT NULL
              THEN p_displace_reason
              ELSE rationale
            END,
            source_surface = CASE
              WHEN p_displace_to_status = 'rejected' AND source_quote IS NULL
              THEN 'manual'
              ELSE source_surface
            END,
            committed_by = p_actor_user_id,
            committed_at_version = v_new_ver,
            updated_at = now()
        WHERE id = v_displaced.id;

        INSERT INTO decision_events(
          project_id, entity_type, node_id, proposal_id, trunk_version,
          event_type, before_state, after_state, change_summary, actor_user_id
        ) VALUES (
          v_proj.id, 'node', v_displaced.id, v_prop.id, v_new_ver,
          'STATUS_TRANSITIONED', to_jsonb(v_displaced),
          (SELECT to_jsonb(n) FROM decision_nodes n WHERE n.id = v_displaced.id),
          format('Swapped out %s -> %s to open active slot', v_displaced.short_id, p_displace_to_status),
          p_actor_user_id
        );
      END IF;
    END IF;

    IF v_prop.operation = 'CREATE' THEN
      v_short_id := 'D-' || v_proj.next_node_seq::TEXT;
      UPDATE projects SET next_node_seq = next_node_seq + 1, trunk_version = v_new_ver, updated_at = now()
      WHERE id = v_proj.id;

      INSERT INTO decision_nodes(
        project_id, short_id, status, domain, parent_bet_id,
        title, rationale, scope, revisit_trigger, validation_action,
        source_quote, source_surface, source_ref, committed_by, committed_at_version
      ) VALUES (
        v_proj.id, v_short_id, v_target_st,
        COALESCE(v_patch->>'domain', 'product'),
        NULLIF(v_patch->>'parent_bet_id', '')::UUID,
        v_patch->>'title', v_patch->>'rationale', v_patch->>'scope',
        v_patch->>'revisit_trigger', v_patch->>'validation_action',
        v_prop.source_quote, v_prop.source_surface, v_prop.source_ref,
        p_actor_user_id, v_new_ver
      ) RETURNING id INTO v_node_id;

      v_before := NULL;
      SELECT to_jsonb(n) INTO v_after FROM decision_nodes n WHERE n.id = v_node_id;
    ELSE
      v_node_id := v_target.id;
      v_before  := to_jsonb(v_target);
      v_is_overturn := (
        v_prop.operation = 'OVERTURN'
        OR v_target.status IN ('confirmed', 'rejected')
        OR array_length(v_prop.conflict_node_ids, 1) > 0
      );

      UPDATE projects SET trunk_version = v_new_ver, updated_at = now() WHERE id = v_proj.id;

      UPDATE decision_nodes
      SET status            = COALESCE(v_target_st, status),
          domain            = COALESCE(v_patch->>'domain', domain),
          title             = COALESCE(v_patch->>'title', title),
          rationale         = COALESCE(v_patch->>'rationale', rationale),
          scope             = COALESCE(v_patch->>'scope', scope),
          revisit_trigger   = COALESCE(v_patch->>'revisit_trigger', revisit_trigger),
          validation_action = COALESCE(v_patch->>'validation_action', validation_action),
          source_quote      = COALESCE(v_prop.source_quote, source_quote),
          evidence_count    = CASE WHEN v_prop.operation = 'LOG_EVIDENCE' THEN evidence_count + 1 ELSE evidence_count END,
          last_evidence_at  = CASE WHEN v_prop.operation = 'LOG_EVIDENCE' THEN now() ELSE last_evidence_at END,
          needs_review_flag = false,
          committed_by      = p_actor_user_id,
          committed_at_version = v_new_ver,
          updated_at        = now()
      WHERE id = v_node_id;

      -- Hybrid 4B Blast Radius: flag deterministic parent_bet children U validated impacted_nodes
      IF v_is_overturn THEN
        UPDATE decision_nodes SET needs_review_flag = true
        WHERE project_id = v_proj.id
          AND id <> v_node_id
          AND (
            parent_bet_id = v_node_id
            OR id IN (
              SELECT (elem->>'node_id')::UUID
              FROM jsonb_array_elements(v_prop.impacted_nodes) AS elem
              WHERE elem ? 'node_id'
            )
          );
      END IF;

      SELECT to_jsonb(n) INTO v_after FROM decision_nodes n WHERE n.id = v_node_id;
    END IF;

    INSERT INTO decision_events(
      project_id, entity_type, node_id, proposal_id, trunk_version, event_type,
      before_state, after_state, change_summary, is_overturn, overturned_user_id, actor_user_id
    ) VALUES (
      v_proj.id, 'node', v_node_id, v_prop.id, v_new_ver,
      CASE
        WHEN v_prop.operation = 'CREATE' THEN 'COMMITTED_NEW'
        WHEN v_prop.operation = 'LOG_EVIDENCE' THEN 'EVIDENCE_LOGGED'
        WHEN v_is_overturn THEN 'OVERTURNED'
        WHEN v_target.status <> (v_after->>'status') THEN 'STATUS_TRANSITIONED'
        ELSE 'CONTENT_REFINED'
      END,
      v_before, v_after,
      COALESCE(v_patch->>'change_summary', left(v_after->>'title', 160)),
      v_is_overturn,
      CASE WHEN v_is_overturn AND v_target.committed_by <> p_actor_user_id THEN v_target.committed_by ELSE NULL END,
      p_actor_user_id
    ) RETURNING id INTO v_event_id;
  END IF;

  UPDATE decision_proposals
  SET review_status = 'accepted', reviewed_by_user_id = p_actor_user_id, resolved_at = now()
  WHERE id = p_proposal_id;

  UPDATE project_members
  SET last_seen_trunk_version = v_new_ver, last_seen_at = now()
  WHERE project_id = v_proj.id AND user_id = p_actor_user_id
    AND last_seen_trunk_version >= v_proj.trunk_version;

  RETURN jsonb_build_object(
    'trunk_version', v_new_ver,
    'node_id', v_node_id,
    'event_id', v_event_id,
    'is_overturn', v_is_overturn
  );
END;
$$;

-- ============================================================================
-- Atomic PL/pgSQL RPC 2: commit_direct_node (5-Second Direct Human Entry)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.commit_direct_node(
  p_project_id          UUID,
  p_expected_trunk_ver  BIGINT,
  p_actor_user_id       UUID,
  p_payload             JSONB,
  p_displace_node_id    UUID    DEFAULT NULL,
  p_displace_to_status  TEXT    DEFAULT 'deferred',
  p_displace_reason     TEXT    DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_proj        projects%ROWTYPE;
  v_displaced   decision_nodes%ROWTYPE;
  v_new_ver     BIGINT;
  v_active_cnt  INT;
  v_status      TEXT := p_payload->>'status';
  v_node_id     UUID;
  v_short_id    TEXT;
  v_after       JSONB;
  v_event_id    BIGINT;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM project_members WHERE project_id = p_project_id AND user_id = p_actor_user_id
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_NOT_MEMBER';
  END IF;

  SELECT * INTO v_proj FROM projects WHERE id = p_project_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROJECT_NOT_FOUND'; END IF;

  IF v_proj.trunk_version <> p_expected_trunk_ver THEN
    RAISE EXCEPTION 'TRUNK_CONFLICT'
      USING DETAIL = jsonb_build_object('current_trunk_version', v_proj.trunk_version)::TEXT;
  END IF;

  v_new_ver := v_proj.trunk_version + 1;

  IF v_status = 'active' THEN
    SELECT count(*) INTO v_active_cnt
    FROM decision_nodes WHERE project_id = v_proj.id AND status = 'active';
    IF v_active_cnt >= 3 THEN
      IF p_displace_node_id IS NULL THEN
        RAISE EXCEPTION 'ACTIVE_SLOTS_FULL'
          USING DETAIL = (
            SELECT jsonb_agg(jsonb_build_object('id', id, 'short_id', short_id, 'title', title))
            FROM decision_nodes WHERE project_id = v_proj.id AND status = 'active'
          )::TEXT;
      END IF;
      SELECT * INTO v_displaced FROM decision_nodes
      WHERE id = p_displace_node_id AND project_id = v_proj.id AND status = 'active' FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'DISPLACE_NODE_INVALID'; END IF;

      UPDATE decision_nodes
      SET status = p_displace_to_status,
          revisit_trigger = CASE
            WHEN p_displace_to_status = 'deferred'
            THEN COALESCE(NULLIF(trim(p_displace_reason), ''), revisit_trigger, 'Revisit after current active bets conclude')
            ELSE revisit_trigger
          END,
          committed_by = p_actor_user_id,
          committed_at_version = v_new_ver,
          updated_at = now()
      WHERE id = v_displaced.id;

      INSERT INTO decision_events(
        project_id, entity_type, node_id, trunk_version,
        event_type, before_state, after_state, change_summary, actor_user_id
      ) VALUES (
        v_proj.id, 'node', v_displaced.id, v_new_ver,
        'STATUS_TRANSITIONED', to_jsonb(v_displaced),
        (SELECT to_jsonb(n) FROM decision_nodes n WHERE n.id = v_displaced.id),
        format('Swapped out %s -> %s to open active slot', v_displaced.short_id, p_displace_to_status),
        p_actor_user_id
      );
    END IF;
  END IF;

  v_short_id := 'D-' || v_proj.next_node_seq::TEXT;
  UPDATE projects SET next_node_seq = next_node_seq + 1, trunk_version = v_new_ver, updated_at = now()
  WHERE id = v_proj.id;

  INSERT INTO decision_nodes(
    project_id, short_id, status, domain, parent_bet_id,
    title, rationale, scope, revisit_trigger, validation_action,
    source_quote, source_surface, committed_by, committed_at_version
  ) VALUES (
    v_proj.id, v_short_id, v_status,
    COALESCE(p_payload->>'domain', 'product'),
    NULLIF(p_payload->>'parent_bet_id', '')::UUID,
    p_payload->>'title', p_payload->>'rationale', p_payload->>'scope',
    p_payload->>'revisit_trigger', p_payload->>'validation_action',
    NULLIF(trim(COALESCE(p_payload->>'source_quote', '')), ''),
    'manual', p_actor_user_id, v_new_ver
  ) RETURNING id INTO v_node_id;

  SELECT to_jsonb(n) INTO v_after FROM decision_nodes n WHERE n.id = v_node_id;

  INSERT INTO decision_events(
    project_id, entity_type, node_id, trunk_version, event_type,
    before_state, after_state, change_summary, actor_user_id
  ) VALUES (
    v_proj.id, 'node', v_node_id, v_new_ver, 'COMMITTED_NEW',
    NULL, v_after, left(v_after->>'title', 160), p_actor_user_id
  ) RETURNING id INTO v_event_id;

  UPDATE project_members
  SET last_seen_trunk_version = v_new_ver, last_seen_at = now()
  WHERE project_id = v_proj.id AND user_id = p_actor_user_id
    AND last_seen_trunk_version >= v_proj.trunk_version;

  RETURN jsonb_build_object(
    'trunk_version', v_new_ver,
    'node_id', v_node_id,
    'short_id', v_short_id,
    'event_id', v_event_id
  );
END;
$$;

-- ============================================================================
-- Atomic PL/pgSQL RPC 3: rollback_trunk_event (Forward-Compensating git revert)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rollback_trunk_event(
  p_event_id            BIGINT,
  p_expected_trunk_ver  BIGINT,
  p_actor_user_id       UUID,
  p_displace_node_id    UUID    DEFAULT NULL,
  p_displace_to_status  TEXT    DEFAULT 'deferred',
  p_displace_reason     TEXT    DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ev          decision_events%ROWTYPE;
  v_proj        projects%ROWTYPE;
  v_curr        decision_nodes%ROWTYPE;
  v_displaced   decision_nodes%ROWTYPE;
  v_new_ver     BIGINT;
  v_restore_st  TEXT;
  v_active_cnt  INT;
  v_after       JSONB;
  v_new_ev_id   BIGINT;
BEGIN
  SELECT * INTO v_ev FROM decision_events WHERE id = p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'EVENT_NOT_FOUND'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM project_members WHERE project_id = v_ev.project_id AND user_id = p_actor_user_id
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_NOT_MEMBER';
  END IF;

  SELECT * INTO v_proj FROM projects WHERE id = v_ev.project_id FOR UPDATE;
  IF v_proj.trunk_version <> p_expected_trunk_ver THEN
    RAISE EXCEPTION 'TRUNK_CONFLICT'
      USING DETAIL = jsonb_build_object('current_trunk_version', v_proj.trunk_version)::TEXT;
  END IF;

  v_new_ver := v_proj.trunk_version + 1;

  IF v_ev.entity_type = 'premise' THEN
    UPDATE projects
    SET core_premise = COALESCE(v_ev.before_state->>'core_premise', ''),
        trunk_version = v_new_ver,
        updated_at = now()
    WHERE id = v_proj.id;

    v_after := jsonb_build_object('core_premise', COALESCE(v_ev.before_state->>'core_premise', ''));
    INSERT INTO decision_events(
      project_id, entity_type, node_id, trunk_version, event_type,
      before_state, after_state, change_summary, actor_user_id
    ) VALUES (
      v_proj.id, 'premise', NULL, v_new_ver, 'ROLLED_BACK',
      jsonb_build_object('core_premise', v_proj.core_premise), v_after,
      format('Rolled back premise to pre-v%s', v_ev.trunk_version), p_actor_user_id
    ) RETURNING id INTO v_new_ev_id;
  ELSE
    SELECT * INTO v_curr FROM decision_nodes WHERE id = v_ev.node_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'NODE_NOT_FOUND'; END IF;

    v_restore_st := COALESCE(v_ev.before_state->>'status', 'archived');

    IF v_restore_st = 'active' AND v_curr.status <> 'active' THEN
      SELECT count(*) INTO v_active_cnt
      FROM decision_nodes WHERE project_id = v_proj.id AND status = 'active';
      IF v_active_cnt >= 3 THEN
        IF p_displace_node_id IS NULL THEN
          RAISE EXCEPTION 'ACTIVE_SLOTS_FULL';
        END IF;
        SELECT * INTO v_displaced FROM decision_nodes
        WHERE id = p_displace_node_id AND project_id = v_proj.id AND status = 'active' FOR UPDATE;
        UPDATE decision_nodes
        SET status = p_displace_to_status,
            revisit_trigger = CASE WHEN p_displace_to_status = 'deferred' THEN COALESCE(NULLIF(trim(p_displace_reason), ''), 'Revisit after rollback') ELSE revisit_trigger END,
            committed_by = p_actor_user_id,
            committed_at_version = v_new_ver,
            updated_at = now()
        WHERE id = v_displaced.id;
      END IF;
    END IF;

    UPDATE projects SET trunk_version = v_new_ver, updated_at = now() WHERE id = v_proj.id;

    IF v_ev.before_state IS NULL THEN
      -- Rolling back COMMITTED_NEW archives the node (never physically deletes history)
      UPDATE decision_nodes
      SET status = 'archived', committed_by = p_actor_user_id, committed_at_version = v_new_ver, updated_at = now()
      WHERE id = v_curr.id;
    ELSE
      UPDATE decision_nodes
      SET status            = v_restore_st,
          domain            = COALESCE(v_ev.before_state->>'domain', domain),
          title             = COALESCE(v_ev.before_state->>'title', title),
          rationale         = COALESCE(v_ev.before_state->>'rationale', rationale),
          scope             = v_ev.before_state->>'scope',
          revisit_trigger   = v_ev.before_state->>'revisit_trigger',
          validation_action = v_ev.before_state->>'validation_action',
          committed_by      = p_actor_user_id,
          committed_at_version = v_new_ver,
          updated_at        = now()
      WHERE id = v_curr.id;
    END IF;

    SELECT to_jsonb(n) INTO v_after FROM decision_nodes n WHERE n.id = v_curr.id;

    INSERT INTO decision_events(
      project_id, entity_type, node_id, trunk_version, event_type,
      before_state, after_state, change_summary, actor_user_id
    ) VALUES (
      v_proj.id, 'node', v_curr.id, v_new_ver, 'ROLLED_BACK',
      to_jsonb(v_curr), v_after,
      format('Rolled back %s (reverted v%s)', v_curr.short_id, v_ev.trunk_version),
      p_actor_user_id
    ) RETURNING id INTO v_new_ev_id;
  END IF;

  RETURN jsonb_build_object('trunk_version', v_new_ver, 'event_id', v_new_ev_id);
END;
$$;

-- ============================================================================
-- Atomic PL/pgSQL RPC 4: append_proposal_comment (Race-Free PR Comments)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.append_proposal_comment(
  p_proposal_id   UUID,
  p_actor_user_id UUID,
  p_display_name  TEXT,
  p_text          TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_project_id UUID;
  v_entry      JSONB;
  v_comments   JSONB;
BEGIN
  SELECT project_id INTO v_project_id FROM decision_proposals WHERE id = p_proposal_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROPOSAL_NOT_FOUND'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM project_members WHERE project_id = v_project_id AND user_id = p_actor_user_id
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_NOT_MEMBER';
  END IF;

  v_entry := jsonb_build_object(
    'id', gen_random_uuid(),
    'user_id', p_actor_user_id,
    'name', p_display_name,
    'text', left(trim(p_text), 400),
    'at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );

  UPDATE decision_proposals
  SET comments = comments || jsonb_build_array(v_entry)
  WHERE id = p_proposal_id
  RETURNING comments INTO v_comments;

  RETURN v_comments;
END;
$$;
