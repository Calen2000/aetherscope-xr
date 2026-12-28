import { Eye, ShieldCheck, Sliders, X } from 'lucide-react';
import { KaleidoscopeConfig } from '../kaleidoscope/math';

interface ComfortDrawerProps {
  open: boolean;
  config: KaleidoscopeConfig;
  onUpdate: (patch: Partial<KaleidoscopeConfig>) => void;
  onClose: () => void;
}

export function ComfortDrawer({ open, config, onUpdate, onClose }: ComfortDrawerProps) {
  if (!open) return null;

  return (
    <aside
      aria-label="Comfort and accessibility settings"
      data-testid="comfort-drawer"
      className="fixed top-14 sm:top-16 right-3 sm:right-6 z-35 w-[min(330px,calc(100vw-24px))] rounded-2xl bg-[#0a0d14]/92 backdrop-blur-xl border border-white/15 shadow-[0_20px_54px_rgba(0,0,0,0.68)] p-4 text-[#edf1f7]"
    >
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#e2b857]" aria-hidden="true" />
          <h2 className="font-display text-sm font-semibold text-white">Comfort &amp; Safety</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close comfort settings"
          className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/8 hover:bg-white/16 text-[#b5becc] hover:text-white transition-colors"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="pt-3 flex flex-col gap-3.5">
        {/* Max rotation speed limiter */}
        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#cbd4e1]">
              <Sliders className="w-3.5 h-3.5 text-[#9ca7b8]" aria-hidden="true" />
              <span>Max rotation speed</span>
            </span>
            <span className="font-mono tabular-nums text-[#f5d580]">
              {config.maxRotationSpeed.toFixed(2)}×
            </span>
          </div>
          <input
            type="range"
            min={0.3}
            max={2.5}
            step={0.05}
            value={config.maxRotationSpeed}
            onChange={(e) => onUpdate({ maxRotationSpeed: parseFloat(e.target.value) })}
            className="optical-slider"
            aria-label="Maximum rotation speed limiter"
          />
          <span className="text-[10px] text-[#8b96a8]">
            Caps chamber spin velocity during intense drops for XR comfort.
          </span>
        </label>

        {/* Peripheral comfort vignette */}
        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#cbd4e1]">
              <Eye className="w-3.5 h-3.5 text-[#9ca7b8]" aria-hidden="true" />
              <span>Peripheral comfort vignette</span>
            </span>
            <span className="font-mono tabular-nums text-[#f5d580]">
              {Math.round(config.comfortVignette * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={config.comfortVignette}
            onChange={(e) => onUpdate({ comfortVignette: parseFloat(e.target.value) })}
            className="optical-slider"
            aria-label="Peripheral comfort vignette intensity"
          />
          <span className="text-[10px] text-[#8b96a8]">
            Softly narrows outer peripheral motion for motion-sensitive viewers.
          </span>
        </label>

        {/* Photosensitivity / Soft-Pulse Guard */}
        <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/10">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-medium text-white">Photosensitivity / Soft-Pulse Guard</span>
            <span className="text-[10px] text-[#8b96a8]">
              Caps sudden strobe-like beat flashes &amp; high-contrast transients.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.softPulseGuard}
            onClick={() => onUpdate({ softPulseGuard: !config.softPulseGuard })}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              config.softPulseGuard ? 'bg-[#e2b857]' : 'bg-white/16'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-[#0a0d14] transition-transform ${
                config.softPulseGuard ? 'translate-x-4.5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Zen Auto-Hide UI */}
        <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/10">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-medium text-white">Auto-hide UI in Zen Mode</span>
            <span className="text-[10px] text-[#8b96a8]">
              Fades menus away after 8 seconds of inactivity for pure optics.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.zenAutoHide}
            onClick={() => onUpdate({ zenAutoHide: !config.zenAutoHide })}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              config.zenAutoHide ? 'bg-[#e2b857]' : 'bg-white/16'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-[#0a0d14] transition-transform ${
                config.zenAutoHide ? 'translate-x-4.5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>
    </aside>
  );
}
