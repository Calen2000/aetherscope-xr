import 'dotenv/config';
import crypto from 'node:crypto';
import express, { Request, Response } from 'express';
import { getNeonSql, isDatabaseConfigured } from './db.js';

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
  configJson: Record<string, unknown>;
  isPublic: boolean;
  createdAt: string;
}

// Graceful in-memory store when DATABASE_URL is absent in local dev
const memUsers = new Map<string, StoredUser>();
const memSettings = new Map<string, StoredSettings>();
const memPresets = new Map<string, StoredPreset>();
const memPresetsByCode = new Map<string, StoredPreset>();

const SHARE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateShareCode(len = 6): string {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += SHARE_ALPHABET[bytes[i] % SHARE_ALPHABET.length];
  }
  return out;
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
  app.use(express.json({ limit: '1mb' }));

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

  // Create or resume lightweight device session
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
                 folds, intensity_curve, config_json, is_public, created_at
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
      const themeId = String(req.body?.themeId ?? 'banff').slice(0, 40);
      const chamberId = String(req.body?.chamberId ?? 'vortex').slice(0, 40);
      const symmetryMode = String(req.body?.symmetryMode ?? 'radial-8').slice(0, 40);
      const folds = Math.max(4, Math.min(18, Math.round(Number(req.body?.folds ?? 8))));
      const intensityCurve = String(req.body?.intensityCurve ?? 'balanced').slice(0, 20);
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
            folds, intensity_curve, config_json, is_public
          ) VALUES (
            ${user.id}, ${name}, ${shareCode}, ${themeId}, ${chamberId}, ${symmetryMode},
            ${folds}, ${intensityCurve}, ${JSON.stringify(configJson)}::jsonb, TRUE
          )
          RETURNING id, user_id, name, share_code, theme_id, chamber_id, symmetry_mode,
                    folds, intensity_curve, config_json, is_public, created_at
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
                 folds, intensity_curve, config_json, is_public, created_at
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
