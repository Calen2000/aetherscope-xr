import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Bookmark, Camera, Code2, Eye, EyeOff, Glasses, MonitorSpeaker, ShieldCheck } from 'lucide-react';
import { KaleidoscopeCanvas, KaleidoscopeCanvasHandle } from './components/KaleidoscopeCanvas';
import { ControlDock } from './components/ControlDock';
import { AndroidXrSourceModal } from './components/AndroidXrSourceModal';
import { InspirationBoardModal } from './components/InspirationBoardModal';
import { ComfortDrawer } from './components/ComfortDrawer';
import { OnboardingOverlay } from './components/OnboardingOverlay';
import { PresetStudioModal } from './components/PresetStudioModal';
import { LiveEqRing, LiveEqRingHandle } from './components/LiveEqRing';
import { OpticalSplashScreen } from './components/OpticalSplashScreen';
import { EqTelemetryMeta } from './kaleidoscope/workletProtocol';
import {
  SavedKaleidoscopePreset,
  deletePreset,
  fetchCloudSettings,
  fetchSharedPreset,
  listPresets,
  pushCloudSettings,
  savePreset,
} from './kaleidoscope/cloudClient';
import { OpticalAudioEngine } from './kaleidoscope/audio';
import { DeviceAudioListener } from './kaleidoscope/audioInput';
import {
  AudioEnvelope,
  AudioInputSource,
  CosinePalette,
  DEFAULT_CONFIG,
  KaleidoscopeConfig,
  ZERO_AUDIO_ENVELOPE,
  clampConfig,
  formatSeedCode,
  nextSeed,
} from './kaleidoscope/math';

const STORAGE_KEY = 'aetherscope-xr-config-v1';
const ONBOARDING_KEY = 'aetherscope-xr-onboarding-done-v1';

function shouldShowOnboarding(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_KEY) !== '1';
  } catch {
    return false;
  }
}

function loadInitialConfig(): KaleidoscopeConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<KaleidoscopeConfig>;
    return clampConfig({
      ...DEFAULT_CONFIG,
      ...parsed,
      audioEnabled: false,
      audioSource: 'off',
      gyroEnabled: false,
    });
  } catch {
    return DEFAULT_CONFIG;
  }
}

