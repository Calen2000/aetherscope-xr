import { clamp } from './math';

export const MIN_BPM = 70;
export const MAX_BPM = 170;
export const ONSET_HISTORY_WINDOW_MS = 10000;
export const LOCAL_ENERGY_WINDOW_MS = 1000;
export const ONSET_COOLDOWN_MS = 220;

export interface BeatClockSnapshot {
  bpm: number;
  beatPhase: number; // 0..1 continuous ramp per beat
  beatPulse: number; // 1.0 on beat -> snappy exponential decay to 0.0
  barPhase: number; // 0..1 over 4-beat measure
  tempoLocked: boolean;
  onsetTriggered: boolean;
  beatWrapped: boolean;
  tempoConfidence: number;
}

export interface BeatClockUpdateInput {
  nowMs: number;
  dtSec: number;
  lowEndEnergy: number; // instantaneous 40-160 Hz energy (0..1)
  sensitivity: number; // 0.5..3.0 user sensitivity multiplier
  syncOffsetMs: number; // -250..+250 ms manual user offset
  reportedLatencyMs?: number; // automatic AudioContext (baseLatency + outputLatency) in ms
  audioActive: boolean;
}

function wrap01(v: number): number {
  const w = v % 1;
  return w < 0 ? w + 1 : w;
}

/**
 * Signed circular phase difference in [-0.5, 0.5].
 */
export function circularPhaseDelta(target: number, current: number): number {
  let diff = wrap01(target) - wrap01(current);
  if (diff > 0.5) diff -= 1;
  if (diff < -0.5) diff += 1;
  return diff;
}

/**
 * Folds any candidate tempo (e.g. half-time 58 BPM or double-time 248 BPM)
 * cleanly into the musical [70, 170] BPM window.
 */
export function foldBpmToRange(rawBpm: number): number {
  if (!Number.isFinite(rawBpm) || rawBpm <= 1) return 120;
  let bpm = rawBpm;
  let guard = 0;
  while (bpm < MIN_BPM && guard < 6) {
    bpm *= 2;
    guard++;
  }
  while (bpm > MAX_BPM && guard < 12) {
    bpm /= 2;
    guard++;
  }
  return clamp(bpm, MIN_BPM, MAX_BPM);
}

/**
 * Computes instantaneous low-end (40-160 Hz) kick/sub energy from raw FFT byte bins.
 * Combines mean + peak so punchy transients register without muddy bleed.
 */
export function computeLowEndEnergy(
  bins: Uint8Array,
  sampleRate: number,
  fftSize: number
): number {
  if (bins.length === 0 || sampleRate <= 0 || fftSize <= 0) return 0;
  const hzPerBin = sampleRate / fftSize;
  const maxIdx = bins.length - 1;
  const start = clamp(Math.floor(40 / hzPerBin), 0, maxIdx);
  const end = clamp(Math.ceil(160 / hzPerBin), start, maxIdx);

  let sum = 0;
  let peak = 0;
  let count = 0;
  for (let i = start; i <= end; i++) {
    const v = bins[i] / 255;
    sum += v * v; // energy-weighted emphasis on loud kick bins
    if (v > peak) peak = v;
    count++;
  }
  const rms = count > 0 ? Math.sqrt(sum / count) : 0;
  return clamp(rms * 0.55 + peak * 0.45, 0, 1);
}

/**
 * Clusters inter-onset intervals across a rolling 10s window of onset timestamps
 * to find the dominant tempo inside [70, 170] BPM.
 */
export function estimateBpmFromOnsets(
  onsetTimestampsMs: readonly number[],
  nowMs?: number
): { bpm: number; confidence: number } | null {
  const refNow = nowMs ?? onsetTimestampsMs[onsetTimestampsMs.length - 1] ?? 0;
  const recent = onsetTimestampsMs.filter(
    (t) => Number.isFinite(t) && refNow - t <= ONSET_HISTORY_WINDOW_MS && t <= refNow + 5
  );
  if (recent.length < 3) return null;

  const bucketCount = MAX_BPM - MIN_BPM + 1;
  const histogram = new Float64Array(bucketCount);
  const candidates: Array<{ bpm: number; weight: number }> = [];

  for (let i = 1; i < recent.length; i++) {
    for (let lag = 1; lag <= 2 && i - lag >= 0; lag++) {
      const intervalMs = recent[i] - recent[i - lag];
      if (intervalMs < 180 || intervalMs > 2200) continue;

      const folded = foldBpmToRange(60000 / intervalMs);
      const ageSec = Math.max(0, (refNow - recent[i]) / 1000);
      const recencyWeight = Math.exp(-ageSec * 0.14);
      const lagWeight = lag === 1 ? 1.0 : 0.45;
      const weight = recencyWeight * lagWeight;

      candidates.push({ bpm: folded, weight });

      const centerBin = Math.round(folded) - MIN_BPM;
      for (let d = -3; d <= 3; d++) {
        const bin = centerBin + d;
        if (bin >= 0 && bin < bucketCount) {
          const kernel = Math.exp(-(d * d) / 3.2);
          histogram[bin] += weight * kernel;
        }
      }
    }
  }

  if (candidates.length === 0) return null;

  let bestBin = 0;
  let bestScore = -1;
  let totalWeight = 0;
  for (let b = 0; b < bucketCount; b++) {
    if (histogram[b] > bestScore) {
      bestScore = histogram[b];
      bestBin = b;
    }
  }
  for (const c of candidates) {
    totalWeight += c.weight;
  }

  const peakBpm = MIN_BPM + bestBin;
  let weightedSum = 0;
  let clusterWeight = 0;
  for (const c of candidates) {
    if (Math.abs(c.bpm - peakBpm) <= 4.5) {
      weightedSum += c.bpm * c.weight;
      clusterWeight += c.weight;
    }
  }

  const bpm = clusterWeight > 0 ? weightedSum / clusterWeight : peakBpm;
  const confidence = totalWeight > 0 ? clamp(clusterWeight / totalWeight, 0, 1) : 0;
  return {
    bpm: clamp(bpm, MIN_BPM, MAX_BPM),
    confidence,
  };
}

