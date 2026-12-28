import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IDLE_INTENSITY,
  IntensityTracker,
  applyIntensityCurve,
  computeTimeDomainRms,
} from './intensityEngine';

test('computeTimeDomainRms measures exact RMS amplitude of float waveform buffers', () => {
  const silent = new Float32Array(1024);
  assert.equal(computeTimeDomainRms(silent), 0);

  // Sine wave with amplitude 0.5 has theoretical RMS = 0.5 / sqrt(2) ~= 0.35355
  const sine = new Float32Array(1024);
  for (let i = 0; i < sine.length; i++) {
    sine[i] = 0.5 * Math.sin((i / sine.length) * Math.PI * 2 * 8);
  }
  const rms = computeTimeDomainRms(sine);
  assert.ok(Math.abs(rms - 0.5 / Math.SQRT2) < 0.01, `expected ~0.3535, got ${rms}`);
});

test('applyIntensityCurve distinguishes chill, balanced, and hyper dynamic shapes', () => {
  const low = 0.2;
  const high = 0.9;

  const chillLow = applyIntensityCurve(low, 'chill');
  const chillHigh = applyIntensityCurve(high, 'chill');
  const balLow = applyIntensityCurve(low, 'balanced');
  const balHigh = applyIntensityCurve(high, 'balanced');
  const hyperLow = applyIntensityCurve(low, 'hyper');
  const hyperHigh = applyIntensityCurve(high, 'hyper');

  // Chill compresses ceiling; Hyper exaggerates quiet-vs-drop spread
  assert.ok(chillHigh < balHigh, 'chill should compress ceiling');
  assert.ok(hyperLow < balLow, 'hyper should stay calmer in quiet passages');
  assert.ok(hyperHigh - hyperLow > chillHigh - chillLow, 'hyper should have larger dynamic contrast than chill');
});

test('IntensityTracker preserves dynamic contrast between quiet verse and loud drop and tracks fast vs macro speeds', () => {
  const tracker = new IntensityTracker();
  const dt = 0.02;

  // Quiet verse (~0.05 RMS) for 3 seconds
  for (let i = 0; i < 150; i++) {
    tracker.update({ dtSec: dt, rms: 0.05, sensitivity: 1.0, curve: 'balanced', audioActive: true });
  }
  const verseSnap = tracker.getSnapshot();
  assert.ok(verseSnap.intensityMacro < 0.45, `verse macro should remain calm, got ${verseSnap.intensityMacro}`);

  // Sudden loud drop (~0.42 RMS): fast envelope reacts within ~100ms while macro rises gradually over seconds
  let snapAfter100ms = verseSnap;
  for (let i = 0; i < 5; i++) {
    snapAfter100ms = tracker.update({
      dtSec: dt,
      rms: 0.42,
      sensitivity: 1.0,
      curve: 'balanced',
      audioActive: true,
    });
  }
  assert.ok(
    snapAfter100ms.intensityFast > 0.72,
    `fast intensity should surge rapidly on drop, got ${snapAfter100ms.intensityFast}`
  );
  assert.ok(
    snapAfter100ms.intensityMacro < snapAfter100ms.intensityFast - 0.35,
    `macro envelope should lag smoothly behind fast transient (${snapAfter100ms.intensityMacro} vs ${snapAfter100ms.intensityFast})`
  );

  // Sustained chorus for 4 seconds: macro climbs to high energy
  let chorusSnap = snapAfter100ms;
  for (let i = 0; i < 200; i++) {
    chorusSnap = tracker.update({
      dtSec: dt,
      rms: 0.42,
      sensitivity: 1.0,
      curve: 'balanced',
      audioActive: true,
    });
  }
  assert.ok(chorusSnap.intensityMacro > 0.7, `sustained drop should raise macro intensity, got ${chorusSnap.intensityMacro}`);
});

test('IntensityTracker normalizes quiet acoustic tracks and gates silence to 0.15 after 1.5s', () => {
  const tracker = new IntensityTracker();
  const dt = 0.02;

  // Quiet acoustic song ranging 0.018 (soft) to 0.095 (chorus strum)
  for (let i = 0; i < 120; i++) {
    tracker.update({ dtSec: dt, rms: 0.018, sensitivity: 1.0, curve: 'balanced', audioActive: true });
  }
  let peakAcoustic = 0;
  for (let i = 0; i < 25; i++) {
    const s = tracker.update({ dtSec: dt, rms: 0.095, sensitivity: 1.0, curve: 'balanced', audioActive: true });
    peakAcoustic = Math.max(peakAcoustic, s.intensityFast);
  }
  assert.ok(peakAcoustic > 0.65, `quiet acoustic strum should still reach high normalized intensity, got ${peakAcoustic}`);

  // Drop to dead silence for 3 seconds (> 1.5s gate) -> smoothly settles toward IDLE_INTENSITY (0.15)
  let silentSnap = tracker.getSnapshot();
  for (let i = 0; i < 150; i++) {
    silentSnap = tracker.update({ dtSec: dt, rms: 0.0005, sensitivity: 1.0, curve: 'balanced', audioActive: true });
  }
  assert.equal(silentSnap.isSilent, true);
  assert.ok(
    Math.abs(silentSnap.intensityFast - IDLE_INTENSITY) < 0.05,
    `fast intensity should rest near ${IDLE_INTENSITY}, got ${silentSnap.intensityFast}`
  );
  assert.ok(
    Math.abs(silentSnap.intensityMacro - IDLE_INTENSITY) < 0.08,
    `macro intensity should ease smoothly toward ${IDLE_INTENSITY}, got ${silentSnap.intensityMacro}`
  );
});
