export interface SpotifyTrackInfo {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumArtUrl: string;
  isPlaying: boolean;
  progressMs: number;
  durationMs: number;
  isDemo?: boolean;
}

export type SpotifyPlaybackAction = 'previous' | 'next' | 'play' | 'pause';

export interface SpotifyPollResult {
  status: 'playing' | 'paused' | 'idle' | 'unauthorized' | 'rate-limited' | 'error';
  track?: SpotifyTrackInfo;
  retryAfterSec?: number;
  message?: string;
}

export interface SpotifyControlResult {
  ok: boolean;
  premiumRequired?: boolean;
  unauthorized?: boolean;
  message?: string;
}

/**
 * Configure your Spotify Developer Client ID via `VITE_SPOTIFY_CLIENT_ID` in `.env`
 * (or replace the placeholder string below for local testing).
 * Redirect URI to whitelist in Spotify Developer Dashboard: `<your-app-origin>/auth-callback.html`
 */
export const SPOTIFY_CLIENT_ID: string =
  (import.meta.env?.VITE_SPOTIFY_CLIENT_ID as string | undefined)?.trim() || 'YOUR_SPOTIFY_CLIENT_ID';

const SPOTIFY_SCOPES = [
  'user-read-currently-playing',
  'user-read-playback-state',
  'user-modify-playback-state',
];

import { DEMO_CRIMSON_ART, DEMO_EMERALD_ART, DEMO_SOLARIS_ART } from './demoAlbumArt';

export const DEMO_SPOTIFY_TRACKS: SpotifyTrackInfo[] = [
  {
    id: 'demo-solaris-horizon',
    title: 'Solaris Horizon',
    artist: 'Aether Drift',
    album: 'Prismatic Dunes',
    albumArtUrl: DEMO_SOLARIS_ART,
    isPlaying: true,
    progressMs: 68000,
    durationMs: 222000,
    isDemo: true,
  },
  {
    id: 'demo-emerald-echo',
    title: 'Emerald Echo',
    artist: 'Prism Choir',
    album: 'Luminous Lagoon',
    albumArtUrl: DEMO_EMERALD_ART,
    isPlaying: true,
    progressMs: 42000,
    durationMs: 258000,
    isDemo: true,
  },
  {
    id: 'demo-crimson-velvet',
    title: 'Crimson Velvet',
    artist: 'Nocturne Glass',
    album: 'Cathedral Arcs',
    albumArtUrl: DEMO_CRIMSON_ART,
    isPlaying: true,
    progressMs: 91000,
    durationMs: 235000,
    isDemo: true,
  },
];

// Single-use PKCE state & access tokens are retained exclusively in memory (never localStorage/sessionStorage).
interface InMemoryPkceSession {
  state: string;
  codeVerifier: string;
  redirectUri: string;
  createdAt: number;
}

interface InMemoryTokenState {
  accessToken: string;
  refreshToken: string | null;
  expiresAtMs: number;
}

let pendingPkceSession: InMemoryPkceSession | null = null;
let tokenState: InMemoryTokenState | null = null;

export function isSpotifyConfigured(): boolean {
  return Boolean(SPOTIFY_CLIENT_ID && SPOTIFY_CLIENT_ID !== 'YOUR_SPOTIFY_CLIENT_ID');
}

export function getSpotifyRedirectUri(): string {
  if (typeof window === 'undefined') {
    return 'https://localhost:3000/auth-callback.html';
  }
  return `${window.location.origin}/auth-callback.html`;
}

export function hasSpotifyToken(): boolean {
  return Boolean(tokenState?.accessToken);
}

export function clearSpotifySession(): void {
  pendingPkceSession = null;
  tokenState = null;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomBase64Url(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

async function computeCodeChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toBase64Url(new Uint8Array(digest));
}

/**
 * Generates an ephemeral PKCE verifier + state pair and returns the Spotify authorization URL.
 */
export async function createSpotifyAuthorizeUrl(): Promise<{ url: string; state: string }> {
  const codeVerifier = randomBase64Url(48);
  const state = randomBase64Url(24);
  const redirectUri = getSpotifyRedirectUri();
  const codeChallenge = await computeCodeChallenge(codeVerifier);

  pendingPkceSession = {
    state,
    codeVerifier,
    redirectUri,
    createdAt: Date.now(),
  };

  const params = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUri,
    code_challenge_method: 'S256',
    code_challenge: codeChallenge,
    state,
    scope: SPOTIFY_SCOPES.join(' '),
  });

  return {
    url: `https://accounts.spotify.com/authorize?${params.toString()}`,
    state,
  };
}

/**
 * Exchanges an authorization code from the PKCE callback for an in-memory access token.
 */
export async function exchangeSpotifyCode(
  code: string,
  returnedState: string
): Promise<{ ok: boolean; error?: string }> {
  const pending = pendingPkceSession;
  if (!pending) {
    return { ok: false, error: 'Missing PKCE authorization session. Please try connecting again.' };
  }
  if (returnedState !== pending.state) {
    pendingPkceSession = null;
    return { ok: false, error: 'OAuth state mismatch. Please retry connecting Spotify.' };
  }
  // Consume single-use state immediately
  pendingPkceSession = null;

  try {
    const body = new URLSearchParams({
      client_id: SPOTIFY_CLIENT_ID,
      grant_type: 'authorization_code',
      code,
      redirect_uri: pending.redirectUri,
      code_verifier: pending.codeVerifier,
    });

    const resp = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      return { ok: false, error: `Spotify token exchange failed (${resp.status})${text ? `: ${text.slice(0, 120)}` : ''}` };
    }

    const json = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };

    if (!json.access_token) {
      return { ok: false, error: 'Spotify did not return an access token.' };
    }

    tokenState = {
      accessToken: json.access_token,
      refreshToken: json.refresh_token ?? null,
      expiresAtMs: Date.now() + Math.max(60, (json.expires_in ?? 3600) - 60) * 1000,
    };

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error during Spotify sign-in.',
    };
  }
}

