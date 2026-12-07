-- CRM module for Admin (Regular Customers & Affiliates + Sub-Customers) and Affiliate Member CRM

DO $$ BEGIN
  CREATE TYPE crm_stage AS ENUM ('lead', 'active', 'vip', 'at_risk', 'churned');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE crm_channel AS ENUM ('note', 'call', 'sms', 'chat', 'whatsapp');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. Admin CRM profile metadata per customer/affiliate
CREATE TABLE IF NOT EXISTS crm_customer_profiles (
  user_id           BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  stage             crm_stage NOT NULL DEFAULT 'active',
  tags              TEXT[] NOT NULL DEFAULT '{}',
  next_follow_up_at TIMESTAMPTZ,
  updated_by        BIGINT REFERENCES users(id) ON DELETE SET NULL,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Admin CRM interaction notes per customer/affiliate
CREATE TABLE IF NOT EXISTS crm_notes (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  channel        crm_channel NOT NULL DEFAULT 'note',
  body           TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS crm_notes_user_idx ON crm_notes (user_id, created_at DESC);

-- 3. Affiliate Member's private CRM profile per referred sub-customer
CREATE TABLE IF NOT EXISTS affiliate_crm_profiles (
  affiliate_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  customer_user_id  BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stage             crm_stage NOT NULL DEFAULT 'lead',
  tags              TEXT[] NOT NULL DEFAULT '{}',
  next_follow_up_at TIMESTAMPTZ,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (affiliate_user_id, customer_user_id)
);

-- 4. Affiliate Member's private CRM interaction notes per referred sub-customer
CREATE TABLE IF NOT EXISTS affiliate_crm_notes (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  affiliate_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  customer_user_id  BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel           crm_channel NOT NULL DEFAULT 'note',
  body              TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS affiliate_crm_notes_pair_idx
  ON affiliate_crm_notes (affiliate_user_id, customer_user_id, created_at DESC);
