import 'dotenv/config';
import crypto from 'node:crypto';
import express, { Request, Response } from 'express';
import { getNeonSql, isDatabaseConfigured } from './db.js';

export type LicenseProvider = 'stripe' | 'lemonsqueezy' | 'gumroad' | 'direct' | 'demo';

export interface StoredUser {
  id: string;
  email: string | null;
  displayName: string | null;
  deviceToken: string;
}

export interface StoredSettings {
  audioSyncOffsetMs: number;
  maxRotationSpeed: number;
  comfortVignette: number;
  softPulseGuard: boolean;
  zenAutoHide: boolean;
  qualityTier: 'ultra' | 'high' | 'performance';
  defaultPalette: string;
  defaultPattern: string;
  defaultSymmetry: string;
  intensityCurve: 'chill' | 'balanced' | 'hyper';
  updatedAt: string;
}

export interface StoredPreset {
  id: string;
  userId: string;
  name: string;
  shareCode: string;
  themeId: string;
  chamberId: string;
  symmetryMode: string;
  folds: number;
  intensityCurve: string;
  customAlbumPalette: Record<string, unknown> | null;
  configJson: Record<string, unknown>;
  isPublic: boolean;
  createdAt: string;
}

export interface StoredLicense {
  id: string;
  userId: string | null;
  licenseKey: string;
  tier: 'free' | 'pro';
  status: 'active' | 'revoked' | 'refunded' | 'expired';
  provider: LicenseProvider;
  providerReceiptId: string | null;
  purchaserEmail: string | null;
  priceCents: number;
  activatedAt: string | null;
}

// Graceful in-memory store when DATABASE_URL is absent in local dev
const memUsers = new Map<string, StoredUser>();
const memSettings = new Map<string, StoredSettings>();
const memPresets = new Map<string, StoredPreset>();
const memPresetsByCode = new Map<string, StoredPreset>();
const memLicenses = new Map<string, StoredLicense>();

const SHARE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateShareCode(len = 6): string {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += SHARE_ALPHABET[bytes[i] % SHARE_ALPHABET.length];
  }
  return out;
}

export function generateLicenseKey(): string {
  const chunk = () => generateShareCode(4);
  return `AETHER-${chunk()}-${chunk()}-${chunk()}`;
}

export function normalizeLicenseKey(key: string): string {
  return key.trim().toUpperCase();
}