export default function App() {
  const [config, setConfig] = useState<KaleidoscopeConfig>(loadInitialConfig);
  const [audioMeter, setAudioMeter] = useState<AudioEnvelope>(ZERO_AUDIO_ENVELOPE);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [comfortOpen, setComfortOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(shouldShowOnboarding);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [eqRingOpen, setEqRingOpen] = useState(false);
  const [savedPresets, setSavedPresets] = useState<SavedKaleidoscopePreset[]>([]);
  const [scatterToken, setScatterToken] = useState(0);
  const [xrSupport, setXrSupport] = useState({ vr: false, ar: false });
  const [xrActive, setXrActive] = useState(false);
  const [gyroSupported, setGyroSupported] = useState(false);
  const [canvasReady, setCanvasReady] = useState(false);
  const [webglContextLost, setWebglContextLost] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const canvasHandleRef = useRef<KaleidoscopeCanvasHandle | null>(null);
  const liveEqRingRef = useRef<LiveEqRingHandle | null>(null);
  const audioRef = useRef<OpticalAudioEngine | null>(null);
  const audioListenerRef = useRef<DeviceAudioListener>(new DeviceAudioListener());
  const noticeTimerRef = useRef<number>(0);
  const cloudSyncTimerRef = useRef<number>(0);
  const dockBeatLedRef = useRef<HTMLSpanElement | null>(null);
  const dockIntensityMacroRef = useRef<HTMLSpanElement | null>(null);
  const dockIntensityFastRef = useRef<HTMLSpanElement | null>(null);
  const dockBoomBarRef = useRef<HTMLDivElement | null>(null);
  const dockUhBarRef = useRef<HTMLDivElement | null>(null);
  const dockTizzBarRef = useRef<HTMLDivElement | null>(null);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 2800);
  }, []);

  // Hydrate saved presets, cloud settings, and ?preset= share links on boot
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [presets, cloudSettings] = await Promise.all([
        listPresets(),
        fetchCloudSettings(),
      ]);
      if (cancelled) return;
      setSavedPresets(presets);
      if (cloudSettings) {
        setConfig((prev) =>
          clampConfig({
            ...prev,
            audioSyncOffsetMs: cloudSettings.audioSyncOffsetMs,
            maxRotationSpeed: cloudSettings.maxRotationSpeed,
            comfortVignette: cloudSettings.comfortVignette,
            softPulseGuard: cloudSettings.softPulseGuard,
            zenAutoHide: cloudSettings.zenAutoHide,
            qualityTier: cloudSettings.qualityTier,
            intensityCurve: cloudSettings.intensityCurve,
          })
        );
      }

      const params = new URLSearchParams(window.location.search);
      const sharedCode = params.get('preset');
      const offlineData = params.get('pdat');
      if (sharedCode) {
        const shared = await fetchSharedPreset(sharedCode, offlineData);
        if (!cancelled && shared) {
          setConfig((prev) =>
            clampConfig({
              ...prev,
              ...shared.configJson,
              palette: shared.themeId,
              pattern: shared.chamberId,
              symmetryMode: shared.symmetryMode,
              folds: shared.folds,
              intensityCurve: shared.intensityCurve,
            })
          );
          setScatterToken((n) => n + 1);
          showNotice(`Loaded shared kaleidoscope "${shared.name}" (${shared.shareCode})`);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showNotice]);

  // Persist user preferences locally and debounce sync to Neon cloud (if connected)
  useEffect(() => {
    try {
      const { audioEnabled: _a, audioSource: _s, gyroEnabled: _g, ...persistable } = config;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
    } catch {
      // ignore storage errors
    }

    window.clearTimeout(cloudSyncTimerRef.current);
    cloudSyncTimerRef.current = window.setTimeout(() => {
      void pushCloudSettings({
        audioSyncOffsetMs: config.audioSyncOffsetMs,
        maxRotationSpeed: config.maxRotationSpeed,
        comfortVignette: config.comfortVignette,
        softPulseGuard: config.softPulseGuard,
        zenAutoHide: config.zenAutoHide,
        qualityTier: config.qualityTier,
        defaultPalette: config.palette,
        defaultPattern: config.pattern,
        defaultSymmetry: config.symmetryMode,
        intensityCurve: config.intensityCurve,
      });
    }, 1800);
  }, [config]);

  // Sync procedural audio engine when active
  useEffect(() => {
    if (config.audioEnabled) {
      audioRef.current?.update(config.folds, config.palette, config.speed);
    }
  }, [config.audioEnabled, config.folds, config.palette, config.speed]);

  useEffect(() => {
    const listener = audioListenerRef.current;
    const resumeOnGesture = () => {
      void listener.ensureResumed();
    };
    window.addEventListener('pointerdown', resumeOnGesture, { passive: true });
    window.addEventListener('keydown', resumeOnGesture);
    return () => {
      window.removeEventListener('pointerdown', resumeOnGesture);
      window.removeEventListener('keydown', resumeOnGesture);
      window.clearTimeout(noticeTimerRef.current);
      window.clearTimeout(cloudSyncTimerRef.current);
      audioRef.current?.dispose();
      listener.stop();
    };
  }, []);

  const updateConfig = useCallback((patch: Partial<KaleidoscopeConfig>) => {
    setConfig((prev) => clampConfig({ ...prev, ...patch }));
  }, []);

  const handleSavePreset = useCallback(
    async (name: string) => {
      const created = await savePreset(name, config);
      setSavedPresets((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      showNotice(`Saved "${created.name}" · Code ${created.shareCode}`);
    },
    [config, showNotice]
  );

  const handleLoadPreset = useCallback(
    (preset: SavedKaleidoscopePreset) => {
      setConfig((prev) =>
        clampConfig({
          ...prev,
          ...preset.configJson,
          palette: preset.themeId,
          pattern: preset.chamberId,
          symmetryMode: preset.symmetryMode,
          folds: preset.folds,
          intensityCurve: preset.intensityCurve,
        })
      );
      setScatterToken((n) => n + 1);
      audioRef.current?.triggerScatterChime();
      canvasHandleRef.current?.triggerHaptic('glassClink');
      showNotice(`Loaded "${preset.name}"`);
    },
    [showNotice]
  );

  const handleDeletePreset = useCallback(
    async (id: string) => {
      await deletePreset(id);
      setSavedPresets((prev) => prev.filter((p) => p.id !== id));
      showNotice('Preset deleted');
    },
    [showNotice]
  );

  const handleImportShareCode = useCallback(
    async (code: string) => {
      const found = await fetchSharedPreset(code);
      if (!found) {
        showNotice(`No shared kaleidoscope found for code "${code.toUpperCase()}"`);
        return;
      }
      handleLoadPreset(found);
      setPresetsOpen(false);
    },
    [handleLoadPreset, showNotice]
  );

  const handleTwist = useCallback(() => {
    setConfig((prev) => {
      const seed = nextSeed(prev.seed);
      return { ...prev, seed };
    });
    setScatterToken((n) => n + 1);
    audioRef.current?.triggerScatterChime();
  }, []);

  const handleSelectBoardTheme = useCallback(
    (theme: CosinePalette) => {
      updateConfig({
        palette: theme.id,
        pattern: theme.suggestedPattern,
        folds: theme.suggestedFolds,
        symmetryMode: theme.suggestedSymmetry,
      });
      setScatterToken((n) => n + 1);
      audioRef.current?.triggerScatterChime();
      showNotice(`${theme.name} glass applied`);
    },
    [showNotice, updateConfig]
  );

  const handleSelectAudioSource = useCallback(
    async (nextSource: AudioInputSource) => {
      const listener = audioListenerRef.current;

      if (nextSource === 'off') {
        listener.stop();
        setAudioMeter(ZERO_AUDIO_ENVELOPE);
        updateConfig({ audioSource: 'off' });
        showNotice('Audio sync paused');
        return;
      }

      const result = await listener.start(nextSource, () => {
        setAudioMeter(ZERO_AUDIO_ENVELOPE);
        updateConfig({ audioSource: 'off' });
        showNotice('Audio stream ended');
      });

      if (result.ok) {
        updateConfig({ audioSource: result.source });
        showNotice(
          result.source === 'system'
            ? 'Listening to audio output (375 Hz 6-band EQ)'
            : 'Listening to microphone'
        );
      } else {
        setAudioMeter(ZERO_AUDIO_ENVELOPE);
        updateConfig({ audioSource: 'off' });
        showNotice(result.errorMessage ?? 'Could not access audio output');
      }
    },
    [showNotice, updateConfig]
  );

  const handleToggleAudio = useCallback(() => {
    setConfig((prev) => {
      const enable = !prev.audioEnabled;
      if (!audioRef.current) {
        audioRef.current = new OpticalAudioEngine();
      }
      if (enable) {
        audioRef.current.start(prev.folds, prev.palette);
        showNotice('Ambient glass sound enabled');
      } else {
        audioRef.current.stop();
        showNotice('Ambient sound muted');
      }
      return { ...prev, audioEnabled: enable };
    });
  }, [showNotice]);

  const handleToggleGyro = useCallback(async () => {
    if (config.gyroEnabled) {
      updateConfig({ gyroEnabled: false });
      showNotice('Gyroscope tracking paused');
      return;
    }

    const Orientation = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };

    if (typeof Orientation?.requestPermission === 'function') {
      try {
        const result = await Orientation.requestPermission();
        if (result !== 'granted') {
          showNotice('Motion sensor permission denied');
          return;
        }
      } catch {
        showNotice('Motion sensors unavailable on this device');
        return;
      }
    }

    updateConfig({ gyroEnabled: true });
    showNotice('Tilt your Android device to steer the chamber');
  }, [config.gyroEnabled, showNotice, updateConfig]);

  const handleSnapshot = useCallback(() => {
    const dataUrl = canvasHandleRef.current?.captureSnapshot();
    if (!dataUrl) {
      showNotice('Snapshot unavailable right now');
      return;
    }
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `aetherscope-${config.folds}x-${formatSeedCode(config.seed)}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showNotice('Snapshot saved as PNG');
  }, [config.folds, config.seed, showNotice]);

  const handleEnterXr = useCallback(
    async (mode: 'immersive-vr' | 'immersive-ar') => {
      const ok = await canvasHandleRef.current?.enterWebXr(mode);
      if (!ok) {
        updateConfig({ xrMode: 'stereo-xr' });
        showNotice('No headset detected — switched to Stereo XR preview');
      }
    },
    [showNotice, updateConfig]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        if (sourceOpen || boardOpen || comfortOpen || presetsOpen) {
          setSourceOpen(false);
          setBoardOpen(false);
          setComfortOpen(false);
          setPresetsOpen(false);
          return;
        }
        if (zenMode) {
          setZenMode(false);
          return;
        }
      }
      if (sourceOpen || boardOpen || presetsOpen) return;
      if (e.code === 'Space') {
        e.preventDefault();
        updateConfig({ paused: !config.paused });
      } else if (e.key === 'z' || e.key === 'Z') {
        setZenMode((prev) => !prev);
      } else if (e.key === 'h' || e.key === 'H') {
        setControlsCollapsed((prev) => !prev);
      } else if (e.key === 't' || e.key === 'T') {
        handleTwist();
      } else if (e.key === 'b' || e.key === 'B') {
        setBoardOpen(true);
      } else if (e.key === 'm' || e.key === 'M') {
        void handleSelectAudioSource(config.audioSource === 'off' ? 'system' : 'off');
      } else if (e.key === 'r' || e.key === 'R') {
        canvasHandleRef.current?.recenterGaze();
        showNotice('Gaze recentered');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [boardOpen, comfortOpen, config.audioSource, config.paused, handleSelectAudioSource, handleTwist, presetsOpen, showNotice, sourceOpen, updateConfig, zenMode]);

  const handleBeatFrame = useCallback(
    (
      beatPulse: number,
      _bpm: number,
      _tempoLocked: boolean,
      intensityFast: number,
      intensityMacro: number,
      boom: number,
      uh: number,
      tizz: number
    ) => {
      const opacity = String((0.24 + beatPulse * 0.76).toFixed(3));
      const scale = `scale(${(1 + beatPulse * 0.42).toFixed(3)})`;
      const shadow = beatPulse > 0.25 ? `0 0 ${Math.round(beatPulse * 10)}px rgba(226, 184, 87, 0.9)` : 'none';
      if (dockBeatLedRef.current) {
        dockBeatLedRef.current.style.opacity = opacity;
        dockBeatLedRef.current.style.transform = scale;
        dockBeatLedRef.current.style.boxShadow = shadow;
      }

      const macroPct = `${Math.max(4, Math.min(100, Math.round(intensityMacro * 100)))}%`;
      const fastPct = `${Math.max(4, Math.min(100, Math.round(intensityFast * 100)))}%`;
      const glow =
        intensityFast > 0.55
          ? `0 0 ${Math.round((intensityFast - 0.45) * 18)}px rgba(226, 184, 87, 0.75)`
          : 'none';
      if (dockIntensityMacroRef.current) dockIntensityMacroRef.current.style.width = macroPct;
      if (dockIntensityFastRef.current) {
        dockIntensityFastRef.current.style.width = fastPct;
        dockIntensityFastRef.current.style.boxShadow = glow;
      }

      const boomPct = `${Math.max(4, Math.min(100, Math.round(boom * 92)))}%`;
      const uhPct = `${Math.max(4, Math.min(100, Math.round(uh * 92)))}%`;
      const tizzPct = `${Math.max(4, Math.min(100, Math.round(tizz * 92)))}%`;

      if (dockBoomBarRef.current) dockBoomBarRef.current.style.height = boomPct;
      if (dockUhBarRef.current) dockUhBarRef.current.style.height = uhPct;
      if (dockTizzBarRef.current) dockTizzBarRef.current.style.height = tizzPct;
    },
    []
  );

  const handleTapTempo = useCallback(() => {
    const res = canvasHandleRef.current?.tapTempo();
    if (!res) return;
    if (res.tapsCount >= 2) {
      showNotice(`Tempo locked: ${res.bpm} BPM`);
    } else {
      showNotice('Tap 2–3 more beats to lock tempo');
    }
  }, [showNotice]);

  // Auto-hide UI into Zen Mode after 8 seconds of inactivity when enabled
  useEffect(() => {
    if (!config.zenAutoHide || sourceOpen || boardOpen || onboardingOpen || presetsOpen) return;
    let idleTimer = 0;
    const resetIdle = () => {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        setZenMode(true);
      }, 8000);
    };
    resetIdle();
    window.addEventListener('pointermove', resetIdle, { passive: true });
    window.addEventListener('pointerdown', resetIdle, { passive: true });
    window.addEventListener('keydown', resetIdle);
    return () => {
      window.clearTimeout(idleTimer);
      window.removeEventListener('pointermove', resetIdle);
      window.removeEventListener('pointerdown', resetIdle);
      window.removeEventListener('keydown', resetIdle);
    };
  }, [boardOpen, config.zenAutoHide, onboardingOpen, presetsOpen, sourceOpen]);

  const handleCompleteOnboarding = useCallback(() => {
    setOnboardingOpen(false);
    try {
      localStorage.setItem(ONBOARDING_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  const isHomeSpace = config.xrMode === 'home-space';
  const isStereo = config.xrMode === 'stereo-xr';
  const isListening = config.audioSource !== 'off';

  return (
    <main
      className="relative w-screen h-screen overflow-hidden"
      data-xr-mode={config.xrMode}
      data-quality-tier={config.qualityTier}
      data-zen-mode={zenMode ? 'on' : 'off'}
      data-folds={config.folds}
      data-symmetry={config.symmetryMode}
      data-palette={config.palette}
      data-pattern={config.pattern}
      data-audio-source={config.audioSource}
      data-bpm={Math.round(audioMeter.bpm)}
      data-sync-offset={config.audioSyncOffsetMs}
      data-intensity-curve={config.intensityCurve}
      data-seed={formatSeedCode(config.seed)}
      style={{
        background: isHomeSpace
          ? 'radial-gradient(circle at 50% 35%, #232a36 0%, #12161f 55%, #090b10 100%)'
          : '#07090d',
      }}
    >
      {/* Spatial Viewport: full-bleed in Full Space / Stereo XR, floating spatial window in Home Space */}
      <div
        className={
          isHomeSpace
            ? 'absolute inset-x-4 sm:inset-x-12 md:inset-x-20 top-16 sm:top-20 bottom-44 sm:bottom-48 flex flex-col items-center justify-center'
            : 'absolute inset-0'
        }
      >
        <div
          className={
            isHomeSpace
              ? 'relative w-full h-full max-w-5xl rounded-3xl overflow-hidden border border-white/22 shadow-[0_32px_90px_rgba(0,0,0,0.72)]'
              : 'relative w-full h-full'
          }
        >
          <KaleidoscopeCanvas
            ref={canvasHandleRef}
            config={config}
            scatterToken={scatterToken}
            audioListener={audioListenerRef.current}
            onScatter={handleTwist}
            onAudioSample={setAudioMeter}
            onBeatFrame={handleBeatFrame}
            onEqFrame={(eqBuf: Float32Array, meta: EqTelemetryMeta) => {
              liveEqRingRef.current?.updateFrame(eqBuf, meta);
            }}
            onReady={() => setCanvasReady(true)}
            onContextLostChange={setWebglContextLost}
            onXrSupportChange={setXrSupport}
            onXrSessionChange={setXrActive}
            onGyroStateChange={(supported) => setGyroSupported(supported)}
          />

          <OpticalSplashScreen ready={canvasReady} contextLost={webglContextLost} />

          {/* Stereo XR optical divider and quiet eye labels */}
          {isStereo && (
            <div className="pointer-events-none fixed inset-0 z-10 flex items-stretch justify-center">
              <div className="w-px h-full bg-white/30" />
              <span className="absolute top-16 left-5 text-[11px] font-mono text-white/75 tracking-wide">
                Left eye
              </span>
              <span className="absolute top-16 right-5 text-[11px] font-mono text-white/75 tracking-wide">
                Right eye
              </span>
            </div>
          )}

          {isHomeSpace && (
            <div className="pointer-events-none absolute top-3 left-4 text-[11px] font-medium text-white/75 tracking-wide">
              Home Space Window · 1280 × 760 dp
            </div>
          )}
        </div>

        {isHomeSpace && (
          <div className="pointer-events-none mt-3 flex flex-col items-center gap-1.5">
            <div className="w-28 h-1.5 rounded-full bg-white/45" />
          </div>
        )}
      </div>

      {/* Zen Mode minimal floating restore pill */}
      {zenMode && (
        <button
          type="button"
          onClick={() => setZenMode(false)}
          aria-label="Exit Zen Immersion Mode"
          data-testid="exit-zen-btn"
          className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0a0d14]/75 backdrop-blur-md border border-white/16 text-xs font-medium text-white/80 hover:text-white hover:bg-[#0a0d14]/92 transition-all"
        >
          <Eye className="w-3.5 h-3.5 text-[#e2b857]" aria-hidden="true" />
          <span>Show UI</span>
        </button>
      )}

      {/* Minimal Top Bar — hidden cleanly in Zen Mode */}
      {!zenMode && (
        <header className="fixed top-0 inset-x-0 z-30 flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-b from-black/55 via-black/20 to-transparent pointer-events-none">
          <div className="pointer-events-auto flex items-baseline gap-2.5 min-w-0">
            <h1 className="font-display text-base sm:text-xl font-semibold tracking-tight text-white whitespace-nowrap">
              AetherScope
            </h1>
            <span className="hidden sm:inline text-xs text-white/70 whitespace-nowrap">
              Android XR
            </span>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleSelectAudioSource(isListening ? 'off' : 'system')}
              aria-label={isListening ? 'Stop listening to audio output' : 'Listen to audio output'}
              aria-pressed={isListening}
              title="Listen directly to system / tab audio output"
              className={`inline-flex items-center justify-center gap-1.5 h-8 sm:h-auto px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 shadow-sm ${
                isListening
                  ? 'bg-[#171209]/92 border-[#e2b857]/75 text-[#f8dd96]'
                  : 'bg-[#0b0f16]/90 border-white/18 text-[#e6ebf3] hover:text-white hover:border-white/30'
              }`}
            >
              <MonitorSpeaker className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{isListening ? 'Listening' : 'Listen'}</span>
            </button>

            <button
              type="button"
              onClick={() => setEqRingOpen((prev) => !prev)}
              aria-label="Toggle 375 Hz Live 6-Band EQ Monitor"
              aria-pressed={eqRingOpen}
              title="Live 6-Band EQ Ring & Audio/XR Telemetry"
              className={`inline-flex items-center justify-center gap-1.5 h-8 sm:h-auto px-2.5 py-1.5 sm:py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 shadow-sm ${
                eqRingOpen
                  ? 'bg-[#0b1819]/92 border-teal-400/70 text-teal-200'
                  : 'bg-[#0b0f16]/90 border-white/18 text-[#e6ebf3] hover:text-white hover:border-white/30'
              }`}
            >
              <Activity className="w-3.5 h-3.5 text-teal-300" aria-hidden="true" />
              <span className="hidden lg:inline">EQ</span>
            </button>

            <button
              type="button"
              onClick={() => setPresetsOpen(true)}
              aria-label="Open My Kaleidoscopes Preset Studio"
              title="My Kaleidoscopes — save & share presets"
              className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-auto px-2.5 py-1.5 sm:py-2 rounded-lg bg-[#0b0f16]/90 border border-white/18 text-xs font-medium text-[#e6ebf3] hover:text-white hover:border-white/30 transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              <Bookmark className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              <span className="hidden lg:inline">Presets</span>
            </button>

            <button
              type="button"
              onClick={() => setComfortOpen((prev) => !prev)}
              aria-label="Comfort and accessibility settings"
              aria-pressed={comfortOpen}
              title="Comfort & Safety"
              className={`inline-flex items-center justify-center gap-1.5 h-8 sm:h-auto px-2.5 py-1.5 sm:py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 shadow-sm ${
                comfortOpen || config.softPulseGuard || config.comfortVignette > 0
                  ? 'bg-[#171209]/92 border-[#e2b857]/70 text-[#f8dd96]'
                  : 'bg-[#0b0f16]/90 border-white/18 text-[#e6ebf3] hover:text-white hover:border-white/30'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Comfort</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setZenMode(true);
                setComfortOpen(false);
                showNotice('Zen Immersion Mode — pure optics');
              }}
              aria-label="Enter Zen Immersion Mode"
              title="Zen Immersion Mode (hide all UI)"
              className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-auto px-2.5 py-1.5 sm:py-2 rounded-lg bg-[#0b0f16]/90 border border-white/18 text-xs font-medium text-[#e6ebf3] hover:text-white hover:border-white/30 transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline">Zen</span>
            </button>

            <button
              type="button"
              onClick={handleSnapshot}
              aria-label="Save snapshot image"
              className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-auto px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg bg-[#0b0f16]/90 border border-white/18 text-xs font-medium text-[#e6ebf3] hover:text-white hover:border-white/30 transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Snapshot</span>
            </button>

            <button
              type="button"
              onClick={() => setSourceOpen(true)}
              aria-label="View Android XR native source code"
              className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-auto px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg bg-[#0b0f16]/90 border border-white/18 text-xs font-medium text-[#e6ebf3] hover:text-white hover:border-white/30 transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">XR Source</span>
            </button>

            <button
              type="button"
              onClick={() =>
                xrActive
                  ? void canvasHandleRef.current?.exitWebXr()
                  : void handleEnterXr(xrSupport.vr ? 'immersive-vr' : 'immersive-ar')
              }
              aria-label={xrActive ? 'Exit XR headset session' : 'Enter XR mode'}
              className="inline-flex items-center gap-1.5 h-8 sm:h-auto px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-lg bg-[#e2b857] hover:bg-[#ecc76e] text-xs font-semibold text-[#0c0f14] transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              <Glasses className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{xrActive ? 'Exit XR' : 'Enter XR'}</span>
            </button>
          </div>
        </header>
      )}

      {/* Non-blocking status notice */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-lg bg-[#0c1017]/94 border border-white/18 text-xs font-medium text-white shadow-lg whitespace-nowrap pointer-events-none"
        >
          {notice}
        </div>
      )}

      {/* Subtle interaction hint when controls are collapsed */}
      {!zenMode && controlsCollapsed && (
        <p className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded-full bg-[#0a0d13]/75 border border-white/10 text-xs text-white/85 whitespace-nowrap hidden sm:block">
          Drag to steer · Double-tap to twist · Press H for controls
        </p>
      )}

      {/* Toggleable Comfort & Safety drawer */}
      <ComfortDrawer
        open={!zenMode && comfortOpen}
        config={config}
        onUpdate={updateConfig}
        onClose={() => setComfortOpen(false)}
      />

      {/* Skippable interactive first-run tutorial */}
      <OnboardingOverlay
        open={!zenMode && onboardingOpen}
        onComplete={handleCompleteOnboarding}
        onTriggerTwist={() => {
          handleTwist();
          canvasHandleRef.current?.triggerHaptic('glassClink');
        }}
        onOpenBoard={() => setBoardOpen(true)}
        onOpenMusicSync={() => {
          setEqRingOpen(true);
          void handleSelectAudioSource('system');
          handleCompleteOnboarding();
        }}
      />

      {/* Toggleable 375 Hz Live 6-Band EQ Ring & Audio/XR Telemetry Monitor */}
      <LiveEqRing
        ref={liveEqRingRef}
        open={!zenMode && eqRingOpen}
        audioActive={isListening}
        onClose={() => setEqRingOpen(false)}
      />

      {/* Unified collapsible bottom control dock */}
      {!zenMode && (
        <ControlDock
          config={config}
          audioMeter={audioMeter}
          collapsed={controlsCollapsed}
          xrSupport={xrSupport}
          xrActive={xrActive}
          gyroSupported={gyroSupported}
          beatLedRef={dockBeatLedRef}
          intensityMacroBarRef={dockIntensityMacroRef}
          intensityFastBarRef={dockIntensityFastRef}
          boomBarRef={dockBoomBarRef}
          uhBarRef={dockUhBarRef}
          tizzBarRef={dockTizzBarRef}
          onToggleCollapse={() => setControlsCollapsed((prev) => !prev)}
          onUpdate={updateConfig}
          onSelectAudioSource={(src) => void handleSelectAudioSource(src)}
          onOpenBoard={() => setBoardOpen(true)}
          onTwist={() => {
            handleTwist();
            canvasHandleRef.current?.triggerHaptic('glassClink');
          }}
          onRecenter={() => {
            canvasHandleRef.current?.recenterGaze();
            showNotice('Gaze recentered');
          }}
          onToggleGyro={() => void handleToggleGyro()}
          onToggleAudio={handleToggleAudio}
          onEnterXr={(mode) => void handleEnterXr(mode)}
          onTapTempo={handleTapTempo}
        />
      )}

      {/* Native Android / Jetpack Compose for XR project blueprint modal */}
      <AndroidXrSourceModal
        open={sourceOpen}
        folds={config.folds}
        seed={config.seed}
        onClose={() => setSourceOpen(false)}
      />

      {/* 4x3 Artisan Stained-Glass Inspiration Board modal */}
      <InspirationBoardModal
        open={boardOpen}
        activePaletteId={config.palette}
        onSelectTheme={handleSelectBoardTheme}
        onClose={() => setBoardOpen(false)}
      />

      {/* Unlimited Preset Studio ("My Kaleidoscopes") */}
      <PresetStudioModal
        open={presetsOpen}
        onClose={() => setPresetsOpen(false)}
        presets={savedPresets}
        onSaveCurrent={handleSavePreset}
        onLoadPreset={handleLoadPreset}
        onDeletePreset={handleDeletePreset}
        onImportShareCode={handleImportShareCode}
      />
    </main>
  );
}
