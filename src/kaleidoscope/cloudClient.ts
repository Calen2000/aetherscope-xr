import {
  IntensityCurve,
  KaleidoscopeConfig,
  PaletteId,
  PatternMode,
  SymmetryFold,
  SymmetryModeId,
} from './math';

export interface SavedKaleidoscopePreset {
  id: string;
  name: string;
  shareCode: string;
  themeId: PaletteId;
  chamberId: PatternMode;
  symmetryMode: SymmetryModeId;
  folds: SymmetryFold;
  intensityCurve: IntensityCurve;
  configJson: Partial<KaleidoscopeConfig>;
  createdAt: string;
  syncedToCloud: boolean;
}

export interface CloudSettingsPayload {
  audioSyncOffsetMs: number;
  maxRotationSpeed: number;
  comfortVignette: number;
  softPulseGuard: boolean;
  zenAutoHide: boolean;
  qualityTier: KaleidoscopeConfig['qualityTier'];
  defaultPalette: PaletteId;
  defaultPattern: PatternMode;
  defaultSymmetry: SymmetryModeId;
  intensityCurve: IntensityCurve;
}

const DEVICE_TOKEN_KEY = 'aetherscope-xr-device-token-v1';
const LOCAL_PRESETS_KEY = 'aetherscope-xr-presets-v1';

