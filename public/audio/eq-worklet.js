/**
 * AetherScope XR — Off-Main-Thread 375 Hz 6-Band "Boots & Cats" AudioWorkletProcessor.
 * Processes every 128-sample render quantum (~2.67ms at 48 kHz) with zero per-block allocations,
 * sub-frame peak holding, and lock-free SharedArrayBuffer (or pre-allocated MessagePort fallback).
 */

const SLOT_SUB = 0;
const SLOT_KICK = 1;
const SLOT_LOW_MID = 2;
const SLOT_MID = 3;
const SLOT_SNARE = 4;
const SLOT_TREBLE = 5;
const SLOT_KICK_HIT = 6;
const SLOT_SNARE_HIT = 7;
const SLOT_HAT_FLICKER = 8;
const SLOT_RMS = 9;
const SLOT_SAMPLE_RATE = 10;
const SLOT_QUANTUM_HZ = 11;
const SLOT_BLOCKS = 12;
const SLOT_PEAK_HELD = 13;
const SLOT_COUNT = 14;
const SAB_DATA_OFFSET = Int32Array.BYTES_PER_ELEMENT * 4;

function makeBandpass(sr, lowHz, highHz) {
  const clampedHigh = Math.min(highHz, sr * 0.45);
  const clampedLow = Math.max(15, Math.min(lowHz, clampedHigh * 0.8));
  const f0 = Math.sqrt(clampedLow * clampedHigh);
  const bwOct = Math.max(0.25, Math.log2(clampedHigh / clampedLow));
  const w0 = (2 * Math.PI * f0) / sr;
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

class AetherScopeEq375Processor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const sr = typeof sampleRate === 'number' && sampleRate > 0 ? sampleRate : 48000;
    this.sr = sr;

    // 6 strictly isolated 4th-order (cascaded dual-biquad) bandpass filters:
    // Sub 20-60, Kick 60-150, LowMid 150-500, Mid 500-2k, Snare 2k-6k, Treble 6k-18k
    this.a0 = makeBandpass(sr, 20, 60); this.b0 = makeBandpass(sr, 20, 60);
    this.a1 = makeBandpass(sr, 60, 150); this.b1 = makeBandpass(sr, 60, 150);
    this.a2 = makeBandpass(sr, 150, 500); this.b2 = makeBandpass(sr, 150, 500);
    this.a3 = makeBandpass(sr, 500, 2000); this.b3 = makeBandpass(sr, 500, 2000);
    this.a4 = makeBandpass(sr, 2000, 6000); this.b4 = makeBandpass(sr, 2000, 6000);
    this.a5 = makeBandpass(sr, 6000, 18000); this.b5 = makeBandpass(sr, 6000, 18000);

    // Pre-allocated state arrays (zero GC allocations in process())
    this.env = new Float32Array(6);
    this.floor = new Float32Array(6);
    this.prevFlux = new Float32Array(6);
    this.held = new Float32Array(SLOT_COUNT);
    this.portOut = new Float32Array(SLOT_COUNT);

    this.attackMs = new Float32Array([30, 0, 28, 20, 0, 0]);
    this.releaseMs = new Float32Array([200, 105, 180, 140, 65, 35]);
    this.gains = new Float32Array([4.5, 4.6, 4.0, 4.1, 5.4, 6.4]);

    this.kickHit = 0;
    this.snareHit = 0;
    this.hatFlicker = 0;
    this.blocksProcessed = 0;
    this.blocksSinceFlush = 0;
    this.portCountdown = 0;

    // Lock-free SharedArrayBuffer bridge when crossOriginIsolated
    const sab = options && options.processorOptions && options.processorOptions.sab;
    if (sab && typeof SharedArrayBuffer !== 'undefined' && sab instanceof SharedArrayBuffer) {
      this.sabCtrl = new Int32Array(sab, 0, 4);
      this.sabData = new Float32Array(sab, SAB_DATA_OFFSET, SLOT_COUNT);
    } else {
      this.sabCtrl = null;
      this.sabData = null;
    }

    this.port.onmessage = (ev) => {
      if (ev.data === 'flush') {
        this._flushPeaks();
      }
    };
  }

  _flushPeaks() {
    for (let b = 0; b < 6; b++) {
      this.held[b] = this.env[b];
    }
    this.held[SLOT_KICK_HIT] = this.kickHit;
    this.held[SLOT_SNARE_HIT] = this.snareHit;
    this.held[SLOT_HAT_FLICKER] = this.hatFlicker;
    this.held[SLOT_RMS] = 0;
    this.blocksSinceFlush = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const ch0 = input[0];
    if (!ch0 || ch0.length === 0) return true;
    const ch1 = input.length > 1 ? input[1] : null;
    const n = ch0.length;
    const dtMs = (n / this.sr) * 1000;

    // If main thread signaled a SAB read-and-flush, reset sub-frame peaks cleanly first
    if (this.sabCtrl && Atomics.exchange(this.sabCtrl, 1, 0) === 1) {
      this._flushPeaks();
    }

    const a0 = this.a0, b0 = this.b0;
    const a1 = this.a1, b1 = this.b1;
    const a2 = this.a2, b2 = this.b2;
    const a3 = this.a3, b3 = this.b3;
    const a4 = this.a4, b4 = this.b4;
    const a5 = this.a5, b5 = this.b5;

    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    let s4 = 0;
    let s5 = 0;
    let sAll = 0;

    for (let i = 0; i < n; i++) {
      const x = ch1 ? 0.5 * (ch0[i] + ch1[i]) : ch0[i];
      sAll += x * x;

      const t0 = a0.b0 * x + a0.b2 * a0.x2 - a0.a1 * a0.y1 - a0.a2 * a0.y2;
      a0.x2 = a0.x1; a0.x1 = x; a0.y2 = a0.y1; a0.y1 = t0;
      const y0 = b0.b0 * t0 + b0.b2 * b0.x2 - b0.a1 * b0.y1 - b0.a2 * b0.y2;
      b0.x2 = b0.x1; b0.x1 = t0; b0.y2 = b0.y1; b0.y1 = y0;
      s0 += y0 * y0;

      const t1 = a1.b0 * x + a1.b2 * a1.x2 - a1.a1 * a1.y1 - a1.a2 * a1.y2;
      a1.x2 = a1.x1; a1.x1 = x; a1.y2 = a1.y1; a1.y1 = t1;
      const y1 = b1.b0 * t1 + b1.b2 * b1.x2 - b1.a1 * b1.y1 - b1.a2 * b1.y2;
      b1.x2 = b1.x1; b1.x1 = t1; b1.y2 = b1.y1; b1.y1 = y1;
      s1 += y1 * y1;

      const t2 = a2.b0 * x + a2.b2 * a2.x2 - a2.a1 * a2.y1 - a2.a2 * a2.y2;
      a2.x2 = a2.x1; a2.x1 = x; a2.y2 = a2.y1; a2.y1 = t2;
      const y2 = b2.b0 * t2 + b2.b2 * b2.x2 - b2.a1 * b2.y1 - b2.a2 * b2.y2;
      b2.x2 = b2.x1; b2.x1 = t2; b2.y2 = b2.y1; b2.y1 = y2;
      s2 += y2 * y2;

      const t3 = a3.b0 * x + a3.b2 * a3.x2 - a3.a1 * a3.y1 - a3.a2 * a3.y2;
      a3.x2 = a3.x1; a3.x1 = x; a3.y2 = a3.y1; a3.y1 = t3;
      const y3 = b3.b0 * t3 + b3.b2 * b3.x2 - b3.a1 * b3.y1 - b3.a2 * b3.y2;
      b3.x2 = b3.x1; b3.x1 = t3; b3.y2 = b3.y1; b3.y1 = y3;
      s3 += y3 * y3;

      const t4 = a4.b0 * x + a4.b2 * a4.x2 - a4.a1 * a4.y1 - a4.a2 * a4.y2;
      a4.x2 = a4.x1; a4.x1 = x; a4.y2 = a4.y1; a4.y1 = t4;
      const y4 = b4.b0 * t4 + b4.b2 * b4.x2 - b4.a1 * b4.y1 - b4.a2 * b4.y2;
      b4.x2 = b4.x1; b4.x1 = t4; b4.y2 = b4.y1; b4.y1 = y4;
      s4 += y4 * y4;

      const t5 = a5.b0 * x + a5.b2 * a5.x2 - a5.a1 * a5.y1 - a5.a2 * a5.y2;
      a5.x2 = a5.x1; a5.x1 = x; a5.y2 = a5.y1; a5.y1 = t5;
      const y5 = b5.b0 * t5 + b5.b2 * b5.x2 - b5.a1 * b5.y1 - b5.a2 * b5.y2;
      b5.x2 = b5.x1; b5.x1 = t5; b5.y2 = b5.y1; b5.y1 = y5;
      s5 += y5 * y5;
    }

    const invN = 1 / n;
    const totalRms = Math.min(1, Math.sqrt(sAll * invN) * 2.8);

    for (let b = 0; b < 6; b++) {
      const sumSq = b === 0 ? s0 : b === 1 ? s1 : b === 2 ? s2 : b === 3 ? s3 : b === 4 ? s4 : s5;
      const scaled = Math.min(1, Math.sqrt(sumSq * invN) * this.gains[b]);
      const floorRate = scaled < this.floor[b] ? 0.14 : 0.012;
      this.floor[b] += (scaled - this.floor[b]) * floorRate;
      const norm = Math.min(1, Math.max(0, scaled - this.floor[b] * 0.42 - 0.015) * 1.35);

      const prev = this.env[b];
      if (norm > prev) {
        const atk = this.attackMs[b];
        this.env[b] = atk <= 0.1 ? norm : prev + (norm - prev) * (1 - Math.exp(-dtMs / atk));
      } else {
        this.env[b] = prev + (norm - prev) * (1 - Math.exp(-dtMs / this.releaseMs[b]));
      }

      const flux = Math.max(0, norm - this.prevFlux[b]);
      this.prevFlux[b] = this.prevFlux[b] * 0.72 + norm * 0.28;

      if (b === 1) {
        this.kickHit = Math.max(this.kickHit * Math.exp(-dtMs / 105), Math.min(1, flux * 2.4));
      } else if (b === 4) {
        const clean = Math.max(0, flux - this.env[1] * 0.12) * 2.8;
        this.snareHit = Math.max(this.snareHit * Math.exp(-dtMs / 65), Math.min(1, clean));
      } else if (b === 5) {
        const clean = Math.max(0, flux - this.env[1] * 0.08) * 3.1;
        this.hatFlicker = Math.max(this.hatFlicker * Math.exp(-dtMs / 35), Math.min(1, clean));
      }

      // Sub-frame peak hold across all 128-sample blocks between XR frames
      if (this.env[b] > this.held[b]) this.held[b] = this.env[b];
    }

    if (this.kickHit > this.held[SLOT_KICK_HIT]) this.held[SLOT_KICK_HIT] = this.kickHit;
    if (this.snareHit > this.held[SLOT_SNARE_HIT]) this.held[SLOT_SNARE_HIT] = this.snareHit;
    if (this.hatFlicker > this.held[SLOT_HAT_FLICKER]) this.held[SLOT_HAT_FLICKER] = this.hatFlicker;
    if (totalRms > this.held[SLOT_RMS]) this.held[SLOT_RMS] = totalRms;

    this.blocksProcessed += 1;
    this.blocksSinceFlush += 1;
    this.held[SLOT_SAMPLE_RATE] = this.sr;
    this.held[SLOT_QUANTUM_HZ] = this.sr / n;
    this.held[SLOT_BLOCKS] = this.blocksProcessed;
    this.held[SLOT_PEAK_HELD] = this.blocksSinceFlush;

    if (this.sabData && this.sabCtrl) {
      for (let i = 0; i < SLOT_COUNT; i++) {
        this.sabData[i] = this.held[i];
      }
      Atomics.add(this.sabCtrl, 0, 1);
    } else {
      // Pre-allocated MessagePort fallback (~125 Hz cadence to keep sub-frame peaks fresh without flooding)
      this.portCountdown += 1;
      if (this.portCountdown >= 3) {
        this.portCountdown = 0;
        for (let i = 0; i < SLOT_COUNT; i++) {
          this.portOut[i] = this.held[i];
        }
        this.port.postMessage(this.portOut);
      }
    }

    return true;
  }
}

registerProcessor('aetherscope-eq-375hz', AetherScopeEq375Processor);
