-- ============================================================================
-- Zeno v2.1 Additive Multiplayer Collaboration Migration
-- Adds shareable invite codes, per-decision team consensus (approvals) and
-- human discussion threads (comments), plus relaxed 1-line quick manual entry.
-- ============================================================================

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS invite_code text UNIQUE;

UPDATE projects
SET invite_code = substring(md5(id::text || slug) FROM 1 FOR 10)
WHERE invite_code IS NULL;

ALTER TABLE decision_nodes
  ADD COLUMN IF NOT EXISTS approvals jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS comments jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Allow 1-line quick manual entry without forcing a mandatory revisit_trigger or validation_action on day 1
ALTER TABLE decision_nodes DROP CONSTRAINT IF EXISTS chk_deferred_trigger;
ALTER TABLE decision_nodes
  ADD CONSTRAINT chk_deferred_trigger CHECK (
    status <> 'deferred'
    OR source_surface = 'manual'
    OR (revisit_trigger IS NOT NULL AND length(trim(revisit_trigger)) > 0)
  );

ALTER TABLE decision_nodes DROP CONSTRAINT IF EXISTS chk_validating_action;
ALTER TABLE decision_nodes
  ADD CONSTRAINT chk_validating_action CHECK (
    status <> 'validating'
    OR source_surface = 'manual'
    OR (validation_action IS NOT NULL AND length(trim(validation_action)) > 0)
  );
