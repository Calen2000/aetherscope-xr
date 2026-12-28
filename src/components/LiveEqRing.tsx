import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { Activity, X } from 'lucide-react';
import {
  EQ_SLOT_HAT_FLICKER,
  EQ_SLOT_KICK,
  EQ_SLOT_KICK_HIT,
  EQ_SLOT_LOW_MID,
  EQ_SLOT_MID,
  EQ_SLOT_SNARE,
  EQ_SLOT_SNARE_HIT,
  EQ_SLOT_SUB,
  EQ_SLOT_TREBLE,
  EqTelemetryMeta,
} from '../kaleidoscope/workletProtocol';

export interface LiveEqRingHandle {
  updateFrame: (eqBuf: Float32Array, meta: EqTelemetryMeta) => void;
}

interface LiveEqRingProps {
  open: boolean;
  audioActive: boolean;
  onClose: () => void;
}

const BAND_META = [
  { id: 'sub', label: 'Sub', range: '20–60 Hz', color: '#818cf8', slot: EQ_SLOT_SUB, angleDeg: -90 },
  { id: 'kick', label: 'Kick', range: '60–150 Hz', color: '#f59e0b', slot: EQ_SLOT_KICK, angleDeg: -30 },
  { id: 'bass', label: 'Bass', range: '150–500 Hz', color: '#fb923c', slot: EQ_SLOT_LOW_MID, angleDeg: 30 },
  { id: 'vocals', label: 'Vocals', range: '500–2k Hz', color: '#c084fc', slot: EQ_SLOT_MID, angleDeg: 90 },
  { id: 'snare', label: 'Snare', range: '2–6 kHz', color: '#fde047', slot: EQ_SLOT_SNARE, angleDeg: 150 },
  { id: 'hats', label: 'Hats', range: '6–18 kHz', color: '#2dd4bf', slot: EQ_SLOT_TREBLE, angleDeg: 210 },
] as const;

