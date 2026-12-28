import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONFIG,
  PALETTES,
  PATTERN_OPTIONS,
  SYMMETRY_MODES,
  ZERO_AUDIO_ENVELOPE,
  analyzeFrequencyBands,
  clamp,
  clampConfig,
  computeStereoOffsets,
  deriveShardLayout,
  foldBoxMatrix,
  foldEquilateral60,
  foldIsosceles45,
  foldPolarAngle,
  foldPolyhedral3D,
  formatAngleDegrees,
  formatSeedCode,
  getPalette,
  getSymmetryMode,
  harmonicFrequencies,
  mulberry32,
  nextSeed,
  sampleCosinePalette,
  sectorAngleRad,
  stepAudioEnvelope,
} from './math';

test('sectorAngleRad divides full circle evenly across mirror folds', () => {
  assert.ok(Math.abs(sectorAngleRad(4) - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(sectorAngleRad(5) - (Math.PI * 2) / 5) < 1e-9);
  assert.ok(Math.abs(sectorAngleRad(7) - (Math.PI * 2) / 7) < 1e-9);
  assert.ok(Math.abs(sectorAngleRad(8) - Math.PI / 4) < 1e-9);
  assert.ok(Math.abs(sectorAngleRad(10) - Math.PI / 5) < 1e-9);
  assert.ok(Math.abs(sectorAngleRad(12) - Math.PI / 6) < 1e-9);
  assert.ok(Math.abs(sectorAngleRad(18) - Math.PI / 9) < 1e-9);
});

test('foldPolarAngle mirrors angles symmetrically into [0, sector / 2]', () => {
  for (const folds of [5, 6, 7, 10, 18] as const) {
    const halfSector = sectorAngleRad(folds) / 2;
    for (let i = -24; i <= 24; i++) {
      const a = i * 0.27;
      const folded = foldPolarAngle(a, folds);
      assert.ok(folded >= -1e-9 && folded <= halfSector + 1e-9, `folded ${folded} out of range for ${folds}-fold angle ${a}`);
    }
  }

  // Exact symmetry across mirror boundary
  const sector = sectorAngleRad(8);
  const a1 = foldPolarAngle(0.12, 8);
  const a2 = foldPolarAngle(sector - 0.12, 8);
  assert.ok(Math.abs(a1 - a2) < 1e-9);
});

test('equilateral 60°, isosceles 45°, box matrix, and 3D polyhedral folds preserve mirror symmetry', () => {
  // Equilateral 60°: mirroring across x = 1.15 * 0.5 (shared Voronoi edge) yields identical local coords
  const [ex1, ey1] = foldEquilateral60(0.575 - 0.08, 0.21, 1.0);
  const [ex2, ey2] = foldEquilateral60(0.575 + 0.08, 0.21, 1.0);
  assert.ok(Math.abs(ex1 - ex2) < 1e-9 && Math.abs(ey1 - ey2) < 1e-9);

  // Isosceles 45°-45°-90°: maps into 0 <= y <= x <= 1 and mirrors across x=y
  const [ix1, iy1] = foldIsosceles45(0.32, 0.74, 1.0);
  const [ix2, iy2] = foldIsosceles45(0.74, 0.32, 1.0);
  assert.ok(ix1 >= iy1 && iy1 >= 0 && ix1 <= 1);
  assert.ok(Math.abs(ix1 - ix2) < 1e-9 && Math.abs(iy1 - iy2) < 1e-9);

  // 4-Mirror Box Matrix: reflects symmetrically across x = +-1.0 and y = +-0.78
  const [bx1, by1] = foldBoxMatrix(1.0 - 0.15, 0.78 - 0.12);
  const [bx2, by2] = foldBoxMatrix(1.0 + 0.15, 0.78 + 0.12);
  assert.ok(Math.abs(bx1 - bx2) < 1e-9 && Math.abs(by1 - by2) < 1e-9);

  // 3D Tapered Polyhedral: preserves unit norm and lands inside the (2,3,5) Schwarz triangle
  const nx = -0.5;
  const ny = -0.8090169943749474;
  const nz = 0.3090169943749474;
  for (const v of [
    [0.2, -0.7, -0.68556546],
    [-0.9, 0.3, 0.31622776],
    [0.0, 0.0, -1.0],
  ] as const) {
    const len = Math.hypot(v[0], v[1], v[2]);
    const [fx, fy, fz] = foldPolyhedral3D(v[0] / len, v[1] / len, v[2] / len);
    assert.ok(Math.abs(Math.hypot(fx, fy, fz) - 1) < 1e-6);
    assert.ok(fx >= -1e-6 && fy >= -1e-6 && fx * nx + fy * ny + fz * nz >= -1e-6);
  }
});

test('mulberry32 and nextSeed are deterministic', () => {
  const rngA = mulberry32(4207);
  const rngB = mulberry32(4207);
  assert.equal(rngA(), rngB());
  assert.equal(rngA(), rngB());

  const s1 = nextSeed(4207);
  const s2 = nextSeed(4207);
  assert.equal(s1, s2);
  assert.notEqual(s1, 4207);
  assert.ok(s1 >= 1000 && s1 < 10000);
});

test('clampConfig sanitizes invalid and out-of-range parameters while preserving valid new modes', () => {
  const sanitized = clampConfig({
    ...DEFAULT_CONFIG,
    folds: 99 as 8,
    symmetryMode: 'unknown' as 'radial-8',
    speed: 99,
    depth: -4,
    twist: 10,
    ipdMm: 100,
    seed: -55,
    audioSensitivity: 10,
    audioSource: 'invalid' as 'mic',
  });

  assert.equal(sanitized.folds, 8);
  assert.equal(sanitized.symmetryMode, 'radial-8');
  assert.equal(sanitized.speed, 2.5);
  assert.equal(sanitized.depth, 0.4);
  assert.equal(sanitized.twist, 2.0);
  assert.equal(sanitized.ipdMm, 72);
  assert.equal(sanitized.seed, 55);
  assert.equal(sanitized.audioSensitivity, 3.0);
  assert.equal(sanitized.audioSource, 'off');

  const validNew = clampConfig({
    ...DEFAULT_CONFIG,
    symmetryMode: 'equilateral-3',
    pattern: 'polarizer',
    palette: 'cyberpunk',
  });
  assert.equal(validNew.symmetryMode, 'equilateral-3');
  assert.equal(validNew.folds, 6);
  assert.equal(validNew.pattern, 'polarizer');
  assert.equal(validNew.palette, 'cyberpunk');
});

test('all 12 themes, 12 optical chambers, and 13 mirror symmetries are uniquely configured', () => {
  assert.equal(PALETTES.length, 12);
  assert.equal(PATTERN_OPTIONS.length, 12);
  assert.equal(SYMMETRY_MODES.length, 13);

  PATTERN_OPTIONS.forEach((p, idx) => {
    assert.equal(p.shaderIndex, idx);
  });

  for (const palette of PALETTES) {
    assert.ok(palette.material.translucency >= 0 && palette.material.translucency <= 1);
    assert.ok(palette.material.iridescence >= 0 && palette.material.iridescence <= 1);
    assert.ok(palette.material.roughness >= 0 && palette.material.roughness <= 1);
    assert.ok(palette.material.leadThickness >= 0 && palette.material.leadThickness <= 1);
    assert.ok(palette.material.ior >= 1.48 && palette.material.ior <= 1.78, `IOR out of optical glass range for ${palette.id}`);
    assert.ok(['seedy', 'waterglass', 'frosted', 'obsidian', 'dichroic'].includes(palette.material.surfaceFinish));
    for (let i = 0; i <= 10; i++) {
      const [r, g, b] = sampleCosinePalette(palette, i / 10);
      assert.ok(r >= 0 && r <= 1);
      assert.ok(g >= 0 && g <= 1);
      assert.ok(b >= 0 && b <= 1);
    }
  }

  const clampedQuality = clampConfig({
    ...DEFAULT_CONFIG,
    qualityTier: 'invalid' as 'high',
    comfortVignette: 5,
    maxRotationSpeed: 0.05,
    softPulseGuard: true,
  });
  assert.equal(clampedQuality.qualityTier, 'high');
  assert.equal(clampedQuality.comfortVignette, 1);
  assert.equal(clampedQuality.maxRotationSpeed, 0.3);
  assert.equal(clampedQuality.softPulseGuard, true);

  assert.equal(getSymmetryMode('polyhedral-3d').shaderType, 4);
  assert.equal(getSymmetryMode('equilateral-3').shaderType, 1);
  assert.equal(getPalette('magma').material.emissiveVeins > 0.9, true);
});

test('deriveShardLayout produces exact fold-symmetric counts per ring across new fold counts', () => {
  for (const folds of [5, 7, 12, 18] as const) {
    const placements = deriveShardLayout(4207, folds, 4);
    assert.equal(placements.length, folds * 4);
    const ring0 = placements.filter((p) => p.ringIndex === 0);
    assert.equal(ring0.length, folds);
    const firstR = ring0[0].radius;
    const firstZ = ring0[0].z;
    for (const shard of ring0) {
      assert.equal(shard.radius, firstR);
      assert.equal(shard.z, firstZ);
    }
  }
});

test('computeStereoOffsets computes centered IPD offsets in meters', () => {
  const { leftX, rightX, ipdMeters } = computeStereoOffsets(64);
  assert.ok(Math.abs(ipdMeters - 0.064) < 1e-9);
  assert.ok(Math.abs(leftX + rightX) < 1e-9);
  assert.ok(Math.abs(rightX - leftX - ipdMeters) < 1e-9);

  const clamped = computeStereoOffsets(20);
  assert.ok(Math.abs(clamped.ipdMeters - 0.058) < 1e-9);
});

test('harmonicFrequencies returns strictly ascending chord frequencies across all symmetry folds', () => {
  for (const folds of [5, 7, 8, 18] as const) {
    const freqs = harmonicFrequencies(folds, 'aurora');
    assert.equal(freqs.length, 4);
    for (let i = 1; i < freqs.length; i++) {
      assert.ok(freqs[i] > freqs[i - 1]);
    }
  }
});

test('formatting helpers return clean optical strings', () => {
  assert.equal(formatAngleDegrees(8), '45°');
  assert.equal(formatAngleDegrees(7), '51.4°');
  assert.equal(formatAngleDegrees(18), '20°');
  assert.equal(formatSeedCode(7), '0007');
  assert.equal(clamp(NaN, 1, 5), 1);
});

test('analyzeFrequencyBands isolates bass, mid, and high frequency energy', () => {
  const sampleRate = 48000;
  const fftSize = 1024;
  const bins = new Uint8Array(fftSize / 2);

  bins[1] = 220;
  bins[2] = 240;
  bins[3] = 210;
  const bassOnly = analyzeFrequencyBands(bins, sampleRate, fftSize, 1.0);
  assert.ok(bassOnly.bass > 0.35);
  assert.equal(bassOnly.mid, 0);
  assert.equal(bassOnly.high, 0);

  bins.fill(0);
  for (let i = 80; i <= 120; i++) bins[i] = 230;
  const highOnly = analyzeFrequencyBands(bins, sampleRate, fftSize, 1.0);
  assert.equal(highOnly.bass, 0);
  assert.ok(highOnly.high > 0.3);
});

test('stepAudioEnvelope triggers beat pulse on sudden bass transient and decays smoothly', () => {
  const quiet = stepAudioEnvelope(ZERO_AUDIO_ENVELOPE, { bass: 0.05, mid: 0.05, high: 0.05, energy: 0.05 }, 0.016);
  assert.equal(quiet.triggeredBeat, false);

  const hit = stepAudioEnvelope(quiet.envelope, { bass: 0.85, mid: 0.35, high: 0.25, energy: 0.55 }, 0.016);
  assert.equal(hit.triggeredBeat, true);
  assert.equal(hit.envelope.beat, 1.0);

  const nextFrame = stepAudioEnvelope(hit.envelope, { bass: 0.85, mid: 0.35, high: 0.25, energy: 0.55 }, 0.016);
  assert.equal(nextFrame.triggeredBeat, false);
  assert.ok(nextFrame.envelope.beat < 1.0 && nextFrame.envelope.beat > 0.7);
});
