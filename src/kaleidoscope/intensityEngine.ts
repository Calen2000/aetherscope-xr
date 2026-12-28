import { IntensityCurve, clamp } from './math';

export const IDLE_INTENSITY = 0.15;
export const SILENCE_GATE_HOLD_SEC = 1.5;

export interface IntensitySnapshot {
  loudness: number; // Raw RMS loudness (0..1)
  intensityFast: number; // Fast envelope (~40ms attack / ~180ms release) in [0, 1]
  intensityMacro: number; // Macro section envelope (~2-4s rolling) in [0, 1]
  isSilent: boolean;
  rollingPeak: number;
  rollingFloor: number;
}

export interface IntensityUpdateInput {
  dtSec: number;
  rms: number;
  sensitivity: number; // 0.5..3.0
  curve: IntensityCurve;
  audioActive: boolean;
}

/**
 * Computes Root Mean Square (RMS) loudness from a Web Audio time-domain sample buffer.
 */
export function computeTimeDomainRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (Number.isFinite(s)) {
      sumSq += s * s;
    }
  }
  return clamp(Math.sqrt(sumSq / samples.length), 0, 1);
}

/**
 * Applies the selected dynamic range / intensity curve to normalized loudness [0..1].
 * - chill: compressed, gentle ceiling for relaxing ambient visuals
 * - balanced: natural musical dynamics
 * - hyper: expanded quiet-vs-drop contrast for dramatic choruses and drops
 */
export function applyIntensityCurve(normalized: number, curve: IntensityCurve): number {
  const n = clamp(normalized, 0, 1);
  if (curve === 'chill') {
    return clamp(0.12 + Math.pow(n, 0.72) * 0.58, 0, 0.72);
  }
  if (curve === 'hyper') {
    if (n <= 0.45) {
      return clamp(Math.pow(n / 0.45, 1.45) * 0.24, 0, 1);
    }
    const upper = (n - 0.45) / 0.55;
    return clamp(0.24 + Math.pow(upper, 0.76) * 0.76, 0, 1);
  }
  return n;
}

/**
 * Real-time musical intensity & loudness tracker:
 * - Auto-ranges across a ~17-second rolling peak and floor so both quiet acoustic
 *   tracks and heavily compressed loudness-war tracks preserve musical contrast.
 * - Produces dual-speed intensity envelopes (fast transient + slow section macro).
 * - Gates silence after 1.5s below the noise floor into a calm 0.15 idle drift.
 */
export class IntensityTracker {
  private initialized = false;
  private rollingPeak = 0.08;
  private rollingFloor = 0.01;
  private silenceElapsedSec = SILENCE_GATE_HOLD_SEC;
  private intensityFast = IDLE_INTENSITY;
  private intensityMacro = IDLE_INTENSITY;
  private currentLoudness = 0;

  reset(): void {
    this.initialized = false;
    this.rollingPeak = 0.08;
    this.rollingFloor = 0.01;
    this.silenceElapsedSec = SILENCE_GATE_HOLD_SEC;
    this.intensityFast = IDLE_INTENSITY;
    this.intensityMacro = IDLE_INTENSITY;
    this.currentLoudness = 0;
  }

  getSnapshot(): IntensitySnapshot {
    return {
      loudness: this.currentLoudness,
      intensityFast: this.intensityFast,
      intensityMacro: this.intensityMacro,
      isSilent: this.silenceElapsedSec >= SILENCE_GATE_HOLD_SEC,
      rollingPeak: this.rollingPeak,
      rollingFloor: this.rollingFloor,
    };
  }

