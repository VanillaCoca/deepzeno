-- Zeno v3 Live Decision Board storage table.
-- Non-colliding with any legacy v1/v2 tables (`projects`, `decisions`, etc.).
-- Created idempotently at runtime when POSTGRES_URL / DATABASE_URL is configured.

CREATE TABLE IF NOT EXISTS public.zeno_boards_v3 (
  slug TEXT PRIMARY KEY,
  invite_code TEXT UNIQUE NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_zeno_boards_v3_updated_at
  ON public.zeno_boards_v3 (updated_at DESC);
