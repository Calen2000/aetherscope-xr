import test from 'node:test';
import assert from 'node:assert/strict';
import { MultiBandTransientTracker, computeBandFlux } from './transientEngine';

function fillHzRange(
  bins: Uint8Array,
  sampleRate: number,
  fftSize: number,
  lowHz: number,
  highHz: number,
  value: number
): void {
  const hzPerBin = sampleRate / fftSize;
  const start = Math.max(0, Math.floor(lowHz / hzPerBin));
  const end = Math.min(bins.length - 1, Math.ceil(highHz / hzPerBin));
  for (let i = start; i <= end; i++) {
    bins[i] = value;
  }
}

test('computeBandFlux isolates positive spectral jumps inside target frequency bands', () => {
  const sampleRate = 48000;
  const fftSize = 2048;
  const bins = new Uint8Array(fftSize / 2);
  const prev = new Float32Array(fftSize / 2);

  fillHzRange(bins, sampleRate, fftSize, 55, 95, 220);
  const boom = computeBandFlux(bins, prev, sampleRate, fftSize, 24, 140);
  const uh = computeBandFlux(bins, prev, sampleRate, fftSize, 220, 2600);
  const tizz = computeBandFlux(bins, prev, sampleRate, fftSize, 4000, 14500);

  assert.ok(boom.flux > 0.35 && boom.energy > 0.35);
  assert.equal(uh.flux, 0);
  assert.equal(tizz.flux, 0);
});

test('MultiBandTransientTracker fires BOOM, UH, and TIZZ independently without cross-bleed', () => {
  const sampleRate = 48000;
  const fftSize = 2048;
  const tracker = new MultiBandTransientTracker();
  const quiet = new Uint8Array(fftSize / 2);

  // Prime baseline with quiet frames
  for (let i = 0; i < 6; i++) {
    tracker.update(quiet, sampleRate, fftSize, 0.016, 1.35, true);
  }

  // 1. Sub/Kick BOOM hit (60 Hz)
  const kickBins = new Uint8Array(fftSize / 2);
  fillHzRange(kickBins, sampleRate, fftSize, 45, 110, 235);
  const boomSnap = tracker.update(kickBins, sampleRate, fftSize, 0.016, 1.35, true);
  assert.ok(boomSnap.boom > 0.45, `expected strong boom hit, got ${boomSnap.boom}`);
  assert.ok(boomSnap.uh < 0.05, `expected minimal uh bleed on kick, got ${boomSnap.uh}`);
  assert.ok(boomSnap.tizz < 0.05, `expected minimal tizz bleed on kick, got ${boomSnap.tizz}`);

  // Let decay across several quiet frames
  for (let i = 0; i < 30; i++) {
    tracker.update(quiet, sampleRate, fftSize, 0.016, 1.35, true);
  }

  // 2. Vocal / Snare UH hit (700–1600 Hz)
  const uhBins = new Uint8Array(fftSize / 2);
  fillHzRange(uhBins, sampleRate, fftSize, 650, 1700, 220);
  const uhSnap = tracker.update(uhBins, sampleRate, fftSize, 0.016, 1.35, true);
  assert.ok(uhSnap.uh > 0.45, `expected strong uh hit, got ${uhSnap.uh}`);
  assert.ok(uhSnap.boom < 0.08, `expected minimal boom bleed on mid hit, got ${uhSnap.boom}`);
  assert.ok(uhSnap.tizz < 0.05, `expected minimal tizz bleed on mid hit, got ${uhSnap.tizz}`);

  for (let i = 0; i < 30; i++) {
    tracker.update(quiet, sampleRate, fftSize, 0.016, 1.35, true);
  }

  // 3. Hi-hat / Cymbal TIZZ hit (6–12 kHz)
  const tizzBins = new Uint8Array(fftSize / 2);
  fillHzRange(tizzBins, sampleRate, fftSize, 6000, 12000, 210);
  const tizzSnap = tracker.update(tizzBins, sampleRate, fftSize, 0.016, 1.35, true);
  assert.ok(tizzSnap.tizz > 0.45, `expected strong tizz hit, got ${tizzSnap.tizz}`);
  assert.ok(tizzSnap.boom < 0.08, `expected minimal boom bleed on hi-hat, got ${tizzSnap.boom}`);
  assert.ok(tizzSnap.uh < 0.08, `expected minimal uh bleed on hi-hat, got ${tizzSnap.uh}`);

  // Verify TIZZ decays crisper/faster than BOOM
  const tizzAfter = tracker.update(quiet, sampleRate, fftSize, 0.06, 1.35, true);
  assert.ok(tizzAfter.tizz < tizzSnap.tizz * 0.65);
});
