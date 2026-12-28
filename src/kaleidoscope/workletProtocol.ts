/**
 * Shared protocol & zero-allocation DSP specification for the 375 Hz 6-Band
 * "Boots & Cats" AudioWorklet pipeline.
 */

export const EQ_SLOT_SUB = 0; // 20–60 Hz (30ms attack, 200ms release)
export const EQ_SLOT_KICK = 1; // 60–150 Hz (0ms attack, 105ms release)
export const EQ_SLOT_LOW_MID = 2; // 150–500 Hz (rolling bassline groove)
export const EQ_SLOT_MID = 3; // 500 Hz–2 kHz (20ms attack, 140ms release)
export const EQ_SLOT_SNARE = 4; // 2–6 kHz (0ms attack, 65ms release)
export const EQ_SLOT_TREBLE = 5; // 6–18 kHz (0ms attack, 35ms release)
export const EQ_SLOT_KICK_HIT = 6; // Isolated kick onset trigger
export const EQ_SLOT_SNARE_HIT = 7; // Isolated snare/clap onset trigger
export const EQ_SLOT_HAT_FLICKER = 8; // Isolated hi-hat micro-flutter trigger
export const EQ_SLOT_RMS = 9; // Overall RMS loudness
export const EQ_SLOT_SAMPLE_RATE = 10; // AudioContext sampleRate (e.g. 48000)
export const EQ_SLOT_QUANTUM_HZ = 11; // Render quantum rate (sampleRate / 128, e.g. 375 Hz)
export const EQ_SLOT_BLOCKS = 12; // Total 128-sample blocks processed
export const EQ_SLOT_PEAK_HELD = 13; // Number of sub-frame blocks merged since last read

export const EQ_SLOT_COUNT = 14;
export const EQ_SAB_BYTE_LENGTH = Int32Array.BYTES_PER_ELEMENT * 4 + Float32Array.BYTES_PER_ELEMENT * EQ_SLOT_COUNT;
export const EQ_SAB_DATA_OFFSET = Int32Array.BYTES_PER_ELEMENT * 4;

export interface EqTelemetryMeta {
  threadHz: number;
  latencyMs: number;
  fps: number;
  transport: 'sab' | 'port' | 'fft';
}

