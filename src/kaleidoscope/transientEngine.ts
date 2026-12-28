import { clamp } from './math';

export interface TransientSnapshot {
  /** Sub-bass & kick drum transient punch (24–140 Hz), crisp ~6ms attack / ~125ms decay. */
  boom: number;
  /** Sustained sub-bass pressure (24–140 Hz) for deep optical breathing. */
  boomBody: number;
  /** Snare, clap, vocal formant, & mid synth stab transient (220–2600 Hz). */
  uh: number;
  /** Sustained mid/vocal harmonic fullness (220–2600 Hz). */
  uhBody: number;
  /** Hi-hat, cymbal, shaker & sibilant shimmer transient (4000–14500 Hz). */
  tizz: number;
  /** Sustained high-frequency air & sparkle (4000–14500 Hz). */
  tizzAir: number;
  /** Combined instantaneous musical impact across all three voices. */
  impact: number;
}

export const ZERO_TRANSIENT_SNAPSHOT: TransientSnapshot = {
  boom: 0,
  boomBody: 0,
  uh: 0,
  uhBody: 0,
  tizz: 0,
  tizzAir: 0,
  impact: 0,
};

interface BandState {
  prevFlux: number;
  avgEnergy: number;
  avgFlux: number;
  hit: number;
  body: number;
}

function createBandState(): BandState {
  return {
    prevFlux: 0,
    avgEnergy: 0,
    avgFlux: 0,
    hit: 0,
    body: 0,
  };
}

/**
 * Computes normalized spectral energy and positive half-wave rectified spectral flux
 * across a specific frequency window [lowHz, highHz] compared against `prevBins`.
 */
export function computeBandFlux(
  bins: Uint8Array,
  prevBins: Float32Array,
  sampleRate: number,
  fftSize: number,
  lowHz: number,
  highHz: number
): { energy: number; flux: number; peak: number } {
  if (bins.length === 0 || sampleRate <= 0 || fftSize <= 0) {
    return { energy: 0, flux: 0, peak: 0 };
  }

  const hzPerBin = sampleRate / fftSize;
  const maxIdx = Math.min(bins.length, prevBins.length) - 1;
  const start = clamp(Math.floor(lowHz / hzPerBin), 0, maxIdx);
  const end = clamp(Math.ceil(highHz / hzPerBin), start, maxIdx);

  let energySqSum = 0;
  let fluxSum = 0;
  let peak = 0;
  let peakFlux = 0;
  let count = 0;

  for (let i = start; i <= end; i++) {
    const v = bins[i] / 255;
    const prev = prevBins[i];
    const diff = v - prev;
    if (diff > 0) {
      // Emphasize sharper bin jumps so real percussion & vocal attacks stand out over steady drones
      const weighted = diff * (0.75 + v * 0.75);
      fluxSum += weighted;
      if (weighted > peakFlux) peakFlux = weighted;
    }
    energySqSum += v * v;
    if (v > peak) peak = v;
    count++;
  }

  if (count <= 0) return { energy: 0, flux: 0, peak: 0 };

  const rmsEnergy = Math.sqrt(energySqSum / count);
  const meanFlux = fluxSum / count;
  return {
    energy: clamp(rmsEnergy * 0.62 + peak * 0.38, 0, 1),
    flux: clamp(meanFlux * 0.58 + peakFlux * 0.42, 0, 1),
    peak,
  };
}

/**
 * Multi-band positive spectral-flux transient tracker engineered so every musical gesture
 * triggers its own immediate optical response:
 * - BOOM (24–140 Hz): kick drums, 808 drops, sub hits
 * - UH   (220–2600 Hz): snares, claps, vocals, synth & guitar punches
 * - TIZZ (4000–14500 Hz): hi-hats, cymbals, shakers, metallic sizzle
 */
export class MultiBandTransientTracker {
  private prevBins: Float32Array = new Float32Array(1024);
  private initialized = false;
  private boomState: BandState = createBandState();
  private uhState: BandState = createBandState();
  private tizzState: BandState = createBandState();

  reset(): void {
    this.prevBins.fill(0);
    this.initialized = false;
    this.boomState = createBandState();
    this.uhState = createBandState();
    this.tizzState = createBandState();
  }