/**
 * Low-latency dynamic energy onset detector + phase-locked BeatClock.
 * Maintains a 1-second rolling local average (40-160 Hz), 220ms refractory cooldown,
 * 10-second onset clustering for BPM estimation, and smooth coasting during breakdowns.
 */
export class BeatClock {
  private energyWindow: Array<{ t: number; e: number }> = [];
  private energySum = 0;
  private onsetTimestamps: number[] = [];
  private tapTimestamps: number[] = [];
  private lastOnsetMs = -Infinity;

  private currentBpm = 120;
  private targetBpm = 120;
  private tempoConfidence = 0;
  private tempoLocked = false;
  private manualLockUntilMs = 0;

  private rawBeatPhase = 0; // unshifted internal phase [0, 1)
  private beatCounter = 0;
  private prevDisplayPhase = 0;
  private beatPulse = 0;

  reset(): void {
    this.energyWindow = [];
    this.energySum = 0;
    this.onsetTimestamps = [];
    this.tapTimestamps = [];
    this.lastOnsetMs = -Infinity;
    this.currentBpm = 120;
    this.targetBpm = 120;
    this.tempoConfidence = 0;
    this.tempoLocked = false;
    this.manualLockUntilMs = 0;
    this.rawBeatPhase = 0;
    this.beatCounter = 0;
    this.prevDisplayPhase = 0;
    this.beatPulse = 0;
  }

  getBpm(): number {
    return this.currentBpm;
  }

  /**
   * Manual Tap Tempo: call 3-4 times on the beat to immediately lock BPM and phase.
   */
  registerTap(nowMs: number): { bpm: number; tapsCount: number } {
    const lastTap = this.tapTimestamps[this.tapTimestamps.length - 1];
    if (lastTap !== undefined && nowMs - lastTap > 2200) {
      this.tapTimestamps = [];
    }
    this.tapTimestamps.push(nowMs);
    if (this.tapTimestamps.length > 8) {
      this.tapTimestamps.shift();
    }

    // Align downbeat phase crisply on every manual tap
    this.rawBeatPhase = 0;
    this.beatPulse = 1.0;

    if (this.tapTimestamps.length >= 2) {
      const intervals: number[] = [];
      for (let i = 1; i < this.tapTimestamps.length; i++) {
        const dt = this.tapTimestamps[i] - this.tapTimestamps[i - 1];
        if (dt >= 200 && dt <= 2000) intervals.push(dt);
      }
      if (intervals.length > 0) {
        const sorted = [...intervals].sort((a, b) => a - b);
        const medianMs = sorted[Math.floor(sorted.length / 2)];
        const tappedBpm = foldBpmToRange(60000 / medianMs);
        this.currentBpm = tappedBpm;
        this.targetBpm = tappedBpm;
        this.tempoLocked = true;
        this.tempoConfidence = 1.0;
        // Hold manual tap lock gently for 8 seconds so live onsets nudge phase rather than overriding tempo
        this.manualLockUntilMs = nowMs + 8000;
      }
    }

    return {
      bpm: Math.round(this.currentBpm),
      tapsCount: this.tapTimestamps.length,
    };
  }

