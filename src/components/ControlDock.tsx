import { RefObject, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Compass,
  Disc3,
  Glasses,
  LayoutGrid,
  Mic,
  MonitorSpeaker,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AudioEnvelope,
  AudioInputSource,
  CosinePalette,
  IntensityCurve,
  KaleidoscopeConfig,
  PALETTES,
  PATTERN_OPTIONS,
  SYMMETRY_MODES,
  XR_MODE_OPTIONS,
  formatSeedCode,
  getPalette,
  getPatternOption,
  getSymmetryMode,
} from '../kaleidoscope/math';
import { ChamberGlyph, SymmetryGlyph, ThemeRosetteThumb } from './ThumbnailPreviews';

interface ControlDockProps {
  config: KaleidoscopeConfig;
  dynamicPalette?: CosinePalette | null;
  audioMeter: AudioEnvelope;
  collapsed: boolean;
  xrSupport: { vr: boolean; ar: boolean };
  xrActive: boolean;
  gyroSupported: boolean;
  spotifyConnected: boolean;
  spotifyDemoMode: boolean;
  spotifyConfigured: boolean;
  spotifyHudOpen: boolean;
  spotifyRedirectUri: string;
  spotifyTrackLabel?: string | null;
  beatLedRef: RefObject<HTMLSpanElement | null>;
  intensityMacroBarRef: RefObject<HTMLSpanElement | null>;
  intensityFastBarRef: RefObject<HTMLSpanElement | null>;
  boomBarRef?: RefObject<HTMLDivElement | null>;
  uhBarRef?: RefObject<HTMLDivElement | null>;
  tizzBarRef?: RefObject<HTMLDivElement | null>;
  onToggleCollapse: () => void;
  onUpdate: (patch: Partial<KaleidoscopeConfig>) => void;
  onSelectAudioSource: (source: AudioInputSource) => void;
  onOpenBoard: () => void;
  onTwist: () => void;
  onRecenter: () => void;
  onToggleGyro: () => void;
  onToggleAudio: () => void;
  onEnterXr: (mode: 'immersive-vr' | 'immersive-ar') => void;
  onActivateSpotifySync: () => void;
  onConnectSpotify: () => void;
  onDisconnectSpotify: () => void;
  onStartSpotifyDemo: () => void;
  onToggleSpotifyHud: () => void;
  onTapTempo: () => void;
}

type DockTab = 'optics' | 'audio' | 'motion' | 'xr';