export function isSharedArrayBufferAvailable(): boolean {
  return (
    typeof SharedArrayBuffer !== 'undefined' &&
    typeof Atomics !== 'undefined' &&
    typeof globalThis !== 'undefined' &&
    Boolean((globalThis as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated)
  );
}

interface BiquadState {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

function createBandpass(sampleRate: number, lowHz: number, highHz: number): BiquadState {
  const clampedHigh = Math.min(highHz, sampleRate * 0.45);
  const clampedLow = Math.max(15, Math.min(lowHz, clampedHigh * 0.8));
  const f0 = Math.sqrt(clampedLow * clampedHigh);
  const bwOct = Math.max(0.25, Math.log2(clampedHigh / clampedLow));
  const w0 = (2 * Math.PI * f0) / sampleRate;
  const sinW0 = Math.sin(w0);
  const cosW0 = Math.cos(w0);
  const alpha = sinW0 * Math.sinh((Math.LN2 / 2) * bwOct * (w0 / Math.max(1e-5, sinW0)));
  const a0 = 1 + alpha;
  return {
    b0: alpha / a0,
    b1: 0,
    b2: -alpha / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
    x1: 0,
    x2: 0,
    y1: 0,
    y2: 0,
  };
}

function stepBiquad(s: BiquadState, x: number): number {
  const y = s.b0 * x + s.b1 * s.x1 + s.b2 * s.x2 - s.a1 * s.y1 - s.a2 * s.y2;
  s.x2 = s.x1;
  s.x1 = x;
  s.y2 = s.y1;
  s.y1 = y;
  return y;
}

/**
 * Pure-TS deterministic mirror of the 375 Hz AudioWorklet 6-band biquad + sub-frame
 * peak holding engine (used for unit verification and fallback DSP).
 */
export class SixBandEqDsp {
  private readonly sampleRate: number;
  private readonly stageA: [BiquadState, BiquadState, BiquadState, BiquadState, BiquadState, BiquadState];
  private readonly stageB: [BiquadState, BiquadState, BiquadState, BiquadState, BiquadState, BiquadState];
  private readonly env = new Float32Array(6);
  private readonly floor = new Float32Array(6);
  private readonly prevFlux = new Float32Array(6);
  private readonly held = new Float32Array(EQ_SLOT_COUNT);
  private kickHit = 0;
  private snareHit = 0;
  private hatFlicker = 0;
  private blocksProcessed = 0;
  private blocksSinceFlush = 0;

  // Per-band attack/release (ms) tuned to the 6-band "Boots & Cats" specification
  private readonly attackMs = [30, 0, 28, 20, 0, 0];
  private readonly releaseMs = [200, 105, 180, 140, 65, 35];
  private readonly gains = [4.5, 4.6, 4.0, 4.1, 5.4, 6.4];

  constructor(sampleRate = 48000) {
    this.sampleRate = sampleRate;
    this.stageA = [
      createBandpass(sampleRate, 20, 60),
      createBandpass(sampleRate, 60, 150),
      createBandpass(sampleRate, 150, 500),
      createBandpass(sampleRate, 500, 2000),
      createBandpass(sampleRate, 2000, 6000),
      createBandpass(sampleRate, 6000, 18000),
    ];
    this.stageB = [
      createBandpass(sampleRate, 20, 60),
      createBandpass(sampleRate, 60, 150),
      createBandpass(sampleRate, 150, 500),
      createBandpass(sampleRate, 500, 2000),
      createBandpass(sampleRate, 2000, 6000),
      createBandpass(sampleRate, 6000, 18000),
    ];
  }

  /** Processes a single 128-sample render quantum with zero allocations. */
  processBlock(samples: Float32Array): void {
    const n = samples.length;
    if (n === 0) return;

    const dtMs = (n / this.sampleRate) * 1000;
    let sumSq0 = 0;
    let sumSq1 = 0;
    let sumSq2 = 0;
    let sumSq3 = 0;
    let sumSq4 = 0;
    let sumSq5 = 0;
    let sumSqAll = 0;

    const a0 = this.stageA[0], b0 = this.stageB[0];
    const a1 = this.stageA[1], b1 = this.stageB[1];
    const a2 = this.stageA[2], b2 = this.stageB[2];
    const a3 = this.stageA[3], b3 = this.stageB[3];
    const a4 = this.stageA[4], b4 = this.stageB[4];
    const a5 = this.stageA[5], b5 = this.stageB[5];

    for (let i = 0; i < n; i++) {
      const x = samples[i];
      sumSqAll += x * x;
      const y0 = stepBiquad(b0, stepBiquad(a0, x));
      const y1 = stepBiquad(b1, stepBiquad(a1, x));
      const y2 = stepBiquad(b2, stepBiquad(a2, x));
      const y3 = stepBiquad(b3, stepBiquad(a3, x));
      const y4 = stepBiquad(b4, stepBiquad(a4, x));
      const y5 = stepBiquad(b5, stepBiquad(a5, x));
      sumSq0 += y0 * y0;
      sumSq1 += y1 * y1;
      sumSq2 += y2 * y2;
      sumSq3 += y3 * y3;
      sumSq4 += y4 * y4;
      sumSq5 += y5 * y5;
    }

    const invN = 1 / n;
    const rawRms0 = Math.sqrt(sumSq0 * invN);
    const rawRms1 = Math.sqrt(sumSq1 * invN);
    const rawRms2 = Math.sqrt(sumSq2 * invN);
    const rawRms3 = Math.sqrt(sumSq3 * invN);
    const rawRms4 = Math.sqrt(sumSq4 * invN);
    const rawRms5 = Math.sqrt(sumSq5 * invN);
    const totalRms = Math.min(1, Math.sqrt(sumSqAll * invN) * 2.8);

    for (let b = 0; b < 6; b++) {
      const raw =
        b === 0
          ? rawRms0
          : b === 1
            ? rawRms1
            : b === 2
              ? rawRms2
              : b === 3
                ? rawRms3
                : b === 4
                  ? rawRms4
                  : rawRms5;
      const scaled = Math.min(1, raw * this.gains[b]);
      // Adaptive noise-floor tracker prevents steady bleed between bands
      const floorRate = scaled < this.floor[b] ? 0.14 : 0.012;
      this.floor[b] += (scaled - this.floor[b]) * floorRate;
      const gated = Math.max(0, scaled - this.floor[b] * 0.42 - 0.015);
      const norm = Math.min(1, gated * 1.35);

      const prev = this.env[b];
      if (norm > prev) {
        const atk = this.attackMs[b];
        if (atk <= 0.1) {
          this.env[b] = norm;
        } else {
          const alpha = 1 - Math.exp(-dtMs / atk);
          this.env[b] = prev + (norm - prev) * alpha;
        }
      } else {
        const rel = this.releaseMs[b];
        const alpha = 1 - Math.exp(-dtMs / rel);
        this.env[b] = prev + (norm - prev) * alpha;
      }

      // Compute positive flux for isolated onset triggers
      const flux = Math.max(0, norm - this.prevFlux[b]);
      this.prevFlux[b] = this.prevFlux[b] * 0.72 + norm * 0.28;

      if (b === 1) {
        const kickFlux = flux * 2.4;
        this.kickHit = Math.max(this.kickHit * Math.exp(-dtMs / 105), Math.min(1, kickFlux));
      } else if (b === 4) {
        // Subtract kick dominance so heavy bass drops never falsely trigger snare glints
        const snareClean = Math.max(0, flux - this.env[1] * 0.12) * 2.8;
        this.snareHit = Math.max(this.snareHit * Math.exp(-dtMs / 65), Math.min(1, snareClean));
      } else if (b === 5) {
        const hatClean = Math.max(0, flux - this.env[1] * 0.08) * 3.1;
        this.hatFlicker = Math.max(this.hatFlicker * Math.exp(-dtMs / 35), Math.min(1, hatClean));
      }

      // Sub-frame peak holding
      if (this.env[b] > this.held[b]) this.held[b] = this.env[b];
    }

    if (this.kickHit > this.held[EQ_SLOT_KICK_HIT]) this.held[EQ_SLOT_KICK_HIT] = this.kickHit;
    if (this.snareHit > this.held[EQ_SLOT_SNARE_HIT]) this.held[EQ_SLOT_SNARE_HIT] = this.snareHit;
    if (this.hatFlicker > this.held[EQ_SLOT_HAT_FLICKER]) this.held[EQ_SLOT_HAT_FLICKER] = this.hatFlicker;
    if (totalRms > this.held[EQ_SLOT_RMS]) this.held[EQ_SLOT_RMS] = totalRms;

    this.blocksProcessed += 1;
    this.blocksSinceFlush += 1;
    this.held[EQ_SLOT_SAMPLE_RATE] = this.sampleRate;
    this.held[EQ_SLOT_QUANTUM_HZ] = this.sampleRate / n;
    this.held[EQ_SLOT_BLOCKS] = this.blocksProcessed;
    this.held[EQ_SLOT_PEAK_HELD] = this.blocksSinceFlush;
  }

  /** Reads held sub-frame peaks into `out` and flushes peak accumulators cleanly. */
  flushInto(out: Float32Array): void {
    for (let i = 0; i < EQ_SLOT_COUNT; i++) {
      out[i] = this.held[i];
    }
    // Reset sub-frame peaks to current instantaneous envelopes so next frame captures fresh peaks
    for (let b = 0; b < 6; b++) {
      this.held[b] = this.env[b];
    }
    this.held[EQ_SLOT_KICK_HIT] = this.kickHit;
    this.held[EQ_SLOT_SNARE_HIT] = this.snareHit;
    this.held[EQ_SLOT_HAT_FLICKER] = this.hatFlicker;
    this.held[EQ_SLOT_RMS] = 0;
    this.blocksSinceFlush = 0;
  }
}