  update(input: BeatClockUpdateInput): BeatClockSnapshot {
    const { nowMs, lowEndEnergy, sensitivity, syncOffsetMs, audioActive } = input;
    const safeDt = clamp(input.dtSec, 0.001, 0.1);
    let onsetTriggered = false;

    if (audioActive) {
      // 1. Update rolling 1-second local energy average
      this.energyWindow.push({ t: nowMs, e: lowEndEnergy });
      this.energySum += lowEndEnergy;
      while (this.energyWindow.length > 0 && nowMs - this.energyWindow[0].t > LOCAL_ENERGY_WINDOW_MS) {
        const dropped = this.energyWindow.shift();
        if (dropped) this.energySum -= dropped.e;
      }
      const windowCount = Math.max(1, this.energyWindow.length);
      const localAvg = Math.max(0, this.energySum / windowCount);

      // Sensitivity scales threshold multiplier: higher sensitivity catches softer kicks cleanly
      const sensitivityThreshold = clamp(1.72 - (sensitivity - 1.0) * 0.28, 1.24, 2.25);
      const noiseFloor = clamp(0.11 / clamp(sensitivity, 0.6, 2.5), 0.04, 0.16);
      const cooldownElapsed = nowMs - this.lastOnsetMs >= ONSET_COOLDOWN_MS;

      if (
        cooldownElapsed &&
        this.energyWindow.length >= 6 &&
        lowEndEnergy > noiseFloor &&
        lowEndEnergy > localAvg * sensitivityThreshold
      ) {
        onsetTriggered = true;
        this.lastOnsetMs = nowMs;
        this.onsetTimestamps.push(nowMs);
        while (
          this.onsetTimestamps.length > 0 &&
          nowMs - this.onsetTimestamps[0] > ONSET_HISTORY_WINDOW_MS
        ) {
          this.onsetTimestamps.shift();
        }

        // 2. Estimate dominant BPM from rolling 10s onset window (unless recently tap-locked)
        if (nowMs >= this.manualLockUntilMs) {
          const est = estimateBpmFromOnsets(this.onsetTimestamps, nowMs);
          if (est && est.confidence >= 0.34) {
            this.targetBpm = est.bpm;
            this.tempoConfidence = est.confidence;
            this.tempoLocked = true;
          }
        }

        // 3. Phase-lock nudge: gently align predicted beat clock toward real onset without harsh snap
        const phaseErr = circularPhaseDelta(0, this.rawBeatPhase);
        if (Math.abs(phaseErr) < 0.3) {
          const nudgeGain = this.tempoLocked ? 0.24 : 0.42;
          this.rawBeatPhase = wrap01(this.rawBeatPhase + phaseErr * nudgeGain);
        } else if (!this.tempoLocked) {
          this.rawBeatPhase = 0;
        }
      }
    } else {
      // Clear live onset window when microphone/system audio turns off, keeping manual tap tempo if set
      if (this.energyWindow.length > 0) {
        this.energyWindow = [];
        this.energySum = 0;
      }
    }

    // Smoothly converge live BPM toward detected target BPM (coasts seamlessly during quiet breakdowns)
    const bpmAlpha = 1 - Math.exp(-2.6 * safeDt);
    this.currentBpm = clamp(
      this.currentBpm + (this.targetBpm - this.currentBpm) * bpmAlpha,
      MIN_BPM,
      MAX_BPM
    );

    // Advance continuous beat phase
    const beatsAdvanced = (safeDt * this.currentBpm) / 60;
    const prevRaw = this.rawBeatPhase;
    const nextRaw = prevRaw + beatsAdvanced;
    if (nextRaw >= 1) {
      this.beatCounter += Math.floor(nextRaw);
    }
    this.rawBeatPhase = wrap01(nextRaw);

    // Auto-compensate AudioContext hardware latency (baseLatency + outputLatency)
    // before applying the user's manual Audio Sync Offset slider (-250ms to +250ms)
    const autoLatencyMs = clamp(input.reportedLatencyMs ?? 0, 0, 250);
    const totalOffsetMs = clamp(syncOffsetMs, -250, 250) - autoLatencyMs;
    const offsetBeats = (totalOffsetMs / 1000) * (this.currentBpm / 60);
    const displayPhase = wrap01(this.rawBeatPhase + offsetBeats);

    // Detect beat wrap on the offset-compensated clock
    const beatWrapped = displayPhase < this.prevDisplayPhase - 0.5 || beatsAdvanced >= 1;
    this.prevDisplayPhase = displayPhase;

    // Decay snappy beat pulse exponentially (~180ms crisp kick)
    this.beatPulse *= Math.exp(-11.5 * safeDt);
    if (beatWrapped || (onsetTriggered && Math.abs(circularPhaseDelta(0, displayPhase)) < 0.16)) {
      this.beatPulse = 1.0;
    }

    const barProgress = ((this.beatCounter % 4) + this.rawBeatPhase + offsetBeats) / 4;
    const barPhase = wrap01(barProgress);

    return {
      bpm: this.currentBpm,
      beatPhase: displayPhase,
      beatPulse: clamp(this.beatPulse, 0, 1),
      barPhase,
      tempoLocked: this.tempoLocked,
      onsetTriggered,
      beatWrapped,
      tempoConfidence: this.tempoConfidence,
    };
  }
}
