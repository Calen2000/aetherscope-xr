import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEMO_FREE_CHAMBERS,
  DEMO_FREE_SYMMETRIES,
  DEMO_FREE_THEMES,
  createLocalShareCode,
  decodeOfflinePresetParam,
  isChamberEntitled,
  isSymmetryEntitled,
  isThemeEntitled,
  isValidLicenseKeyFormat,
  normalizeLicenseKeyFormat,
} from './cloudClient';

test('license key normalization and validation enforces AETHER-XXXX-XXXX-XXXX format', () => {
  assert.equal(normalizeLicenseKeyFormat('  aether-demo-2026-full '), 'AETHER-DEMO-2026-FULL');
  assert.equal(isValidLicenseKeyFormat('AETHER-DEMO-2026-FULL'), true);
  assert.equal(isValidLicenseKeyFormat('aether-ab12-cd34-ef56'), true);
  assert.equal(isValidLicenseKeyFormat('INVALID-KEY'), false);
  assert.equal(isValidLicenseKeyFormat('AETHER-123-4567-8901'), false);
});

test('entitlement helpers gate advanced themes/chambers/symmetries in Demo mode and unlock all in Pro', () => {
  assert.equal(DEMO_FREE_THEMES.size, 4);
  assert.equal(DEMO_FREE_CHAMBERS.size, 4);
  assert.equal(DEMO_FREE_SYMMETRIES.size, 4);

  assert.equal(isThemeEntitled('banff', false), true);
  assert.equal(isThemeEntitled('cyberpunk', false), false);
  assert.equal(isThemeEntitled('cyberpunk', true), true);

  assert.equal(isChamberEntitled('vortex', false), true);
  assert.equal(isChamberEntitled('millefiori', false), false);
  assert.equal(isChamberEntitled('millefiori', true), true);

  assert.equal(isSymmetryEntitled('radial-8', false), true);
  assert.equal(isSymmetryEntitled('polyhedral-3d', false), false);
  assert.equal(isSymmetryEntitled('polyhedral-3d', true), true);
});

test('share code generator and offline preset URL decoder round-trip cleanly', () => {
  const code = createLocalShareCode(6);
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);

  const payload = btoa(
    unescape(
      encodeURIComponent(
        JSON.stringify({
          n: 'Cathedral Dawn',
          p: 'victorian',
          c: 'millefiori',
          s: 'radial-12',
          f: 12,
          i: 'hyper',
          k: 4242,
          t: 1.5,
          d: 1.2,
          v: 0.9,
        })
      )
    )
  );
  const decoded = decodeOfflinePresetParam(payload);
  assert.ok(decoded);
  assert.equal(decoded?.name, 'Cathedral Dawn');
  assert.equal(decoded?.themeId, 'victorian');
  assert.equal(decoded?.chamberId, 'millefiori');
  assert.equal(decoded?.symmetryMode, 'radial-12');
  assert.equal(decoded?.folds, 12);
  assert.equal(decoded?.intensityCurve, 'hyper');
  assert.equal(decoded?.configJson?.seed, 4242);
});
