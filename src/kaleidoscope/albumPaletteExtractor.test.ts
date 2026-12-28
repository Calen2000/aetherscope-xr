import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractGlassPaletteFromPixels,
  extractedToCosinePalette,
  hexToRgb,
} from './albumPaletteExtractor';

function makeSyntheticRgba(regions: Array<{ r: number; g: number; b: number; count: number }>): Uint8ClampedArray {
  const total = regions.reduce((sum, reg) => sum + reg.count, 0);
  const buf = new Uint8ClampedArray(total * 4);
  let offset = 0;
  for (const reg of regions) {
    for (let i = 0; i < reg.count; i++) {
      buf[offset++] = reg.r;
      buf[offset++] = reg.g;
      buf[offset++] = reg.b;
      buf[offset++] = 255;
    }
  }
  return buf;
}

test('extractGlassPaletteFromPixels filters muddy grays & near-blacks and preserves vibrant tones', () => {
  const pixels = makeSyntheticRgba([
    { r: 8, g: 8, b: 10, count: 1200 }, // near-black background
    { r: 118, g: 120, b: 122, count: 1200 }, // muddy neutral gray
    { r: 22, g: 168, b: 185, count: 650 }, // vibrant teal
    { r: 232, g: 112, b: 42, count: 480 }, // warm amber coral
    { r: 214, g: 45, b: 148, count: 320 }, // vivid magenta accent
    { r: 18, g: 42, b: 92, count: 160 }, // rich midnight cobalt
    { r: 245, g: 228, b: 140, count: 140 }, // luminous sunlit glow
  ]);

  const extracted = extractGlassPaletteFromPixels(pixels);
  assert.equal(extracted.swatches5.length, 5);
  assert.equal(new Set(extracted.swatches5).size, 5, 'should produce 5 distinct swatch hex colors');

  // Verify none of the vibrant glass slots collapsed to muddy gray
  for (const slot of [extracted.primaryGlass, extracted.secondaryGlass, extracted.accentJewel, extracted.backlightGlow]) {
    const { r, g, b } = hexToRgb(slot);
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    assert.ok(spread >= 35, `expected chromatic luminous color, got ${slot}`);
  }

  // Deep shadow lead should remain dark for frame contrast
  const lead = hexToRgb(extracted.deepShadowLead);
  const leadLum = (0.2126 * lead.r + 0.7152 * lead.g + 0.0722 * lead.b) / 255;
  assert.ok(leadLum < 0.35, `expected dark deepShadowLead, got lum=${leadLum.toFixed(2)}`);
});

test('extractGlassPaletteFromPixels is deterministic and handles dark/monochrome covers gracefully', () => {
  const darkPixels = makeSyntheticRgba([
    { r: 6, g: 7, b: 10, count: 3600 },
    { r: 60, g: 64, b: 78, count: 496 },
  ]);

  const first = extractGlassPaletteFromPixels(darkPixels);
  const second = extractGlassPaletteFromPixels(darkPixels);
  assert.deepEqual(first, second);
  assert.equal(first.swatches5.length, 5);
});

test('extractedToCosinePalette produces valid bounded shader uniforms for KaleidoscopeCanvas', () => {
  const extracted = {
    primaryGlass: '#1fb4c2',
    secondaryGlass: '#de6b35',
    accentJewel: '#ee3c96',
    deepShadowLead: '#141f3d',
    backlightGlow: '#f7e58d',
    swatches5: ['#1fb4c2', '#de6b35', '#ee3c96', '#141f3d', '#f7e58d'] as [
      string,
      string,
      string,
      string,
      string,
    ],
  };

  const cosine = extractedToCosinePalette(extracted, 'Solaris Horizon');
  assert.equal(cosine.id, 'spotify');
  assert.equal(cosine.name, 'Solaris Horizon');
  for (let i = 0; i < 3; i++) {
    assert.ok(cosine.base[i] >= 0 && cosine.base[i] <= 1);
    assert.ok(cosine.amp[i] >= 0 && cosine.amp[i] <= 1);
    assert.ok(cosine.phase[i] >= 0 && cosine.phase[i] <= 1);
  }
});