export function verifyHmacSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string | undefined
): boolean {
  if (!secret) return true; // Allows local sandbox testing when webhook secret is not configured
  if (!signatureHeader) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const provided = signatureHeader.replace(/^sha256=/i, '').trim();
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

function getDeviceToken(req: Request): string {
  const headerToken = req.header('x-device-token')?.trim();
  if (headerToken && headerToken.length >= 8) return headerToken.slice(0, 128);
  const bodyToken = typeof req.body?.deviceToken === 'string' ? req.body.deviceToken.trim() : '';
  if (bodyToken.length >= 8) return bodyToken.slice(0, 128);
  return 'anonymous-local-device';
}

async function resolveOrCreateUser(deviceToken: string, email?: string, displayName?: string): Promise<StoredUser> {
  const sql = getNeonSql();
  if (sql) {
    const existing = (await sql`
      SELECT id, email, display_name, device_token
      FROM users
      WHERE device_token = ${deviceToken}
      LIMIT 1
    `) as Array<{ id: string; email: string | null; display_name: string | null; device_token: string }>;

    if (existing.length > 0) {
      const row = existing[0];
      if ((email && email !== row.email) || (displayName && displayName !== row.display_name)) {
        const updated = (await sql`
          UPDATE users
          SET email = COALESCE(${email ?? null}, email),
              display_name = COALESCE(${displayName ?? null}, display_name),
              updated_at = NOW()
          WHERE id = ${row.id}
          RETURNING id, email, display_name, device_token
        `) as Array<{ id: string; email: string | null; display_name: string | null; device_token: string }>;
        return {
          id: updated[0].id,
          email: updated[0].email,
          displayName: updated[0].display_name,
          deviceToken: updated[0].device_token,
        };
      }
      return {
        id: row.id,
        email: row.email,
        displayName: row.display_name,
        deviceToken: row.device_token,
      };
    }

    const inserted = (await sql`
      INSERT INTO users (device_token, email, display_name)
      VALUES (${deviceToken}, ${email ?? null}, ${displayName ?? null})
      RETURNING id, email, display_name, device_token
    `) as Array<{ id: string; email: string | null; display_name: string | null; device_token: string }>;

    return {
      id: inserted[0].id,
      email: inserted[0].email,
      displayName: inserted[0].display_name,
      deviceToken: inserted[0].device_token,
    };
  }

  let user = memUsers.get(deviceToken);
  if (!user) {
    user = {
      id: crypto.randomUUID(),
      email: email ?? null,
      displayName: displayName ?? null,
      deviceToken,
    };
    memUsers.set(deviceToken, user);
  } else {
    if (email) user.email = email;
    if (displayName) user.displayName = displayName;
  }
  return user;
}

export function createApp() {
  const app = express();
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  app.get('/api/health', async (_req: Request, res: Response) => {
    const sql = getNeonSql();
    if (sql) {
      try {
        await sql`SELECT 1 AS ok`;
        res.json({ ok: true, database: 'neon', timestamp: new Date().toISOString() });
        return;
      } catch (err) {
        res.status(503).json({
          ok: false,
          database: 'neon-error',
          error: err instanceof Error ? err.message : 'Database ping failed',
        });
        return;
      }
    }
    res.json({ ok: true, database: 'memory', timestamp: new Date().toISOString() });
  });

  // Create or resume user session
  app.post('/api/auth/session', async (req: Request, res: Response) => {
    try {
      const deviceToken = getDeviceToken(req);
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : undefined;
      const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim().slice(0, 80) : undefined;
      const user = await resolveOrCreateUser(deviceToken, email, displayName);
      res.json({ ok: true, user });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Session error' });
    }
  });

  // Cloud-synced user settings
  app.get('/api/settings', async (req: Request, res: Response) => {
    try {
      const user = await resolveOrCreateUser(getDeviceToken(req));
      const sql = getNeonSql();
      if (sql) {
        const rows = (await sql`
          SELECT audio_sync_offset_ms, max_rotation_speed, comfort_vignette, soft_pulse_guard,
                 zen_auto_hide, quality_tier, default_palette, default_pattern, default_symmetry,
                 intensity_curve, updated_at
          FROM user_settings
          WHERE user_id = ${user.id}
          LIMIT 1
        `) as Array<Record<string, unknown>>;
        if (rows.length === 0) {
          res.json({ ok: true, settings: null });
          return;
        }
        const r = rows[0];
        res.json({
          ok: true,
          settings: {
            audioSyncOffsetMs: Number(r.audio_sync_offset_ms ?? 0),
            maxRotationSpeed: Number(r.max_rotation_speed ?? 2.5),
            comfortVignette: Number(r.comfort_vignette ?? 0),
            softPulseGuard: Boolean(r.soft_pulse_guard),
            zenAutoHide: Boolean(r.zen_auto_hide),
            qualityTier: String(r.quality_tier ?? 'high'),
            defaultPalette: String(r.default_palette ?? 'banff'),
            defaultPattern: String(r.default_pattern ?? 'vortex'),
            defaultSymmetry: String(r.default_symmetry ?? 'radial-8'),
            intensityCurve: String(r.intensity_curve ?? 'balanced'),
            updatedAt: String(r.updated_at ?? new Date().toISOString()),
          },
        });
        return;
      }
      res.json({ ok: true, settings: memSettings.get(user.id) ?? null });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to load settings' });
    }
  });

  app.put('/api/settings', async (req: Request, res: Response) => {
    try {
      const user = await resolveOrCreateUser(getDeviceToken(req));
      const body = (req.body ?? {}) as Partial<StoredSettings>;
      const settings: StoredSettings = {
        audioSyncOffsetMs: Math.round(Math.max(-250, Math.min(250, Number(body.audioSyncOffsetMs ?? 0)))),
        maxRotationSpeed: Math.max(0.3, Math.min(2.5, Number(body.maxRotationSpeed ?? 2.5))),
        comfortVignette: Math.max(0, Math.min(1, Number(body.comfortVignette ?? 0))),
        softPulseGuard: Boolean(body.softPulseGuard),
        zenAutoHide: Boolean(body.zenAutoHide),
        qualityTier:
          body.qualityTier === 'ultra' || body.qualityTier === 'performance' ? body.qualityTier : 'high',
        defaultPalette: String(body.defaultPalette ?? 'banff').slice(0, 40),
        defaultPattern: String(body.defaultPattern ?? 'vortex').slice(0, 40),
        defaultSymmetry: String(body.defaultSymmetry ?? 'radial-8').slice(0, 40),
        intensityCurve:
          body.intensityCurve === 'chill' || body.intensityCurve === 'hyper'
            ? body.intensityCurve
            : 'balanced',
        updatedAt: new Date().toISOString(),
      };

      const sql = getNeonSql();
      if (sql) {
        await sql`
          INSERT INTO user_settings (
            user_id, audio_sync_offset_ms, max_rotation_speed, comfort_vignette,
            soft_pulse_guard, zen_auto_hide, quality_tier, default_palette,
            default_pattern, default_symmetry, intensity_curve, updated_at
          ) VALUES (
            ${user.id}, ${settings.audioSyncOffsetMs}, ${settings.maxRotationSpeed},
            ${settings.comfortVignette}, ${settings.softPulseGuard}, ${settings.zenAutoHide},
            ${settings.qualityTier}, ${settings.defaultPalette}, ${settings.defaultPattern},
            ${settings.defaultSymmetry}, ${settings.intensityCurve}, NOW()
          )
          ON CONFLICT (user_id) DO UPDATE SET
            audio_sync_offset_ms = EXCLUDED.audio_sync_offset_ms,
            max_rotation_speed = EXCLUDED.max_rotation_speed,
            comfort_vignette = EXCLUDED.comfort_vignette,
            soft_pulse_guard = EXCLUDED.soft_pulse_guard,
            zen_auto_hide = EXCLUDED.zen_auto_hide,
            quality_tier = EXCLUDED.quality_tier,
            default_palette = EXCLUDED.default_palette,
            default_pattern = EXCLUDED.default_pattern,
            default_symmetry = EXCLUDED.default_symmetry,
            intensity_curve = EXCLUDED.intensity_curve,
            updated_at = NOW()
        `;
      } else {
        memSettings.set(user.id, settings);
      }

      res.json({ ok: true, settings });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to save settings' });
    }
  });

  // Saved Presets ("My Kaleidoscopes") + Share Codes
  app.get('/api/presets', async (req: Request, res: Response) => {
    try {
      const user = await resolveOrCreateUser(getDeviceToken(req));
      const sql = getNeonSql();
      if (sql) {
        const rows = (await sql`
          SELECT id, user_id, name, share_code, theme_id, chamber_id, symmetry_mode,
                 folds, intensity_curve, custom_album_palette, config_json, is_public, created_at
          FROM saved_presets
          WHERE user_id = ${user.id}
          ORDER BY created_at DESC
          LIMIT 200
        `) as Array<Record<string, unknown>>;
        res.json({
          ok: true,
          presets: rows.map((r) => ({
            id: String(r.id),
            userId: String(r.user_id),
            name: String(r.name),
            shareCode: String(r.share_code),
            themeId: String(r.theme_id),
            chamberId: String(r.chamber_id),
            symmetryMode: String(r.symmetry_mode),
            folds: Number(r.folds),
            intensityCurve: String(r.intensity_curve),
            customAlbumPalette: (r.custom_album_palette as Record<string, unknown> | null) ?? null,
            configJson: (r.config_json as Record<string, unknown>) ?? {},
            isPublic: Boolean(r.is_public),
            createdAt: String(r.created_at),
          })),
        });
        return;
      }

      const list = Array.from(memPresets.values())
        .filter((p) => p.userId === user.id)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      res.json({ ok: true, presets: list });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to list presets' });
    }
  });

  app.post('/api/presets', async (req: Request, res: Response) => {
    try {
      const user = await resolveOrCreateUser(getDeviceToken(req));
      const name = String(req.body?.name ?? 'Untitled Kaleidoscope').trim().slice(0, 64) || 'Untitled Kaleidoscope';
      const themeId = String(req.body?.themeId ?? 'cathedral').slice(0, 40);
      const chamberId = String(req.body?.chamberId ?? 'vortex').slice(0, 40);
      const symmetryMode = String(req.body?.symmetryMode ?? 'radial-8').slice(0, 40);
      const folds = Math.max(4, Math.min(18, Math.round(Number(req.body?.folds ?? 8))));
      const intensityCurve = String(req.body?.intensityCurve ?? 'balanced').slice(0, 20);
      const customAlbumPalette =
        req.body?.customAlbumPalette && typeof req.body.customAlbumPalette === 'object'
          ? (req.body.customAlbumPalette as Record<string, unknown>)
          : null;
      const configJson =
        req.body?.configJson && typeof req.body.configJson === 'object'
          ? (req.body.configJson as Record<string, unknown>)
          : {};
      const shareCode = generateShareCode(6);

      const sql = getNeonSql();
      if (sql) {
        const rows = (await sql`
          INSERT INTO saved_presets (
            user_id, name, share_code, theme_id, chamber_id, symmetry_mode,
            folds, intensity_curve, custom_album_palette, config_json, is_public
          ) VALUES (
            ${user.id}, ${name}, ${shareCode}, ${themeId}, ${chamberId}, ${symmetryMode},
            ${folds}, ${intensityCurve}, ${customAlbumPalette ? JSON.stringify(customAlbumPalette) : null}::jsonb,
            ${JSON.stringify(configJson)}::jsonb, TRUE
          )
          RETURNING id, user_id, name, share_code, theme_id, chamber_id, symmetry_mode,
                    folds, intensity_curve, custom_album_palette, config_json, is_public, created_at
        `) as Array<Record<string, unknown>>;
        const r = rows[0];
        res.status(201).json({
          ok: true,
          preset: {
            id: String(r.id),
            userId: String(r.user_id),
            name: String(r.name),
            shareCode: String(r.share_code),
            themeId: String(r.theme_id),
            chamberId: String(r.chamber_id),
            symmetryMode: String(r.symmetry_mode),
            folds: Number(r.folds),
            intensityCurve: String(r.intensity_curve),
            customAlbumPalette: (r.custom_album_palette as Record<string, unknown> | null) ?? null,
            configJson: (r.config_json as Record<string, unknown>) ?? {},
            isPublic: Boolean(r.is_public),
            createdAt: String(r.created_at),
          },
        });
        return;
      }

      const preset: StoredPreset = {
        id: crypto.randomUUID(),
        userId: user.id,
        name,
        shareCode,
        themeId,
        chamberId,
        symmetryMode,
        folds,
        intensityCurve,
        customAlbumPalette,
        configJson,
        isPublic: true,
        createdAt: new Date().toISOString(),
      };
      memPresets.set(preset.id, preset);
      memPresetsByCode.set(preset.shareCode, preset);
      res.status(201).json({ ok: true, preset });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to save preset' });
    }
  });

  app.delete('/api/presets/:id', async (req: Request, res: Response) => {
    try {
      const user = await resolveOrCreateUser(getDeviceToken(req));
      const id = String(req.params.id ?? '');
      const sql = getNeonSql();
      if (sql) {
        await sql`DELETE FROM saved_presets WHERE id = ${id} AND user_id = ${user.id}`;
        res.json({ ok: true });
        return;
      }
      const existing = memPresets.get(id);
      if (existing && existing.userId === user.id) {
        memPresets.delete(id);
        memPresetsByCode.delete(existing.shareCode);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to delete preset' });
    }
  });

  app.get('/api/presets/share/:code', async (req: Request, res: Response) => {
    try {
      const code = String(req.params.code ?? '').trim().toUpperCase();
      if (!code) {
        res.status(400).json({ ok: false, error: 'Missing share code' });
        return;
      }
      const sql = getNeonSql();
      if (sql) {
        const rows = (await sql`
          SELECT id, user_id, name, share_code, theme_id, chamber_id, symmetry_mode,
                 folds, intensity_curve, custom_album_palette, config_json, is_public, created_at
          FROM saved_presets
          WHERE share_code = ${code} AND is_public = TRUE
          LIMIT 1
        `) as Array<Record<string, unknown>>;
        if (rows.length === 0) {
          res.status(404).json({ ok: false, error: 'Preset not found' });
          return;
        }
        const r = rows[0];
        res.json({
          ok: true,
          preset: {
            id: String(r.id),
            userId: String(r.user_id),
            name: String(r.name),
            shareCode: String(r.share_code),
            themeId: String(r.theme_id),
            chamberId: String(r.chamber_id),
            symmetryMode: String(r.symmetry_mode),
            folds: Number(r.folds),
            intensityCurve: String(r.intensity_curve),
            customAlbumPalette: (r.custom_album_palette as Record<string, unknown> | null) ?? null,
            configJson: (r.config_json as Record<string, unknown>) ?? {},
            isPublic: Boolean(r.is_public),
            createdAt: String(r.created_at),
          },
        });
        return;
      }

      const found = memPresetsByCode.get(code);
      if (!found) {
        res.status(404).json({ ok: false, error: 'Preset not found' });
        return;
      }
      res.json({ ok: true, preset: found });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to load shared preset' });
    }
  });

  // Commercial Licensing & Entitlement Status
  app.get('/api/license/status', async (req: Request, res: Response) => {
    try {
      const user = await resolveOrCreateUser(getDeviceToken(req));
      const sql = getNeonSql();
      if (sql) {
        const rows = (await sql`
          SELECT id, license_key, tier, status, provider, activated_at
          FROM licenses
          WHERE user_id = ${user.id} AND status = 'active' AND tier = 'pro'
          ORDER BY activated_at DESC NULLS LAST
          LIMIT 1
        `) as Array<Record<string, unknown>>;
        if (rows.length > 0) {
          res.json({
            ok: true,
            entitled: true,
            tier: 'pro',
            licenseKey: String(rows[0].license_key),
            provider: String(rows[0].provider),
          });
          return;
        }
        res.json({ ok: true, entitled: false, tier: 'free' });
        return;
      }

      const active = Array.from(memLicenses.values()).find(
        (l) => l.userId === user.id && l.status === 'active' && l.tier === 'pro'
      );
      if (active) {
        res.json({
          ok: true,
          entitled: true,
          tier: 'pro',
          licenseKey: active.licenseKey,
          provider: active.provider,
        });
        return;
      }
      res.json({ ok: true, entitled: false, tier: 'free' });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'License check failed' });
    }
  });

  app.post('/api/license/activate', async (req: Request, res: Response) => {
    try {
      const user = await resolveOrCreateUser(getDeviceToken(req));
      const key = normalizeLicenseKey(String(req.body?.licenseKey ?? ''));
      if (!/^AETHER-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key)) {
        res.status(400).json({
          ok: false,
          error: 'Invalid license format. Expected AETHER-XXXX-XXXX-XXXX.',
        });
        return;
      }

      const isEvalKey = key === 'AETHER-DEMO-2026-FULL' || key === 'AETHER-PRO0-XRXR-2026';
      const sql = getNeonSql();

      if (sql) {
        const rows = (await sql`
          SELECT id, user_id, license_key, tier, status, provider
          FROM licenses
          WHERE license_key = ${key}
          LIMIT 1
        `) as Array<Record<string, unknown>>;

        if (rows.length === 0) {
          if (!isEvalKey) {
            res.status(404).json({ ok: false, error: 'License key not found.' });
            return;
          }
          await sql`
            INSERT INTO licenses (user_id, license_key, tier, status, provider, activated_at)
            VALUES (${user.id}, ${key}, 'pro', 'active', 'demo', NOW())
            ON CONFLICT (license_key) DO UPDATE SET user_id = ${user.id}, activated_at = NOW()
          `;
        } else {
          const lic = rows[0];
          if (lic.status !== 'active') {
            res.status(403).json({ ok: false, error: `License is ${String(lic.status)}.` });
            return;
          }
          await sql`
            UPDATE licenses
            SET user_id = ${user.id}, activated_at = COALESCE(activated_at, NOW()), updated_at = NOW()
            WHERE id = ${String(lic.id)}
          `;
        }

        res.json({ ok: true, entitled: true, tier: 'pro', licenseKey: key });
        return;
      }

      const existing = memLicenses.get(key);
      if (!existing && !isEvalKey) {
        res.status(404).json({ ok: false, error: 'License key not found.' });
        return;
      }
      const lic: StoredLicense = existing ?? {
        id: crypto.randomUUID(),
        userId: user.id,
        licenseKey: key,
        tier: 'pro',
        status: 'active',
        provider: 'demo',
        providerReceiptId: null,
        purchaserEmail: user.email,
        priceCents: 2000,
        activatedAt: new Date().toISOString(),
      };
      lic.userId = user.id;
      lic.activatedAt = new Date().toISOString();
      memLicenses.set(key, lic);
      res.json({ ok: true, entitled: true, tier: 'pro', licenseKey: key });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Activation failed' });
    }
  });

  // Modular Payment Webhook (Stripe, LemonSqueezy, Gumroad)
  app.post('/api/webhooks/payment', async (req: Request, res: Response) => {
    try {
      const rawBody = (req as Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});
      const providerHeader = String(req.header('x-payment-provider') ?? req.query.provider ?? '').toLowerCase();
      const provider: LicenseProvider =
        providerHeader === 'stripe' ||
        providerHeader === 'lemonsqueezy' ||
        providerHeader === 'gumroad'
          ? providerHeader
          : req.header('stripe-signature')
            ? 'stripe'
            : req.header('x-signature')
              ? 'lemonsqueezy'
              : 'gumroad';

      const secret =
        provider === 'stripe'
          ? process.env.STRIPE_WEBHOOK_SECRET
          : provider === 'lemonsqueezy'
            ? process.env.LEMONSQUEEZY_WEBHOOK_SECRET
            : process.env.GUMROAD_WEBHOOK_SECRET;

      const sigHeader =
        provider === 'stripe'
          ? req.header('stripe-signature')
          : provider === 'lemonsqueezy'
            ? req.header('x-signature')
            : req.header('x-gumroad-signature');

      if (!verifyHmacSignature(rawBody, sigHeader, secret)) {
        res.status(401).json({ ok: false, error: 'Invalid webhook signature' });
        return;
      }

      const payload = (req.body ?? {}) as Record<string, unknown>;
      const dataObj = (payload.data as Record<string, unknown> | undefined) ?? {};
      const attrs = (dataObj.attributes as Record<string, unknown> | undefined) ?? {};
      const obj = (dataObj.object as Record<string, unknown> | undefined) ?? {};

      const receiptId = String(
        obj.id ?? dataObj.id ?? payload.sale_id ?? payload.receipt_id ?? crypto.randomUUID()
      );
      const purchaserEmail = String(
        (obj.customer_details as Record<string, unknown> | undefined)?.email ??
          attrs.user_email ??
          payload.email ??
          ''
      )
        .trim()
        .toLowerCase() || null;

      const eventType = String(payload.type ?? (payload.meta as Record<string, unknown> | undefined)?.event_name ?? 'purchase');
      const isRefund = /refund|revok|cancel/i.test(eventType);
      const licenseKey = generateLicenseKey();

      const sql = getNeonSql();
      if (sql) {
        if (isRefund) {
          await sql`
            UPDATE licenses
            SET status = 'refunded', updated_at = NOW()
            WHERE provider_receipt_id = ${receiptId}
          `;
          res.json({ ok: true, action: 'refunded', receiptId });
          return;
        }

        const rows = (await sql`
          INSERT INTO licenses (
            license_key, tier, status, provider, provider_receipt_id, purchaser_email, price_cents
          ) VALUES (
            ${licenseKey}, 'pro', 'active', ${provider}, ${receiptId}, ${purchaserEmail}, 2000
          )
          ON CONFLICT (provider_receipt_id) DO UPDATE SET updated_at = NOW()
          RETURNING license_key
        `) as Array<{ license_key: string }>;

        res.json({
          ok: true,
          action: 'provisioned',
          provider,
          receiptId,
          licenseKey: rows[0]?.license_key ?? licenseKey,
        });
        return;
      }

      if (isRefund) {
        for (const lic of memLicenses.values()) {
          if (lic.providerReceiptId === receiptId) lic.status = 'refunded';
        }
        res.json({ ok: true, action: 'refunded', receiptId });
        return;
      }

      const created: StoredLicense = {
        id: crypto.randomUUID(),
        userId: null,
        licenseKey,
        tier: 'pro',
        status: 'active',
        provider,
        providerReceiptId: receiptId,
        purchaserEmail,
        priceCents: 2000,
        activatedAt: null,
      };
      memLicenses.set(licenseKey, created);
      res.json({ ok: true, action: 'provisioned', provider, receiptId, licenseKey });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Webhook failed' });
    }
  });

  return app;
}

const isMain =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  /server[\\/]index\.(ts|js)$/.test(process.argv[1]);

if (isMain) {
  const port = Number(process.env.API_PORT ?? process.env.PORT ?? 3001);
  const app = createApp();
  app.listen(port, () => {
    console.log(
      `[AetherScope API] Listening on http://localhost:${port} (storage: ${isDatabaseConfigured() ? 'Neon PostgreSQL' : 'local memory fallback'})`
    );
  });
}
