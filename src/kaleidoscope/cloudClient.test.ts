import assert from 'node:assert/strict';
import test from 'node:test';
import { createLocalShareCode, decodeOfflinePresetParam } from './cloudClient';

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