export const LiveEqRing = forwardRef<LiveEqRingHandle, LiveEqRingProps>(({ open, audioActive, onClose }, ref) => {
  const barRefs = useRef<Array<HTMLDivElement | null>>([null, null, null, null, null, null]);
  const arcRefs = useRef<Array<SVGPathElement | null>>([null, null, null, null, null, null]);
  const kickDotRef = useRef<HTMLSpanElement | null>(null);
  const snareDotRef = useRef<HTMLSpanElement | null>(null);
  const hatDotRef = useRef<HTMLSpanElement | null>(null);
  const hzTextRef = useRef<HTMLSpanElement | null>(null);
  const latencyTextRef = useRef<HTMLSpanElement | null>(null);
  const fpsTextRef = useRef<HTMLSpanElement | null>(null);
  const transportTextRef = useRef<HTMLSpanElement | null>(null);
  const lastTextUpdateRef = useRef<number>(0);

  useImperativeHandle(ref, () => ({
    updateFrame: (eqBuf: Float32Array, meta: EqTelemetryMeta) => {
      for (let i = 0; i < 6; i++) {
        const val = Math.max(0, Math.min(1, eqBuf[BAND_META[i].slot]));
        const barEl = barRefs.current[i];
        if (barEl) {
          barEl.style.width = `${Math.max(4, Math.round(val * 100))}%`;
        }
        const arcEl = arcRefs.current[i];
        if (arcEl) {
          arcEl.style.strokeWidth = `${(4.5 + val * 8.5).toFixed(2)}`;
          arcEl.style.opacity = `${(0.32 + val * 0.68).toFixed(2)}`;
        }
      }

      const kickHit = eqBuf[EQ_SLOT_KICK_HIT];
      const snareHit = eqBuf[EQ_SLOT_SNARE_HIT];
      const hatFlick = eqBuf[EQ_SLOT_HAT_FLICKER];

      if (kickDotRef.current) {
        kickDotRef.current.style.opacity = `${(0.25 + kickHit * 0.75).toFixed(2)}`;
        kickDotRef.current.style.transform = `scale(${(1 + kickHit * 0.35).toFixed(2)})`;
      }
      if (snareDotRef.current) {
        snareDotRef.current.style.opacity = `${(0.25 + snareHit * 0.75).toFixed(2)}`;
        snareDotRef.current.style.transform = `scale(${(1 + snareHit * 0.35).toFixed(2)})`;
      }
      if (hatDotRef.current) {
        hatDotRef.current.style.opacity = `${(0.25 + hatFlick * 0.75).toFixed(2)}`;
        hatDotRef.current.style.transform = `scale(${(1 + hatFlick * 0.35).toFixed(2)})`;
      }

      // Throttle numeric telemetry text DOM writes to ~4 Hz to avoid layout churn
      const now = performance.now();
      if (now - lastTextUpdateRef.current >= 240) {
        lastTextUpdateRef.current = now;
        if (hzTextRef.current) hzTextRef.current.textContent = `${Math.round(meta.threadHz)} Hz`;
        if (latencyTextRef.current) {
          latencyTextRef.current.textContent = `${meta.latencyMs.toFixed(1)} ms`;
        }
        if (fpsTextRef.current) fpsTextRef.current.textContent = `${Math.round(meta.fps)} FPS`;
        if (transportTextRef.current) {
          transportTextRef.current.textContent = meta.transport.toUpperCase();
        }
      }
    },
  }));

  if (!open) return null;

  const describeArc = (startDeg: number, endDeg: number, r: number): string => {
    const cx = 56;
    const cy = 56;
    const s = (startDeg * Math.PI) / 180;
    const e = (endDeg * Math.PI) / 180;
    const x1 = cx + r * Math.cos(s);
    const y1 = cy + r * Math.sin(s);
    const x2 = cx + r * Math.cos(e);
    const y2 = cy + r * Math.sin(e);
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  };

  return (
    <aside
      aria-label="Live 6-Band EQ Monitor and Telemetry"
      data-testid="live-eq-ring"
      className="fixed right-4 top-16 z-30 w-72 sm:w-80 rounded-2xl bg-[#0a0f18]/88 backdrop-blur-xl border border-white/15 shadow-2xl p-3.5 text-white"
    >
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-1.5">
          <Activity className="w-4 h-4 text-teal-300" />
          <span className="text-xs font-semibold tracking-wide">Live EQ Ring · 6-Band</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            ref={transportTextRef}
            className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-mono text-teal-200"
            title="Worklet transport mode"
          >
            {audioActive ? 'PORT' : 'IDLE'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition"
            aria-label="Close Live EQ Ring"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Radial 6-band EQ ring + 6 isolated band meters */}
      <div className="flex items-center gap-3">
        <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
          <svg viewBox="0 0 112 112" className="w-28 h-28">
            <circle cx="56" cy="56" r="40" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
            {BAND_META.map((band, idx) => (
              <path
                key={band.id}
                ref={(el) => {
                  arcRefs.current[idx] = el;
                }}
                d={describeArc(band.angleDeg - 24, band.angleDeg + 24, 40)}
                fill="none"
                stroke={band.color}
                strokeWidth="5"
                strokeLinecap="round"
                opacity="0.35"
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <div className="flex items-center gap-1.5">
              <span
                ref={kickDotRef}
                className="w-2 h-2 rounded-full bg-amber-400"
                title="Kick trigger"
                style={{ opacity: 0.25 }}
              />
              <span
                ref={snareDotRef}
                className="w-2 h-2 rounded-full bg-yellow-300"
                title="Snare trigger"
                style={{ opacity: 0.25 }}
              />
              <span
                ref={hatDotRef}
                className="w-2 h-2 rounded-full bg-teal-300"
                title="Hi-hat trigger"
                style={{ opacity: 0.25 }}
              />
            </div>
            <span className="mt-1 text-[9px] font-mono text-white/55">
              {audioActive ? 'LIVE' : 'STANDBY'}
            </span>
          </div>
        </div>

        <div className="flex-1 space-y-1.5 min-w-0">
          {BAND_META.map((band, idx) => (
            <div key={band.id} className="space-y-0.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-medium text-white/85">{band.label}</span>
                <span className="text-[9px] font-mono text-white/45">{band.range}</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  ref={(el) => {
                    barRefs.current[idx] = el;
                  }}
                  className="h-full rounded-full"
                  style={{ width: '6%', backgroundColor: band.color }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Compact Real-Time Telemetry Strip */}
      <div className="mt-3 pt-2.5 border-t border-white/10 grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded-lg bg-white/[0.04] px-1.5 py-1">
          <div className="text-[9px] text-white/50">Audio Thread</div>
          <span ref={hzTextRef} className="text-[11px] font-mono font-semibold text-teal-200">
            375 Hz
          </span>
        </div>
        <div className="rounded-lg bg-white/[0.04] px-1.5 py-1">
          <div className="text-[9px] text-white/50">Audio Latency</div>
          <span ref={latencyTextRef} className="text-[11px] font-mono font-semibold text-amber-200">
            0.0 ms
          </span>
        </div>
        <div className="rounded-lg bg-white/[0.04] px-1.5 py-1">
          <div className="text-[9px] text-white/50">XR Render</div>
          <span ref={fpsTextRef} className="text-[11px] font-mono font-semibold text-white">
            60 FPS
          </span>
        </div>
      </div>
    </aside>
  );
});

LiveEqRing.displayName = 'LiveEqRing';
