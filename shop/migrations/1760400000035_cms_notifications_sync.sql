-- Up Migration
-- 1) Editable CMS pages replacing all "Coming Soon" placeholders
-- 2) Real Back-in-Stock "Notify Me" subscriptions + Customer Notifications inbox
-- 3) SMS Newsletter subscribers

CREATE TABLE IF NOT EXISTS cms_pages (
  slug             TEXT PRIMARY KEY,
  group_key        TEXT NOT NULL DEFAULT 'company',
  title            TEXT NOT NULL,
  subtitle         TEXT NOT NULL DEFAULT '',
  body_html        TEXT NOT NULL,
  meta_title       TEXT NOT NULL DEFAULT '',
  meta_description TEXT NOT NULL DEFAULT '',
  updated_by       BIGINT REFERENCES users(id) ON DELETE SET NULL,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS stock_alerts (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id  INTEGER NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  notified_at TIMESTAMPTZ,
  UNIQUE (user_id, product_id)
);

CREATE INDEX IF NOT EXISTS stock_alerts_pending_idx
  ON stock_alerts (product_id) WHERE notified_at IS NULL;

CREATE TABLE IF NOT EXISTS user_notifications (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL DEFAULT 'back_in_stock',
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  link       TEXT,
  product_id INTEGER,
  is_read    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS user_notifications_user_unread_idx
  ON user_notifications (user_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  phone      TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Down Migration
DROP TABLE IF EXISTS newsletter_subscribers;
DROP TABLE IF EXISTS user_notifications;
DROP TABLE IF EXISTS stock_alerts;
DROP TABLE IF EXISTS cms_pages;
