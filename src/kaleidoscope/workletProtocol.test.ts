import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EQ_SLOT_COUNT,
  EQ_SLOT_HAT_FLICKER,
  EQ_SLOT_KICK,
  EQ_SLOT_KICK_HIT,
  EQ_SLOT_PEAK_HELD,
  EQ_SLOT_QUANTUM_HZ,
  EQ_SLOT_SNARE,
  EQ_SLOT_SNARE_HIT,
  EQ_SLOT_SUB,
  EQ_SLOT_TREBLE,
  SixBandEqDsp,
} from './workletProtocol';

function makeSineBlock(freqHz: number, amp: number, sampleRate: number, startSample: number, n = 128): Float32Array {
  const buf = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    buf[i] = Math.sin((2 * Math.PI * freqHz * (startSample + i)) / sampleRate) * amp;
  }
  return buf;
}

test('SixBandEqDsp isolates Kick (95 Hz), Snare (3.4 kHz), and Hi-Hat (10 kHz) without cross-bleed', () => {
  const sr = 48000;
  const out = new Float32Array(EQ_SLOT_COUNT);

  // 1. Pure 95 Hz Kick burst
  const kickDsp = new SixBandEqDsp(sr);
  for (let b = 0; b < 6; b++) {
    kickDsp.processBlock(makeSineBlock(95, 0.75, sr, b * 128));
  }
  kickDsp.flushInto(out);
  assert.equal(out[EQ_SLOT_QUANTUM_HZ], 375);
  assert.ok(out[EQ_SLOT_KICK] > 0.45, `expected strong Kick energy, got ${out[EQ_SLOT_KICK]}`);
  assert.ok(out[EQ_SLOT_KICK_HIT] > 0.25, `expected Kick hit trigger, got ${out[EQ_SLOT_KICK_HIT]}`);
  assert.ok(out[EQ_SLOT_SNARE] < 0.08, `Kick must not bleed into Snare, got ${out[EQ_SLOT_SNARE]}`);
  assert.ok(out[EQ_SLOT_TREBLE] < 0.08, `Kick must not bleed into Treble, got ${out[EQ_SLOT_TREBLE]}`);

  // 2. Pure 3.4 kHz Snare crack
  const snareDsp = new SixBandEqDsp(sr);
  for (let b = 0; b < 4; b++) {
    snareDsp.processBlock(makeSineBlock(3400, 0.65, sr, b * 128));
  }
  snareDsp.flushInto(out);
  assert.ok(out[EQ_SLOT_SNARE] > 0.45, `expected strong Snare energy, got ${out[EQ_SLOT_SNARE]}`);
  assert.ok(out[EQ_SLOT_SNARE_HIT] > 0.2, `expected Snare hit trigger, got ${out[EQ_SLOT_SNARE_HIT]}`);
  assert.ok(out[EQ_SLOT_SUB] < 0.05, `Snare must not bleed into Sub, got ${out[EQ_SLOT_SUB]}`);
  assert.ok(out[EQ_SLOT_KICK] < 0.05, `Snare must not bleed into Kick, got ${out[EQ_SLOT_KICK]}`);

  // 3. Pure 10 kHz Hi-Hat shimmer
  const hatDsp = new SixBandEqDsp(sr);
  for (let b = 0; b < 3; b++) {
    hatDsp.processBlock(makeSineBlock(10000, 0.55, sr, b * 128));
  }
  hatDsp.flushInto(out);
  assert.ok(out[EQ_SLOT_TREBLE] > 0.45, `expected strong Treble energy, got ${out[EQ_SLOT_TREBLE]}`);
  assert.ok(out[EQ_SLOT_HAT_FLICKER] > 0.2, `expected Hat flicker trigger, got ${out[EQ_SLOT_HAT_FLICKER]}`);
  assert.ok(out[EQ_SLOT_KICK] < 0.05, `Hi-Hat must not bleed into Kick, got ${out[EQ_SLOT_KICK]}`);
});

test('SixBandEqDsp holds sub-frame micro-transients across multiple 128-sample blocks until flushed', () => {
  const sr = 48000;
  const dsp = new SixBandEqDsp(sr);
  const out = new Float32Array(EQ_SLOT_COUNT);
  const silence = new Float32Array(128);

  // Block 0: sharp 10 kHz hi-hat click
  dsp.processBlock(makeSineBlock(10000, 0.7, sr, 0));
  // Blocks 1..4: silence (~10.7ms later, still within one 60-90Hz frame)
  for (let i = 0; i < 4; i++) {
    dsp.processBlock(silence);
  }

  dsp.flushInto(out);
  assert.equal(out[EQ_SLOT_PEAK_HELD], 5);
  assert.ok(
    out[EQ_SLOT_HAT_FLICKER] > 0.25,
    `sub-frame peak hold should preserve micro-transient until frame read, got ${out[EQ_SLOT_HAT_FLICKER]}`
  );
});
