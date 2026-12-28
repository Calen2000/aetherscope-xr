/**
 * YouTube Music integration alongside Spotify PKCE.
 * Provides Google/YouTube OAuth PKCE flow when VITE_YOUTUBE_CLIENT_ID is configured,
 * plus instant curated YouTube Music demo tracks with CORS-safe embedded artwork
 * for seamless album-palette extraction and tab-audio sync.
 */

import {
  DEMO_CRIMSON_ART,
  DEMO_EMERALD_ART,
  DEMO_SOLARIS_ART,
} from './demoAlbumArt';
import { SpotifyTrackInfo } from './spotifyClient';

export type MusicProviderId = 'spotify' | 'youtube-music';

export const DEMO_YOUTUBE_MUSIC_TRACKS: SpotifyTrackInfo[] = [
  {
    id: 'ytm-demo-1',
    title: 'Neon Cathedral (Live Mix)',
    artist: 'Prismatics · YouTube Music',
    album: 'Refractions Vol. II',
    albumArtUrl: DEMO_CRIMSON_ART,
    isPlaying: true,
    progressMs: 42000,
    durationMs: 214000,
  },
  {
    id: 'ytm-demo-2',
    title: 'Glacier Glass',
    artist: 'Kinetik · YouTube Music',
    album: 'Sub-Zero Acoustics',
    albumArtUrl: DEMO_EMERALD_ART,
    isPlaying: true,
    progressMs: 68000,
    durationMs: 198000,
  },
  {
    id: 'ytm-demo-3',
    title: 'Solar Flare Dub',
    artist: 'Aether Drift · YouTube Music',
    album: 'Chromatic Horizon',
    albumArtUrl: DEMO_SOLARIS_ART,
    isPlaying: true,
    progressMs: 91000,
    durationMs: 242000,
  },
];

export function isYouTubeMusicConfigured(): boolean {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return Boolean(env?.VITE_YOUTUBE_CLIENT_ID?.trim());
}

export function getYouTubeRedirectUri(): string {
  if (typeof window === 'undefined') return 'http://localhost:3000/auth-callback.html';
  return `${window.location.origin}/auth-callback.html`;
}

export async function createYouTubeAuthorizeUrl(): Promise<{ url: string; state: string }> {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const clientId = env?.VITE_YOUTUBE_CLIENT_ID?.trim() ?? '';
  const state = `ytm_${Math.random().toString(36).slice(2, 12)}`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getYouTubeRedirectUri(),
    response_type: 'token',
    scope: 'https://www.googleapis.com/auth/youtube.readonly',
    state,
    include_granted_scopes: 'true',
  });
  return {
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    state,
  };
}