async function ensureValidAccessToken(): Promise<string | null> {
  if (!tokenState) return null;
  if (Date.now() < tokenState.expiresAtMs) {
    return tokenState.accessToken;
  }

  if (!tokenState.refreshToken) {
    tokenState = null;
    return null;
  }

  try {
    const body = new URLSearchParams({
      client_id: SPOTIFY_CLIENT_ID,
      grant_type: 'refresh_token',
      refresh_token: tokenState.refreshToken,
    });

    const resp = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });

    if (!resp.ok) {
      tokenState = null;
      return null;
    }

    const json = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };

    if (!json.access_token) {
      tokenState = null;
      return null;
    }

    tokenState = {
      accessToken: json.access_token,
      refreshToken: json.refresh_token ?? tokenState.refreshToken,
      expiresAtMs: Date.now() + Math.max(60, (json.expires_in ?? 3600) - 60) * 1000,
    };
    return tokenState.accessToken;
  } catch {
    return null;
  }
}

/**
 * Polls `/v1/me/player/currently-playing` cleanly.
 */
export async function fetchCurrentlyPlaying(): Promise<SpotifyPollResult> {
  const token = await ensureValidAccessToken();
  if (!token) {
    return { status: 'unauthorized', message: 'Spotify session expired' };
  }

  try {
    const resp = await fetch('https://api.spotify.com/v1/me/player/currently-playing', {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (resp.status === 204) {
      return { status: 'idle', message: 'Nothing playing on Spotify right now' };
    }

    if (resp.status === 401) {
      tokenState = null;
      return { status: 'unauthorized', message: 'Spotify authorization expired' };
    }

    if (resp.status === 429) {
      const retryHeader = resp.headers.get('Retry-After');
      const retryAfterSec = retryHeader ? Math.max(4, parseInt(retryHeader, 10) || 6) : 6;
      return { status: 'rate-limited', retryAfterSec };
    }

    if (!resp.ok) {
      return { status: 'error', message: `Spotify API returned ${resp.status}` };
    }

    const payload = (await resp.json()) as {
      is_playing?: boolean;
      progress_ms?: number;
      currently_playing_type?: string;
      item?: {
        id?: string;
        name?: string;
        duration_ms?: number;
        artists?: Array<{ name?: string }>;
        album?: {
          name?: string;
          images?: Array<{ url?: string; width?: number }>;
        };
      } | null;
    };

    const item = payload.item;
    if (!item || !item.id || !item.name) {
      return { status: 'idle', message: 'Waiting for track metadata' };
    }

    const images = item.album?.images ?? [];
    const sortedImages = [...images].sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
    const albumArtUrl = sortedImages[0]?.url ?? '';
    const artist = (item.artists ?? [])
      .map((a) => a.name)
      .filter(Boolean)
      .join(', ');

    const track: SpotifyTrackInfo = {
      id: item.id,
      title: item.name,
      artist: artist || 'Unknown Artist',
      album: item.album?.name ?? '',
      albumArtUrl,
      isPlaying: Boolean(payload.is_playing),
      progressMs: payload.progress_ms ?? 0,
      durationMs: item.duration_ms ?? 0,
      isDemo: false,
    };

    return {
      status: track.isPlaying ? 'playing' : 'paused',
      track,
    };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Unable to reach Spotify',
    };
  }
}

/**
 * Triggers playback transport (`previous`, `next`, `play`, `pause`) for Spotify Premium accounts.
 * Gracefully identifies 403 Free-tier restrictions so the UI switches to display-only mode.
 */
export async function controlSpotifyPlayback(action: SpotifyPlaybackAction): Promise<SpotifyControlResult> {
  const token = await ensureValidAccessToken();
  if (!token) {
    return { ok: false, unauthorized: true, message: 'Connect Spotify to control playback' };
  }

  const endpointMap: Record<SpotifyPlaybackAction, { method: 'POST' | 'PUT'; path: string }> = {
    previous: { method: 'POST', path: '/v1/me/player/previous' },
    next: { method: 'POST', path: '/v1/me/player/next' },
    play: { method: 'PUT', path: '/v1/me/player/play' },
    pause: { method: 'PUT', path: '/v1/me/player/pause' },
  };

  const spec = endpointMap[action];

  try {
    const resp = await fetch(`https://api.spotify.com${spec.path}`, {
      method: spec.method,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (resp.status === 401) {
      tokenState = null;
      return { ok: false, unauthorized: true, message: 'Spotify session expired' };
    }

    if (resp.status === 403) {
      return {
        ok: false,
        premiumRequired: true,
        message: 'Spotify Premium required for playback controls — display-only sync active',
      };
    }

    if (!resp.ok && resp.status !== 204) {
      return { ok: false, message: `Playback command returned ${resp.status}` };
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Playback request failed' };
  }
}
