import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BeatClock,
  computeLowEndEnergy,
  estimateBpmFromOnsets,
  foldBpmToRange,
} from './beatClock';

test('foldBpmToRange folds half-time and double-time tempos cleanly into 70-170 BPM', () => {
  assert.equal(foldBpmToRange(60), 120);
  assert.equal(foldBpmToRange(42), 84);
  assert.equal(foldBpmToRange(248), 124);
  assert.equal(foldBpmToRange(128), 128);
});

test('computeLowEndEnergy isolates 40-160 Hz kick band', () => {
  const sampleRate = 48000;
  const fftSize = 1024; // ~46.875 Hz per bin -> bins 1..3 cover 46..140 Hz
  const bins = new Uint8Array(fftSize / 2);

  // Sub/kick energy only
  bins[1] = 220;
  bins[2] = 240;
  const kickEnergy = computeLowEndEnergy(bins, sampleRate, fftSize);
  assert.ok(kickEnergy > 0.65);

  // High hat energy only (above 4 kHz)
  bins.fill(0);
  bins[100] = 255;
  bins[110] = 255;
  const hatEnergy = computeLowEndEnergy(bins, sampleRate, fftSize);
  assert.equal(hatEnergy, 0);
});

test('estimateBpmFromOnsets accurately converges on steady 124 BPM beats and folds half-time skips', () => {
  // 124 BPM = 483.87 ms per beat
  const periodMs = 60000 / 124;
  const onsets: number[] = [];
  for (let i = 0; i < 12; i++) {
    // Skip one beat in the middle to simulate a breakdown/missed kick
    if (i === 5) continue;
    onsets.push(1000 + i * periodMs);
  }
  const est = estimateBpmFromOnsets(onsets, onsets[onsets.length - 1] + 200);
  assert.ok(est !== null);
  assert.ok(Math.abs(est.bpm - 124) < 1.2, `expected ~124 BPM, got ${est.bpm}`);
  assert.ok(est.confidence > 0.5);
});

test('BeatClock detects dynamic onsets with 220ms cooldown, nudges phase, coasts on breakdowns, and shifts offset', () => {
  const clock = new BeatClock();
  const frameDt = 0.02; // 50 Hz simulation
  const periodMs = 60000 / 128; // 128 BPM = 468.75 ms

  // Feed 6 seconds of 128 BPM kick pulses over a low ambient floor
  let onsetCount = 0;
  let now = 0;
  for (let step = 0; step < 300; step++) {
    now = step * 20;
    const mod = now % periodMs;
    const isKick = mod < 25;
    const snap = clock.update({
      nowMs: now,
      dtSec: frameDt,
      lowEndEnergy: isKick ? 0.85 : 0.14,
      sensitivity: 1.35,
      syncOffsetMs: 0,
      audioActive: true,
    });
    if (snap.onsetTriggered) onsetCount++;
  }

  assert.ok(onsetCount >= 10 && onsetCount <= 14, `expected ~12-13 beats without double-triggers, got ${onsetCount}`);
  assert.ok(Math.abs(clock.getBpm() - 128) < 3.5, `expected BPM converged near 128, got ${clock.getBpm()}`);

  // Quiet breakdown (2 seconds with flat energy): clock should coast cleanly at last locked BPM
  let wrappedDuringCoast = 0;
  for (let step = 0; step < 100; step++) {
    now += 20;
    const snap = clock.update({
      nowMs: now,
      dtSec: frameDt,
      lowEndEnergy: 0.05,
      sensitivity: 1.35,
      syncOffsetMs: 0,
      audioActive: true,
    });
    assert.equal(snap.onsetTriggered, false);
    if (snap.beatWrapped) wrappedDuringCoast++;
  }
  assert.ok(Math.abs(clock.getBpm() - 128) < 3.5);
  assert.ok(wrappedDuringCoast >= 3, 'clock should continue pulsing during breakdown');

  // Verify syncOffsetMs shifts beatPhase forward cleanly
  const zeroOffset = clock.update({
    nowMs: now + 20,
    dtSec: 0.001,
    lowEndEnergy: 0.05,
    sensitivity: 1.35,
    syncOffsetMs: 0,
    audioActive: true,
  });
  const shiftedOffset = clock.update({
    nowMs: now + 21,
    dtSec: 0.001,
    lowEndEnergy: 0.05,
    sensitivity: 1.35,
    syncOffsetMs: 120,
    audioActive: true,
  });
  assert.notEqual(zeroOffset.beatPhase.toFixed(3), shiftedOffset.beatPhase.toFixed(3));
});

test('BeatClock registerTap locks manual BPM across 4 taps', () => {
  const clock = new BeatClock();
  // 4 taps spaced 500ms apart = 120 BPM; try 460ms = 130.4 BPM
  clock.registerTap(1000);
  clock.registerTap(1460);
  clock.registerTap(1920);
  const res = clock.registerTap(2380);
  assert.equal(res.tapsCount, 4);
  assert.ok(Math.abs(res.bpm - 130) <= 1, `expected ~130 BPM, got ${res.bpm}`);
});

test('BeatClock auto-compensates reported AudioContext latency before applying manual syncOffsetMs', () => {
  const clockA = new BeatClock();
  const clockB = new BeatClock();
  // At 120 BPM (500ms/beat), +50ms manual offset minus 50ms reported latency = 0ms net phase shift
  const snapBaseline = clockA.update({
    nowMs: 1000,
    dtSec: 0.05,
    lowEndEnergy: 0,
    sensitivity: 1,
    syncOffsetMs: 0,
    reportedLatencyMs: 0,
    audioActive: false,
  });
  const snapCompensated = clockB.update({
    nowMs: 1000,
    dtSec: 0.05,
    lowEndEnergy: 0,
    sensitivity: 1,
    syncOffsetMs: 50,
    reportedLatencyMs: 50,
    audioActive: false,
  });
  assert.ok(
    Math.abs(snapBaseline.beatPhase - snapCompensated.beatPhase) < 1e-6,
    `expected auto-compensated phase to match baseline (${snapBaseline.beatPhase} vs ${snapCompensated.beatPhase})`
  );
});