export function getOrCreateDeviceToken(): string {
  try {
    const existing = localStorage.getItem(DEVICE_TOKEN_KEY);
    if (existing && existing.length >= 12) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `dev_${crypto.randomUUID().replace(/-/g, '')}`
        : `dev_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    localStorage.setItem(DEVICE_TOKEN_KEY, generated);
    return generated;
  } catch {
    return 'dev_ephemeral_session';
  }
}

const SHARE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function createLocalShareCode(len = 6): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += SHARE_CHARS[Math.floor(Math.random() * SHARE_CHARS.length)];
  }
  return out;
}

export function buildPresetShareUrl(shareCode: string, preset?: SavedKaleidoscopePreset): string {
  if (typeof window === 'undefined') return `?preset=${encodeURIComponent(shareCode)}`;
  const url = new URL(window.location.href);
  url.searchParams.set('preset', shareCode);
  if (preset && !preset.syncedToCloud) {
    const compact = {
      n: preset.name,
      p: preset.themeId,
      c: preset.chamberId,
      s: preset.symmetryMode,
      f: preset.folds,
      i: preset.intensityCurve,
      k: preset.configJson.seed,
      t: preset.configJson.twist,
      d: preset.configJson.depth,
      v: preset.configJson.speed,
    };
    try {
      const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(compact))));
      url.searchParams.set('pdat', encoded);
    } catch {
      // omit offline payload if encoding fails
    }
  } else {
    url.searchParams.delete('pdat');
  }
  return url.toString();
}

export function decodeOfflinePresetParam(encoded: string): Partial<SavedKaleidoscopePreset> | null {
  try {
    const jsonStr = decodeURIComponent(escape(atob(encoded)));
    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;
    const parsedFolds = (typeof parsed.f === 'number' ? parsed.f : 8) as SymmetryFold;
    return {
      name: typeof parsed.n === 'string' ? parsed.n : 'Shared Kaleidoscope',
      themeId: typeof parsed.p === 'string' ? (parsed.p as PaletteId) : 'banff',
      chamberId: typeof parsed.c === 'string' ? (parsed.c as PatternMode) : 'vortex',
      symmetryMode: typeof parsed.s === 'string' ? (parsed.s as SymmetryModeId) : 'radial-8',
      folds: parsedFolds,
      intensityCurve:
        parsed.i === 'chill' || parsed.i === 'hyper' ? parsed.i : 'balanced',
      configJson: {
        palette: typeof parsed.p === 'string' ? (parsed.p as PaletteId) : 'banff',
        pattern: typeof parsed.c === 'string' ? (parsed.c as PatternMode) : 'vortex',
        symmetryMode: typeof parsed.s === 'string' ? (parsed.s as SymmetryModeId) : 'radial-8',
        folds: parsedFolds,
        intensityCurve:
          parsed.i === 'chill' || parsed.i === 'hyper' ? parsed.i : 'balanced',
        seed: typeof parsed.k === 'number' ? parsed.k : undefined,
        twist: typeof parsed.t === 'number' ? parsed.t : undefined,
        depth: typeof parsed.d === 'number' ? parsed.d : undefined,
        speed: typeof parsed.v === 'number' ? parsed.v : undefined,
      },
    };
  } catch {
    return null;
  }
}

function readLocalPresets(): SavedKaleidoscopePreset[] {
  try {
    const raw = localStorage.getItem(LOCAL_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedKaleidoscopePreset[]) : [];
  } catch {
    return [];
  }
}

function writeLocalPresets(list: SavedKaleidoscopePreset[]): void {
  try {
    localStorage.setItem(LOCAL_PRESETS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T | null> {
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 3500);
    const res = await fetch(path, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-device-token': getOrCreateDeviceToken(),
        ...(init?.headers ?? {}),
      },
    });
    window.clearTimeout(timeout);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchCloudSettings(): Promise<CloudSettingsPayload | null> {
  const data = await apiFetch<{ ok: boolean; settings: CloudSettingsPayload | null }>('/api/settings');
  return data?.ok ? data.settings : null;
}

export async function pushCloudSettings(settings: CloudSettingsPayload): Promise<boolean> {
  const data = await apiFetch<{ ok: boolean }>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
  return Boolean(data?.ok);
}

export async function listPresets(): Promise<SavedKaleidoscopePreset[]> {
  const local = readLocalPresets();
  const data = await apiFetch<{ ok: boolean; presets: Array<Omit<SavedKaleidoscopePreset, 'syncedToCloud'>> }>(
    '/api/presets'
  );
  if (!data?.ok || !Array.isArray(data.presets)) {
    return local;
  }
  const cloudPresets: SavedKaleidoscopePreset[] = data.presets.map((p) => ({
    ...p,
    syncedToCloud: true,
  }));
  const seenCodes = new Set(cloudPresets.map((p) => p.shareCode));
  const merged = [...cloudPresets, ...local.filter((l) => !seenCodes.has(l.shareCode))];
  writeLocalPresets(merged);
  return merged;
}

export async function savePreset(
  name: string,
  config: KaleidoscopeConfig
): Promise<SavedKaleidoscopePreset> {
  const cleanName = name.trim().slice(0, 64) || 'My Kaleidoscope';
  const payload = {
    name: cleanName,
    themeId: config.palette,
    chamberId: config.pattern,
    symmetryMode: config.symmetryMode,
    folds: config.folds,
    intensityCurve: config.intensityCurve,
    configJson: {
      palette: config.palette,
      pattern: config.pattern,
      symmetryMode: config.symmetryMode,
      folds: config.folds,
      twist: config.twist,
      depth: config.depth,
      speed: config.speed,
      seed: config.seed,
      intensityCurve: config.intensityCurve,
      audioSyncOffsetMs: config.audioSyncOffsetMs,
    },
  };

  const cloud = await apiFetch<{ ok: boolean; preset: Omit<SavedKaleidoscopePreset, 'syncedToCloud'> }>(
    '/api/presets',
    { method: 'POST', body: JSON.stringify(payload) }
  );

  const preset: SavedKaleidoscopePreset = cloud?.ok && cloud.preset
    ? { ...cloud.preset, syncedToCloud: true }
    : {
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: cleanName,
        shareCode: createLocalShareCode(6),
        themeId: config.palette,
        chamberId: config.pattern,
        symmetryMode: config.symmetryMode,
        folds: config.folds,
        intensityCurve: config.intensityCurve,
        configJson: payload.configJson,
        createdAt: new Date().toISOString(),
        syncedToCloud: false,
      };

  const current = readLocalPresets();
  writeLocalPresets([preset, ...current.filter((p) => p.id !== preset.id)]);
  return preset;
}

export async function deletePreset(id: string): Promise<void> {
  const remaining = readLocalPresets().filter((p) => p.id !== id);
  writeLocalPresets(remaining);
  await apiFetch(`/api/presets/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function fetchSharedPreset(
  code: string,
  offlineParam?: string | null
): Promise<SavedKaleidoscopePreset | null> {
  const cleanCode = code.trim().toUpperCase();
  const localMatch = readLocalPresets().find((p) => p.shareCode.toUpperCase() === cleanCode);
  if (localMatch) return localMatch;

  const data = await apiFetch<{ ok: boolean; preset: Omit<SavedKaleidoscopePreset, 'syncedToCloud'> }>(
    `/api/presets/share/${encodeURIComponent(cleanCode)}`
  );
  if (data?.ok && data.preset) {
    return { ...data.preset, syncedToCloud: true };
  }

  if (offlineParam) {
    const decoded = decodeOfflinePresetParam(offlineParam);
    if (decoded) {
      return {
        id: `shared_${cleanCode}`,
        name: decoded.name ?? 'Shared Kaleidoscope',
        shareCode: cleanCode,
        themeId: decoded.themeId ?? 'banff',
        chamberId: decoded.chamberId ?? 'vortex',
        symmetryMode: decoded.symmetryMode ?? 'radial-8',
        folds: decoded.folds ?? 8,
        intensityCurve: decoded.intensityCurve ?? 'balanced',
        configJson: decoded.configJson ?? {},
        createdAt: new Date().toISOString(),
        syncedToCloud: false,
      };
    }
  }
  return null;
}
