import { RefObject } from 'react';
import { Activity, Disc3, Mic, MonitorSpeaker, Music2, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import { ExtractedGlassPalette } from '../kaleidoscope/albumPaletteExtractor';
import { AudioInputSource, IntensityCurve } from '../kaleidoscope/math';
import { SpotifyPlaybackAction, SpotifyTrackInfo } from '../kaleidoscope/spotifyClient';
import { MusicProviderId } from '../kaleidoscope/youtubeMusicClient';

interface SpotifyHudProps {
  open: boolean;
  track: SpotifyTrackInfo | null;
  extractedPalette: ExtractedGlassPalette | null;
  paletteSyncActive: boolean;
  connected: boolean;
  demoMode: boolean;
  premiumRequired: boolean;
  configured: boolean;
  redirectUri: string;
  liveBpm: number;
  tempoLocked: boolean;
  intensityCurve: IntensityCurve;
  audioSource: AudioInputSource;
  musicProvider: MusicProviderId;
  eqRingOpen: boolean;
  beatLedRef?: RefObject<HTMLSpanElement | null>;
  intensityMacroBarRef?: RefObject<HTMLSpanElement | null>;
  intensityFastBarRef?: RefObject<HTMLSpanElement | null>;
  boomBarRef?: RefObject<HTMLSpanElement | null>;
  uhBarRef?: RefObject<HTMLSpanElement | null>;
  tizzBarRef?: RefObject<HTMLSpanElement | null>;
  onClose: () => void;
  onEnableSyncPalette: () => void;
  onStartDemo: () => void;
  onConnectSpotify: () => void;
  onDisconnectSpotify: () => void;
  onControl: (action: SpotifyPlaybackAction) => void;
  onTapTempo: () => void;
  onChangeIntensityCurve: (curve: IntensityCurve) => void;
  onSelectAudioSource: (source: AudioInputSource) => void;
  onChangeMusicProvider: (provider: MusicProviderId) => void;
  onToggleEqRing: () => void;
}

const SWATCH_SLOT_LABELS = [
  'Primary Glass',
  'Secondary Glass',
  'Accent Jewel',
  'Lead Tint',
  'Backlight Glow',
] as const;

export function SpotifyHud({
  open,
  track,
  extractedPalette,
  paletteSyncActive,
  connected,
  demoMode,
  premiumRequired,
  configured,
  redirectUri,
  liveBpm,
  tempoLocked,
  intensityCurve,
  audioSource,
  musicProvider,
  eqRingOpen,
  beatLedRef,
  intensityMacroBarRef,
  intensityFastBarRef,
  boomBarRef,
  uhBarRef,
  tizzBarRef,
  onClose,
  onEnableSyncPalette,
  onStartDemo,
  onConnectSpotify,
  onDisconnectSpotify,
  onControl,
  onTapTempo,
  onChangeIntensityCurve,
  onSelectAudioSource,
  onChangeMusicProvider,
  onToggleEqRing,
}: SpotifyHudProps) {
  if (!open) return null;

  const swatches = extractedPalette?.swatches5 ?? [
    '#20a8a8',
    '#d6b24c',
    '#74d7d0',
    '#102429',
    '#eef6fc',
  ];

  const isYtm = musicProvider === 'youtube-music';
  const modeLabel = demoMode
    ? isYtm
      ? 'YT Music Demo'
      : 'Demo Track'
    : connected
      ? premiumRequired
        ? 'Free · Display only'
        : isYtm
          ? 'YT Music Live'
          : 'Spotify Live'
      : 'Album Sync';

  return (
    <aside
      aria-label="Spotify Now Playing XR HUD"
      data-testid="spotify-hud"
      className="fixed top-14 sm:top-16 left-3 sm:left-6 z-25 w-[min(342px,calc(100vw-24px))] rounded-2xl bg-[#0a0d13]/92 backdrop-blur-xl border border-white/14 shadow-[0_16px_42px_rgba(0,0,0,0.6)] p-3 text-[#edf1f7]"
    >
      <div className="flex items-center justify-between gap-2 pb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Disc3
            className={`w-3.5 h-3.5 shrink-0 ${isYtm ? 'text-rose-400' : 'text-[#1ed760]'}`}
            aria-hidden="true"
          />
          <span className="text-[11px] font-medium text-[#cfd6e2] truncate">{modeLabel}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleEqRing}
            aria-pressed={eqRingOpen}
            title="Toggle 375 Hz Live 6-Band EQ Ring & Telemetry"
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold transition-colors whitespace-nowrap ${
              eqRingOpen
                ? 'bg-teal-400/25 border border-teal-300/60 text-teal-200'
                : 'bg-white/8 hover:bg-white/15 text-[#cfd6e2]'
            }`}
          >
            <Activity className="w-3 h-3" aria-hidden="true" />
            EQ Ring
          </button>
          {!paletteSyncActive && (
            <button
              type="button"
              onClick={onEnableSyncPalette}
              className="px-2 py-0.5 rounded bg-[#e2b857] text-[#0c0f14] text-[10px] font-semibold hover:bg-[#ecc76e] transition-colors whitespace-nowrap"
            >
              Apply glass
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Hide Spotify HUD"
            className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/6 hover:bg-white/14 text-[#b5becc] hover:text-white transition-colors"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Music Provider Switcher: Spotify PKCE / YouTube Music */}
      <div className="flex items-center gap-1 pb-2">
        <button
          type="button"
          onClick={() => onChangeMusicProvider('spotify')}
          className={`flex-1 py-1 rounded-lg text-[10px] font-semibold transition-colors ${
            !isYtm
              ? 'bg-[#1ed760]/20 border border-[#1ed760]/55 text-[#a7f3c5]'
              : 'bg-white/5 border border-white/10 text-white/60 hover:text-white'
          }`}
        >
          Spotify
        </button>
        <button
          type="button"
          onClick={() => onChangeMusicProvider('youtube-music')}
          className={`flex-1 py-1 rounded-lg text-[10px] font-semibold transition-colors ${
            isYtm
              ? 'bg-rose-500/22 border border-rose-400/60 text-rose-200'
              : 'bg-white/5 border border-white/10 text-white/60 hover:text-white'
          }`}
        >
          YouTube Music
        </button>
      </div>

      <div className="flex flex-col gap-2 pb-2 border-b border-white/10">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              ref={beatLedRef}
              data-testid="hud-beat-led"
              aria-hidden="true"
              className="w-2 h-2 rounded-full bg-[#e2b857] shrink-0"
              style={{ opacity: 0.25 }}
            />
            <span
              className="font-mono tabular-nums text-[11px] font-medium text-[#edf1f7] whitespace-nowrap"
              title={tempoLocked ? 'Tempo locked' : 'Auto tempo'}
            >
              {Math.round(liveBpm)} BPM
            </span>
            <div
              data-testid="hud-intensity-meter"
              aria-label="Spotify HUD live intensity meter"
              className="relative w-16 h-1.5 rounded-full bg-white/8 overflow-hidden border border-white/10 shrink-0"
            >
              <span
                ref={intensityMacroBarRef}
                className="absolute inset-y-0 left-0 rounded-full bg-[#38bdf8]/45 transition-[width] duration-150"
                style={{ width: '15%' }}
              />
              <span
                ref={intensityFastBarRef}
                className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#38bdf8] via-[#a7f3d0] to-[#e2b857]"
                style={{ width: '15%', opacity: 0.9 }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={onTapTempo}
            aria-label="Tap tempo from Spotify HUD"
            className="px-2 py-0.5 rounded bg-white/8 hover:bg-white/16 text-[#edf1f7] text-[10px] font-medium transition-colors whitespace-nowrap shrink-0"
          >
            Tap tempo
          </button>
        </div>

        {/* Live BOOM / UH / TIZZ transient sync strip */}
        <div className="grid grid-cols-3 gap-1.5" aria-label="Live Boom Uh Tizz transient meters">
          {[
            { label: 'BOOM', ref: boomBarRef, grad: 'from-[#f59e0b] to-[#fde047]', testId: 'hud-boom-bar' },
            { label: 'UH', ref: uhBarRef, grad: 'from-[#38bdf8] to-[#c084fc]', testId: 'hud-uh-bar' },
            { label: 'TIZZ', ref: tizzBarRef, grad: 'from-[#5eead4] to-[#ffffff]', testId: 'hud-tizz-bar' },
          ].map((voice) => (
            <div key={voice.label} className="flex flex-col gap-0.5">
              <div className="flex items-center justify-between text-[9px] font-mono tracking-wider text-[#8b96a8]">
                <span>{voice.label}</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/8 overflow-hidden border border-white/10">
                <span
                  ref={voice.ref}
                  data-testid={voice.testId}
                  className={`block h-full rounded-full bg-gradient-to-r ${voice.grad}`}
                  style={{ width: '4%', opacity: audioSource === 'off' ? 0.25 : 0.95 }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* 1-click Spotify Audio Sync source row */}
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[10px] text-[#8b96a8] whitespace-nowrap">Music sync</span>
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSelectAudioSource(audioSource === 'system' ? 'off' : 'system')}
              aria-pressed={audioSource === 'system'}
              title="Capture Spotify tab or system audio for zero-lag sync"
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors whitespace-nowrap ${
                audioSource === 'system'
                  ? 'bg-[#1ed760] text-[#08120c] font-semibold'
                  : 'bg-white/8 text-[#cfd6e2] hover:bg-white/16 hover:text-white'
              }`}
            >
              <MonitorSpeaker className="w-2.5 h-2.5" aria-hidden="true" />
              <span>Tab Audio</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectAudioSource(audioSource === 'mic' ? 'off' : 'mic')}
              aria-pressed={audioSource === 'mic'}
              title="Listen to speakers via microphone"
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors whitespace-nowrap ${
                audioSource === 'mic'
                  ? 'bg-[#e2b857] text-[#0c0f14] font-semibold'
                  : 'bg-white/8 text-[#cfd6e2] hover:bg-white/16 hover:text-white'
              }`}
            >
              <Mic className="w-2.5 h-2.5" aria-hidden="true" />
              <span>Mic</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectAudioSource(audioSource === 'demo' ? 'off' : 'demo')}
              aria-pressed={audioSource === 'demo'}
              title="Play built-in rhythmic demo groove"
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors whitespace-nowrap ${
                audioSource === 'demo'
                  ? 'bg-[#e2b857] text-[#0c0f14] font-semibold'
                  : 'bg-white/8 text-[#cfd6e2] hover:bg-white/16 hover:text-white'
              }`}
            >
              <Music2 className="w-2.5 h-2.5" aria-hidden="true" />
              <span>Groove</span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-[#8b96a8] whitespace-nowrap">Intensity curve</span>
          <div
            role="group"
            aria-label="Spotify HUD intensity curve"
            className="inline-flex items-center gap-0.5 p-0.5 rounded bg-white/6 border border-white/10"
          >
            {(['chill', 'balanced', 'hyper'] as const).map((curve) => {
              const active = intensityCurve === curve;
              const label = curve === 'chill' ? 'Chill' : curve === 'balanced' ? 'Balanced' : 'Hyper';
              return (
                <button
                  key={curve}
                  type="button"
                  onClick={() => onChangeIntensityCurve(curve)}
                  aria-label={`Spotify HUD ${label} curve`}
                  aria-pressed={active}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#e2b857] text-[#0c0f14] font-semibold'
                      : 'text-[#b5becc] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {track ? (
        <div className="pt-2.5 flex flex-col gap-2.5">
          {/* Album art + Track Name + Artist */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-12 h-12 rounded-lg overflow-hidden border border-white/15 bg-[#121824] shrink-0">
              {track.albumArtUrl ? (
                <img
                  src={track.albumArtUrl}
                  alt={`${track.album || track.title} album cover`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover block"
                />
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center"
                  style={{
                    background: `linear-gradient(135deg, ${swatches[0]}, ${swatches[2]})`,
                  }}
                >
                  <Disc3 className="w-5 h-5 text-white/80" aria-hidden="true" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate" title={track.title}>
                {track.title}
              </p>
              <p className="text-[11px] text-[#9ca7b8] truncate" title={track.artist}>
                {track.artist}
              </p>
              <p className="text-[10px] font-mono text-[#7c8799] mt-0.5">
                {track.isPlaying ? 'Playing' : 'Paused'}
                {paletteSyncActive ? ' · Glass synced' : ''}
              </p>
            </div>
          </div>

          {/* 5-swatch extracted glass palette preview */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10px] text-[#9ca7b8]">
              <span>Extracted glass palette</span>
              <span className="font-mono text-[#7c8799]">2.5s melt</span>
            </div>
            <div
              className="grid grid-cols-5 gap-1"
              aria-label="Extracted stained-glass 5-swatch palette"
            >
              {swatches.map((hex, idx) => (
                <div key={`${SWATCH_SLOT_LABELS[idx]}-${hex}`} className="flex flex-col gap-0.5">
                  <span
                    className="h-3.5 rounded border border-white/15 block"
                    style={{ backgroundColor: hex }}
                    title={`${SWATCH_SLOT_LABELS[idx]}: ${hex}`}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Transport controls (Previous / Play-Pause / Next) */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onControl('previous')}
                disabled={!demoMode && premiumRequired}
                aria-label="Previous track"
                title={
                  !demoMode && premiumRequired
                    ? 'Spotify Premium required for playback control'
                    : 'Previous track'
                }
                className="inline-flex items-center justify-center w-8 h-7 rounded-lg bg-white/8 hover:bg-white/16 disabled:opacity-40 disabled:cursor-not-allowed text-[#edf1f7] transition-colors"
              >
                <SkipBack className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onControl(track.isPlaying ? 'pause' : 'play')}
                disabled={!demoMode && premiumRequired}
                aria-label={track.isPlaying ? 'Pause track' : 'Play track'}
                title={
                  !demoMode && premiumRequired
                    ? 'Spotify Premium required for playback control'
                    : track.isPlaying
                      ? 'Pause'
                      : 'Play'
                }
                className="inline-flex items-center justify-center w-9 h-7 rounded-lg bg-[#e2b857] hover:bg-[#ecc76e] disabled:opacity-40 disabled:cursor-not-allowed text-[#0c0f14] transition-colors"
              >
                {track.isPlaying ? (
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onControl('next')}
                disabled={!demoMode && premiumRequired}
                aria-label="Next track"
                title={
                  !demoMode && premiumRequired
                    ? 'Spotify Premium required for playback control'
                    : 'Next track'
                }
                className="inline-flex items-center justify-center w-8 h-7 rounded-lg bg-white/8 hover:bg-white/16 disabled:opacity-40 disabled:cursor-not-allowed text-[#edf1f7] transition-colors"
              >
                <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {demoMode ? (
              <button
                type="button"
                onClick={onConnectSpotify}
                className="px-2.5 py-1 rounded-md bg-white/8 hover:bg-white/15 text-[11px] font-medium text-[#d6dce6] transition-colors whitespace-nowrap"
              >
                {configured ? 'Connect Live' : 'Spotify Setup'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onDisconnectSpotify}
                className="px-2.5 py-1 rounded-md bg-white/8 hover:bg-white/15 text-[11px] font-medium text-[#d6dce6] transition-colors whitespace-nowrap"
              >
                Disconnect
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="pt-2.5 flex flex-col gap-2.5">
          <p className="text-xs text-[#b5becc] leading-relaxed">
            {connected
              ? 'Play a track in Spotify to extract its album stained-glass palette.'
              : 'Sync kaleidoscope glass colors with live Spotify playback or preview sample albums.'}
          </p>

          {!configured && !connected && (
            <p className="text-[10px] font-mono text-[#8b96a8] break-all">
              Redirect URI: {redirectUri}
            </p>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onStartDemo}
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#e2b857] hover:bg-[#ecc76e] text-[#0c0f14] text-xs font-semibold transition-colors whitespace-nowrap"
            >
              Try Demo Albums
            </button>
            {!connected && (
              <button
                type="button"
                onClick={onConnectSpotify}
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 text-white text-xs font-medium transition-colors whitespace-nowrap"
              >
                Connect Spotify
              </button>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
