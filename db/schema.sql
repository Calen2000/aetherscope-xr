-- AetherScope XR — Neon PostgreSQL Schema
-- Idempotent DDL for users, commercial licenses, cloud-synced settings, and shareable kaleidoscope presets.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE,
  display_name TEXT,
  device_token TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS licenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  license_key TEXT UNIQUE NOT NULL,
  tier TEXT NOT NULL DEFAULT 'pro' CHECK (tier IN ('free', 'pro')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'refunded', 'expired')),
  provider TEXT NOT NULL DEFAULT 'direct' CHECK (provider IN ('stripe', 'lemonsqueezy', 'gumroad', 'direct', 'demo')),
  provider_receipt_id TEXT UNIQUE,
  purchaser_email TEXT,
  price_cents INTEGER NOT NULL DEFAULT 2000,
  activated_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_licenses_user_id ON licenses(user_id);
CREATE INDEX IF NOT EXISTS idx_licenses_status ON licenses(status);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  audio_sync_offset_ms INTEGER NOT NULL DEFAULT 0,
  max_rotation_speed REAL NOT NULL DEFAULT 2.5,
  comfort_vignette REAL NOT NULL DEFAULT 0.0,
  soft_pulse_guard BOOLEAN NOT NULL DEFAULT FALSE,
  zen_auto_hide BOOLEAN NOT NULL DEFAULT FALSE,
  quality_tier TEXT NOT NULL DEFAULT 'high' CHECK (quality_tier IN ('ultra', 'high', 'performance')),
  default_palette TEXT NOT NULL DEFAULT 'banff',
  default_pattern TEXT NOT NULL DEFAULT 'vortex',
  default_symmetry TEXT NOT NULL DEFAULT 'radial-8',
  intensity_curve TEXT NOT NULL DEFAULT 'balanced' CHECK (intensity_curve IN ('chill', 'balanced', 'hyper')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS saved_presets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  share_code TEXT UNIQUE NOT NULL,
  theme_id TEXT NOT NULL,
  chamber_id TEXT NOT NULL,
  symmetry_mode TEXT NOT NULL,
  folds INTEGER NOT NULL DEFAULT 8,
  intensity_curve TEXT NOT NULL DEFAULT 'balanced',
  custom_album_palette JSONB,
  config_json JSONB NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_saved_presets_user_id ON saved_presets(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_presets_share_code ON saved_presets(share_code);
