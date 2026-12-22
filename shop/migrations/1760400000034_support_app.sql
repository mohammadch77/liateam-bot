-- Up Migration
-- Support App: Admin-created username/password operator accounts + Web Push & APK Push subscriptions + VAPID config.

CREATE TABLE IF NOT EXISTS support_operator_accounts (
  user_id       BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name  TEXT NOT NULL,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT support_operator_username_format CHECK (username ~ '^[a-z0-9._-]{3,40}$'),
  CONSTRAINT support_operator_display_len CHECK (char_length(display_name) BETWEEN 1 AND 80)
);

CREATE INDEX IF NOT EXISTS support_operator_accounts_active_idx
  ON support_operator_accounts (is_active) WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS chat_push_config (
  id                SMALLINT PRIMARY KEY CHECK (id = 1),
  vapid_public_key  TEXT NOT NULL,
  vapid_private_key TEXT NOT NULL,
  vapid_subject     TEXT NOT NULL DEFAULT 'mailto:support@avina.local',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_push_subscriptions (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint     TEXT NOT NULL UNIQUE,
  p256dh       TEXT NOT NULL,
  auth         TEXT NOT NULL,
  platform     TEXT NOT NULL DEFAULT 'web',
  user_agent   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chat_push_subscriptions_user_idx
  ON chat_push_subscriptions (user_id);

-- Down Migration
DROP TABLE IF EXISTS chat_push_subscriptions;
DROP TABLE IF EXISTS chat_push_config;
DROP TABLE IF EXISTS support_operator_accounts;