  update(
    bins: Uint8Array,
    sampleRate: number,
    fftSize: number,
    dtSec: number,
    sensitivity: number,
    audioActive: boolean
  ): TransientSnapshot {
    const dt = clamp(dtSec, 0.001, 0.1);

    if (!audioActive || bins.length === 0) {
      this.initialized = false;
      const decay = Math.exp(-8.0 * dt);
      for (const st of [this.boomState, this.uhState, this.tizzState]) {
        st.hit *= decay;
        st.body *= decay;
        st.avgEnergy *= decay;
        st.avgFlux *= decay;
      }
      return this.snapshot();
    }

    if (this.prevBins.length !== bins.length) {
      this.prevBins = new Float32Array(bins.length);
      this.initialized = false;
    }

    if (!this.initialized) {
      for (let i = 0; i < bins.length; i++) {
        this.prevBins[i] = bins[i] / 255;
      }
      this.initialized = true;
      return this.snapshot();
    }

    const gain = clamp(sensitivity, 0.5, 3.0);

    // Measure raw energy + positive spectral flux across all 3 perceptual voices
    const boomRaw = computeBandFlux(bins, this.prevBins, sampleRate, fftSize, 24, 140);
    const uhRaw = computeBandFlux(bins, this.prevBins, sampleRate, fftSize, 220, 2600);
    const tizzRaw = computeBandFlux(bins, this.prevBins, sampleRate, fftSize, 4000, 14500);

    // Update previous-frame spectrum with slight leaky memory so slow 2-frame attacks still register cleanly
    const memAlpha = clamp(1 - Math.exp(-38 * dt), 0.35, 0.85);
    for (let i = 0; i < bins.length; i++) {
      const cur = bins[i] / 255;
      this.prevBins[i] = this.prevBins[i] + (cur - this.prevBins[i]) * memAlpha;
    }

    // Step each voice with tailored attack/decay physics
    // BOOM: weighty kick punch (fast attack, punchy 125ms release)
    this.stepBand(this.boomState, boomRaw.energy, boomRaw.flux, dt, gain, {
      energyGain: 1.25,
      fluxGain: 4.8,
      thresholdMul: 1.18,
      noiseFloor: 0.028,
      attackRate: 85,
      decayRate: 8.2,
      bodyAttack: 26,
      bodyDecay: 6.5,
    });

    // UH: vocal/snare/chord punch (snappy crack + warm midrange presence)
    this.stepBand(this.uhState, uhRaw.energy, uhRaw.flux, dt, gain, {
      energyGain: 1.32,
      fluxGain: 5.4,
      thresholdMul: 1.16,
      noiseFloor: 0.022,
      attackRate: 78,
      decayRate: 7.4,
      bodyAttack: 22,
      bodyDecay: 5.8,
    });

    // TIZZ: razor-sharp hi-hat/cymbal sizzle (ultra-fast 4ms attack, brisk 75ms sparkle decay)
    this.stepBand(this.tizzState, tizzRaw.energy, tizzRaw.flux, dt, gain, {
      energyGain: 1.45,
      fluxGain: 6.8,
      thresholdMul: 1.12,
      noiseFloor: 0.014,
      attackRate: 120,
      decayRate: 13.5,
      bodyAttack: 34,
      bodyDecay: 9.2,
    });

    return this.snapshot();
  }

  private stepBand(
    st: BandState,
    rawEnergy: number,
    rawFlux: number,
    dt: number,
    gain: number,
    params: {
      energyGain: number;
      fluxGain: number;
      thresholdMul: number;
      noiseFloor: number;
      attackRate: number;
      decayRate: number;
      bodyAttack: number;
      bodyDecay: number;
    }
  ): void {
    const scaledEnergy = clamp(rawEnergy * params.energyGain * (0.68 + gain * 0.38), 0, 1.4);
    const scaledFlux = clamp(rawFlux * params.fluxGain * (0.65 + gain * 0.42), 0, 1.8);

    // Rolling adaptive baseline (~650ms) so loud compressed tracks STILL pop on every hit
    const avgAlpha = 1 - Math.exp(-1.55 * dt);
    st.avgEnergy += (scaledEnergy - st.avgEnergy) * avgAlpha;
    st.avgFlux += (scaledFlux - st.avgFlux) * avgAlpha;

    // Excess transient above adaptive local flux + energy surge
    const fluxThreshold = Math.max(params.noiseFloor, st.avgFlux * params.thresholdMul);
    const fluxExcess = Math.max(0, scaledFlux - fluxThreshold * 0.65);
    const energyJump = Math.max(0, scaledEnergy - st.avgEnergy * 1.12);

    const targetHit = clamp(
      Math.pow(clamp(fluxExcess * 1.35 + energyJump * 1.15, 0, 1.35), 0.85),
      0,
      1.25
    );

    const hitRate = targetHit > st.hit ? params.attackRate : params.decayRate;
    const hitAlpha = 1 - Math.exp(-hitRate * dt);
    st.hit = clamp(st.hit + (targetHit - st.hit) * hitAlpha, 0, 1.25);

    const bodyTarget = clamp(scaledEnergy, 0, 1.2);
    const bodyRate = bodyTarget > st.body ? params.bodyAttack : params.bodyDecay;
    const bodyAlpha = 1 - Math.exp(-bodyRate * dt);
    st.body = clamp(st.body + (bodyTarget - st.body) * bodyAlpha, 0, 1.2);

    st.prevFlux = scaledFlux;
  }

  private snapshot(): TransientSnapshot {
    const boom = clamp(this.boomState.hit, 0, 1.25);
    const boomBody = clamp(this.boomState.body, 0, 1.2);
    const uh = clamp(this.uhState.hit, 0, 1.25);
    const uhBody = clamp(this.uhState.body, 0, 1.2);
    const tizz = clamp(this.tizzState.hit, 0, 1.25);
    const tizzAir = clamp(this.tizzState.body, 0, 1.2);
    const impact = clamp(boom * 0.46 + uh * 0.34 + tizz * 0.28, 0, 1.25);

    return {
      boom,
      boomBody,
      uh,
      uhBody,
      tizz,
      tizzAir,
      impact,
    };
  }
}