  update(input: IntensityUpdateInput): IntensitySnapshot {
    const dt = clamp(input.dtSec, 0.001, 0.1);
    const gain = clamp(input.sensitivity, 0.5, 3.0);
    const scaledRms = clamp(input.rms * (0.72 + gain * 0.35), 0, 1);
    this.currentLoudness = clamp(input.rms, 0, 1);

    // Threshold beneath which input is treated as paused / dead silence
    const absoluteSilenceFloor = 0.006;
    const activeSignal = input.audioActive && scaledRms > absoluteSilenceFloor;

    let targetNormalized = IDLE_INTENSITY;

    if (!activeSignal) {
      this.silenceElapsedSec = Math.min(10, this.silenceElapsedSec + dt);
      // Slowly relax peak/floor while idle without snapping immediately
      const idleRelax = 1 - Math.exp(-dt / 18.0);
      this.rollingPeak += (0.08 - this.rollingPeak) * idleRelax;
      this.rollingFloor += (0.01 - this.rollingFloor) * idleRelax;
    } else {
      if (!this.initialized) {
        this.initialized = true;
        this.rollingFloor = scaledRms * 0.85;
        this.rollingPeak = Math.max(0.055, scaledRms * 1.45);
      }

      // Update 18-second rolling peak: fast rise on loud drops, slow ~18s decay
      if (scaledRms >= this.rollingPeak) {
        const peakAttack = 1 - Math.exp(-dt / 0.14);
        this.rollingPeak += (scaledRms - this.rollingPeak) * peakAttack;
      } else {
        const peakDecay = 1 - Math.exp(-dt / 18.0);
        this.rollingPeak += (Math.max(0.045, scaledRms) - this.rollingPeak) * peakDecay;
      }

      // Update 18-second rolling noise/verse floor: tracks lower envelope without overtaking peak
      if (scaledRms <= this.rollingFloor) {
        const floorDrop = 1 - Math.exp(-dt / 0.45);
        this.rollingFloor += (scaledRms - this.rollingFloor) * floorDrop;
      } else {
        const floorRise = 1 - Math.exp(-dt / 18.0);
        const capFloor = Math.min(scaledRms, this.rollingPeak * 0.68);
        this.rollingFloor += (capFloor - this.rollingFloor) * floorRise;
      }

      const span = Math.max(0.032, this.rollingPeak - this.rollingFloor);
      const rawNormalized = clamp((scaledRms - this.rollingFloor) / span, 0, 1);

      // Check whether signal dropped near noise floor (quiet pause between tracks)
      if (scaledRms <= this.rollingFloor * 1.08 && rawNormalized < 0.04) {
        this.silenceElapsedSec = Math.min(10, this.silenceElapsedSec + dt);
      } else {
        this.silenceElapsedSec = 0;
      }

      targetNormalized = applyIntensityCurve(rawNormalized, input.curve);
    }

    const isSilent = !input.audioActive || this.silenceElapsedSec >= SILENCE_GATE_HOLD_SEC;

    if (isSilent) {
      // Silence / Pause gate: smoothly glide into calm 0.15 idle drift instead of freezing
      const gateEaseFast = 1 - Math.exp(-dt / 0.55);
      const gateEaseMacro = 1 - Math.exp(-dt / 1.4);
      this.intensityFast += (IDLE_INTENSITY - this.intensityFast) * gateEaseFast;
      this.intensityMacro += (IDLE_INTENSITY - this.intensityMacro) * gateEaseMacro;
    } else {
      // Dual-speed envelopes:
      // Fast: ~40ms attack, ~180ms release
      const fastTau = targetNormalized > this.intensityFast ? 0.04 : 0.18;
      const fastAlpha = 1 - Math.exp(-dt / fastTau);
      this.intensityFast += (targetNormalized - this.intensityFast) * fastAlpha;

      // Macro: ~2.6s rise, ~3.4s release for Intro / Verse / Buildup / Drop / Breakdown flow
      const macroTau = targetNormalized > this.intensityMacro ? 2.6 : 3.4;
      const macroAlpha = 1 - Math.exp(-dt / macroTau);
      this.intensityMacro += (targetNormalized - this.intensityMacro) * macroAlpha;
    }

    this.intensityFast = clamp(this.intensityFast, 0, 1);
    this.intensityMacro = clamp(this.intensityMacro, 0, 1);

    return {
      loudness: this.currentLoudness,
      intensityFast: this.intensityFast,
      intensityMacro: this.intensityMacro,
      isSilent,
      rollingPeak: this.rollingPeak,
      rollingFloor: this.rollingFloor,
    };
  }
}