export function ControlDock({
  config,
  dynamicPalette = null,
  audioMeter,
  collapsed,
  xrSupport,
  xrActive,
  gyroSupported,
  spotifyConnected,
  spotifyDemoMode,
  spotifyConfigured,
  spotifyHudOpen,
  spotifyRedirectUri,
  spotifyTrackLabel,
  beatLedRef,
  intensityMacroBarRef,
  intensityFastBarRef,
  boomBarRef,
  uhBarRef,
  tizzBarRef,
  onToggleCollapse,
  onUpdate,
  onSelectAudioSource,
  onOpenBoard,
  onTwist,
  onRecenter,
  onToggleGyro,
  onToggleAudio,
  onEnterXr,
  onActivateSpotifySync,
  onConnectSpotify,
  onDisconnectSpotify,
  onStartSpotifyDemo,
  onToggleSpotifyHud,
  onTapTempo,
}: ControlDockProps) {
  const [activeTab, setActiveTab] = useState<DockTab>('optics');
  const isListening = config.audioSource !== 'off';
  const activeSymmetry = getSymmetryMode(config.symmetryMode);
  const activeChamber = getPatternOption(config.pattern);
  const activePalette =
    config.palette === 'spotify' && dynamicPalette ? dynamicPalette : getPalette(config.palette);
  const spotifySyncActive = config.palette === 'spotify';
  const spotifySwatches = dynamicPalette?.swatches ?? ['#102429', '#20a8a8', '#d6b24c', '#74d7d0'];
  const polarModes = SYMMETRY_MODES.filter((m) => m.group === 'polar');
  const opticalModes = SYMMETRY_MODES.filter((m) => m.group === 'optical');

  return (
    <div className="fixed bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 z-20 w-[min(960px,calc(100vw-24px))] flex flex-col items-center pointer-events-none">
      {/* Collapse / expand handle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Show controls' : 'Hide controls'}
        className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-t-xl rounded-b-md bg-[#0b0f16]/90 border border-white/14 text-xs font-medium text-[#d6dce6] hover:text-white hover:border-white/28 transition-colors whitespace-nowrap shrink-0"
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Show controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Hide controls</span>
          </>
        )}
      </button>

      {!collapsed && (
        <section
          aria-label="Kaleidoscope controls"
          className="pointer-events-auto w-full max-h-[58vh] md:max-h-none overflow-y-auto xr-scroll rounded-2xl bg-[#0a0d14]/88 backdrop-blur-xl border border-white/16 shadow-[0_20px_56px_rgba(0,0,0,0.68)] p-3 sm:p-4 text-[#edf1f7]"
        >
          {/* Top row: Tab selector + quiet live optical readout + primary quick actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div
              role="tablist"
              aria-label="Control categories"
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-white/5 overflow-x-auto max-w-full"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'optics'}
                onClick={() => setActiveTab('optics')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'optics'
                    ? 'bg-white/16 text-white'
                    : 'text-[#aeb7c4] hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Optics</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'audio'}
                onClick={() => setActiveTab('audio')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'audio'
                    ? 'bg-white/16 text-white'
                    : isListening
                      ? 'text-[#f5d580] hover:text-white'
                      : 'text-[#aeb7c4] hover:text-white'
                }`}
              >
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Audio</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'motion'}
                onClick={() => setActiveTab('motion')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'motion'
                    ? 'bg-white/16 text-white'
                    : 'text-[#aeb7c4] hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Motion</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'xr'}
                onClick={() => setActiveTab('xr')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'xr'
                    ? 'bg-white/16 text-white'
                    : 'text-[#aeb7c4] hover:text-white'
                }`}
              >
                <Glasses className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Android XR</span>
              </button>
            </div>

            <div className="hidden lg:flex items-center gap-2 text-xs text-[#9ca7b8] font-mono tabular-nums">
              <span>{activeSymmetry.shortLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{activeSymmetry.angleLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{activeChamber.shortLabel}</span>
              <span aria-hidden="true">·</span>
              <span>Seed {formatSeedCode(config.seed)}</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onTwist}
                aria-label="Twist barrel to scatter crystals"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#e2b857] text-[#0c0f14] text-xs font-semibold hover:bg-[#ecc76e] transition-colors whitespace-nowrap shrink-0"
              >
                <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Twist</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectAudioSource(isListening ? 'off' : 'mic')}
                aria-label={isListening ? 'Stop listening to device audio' : 'Listen to device microphone'}
                aria-pressed={isListening}
                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg transition-colors shrink-0 ${
                  isListening
                    ? 'bg-[#e2b857]/24 text-[#f5d580] border border-[#e2b857]/45'
                    : 'bg-white/8 hover:bg-white/15 text-[#edf1f7]'
                }`}
              >
                <Mic className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onUpdate({ paused: !config.paused })}
                aria-label={config.paused ? 'Resume animation' : 'Pause animation'}
                aria-pressed={config.paused}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 text-[#edf1f7] transition-colors shrink-0"
              >
                {config.paused ? <Play className="w-3.5 h-3.5" aria-hidden="true" /> : <Pause className="w-3.5 h-3.5" aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={onToggleAudio}
                aria-label={config.audioEnabled ? 'Mute ambient glass synth' : 'Play ambient glass synth'}
                aria-pressed={config.audioEnabled}
                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg transition-colors shrink-0 ${
                  config.audioEnabled
                    ? 'bg-[#e2b857]/24 text-[#f5d580] border border-[#e2b857]/45'
                    : 'bg-white/8 hover:bg-white/15 text-[#edf1f7]'
                }`}
              >
                {config.audioEnabled ? <Volume2 className="w-3.5 h-3.5" aria-hidden="true" /> : <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={onRecenter}
                aria-label="Recenter gaze view"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 text-[#edf1f7] transition-colors shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Tab content */}
          <div className="pt-3">
            {activeTab === 'optics' && (
              <div className="grid grid-cols-1 lg:grid-cols-[auto_1fr_auto] gap-3.5 sm:gap-4 items-start">
                {/* Mirror symmetry: 9 polar rotational + 4 optical mirror rigs */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#9ca7b8]">Mirror symmetry</span>
                    <span className="text-[10px] font-mono text-[#7c8799] truncate max-w-[150px]">
                      {activeSymmetry.angleLabel}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {polarModes.map((mode) => {
                      const active = config.symmetryMode === mode.id;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => onUpdate({ symmetryMode: mode.id, folds: mode.folds })}
                          aria-pressed={active}
                          aria-label={mode.label}
                          title={`${mode.label} — ${mode.description}`}
                          className={`min-w-[28px] px-1.5 py-1.5 rounded-md text-xs font-mono tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-white text-[#0b0e14] font-semibold'
                              : 'bg-white/6 text-[#cfd6e2] hover:bg-white/12'
                          }`}
                        >
                          {mode.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {opticalModes.map((mode) => {
                      const active = config.symmetryMode === mode.id;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => onUpdate({ symmetryMode: mode.id, folds: mode.folds })}
                          aria-pressed={active}
                          aria-label={mode.label}
                          title={`${mode.label} — ${mode.description}`}
                          className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap truncate ${
                            active
                              ? 'bg-[#e2b857] text-[#0c0f14] font-semibold'
                              : 'bg-white/6 text-[#cfd6e2] hover:bg-white/12'
                          }`}
                        >
                          <SymmetryGlyph mode={mode} />
                          <span className="truncate">{mode.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 12 Optical chambers with geometric visual glyphs */}
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#9ca7b8]">Optical chamber</span>
                    <span className="text-[10px] text-[#7c8799] truncate">{activeChamber.label}</span>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-1">
                    {PATTERN_OPTIONS.map((pat) => {
                      const active = config.pattern === pat.id;
                      return (
                        <button
                          key={pat.id}
                          type="button"
                          onClick={() => onUpdate({ pattern: pat.id })}
                          aria-pressed={active}
                          aria-label={`${pat.label} optical chamber`}
                          title={`${pat.label} — ${pat.description}`}
                          className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap truncate ${
                            active
                              ? 'bg-white/18 text-white border border-white/25'
                              : 'bg-white/5 text-[#b5becc] hover:bg-white/10 hover:text-white border border-transparent'
                          }`}
                        >
                          <ChamberGlyph pattern={pat.id} />
                          <span className="truncate">{pat.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Curated 12 artisan glass themes with live rosette disc thumbnails */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[11px] font-medium text-[#9ca7b8] truncate max-w-[148px]"
                      title={activePalette.material.materialNote}
                    >
                      {spotifySyncActive ? `Sync · ${activePalette.name}` : activePalette.name}
                    </span>
                    <button
                      type="button"
                      onClick={onOpenBoard}
                      aria-label="Open 12-theme artisan inspiration board"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#e2b857] hover:text-[#f5d580] transition-colors whitespace-nowrap shrink-0"
                    >
                      <LayoutGrid className="w-3 h-3" aria-hidden="true" />
                      <span>Board</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-6 gap-1.5">
                    {PALETTES.map((pal) => {
                      const active = config.palette === pal.id;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => onUpdate({ palette: pal.id })}
                          aria-pressed={active}
                          aria-label={`${pal.name} palette`}
                          title={`${pal.name} · IOR ${pal.material.ior.toFixed(2)} · ${pal.material.materialNote}`}
                          className={`group flex items-center justify-center p-1 rounded-lg border transition-all shrink-0 ${
                            active
                              ? 'border-[#e2b857] bg-white/16 scale-105 shadow-[0_0_12px_rgba(226,184,87,0.35)]'
                              : 'border-white/12 bg-white/4 hover:border-white/30 hover:scale-105'
                          }`}
                        >
                          <ThemeRosetteThumb palette={pal} size={22} />
                        </button>
                      );
                    })}
                  </div>

                  {/* Spotify Album Sync selector entry */}
                  <button
                    type="button"
                    onClick={onActivateSpotifySync}
                    aria-pressed={spotifySyncActive}
                    aria-label="Spotify Album Sync palette"
                    className={`mt-0.5 w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                      spotifySyncActive
                        ? 'border-[#1ed760]/70 bg-[#1ed760]/14 text-white'
                        : 'border-white/12 bg-white/4 text-[#cfd6e2] hover:border-white/30 hover:text-white'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <Disc3 className="w-3.5 h-3.5 text-[#1ed760] shrink-0" aria-hidden="true" />
                      <span className="truncate">Spotify Album Sync</span>
                    </span>
                    <span className="inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">
                      {spotifySwatches.slice(1).map((hex) => (
                        <span
                          key={hex}
                          className="w-2 h-3 rounded-[2px] block"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'audio' && (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-1 md:grid-cols-[auto_1fr_auto] gap-4 items-center">
                  {/* Input source */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-[#9ca7b8]">Device audio input</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSelectAudioSource('off')}
                        aria-pressed={config.audioSource === 'off'}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          config.audioSource === 'off'
                            ? 'bg-white text-[#0b0e14] font-semibold'
                            : 'bg-white/6 text-[#cfd6e2] hover:bg-white/12'
                        }`}
                      >
                        Off
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectAudioSource('mic')}
                        aria-pressed={config.audioSource === 'mic'}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          config.audioSource === 'mic'
                            ? 'bg-[#e2b857] text-[#0c0f14] font-semibold'
                            : 'bg-white/6 text-[#cfd6e2] hover:bg-white/12'
                        }`}
                      >
                        <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Microphone</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectAudioSource('system')}
                        aria-pressed={config.audioSource === 'system'}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          config.audioSource === 'system'
                            ? 'bg-[#1ed760] text-[#08120c] font-semibold'
                            : 'bg-white/6 text-[#cfd6e2] hover:bg-white/12'
                        }`}
                      >
                        <MonitorSpeaker className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Spotify / Tab</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectAudioSource('demo')}
                        aria-pressed={config.audioSource === 'demo'}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          config.audioSource === 'demo'
                            ? 'bg-[#e2b857] text-[#0c0f14] font-semibold'
                            : 'bg-white/6 text-[#cfd6e2] hover:bg-white/12'
                        }`}
                      >
                        <Music2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Groove</span>
                      </button>
                    </div>
                  </div>

                  {/* Reactivity gain + beat scatter */}
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-center">
                    <label className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#b5becc]">Audio sensitivity</span>
                        <span className="font-mono tabular-nums text-[#edf1f7]">{config.audioSensitivity.toFixed(2)}×</span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={3.0}
                        step={0.05}
                        value={config.audioSensitivity}
                        onChange={(e) => onUpdate({ audioSensitivity: parseFloat(e.target.value) })}
                        className="optical-slider"
                        aria-label="Audio sensitivity"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => onUpdate({ beatTwist: !config.beatTwist })}
                      aria-pressed={config.beatTwist}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        config.beatTwist
                          ? 'bg-[#e2b857]/24 text-[#f5d580] border border-[#e2b857]/45'
                          : 'bg-white/6 text-[#cfd6e2] hover:bg-white/12 border border-white/10'
                      }`}
                    >
                      Beat twist {config.beatTwist ? 'on' : 'off'}
                    </button>
                  </div>

                  {/* Live 3-voice BOOM / UH / TIZZ transient + spectrum bars */}
                  <div className="flex items-center gap-3 min-w-[168px]" aria-label="Frequency response levels">
                    {[
                      { label: 'BOOM', value: Math.max(audioMeter.bass, audioMeter.boom), color: '#f59e0b', ref: boomBarRef },
                      { label: 'UH', value: Math.max(audioMeter.mid, audioMeter.uh), color: '#38bdf8', ref: uhBarRef },
                      { label: 'TIZZ', value: Math.max(audioMeter.high, audioMeter.tizz), color: '#5eead4', ref: tizzBarRef },
                    ].map((band) => {
                      const pct = Math.min(100, Math.round((band.value / 1.15) * 100));
                      return (
                        <div key={band.label} className="flex-1 flex flex-col gap-1">
                          <div className="h-6 w-full rounded bg-white/8 overflow-hidden flex items-end border border-white/10">
                            <div
                              ref={band.ref}
                              className="w-full rounded-t"
                              style={{
                                height: `${Math.max(8, pct)}%`,
                                backgroundColor: band.color,
                                opacity: isListening ? 0.94 : 0.25,
                              }}
                            />
                          </div>
                          <span className="text-[10px] font-mono text-[#9ca7b8] text-center tracking-wide">
                            {band.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Live BPM readout + Beat LED + Live Intensity Meter, Audio Sync Offset, and Tap Tempo */}
                <div className="pt-2.5 border-t border-white/10 flex flex-col gap-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr_auto] gap-3 items-center">
                    <div className="flex items-center gap-2.5">
                      <span
                        ref={beatLedRef}
                        data-testid="dock-beat-led"
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full bg-[#e2b857] shrink-0"
                        style={{ opacity: 0.25 }}
                      />
                      <div className="flex items-baseline gap-1.5">
                        <span
                          data-testid="live-bpm-readout"
                          className="font-mono tabular-nums text-xs font-semibold text-white whitespace-nowrap"
                        >
                          {Math.round(audioMeter.bpm)} BPM
                        </span>
                        <span className="text-[10px] text-[#8b96a8] whitespace-nowrap">
                          {audioMeter.tempoLocked ? 'Locked' : 'Auto'}
                        </span>
                      </div>

                      {/* Sleek horizontal Live Intensity Meter (Macro + Fast dual layers) */}
                      <div
                        data-testid="dock-intensity-meter"
                        aria-label="Live musical intensity meter"
                        title="Live musical intensity (section macro + fast transient)"
                        className="relative w-24 sm:w-28 h-2 rounded-full bg-white/8 overflow-hidden border border-white/10 shrink-0"
                      >
                        <span
                          ref={intensityMacroBarRef}
                          className="absolute inset-y-0 left-0 rounded-full bg-[#38bdf8]/45 transition-[width] duration-150"
                          style={{ width: `${Math.round(audioMeter.intensityMacro * 100)}%` }}
                        />
                        <span
                          ref={intensityFastBarRef}
                          className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#38bdf8] via-[#a7f3d0] to-[#e2b857]"
                          style={{
                            width: `${Math.round(audioMeter.intensityFast * 100)}%`,
                            opacity: 0.9,
                          }}
                        />
                      </div>
                    </div>

                    <label className="flex flex-col gap-1 min-w-0">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="text-[#b5becc] whitespace-nowrap">Audio sync offset</span>
                        <span
                          data-testid="sync-offset-readout"
                          className="font-mono tabular-nums text-[#edf1f7] whitespace-nowrap"
                        >
                          {config.audioSyncOffsetMs > 0 ? `+${config.audioSyncOffsetMs}` : config.audioSyncOffsetMs} ms
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-250}
                        max={250}
                        step={5}
                        value={config.audioSyncOffsetMs}
                        onChange={(e) => onUpdate({ audioSyncOffsetMs: parseFloat(e.target.value) })}
                        className="optical-slider"
                        aria-label="Audio sync offset in milliseconds"
                      />
                    </label>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {config.audioSyncOffsetMs !== 0 && (
                        <button
                          type="button"
                          onClick={() => onUpdate({ audioSyncOffsetMs: 0 })}
                          className="px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-[11px] font-medium text-[#cfd6e2] transition-colors whitespace-nowrap shrink-0"
                        >
                          Reset 0ms
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onTapTempo}
                        className="px-3 py-1.5 rounded-lg bg-[#e2b857] hover:bg-[#ecc76e] text-xs font-semibold text-[#0c0f14] transition-colors whitespace-nowrap shrink-0"
                      >
                        Tap Tempo
                      </button>
                    </div>
                  </div>

                  {/* Dynamic Range / Intensity Curve Selector */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#9ca7b8]">
                      Dynamic range curve
                    </span>
                    <div
                      role="group"
                      aria-label="Dynamic range intensity curve"
                      className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white/6 border border-white/10"
                    >
                      {(
                        [
                          { id: 'chill', label: 'Chill', hint: 'Compressed gentle ceiling' },
                          { id: 'balanced', label: 'Balanced', hint: 'Natural music dynamics' },
                          { id: 'hyper', label: 'Hyper', hint: 'Expanded contrast for dramatic drops' },
                        ] as Array<{ id: IntensityCurve; label: string; hint: string }>
                      ).map((opt) => {
                        const active = config.intensityCurve === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onUpdate({ intensityCurve: opt.id })}
                            aria-pressed={active}
                            title={opt.hint}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-[#e2b857] text-[#0c0f14] font-semibold'
                                : 'text-[#cfd6e2] hover:text-white hover:bg-white/8'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Spotify Now Playing connection & album-art glass sync settings */}
                <div className="pt-2.5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#edf1f7]">
                      <Disc3 className="w-3.5 h-3.5 text-[#1ed760] shrink-0" aria-hidden="true" />
                      <span>Spotify Album Sync</span>
                      {spotifyTrackLabel && (
                        <span className="text-[11px] font-normal text-[#9ca7b8] truncate">
                          · {spotifyTrackLabel}
                        </span>
                      )}
                    </div>
                    {!spotifyConfigured && !spotifyConnected && (
                      <span className="text-[10px] font-mono text-[#8b96a8] truncate" title={spotifyRedirectUri}>
                        Callback URI: {spotifyRedirectUri}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {spotifyConnected ? (
                      <button
                        type="button"
                        onClick={onDisconnectSpotify}
                        className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-xs font-medium text-[#edf1f7] transition-colors whitespace-nowrap shrink-0"
                      >
                        Disconnect Spotify
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onConnectSpotify}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1ed760] hover:bg-[#32e272] text-xs font-semibold text-[#08120c] transition-colors whitespace-nowrap shrink-0"
                      >
                        <Disc3 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Connect Spotify</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={onStartSpotifyDemo}
                      aria-pressed={spotifyDemoMode}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        spotifyDemoMode
                          ? 'bg-[#e2b857] text-[#0c0f14] font-semibold'
                          : 'bg-white/6 text-[#cfd6e2] hover:bg-white/12 border border-white/10'
                      }`}
                    >
                      {spotifyDemoMode ? 'Demo active' : 'Preview Demo'}
                    </button>

                    <button
                      type="button"
                      onClick={onToggleSpotifyHud}
                      aria-pressed={spotifyHudOpen}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        spotifyHudOpen
                          ? 'bg-white/16 text-white'
                          : 'bg-white/6 text-[#cfd6e2] hover:bg-white/12'
                      }`}
                    >
                      {spotifyHudOpen ? 'Hide HUD' : 'Show HUD'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'motion' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 items-center">
                <label className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#b5becc]">Flow speed</span>
                    <span className="font-mono tabular-nums text-[#edf1f7]">{config.speed.toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2.5}
                    step={0.05}
                    value={config.speed}
                    onChange={(e) => onUpdate({ speed: parseFloat(e.target.value) })}
                    className="optical-slider"
                    aria-label="Flow speed"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#b5becc]">Tunnel depth</span>
                    <span className="font-mono tabular-nums text-[#edf1f7]">{config.depth.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.2}
                    step={0.05}
                    value={config.depth}
                    onChange={(e) => onUpdate({ depth: parseFloat(e.target.value) })}
                    className="optical-slider"
                    aria-label="Tunnel depth"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#b5becc]">Spiral twist</span>
                    <span className="font-mono tabular-nums text-[#edf1f7]">{config.twist.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={-2}
                    max={2}
                    step={0.05}
                    value={config.twist}
                    onChange={(e) => onUpdate({ twist: parseFloat(e.target.value) })}
                    className="optical-slider"
                    aria-label="Spiral twist"
                  />
                </label>
              </div>
            )}

            {activeTab === 'xr' && (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                {/* XR Spatial View Mode */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#9ca7b8]">Spatial display mode</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {XR_MODE_OPTIONS.map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => onUpdate({ xrMode: mode.id })}
                        aria-pressed={config.xrMode === mode.id}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          config.xrMode === mode.id
                            ? 'bg-white text-[#0b0e14] font-semibold'
                            : 'bg-white/6 text-[#cfd6e2] hover:bg-white/12'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Adaptive Quality / Dynamic Resolution Tier */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#9ca7b8]">Optical quality (72–120 FPS)</span>
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'ultra', label: 'Ultra' },
                        { id: 'high', label: 'High' },
                        { id: 'performance', label: 'Performance' },
                      ] as const
                    ).map((tier) => (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => onUpdate({ qualityTier: tier.id })}
                        aria-pressed={config.qualityTier === tier.id}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          config.qualityTier === tier.id
                            ? 'bg-[#e2b857] text-[#0c0f14] font-semibold'
                            : 'bg-white/6 text-[#cfd6e2] hover:bg-white/12'
                        }`}
                      >
                        {tier.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* IPD slider for stereo XR mode */}
                {config.xrMode === 'stereo-xr' && (
                  <label className="flex flex-col gap-1 min-w-[160px]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#b5becc]">Lens IPD</span>
                      <span className="font-mono tabular-nums text-[#edf1f7]">{config.ipdMm.toFixed(0)} mm</span>
                    </div>
                    <input
                      type="range"
                      min={58}
                      max={72}
                      step={1}
                      value={config.ipdMm}
                      onChange={(e) => onUpdate({ ipdMm: parseFloat(e.target.value) })}
                      className="optical-slider"
                      aria-label="Interpupillary distance in millimeters"
                    />
                  </label>
                )}

                {/* Hardware sensors & headset launch */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleGyro}
                    aria-pressed={config.gyroEnabled}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      config.gyroEnabled
                        ? 'bg-[#e2b857]/24 text-[#f5d580] border border-[#e2b857]/45'
                        : 'bg-white/6 text-[#cfd6e2] hover:bg-white/12 border border-white/10'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{config.gyroEnabled ? 'Gyro on' : gyroSupported ? 'Enable gyro' : 'Gyro sensors'}</span>
                  </button>

                  {xrSupport.vr && !xrActive && (
                    <button
                      type="button"
                      onClick={() => onEnterXr('immersive-vr')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#e2b857] text-[#0c0f14] text-xs font-semibold hover:bg-[#ecc76e] transition-colors whitespace-nowrap shrink-0"
                    >
                      <Glasses className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Launch VR</span>
                    </button>
                  )}

                  {xrSupport.ar && !xrActive && (
                    <button
                      type="button"
                      onClick={() => onEnterXr('immersive-ar')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/14 text-white text-xs font-medium hover:bg-white/22 transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Mixed Reality</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
