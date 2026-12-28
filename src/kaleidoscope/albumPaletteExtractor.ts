import { CosinePalette, clamp } from './math';

export interface RgbColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
}

export interface HslColor {
  h: number; // 0..360
  s: number; // 0..1
  l: number; // 0..1
}

export interface ExtractedGlassPalette {
  primaryGlass: string; // Most vibrant dominant color (cathedral glass base)
  secondaryGlass: string; // Second distinct dominant color
  accentJewel: string; // Highest-saturation highlight color (dichroic/beveled accents)
  deepShadowLead: string; // Darkest rich tone (frame/depth contrast)
  backlightGlow: string; // Soft luminous tint derived from brightest tone
  swatches5: [string, string, string, string, string];
}

interface WeightedSample {
  r: number;
  g: number;
  b: number;
  s: number;
  l: number;
  weight: number;
}

interface ClusterResult {
  r: number;
  g: number;
  b: number;
  s: number;
  l: number;
  totalWeight: number;
}

const MAX_CACHE_ENTRIES = 48;
const urlPaletteCache = new Map<string, ExtractedGlassPalette>();

export function rgbToHex(r: number, g: number, b: number): string {
  const cr = Math.round(clamp(r, 0, 255));
  const cg = Math.round(clamp(g, 0, 255));
  const cb = Math.round(clamp(b, 0, 255));
  return `#${cr.toString(16).padStart(2, '0')}${cg.toString(16).padStart(2, '0')}${cb.toString(16).padStart(2, '0')}`;
}

export function hexToRgb(hex: string): RgbColor {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return { r: 40, g: 120, b: 180 };
  const n = parseInt(clean, 16);
  if (!Number.isFinite(n)) return { r: 40, g: 120, b: 180 };
  return {
    r: (n >> 16) & 0xff,
    g: (n >> 8) & 0xff,
    b: n & 0xff,
  };
}

export function hexToNumber(hex: string): number {
  const clean = hex.replace('#', '').trim();
  const n = parseInt(clean, 16);
  return Number.isFinite(n) ? n : 0x26b5b0;
}

export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const rn = clamp(r / 255, 0, 1);
  const gn = clamp(g / 255, 0, 1);
  const bn = clamp(b / 255, 0, 1);
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) * 0.5;
  const d = max - min;

  if (d < 1e-5) {
    return { h: 0, s: 0, l };
  }

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case rn:
      h = (gn - bn) / d + (gn < bn ? 6 : 0);
      break;
    case gn:
      h = (bn - rn) / d + 2;
      break;
    default:
      h = (rn - gn) / d + 4;
      break;
  }
  return { h: h * 60, s, l };
}

export function hslToRgb(h: number, s: number, l: number): RgbColor {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 1);
  const ln = clamp(l, 0, 1);

  if (sn <= 1e-5) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hue2rgb = (t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };

  const hUnit = hn / 360;
  return {
    r: Math.round(hue2rgb(hUnit + 1 / 3) * 255),
    g: Math.round(hue2rgb(hUnit) * 255),
    b: Math.round(hue2rgb(hUnit - 1 / 3) * 255),
  };
}

function colorDistSq(a: RgbColor, b: RgbColor): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  // Perceptual RGB weights (slightly stronger green/red discrimination)
  return 2.0 * dr * dr + 4.0 * dg * dg + 3.0 * db * db;
}

function relativeLuminance(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function polishLuminousGlass(rgb: RgbColor, minL: number, maxL: number, minSat: number): RgbColor {
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const sat = hsl.s < 0.05 ? hsl.s : Math.max(hsl.s, minSat);
  const lum = clamp(hsl.l, minL, maxL);
  return hslToRgb(hsl.h, sat, lum);
}

function deriveDeepShadowLead(base: RgbColor): RgbColor {
  const hsl = rgbToHsl(base.r, base.g, base.b);
  return hslToRgb(hsl.h, clamp(Math.max(hsl.s, 0.36), 0.25, 0.72), clamp(hsl.l * 0.38, 0.09, 0.2));
}

function deriveBacklightGlow(brightest: RgbColor): RgbColor {
  const hsl = rgbToHsl(brightest.r, brightest.g, brightest.b);
  return hslToRgb(hsl.h, clamp(Math.max(hsl.s * 0.9, 0.42), 0.32, 0.92), clamp(Math.max(hsl.l, 0.74), 0.72, 0.88));
}

function ensureDistinctRgb(candidate: RgbColor, existing: RgbColor[], hueShiftDeg: number, lumTarget: number): RgbColor {
  const minDistSq = 18000; // ~45 RGB Euclidean distance weighted
  const tooClose = existing.some((e) => colorDistSq(candidate, e) < minDistSq);
  if (!tooClose) return candidate;
  const hsl = rgbToHsl(candidate.r, candidate.g, candidate.b);
  return hslToRgb((hsl.h + hueShiftDeg) % 360, Math.max(hsl.s, 0.56), clamp(lumTarget, 0.16, 0.86));
}

function runDeterministicKMeans(samples: WeightedSample[], k = 5): ClusterResult[] {
  if (samples.length === 0) {
    return [
      { r: 36, g: 162, b: 174, s: 0.66, l: 0.41, totalWeight: 1 },
      { r: 214, g: 130, b: 52, s: 0.68, l: 0.52, totalWeight: 1 },
      { r: 235, g: 76, b: 132, s: 0.79, l: 0.61, totalWeight: 1 },
      { r: 18, g: 30, b: 56, s: 0.51, l: 0.14, totalWeight: 1 },
      { r: 156, g: 224, b: 236, s: 0.66, l: 0.77, totalWeight: 1 },
    ];
  }

  // Deterministic farthest-first seed selection starting from most vibrant sample
  const centroids: RgbColor[] = [];
  let bestIdx = 0;
  let bestVibrancy = -1;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const vibrancy = (0.35 + s.s * 1.4) * (1 - Math.abs(s.l - 0.52) * 0.75) * s.weight;
    if (vibrancy > bestVibrancy) {
      bestVibrancy = vibrancy;
      bestIdx = i;
    }
  }
  centroids.push({ r: samples[bestIdx].r, g: samples[bestIdx].g, b: samples[bestIdx].b });

  while (centroids.length < k) {
    let farthestIdx = 0;
    let maxScore = -1;
    for (let i = 0; i < samples.length; i++) {
      const sp = samples[i];
      let minDist = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = colorDistSq(sp, centroids[c]);
        if (d < minDist) minDist = d;
      }
      const score = minDist * (0.45 + sp.s * 0.85);
      if (score > maxScore) {
        maxScore = score;
        farthestIdx = i;
      }
    }
    const chosen = samples[farthestIdx];
    centroids.push({ r: chosen.r, g: chosen.g, b: chosen.b });
  }

  const assignments = new Int32Array(samples.length);
  const sumR = new Float64Array(k);
  const sumG = new Float64Array(k);
  const sumB = new Float64Array(k);
  const sumW = new Float64Array(k);

  for (let iter = 0; iter < 10; iter++) {
    sumR.fill(0);
    sumG.fill(0);
    sumB.fill(0);
    sumW.fill(0);

    for (let i = 0; i < samples.length; i++) {
      const sp = samples[i];
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d = colorDistSq(sp, centroids[c]);
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      assignments[i] = bestC;
      sumR[bestC] += sp.r * sp.weight;
      sumG[bestC] += sp.g * sp.weight;
      sumB[bestC] += sp.b * sp.weight;
      sumW[bestC] += sp.weight;
    }

    for (let c = 0; c < k; c++) {
      if (sumW[c] > 0) {
        centroids[c] = {
          r: sumR[c] / sumW[c],
          g: sumG[c] / sumW[c],
          b: sumB[c] / sumW[c],
        };
      }
    }
  }

  return centroids.map((c, idx) => {
    const hsl = rgbToHsl(c.r, c.g, c.b);
    return {
      r: c.r,
      g: c.g,
      b: c.b,
      s: hsl.s,
      l: hsl.l,
      totalWeight: sumW[idx],
    };
  });
}

/**
 * Extracts 5 luminous, visually distinct stained-glass colors from RGBA image pixel data.
 * Filters out muddy grays and near-blacks so the kaleidoscope stays vibrant.
 */
export function extractGlassPaletteFromPixels(rgba: Uint8ClampedArray): ExtractedGlassPalette {
  const vibrantSamples: WeightedSample[] = [];
  const fallbackSamples: WeightedSample[] = [];

  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a < 96) continue;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];

    const lum = relativeLuminance(r, g, b);
    const maxCh = Math.max(r, g, b) / 255;
    const minCh = Math.min(r, g, b) / 255;
    const chroma = maxCh - minCh;
    const hsl = rgbToHsl(r, g, b);

    // Filter out near-blacks
    if (lum < 0.055 || maxCh < 0.09) {
      continue;
    }

    // Keep fallback pool of non-black pixels in case cover is desaturated/monochrome
    fallbackSamples.push({
      r,
      g,
      b,
      s: hsl.s,
      l: hsl.l,
      weight: 0.4 + hsl.s * 0.6,
    });

    // Filter out muddy grays and washed-out dull tones
    const isMuddyGray = hsl.s < 0.16 || chroma < 0.065;
    const isWashedWhite = hsl.l > 0.91 && hsl.s < 0.35;
    if (isMuddyGray || isWashedWhite) {
      continue;
    }

    // Weight chromatic saturation and balanced luminance higher
    const weight = (0.45 + hsl.s * 1.45) * (1 - Math.abs(hsl.l - 0.52) * 0.45);
    vibrantSamples.push({
      r,
      g,
      b,
      s: hsl.s,
      l: hsl.l,
      weight: Math.max(0.15, weight),
    });
  }

  // Prefer vibrant samples when sufficient; otherwise blend in fallback chromatic tones
  const pool = vibrantSamples.length >= 24 ? vibrantSamples : fallbackSamples;
  const clusters = runDeterministicKMeans(pool, 5).filter((c) => c.totalWeight > 0);

  if (clusters.length === 0) {
    const def: ExtractedGlassPalette = {
      primaryGlass: '#249ea8',
      secondaryGlass: '#d68234',
      accentJewel: '#eb4c84',
      deepShadowLead: '#142038',
      backlightGlow: '#9ce0ec',
      swatches5: ['#249ea8', '#d68234', '#eb4c84', '#142038', '#9ce0ec'],
    };
    return def;
  }

  // 1. Primary Glass: highest dominance * saturation * midtone clarity
  const scoredPrimary = [...clusters].sort((a, b) => {
    const sa = a.totalWeight * (0.45 + a.s * 1.15) * (1 - Math.abs(a.l - 0.5) * 0.55);
    const sb = b.totalWeight * (0.45 + b.s * 1.15) * (1 - Math.abs(b.l - 0.5) * 0.55);
    return sb - sa;
  });
  const primaryRaw = scoredPrimary[0];
  const primaryGlassRgb = polishLuminousGlass(primaryRaw, 0.32, 0.68, 0.42);

  const remaining = clusters.filter((c) => c !== primaryRaw);

  // 2. Accent / Jewel: highest saturation highlight among remaining (or fallback)
  let accentRaw = remaining[0] ?? primaryRaw;
  let bestAccentScore = -1;
  for (const c of remaining) {
    const distBonus = Math.min(1.6, Math.sqrt(colorDistSq(c, primaryGlassRgb)) / 240);
    const score = (0.25 + c.s * 1.55) * (1 - Math.abs(c.l - 0.56) * 0.45) * (0.65 + distBonus);
    if (score > bestAccentScore) {
      bestAccentScore = score;
      accentRaw = c;
    }
  }
  const accentJewelRgb = ensureDistinctRgb(
    polishLuminousGlass(accentRaw, 0.44, 0.74, 0.58),
    [primaryGlassRgb],
    52,
    0.58
  );

  // 3. Secondary Glass: distinct dominant cluster differing from Primary & Accent
  const remainingAfterAccent = remaining.filter((c) => c !== accentRaw);
  let secondaryRaw = remainingAfterAccent[0] ?? remaining[0] ?? primaryRaw;
  let bestSecondaryScore = -1;
  for (const c of remainingAfterAccent.length > 0 ? remainingAfterAccent : remaining) {
    const distPrimary = Math.sqrt(colorDistSq(c, primaryGlassRgb));
    const distAccent = Math.sqrt(colorDistSq(c, accentJewelRgb));
    const minDist = Math.min(distPrimary, distAccent);
    const score = (minDist / 255) * (0.55 + c.s) * Math.sqrt(Math.max(1, c.totalWeight));
    if (score > bestSecondaryScore) {
      bestSecondaryScore = score;
      secondaryRaw = c;
    }
  }
  const secondaryGlassRgb = ensureDistinctRgb(
    polishLuminousGlass(secondaryRaw, 0.34, 0.7, 0.4),
    [primaryGlassRgb, accentJewelRgb],
    135,
    0.52
  );

  // 4. Deep Shadow / Lead Tint: darkest rich chromatic tone (or derived rich obsidian-hue from Primary)
  const darkRichCandidates = clusters
    .filter((c) => c !== primaryRaw && c.l < 0.34)
    .sort((a, b) => a.l - b.l);
  const deepRaw = darkRichCandidates[0];
  const deepShadowLeadRgb = deepRaw
    ? polishLuminousGlass(deepRaw, 0.1, 0.21, 0.34)
    : deriveDeepShadowLead(primaryGlassRgb);

  // 5. Backlight Glow: brightest vibrant tint
  const brightCandidates = [...clusters].sort((a, b) => {
    const scoreA = a.l * 0.7 + a.s * 0.3;
    const scoreB = b.l * 0.7 + b.s * 0.3;
    return scoreB - scoreA;
  });
  const glowRaw = brightCandidates[0] ?? accentRaw;
  const backlightGlowRgb = ensureDistinctRgb(
    deriveBacklightGlow(glowRaw),
    [primaryGlassRgb, secondaryGlassRgb, deepShadowLeadRgb],
    -28,
    0.78
  );

  const primaryGlass = rgbToHex(primaryGlassRgb.r, primaryGlassRgb.g, primaryGlassRgb.b);
  const secondaryGlass = rgbToHex(secondaryGlassRgb.r, secondaryGlassRgb.g, secondaryGlassRgb.b);
  const accentJewel = rgbToHex(accentJewelRgb.r, accentJewelRgb.g, accentJewelRgb.b);
  const deepShadowLead = rgbToHex(deepShadowLeadRgb.r, deepShadowLeadRgb.g, deepShadowLeadRgb.b);
  const backlightGlow = rgbToHex(backlightGlowRgb.r, backlightGlowRgb.g, backlightGlowRgb.b);

  return {
    primaryGlass,
    secondaryGlass,
    accentJewel,
    deepShadowLead,
    backlightGlow,
    swatches5: [primaryGlass, secondaryGlass, accentJewel, deepShadowLead, backlightGlow],
  };
}

/**
 * Inverts the GLSL `evalPalette` gamma curve (`pow(c, 1.62) * 1.15`) so extracted
 * RGB colors render faithfully as luminous stained glass inside the spherical shader.
 */
function preGammaChannel(c255: number): number {
  const norm = clamp(c255 / 255 / 1.12, 0.02, 0.98);
  return Math.pow(norm, 1 / 1.62);
}

/**
 * Fits a smooth 4-stop CosinePalette from the 5 extracted stained-glass slots.
 */
export function extractedToCosinePalette(
  extracted: ExtractedGlassPalette,
  trackLabel = 'Spotify Album Sync'
): CosinePalette {
  const c0 = hexToRgb(extracted.primaryGlass);
  const c1 = hexToRgb(extracted.accentJewel);
  const c2 = hexToRgb(extracted.secondaryGlass);
  const c3 = hexToRgb(extracted.backlightGlow);
  const lead = hexToRgb(extracted.deepShadowLead);

  const base: [number, number, number] = [0.4, 0.4, 0.4];
  const amp: [number, number, number] = [0.3, 0.3, 0.3];
  const phase: [number, number, number] = [0, 0.25, 0.5];

  (['r', 'g', 'b'] as const).forEach((ch, idx) => {
    const p0 = preGammaChannel(c0[ch]);
    const p1 = preGammaChannel(c1[ch]);
    const p2 = preGammaChannel(c2[ch]);
    const p3 = preGammaChannel(c3[ch]);

    const avg = (p0 + p1 + p2 + p3) * 0.25;
    const aCos = (p0 - p2) * 0.5;
    const bSin = (p1 - p3) * 0.5;

    base[idx] = Number(clamp(avg, 0.14, 0.82).toFixed(4));
    amp[idx] = Number(clamp(Math.hypot(aCos, bSin), 0.06, 0.48).toFixed(4));
    phase[idx] = Number((((Math.atan2(-bSin, aCos) / (Math.PI * 2)) + 1) % 1).toFixed(4));
  });

  // Rich chromatic obsidian background tint derived from Deep Shadow / Lead Tint
  const bgTint = rgbToHex(lead.r * 0.48, lead.g * 0.48, lead.b * 0.48);
  const shardEmissive = rgbToNumberMix(lead, c0, 0.28);

  return {
    id: 'spotify',
    name: trackLabel,
    description: 'Extracted from current album artwork',
    swatches: [
      extracted.deepShadowLead,
      extracted.primaryGlass,
      extracted.secondaryGlass,
      extracted.accentJewel,
    ],
    base,
    amp,
    freq: [1.0, 1.0, 1.0],
    phase,
    bgTint,
    accentHex: extracted.accentJewel,
    shardColorA: hexToNumber(extracted.primaryGlass),
    shardColorB: hexToNumber(extracted.accentJewel),
    shardEmissive,
    rimLight: hexToNumber(extracted.backlightGlow),
    suggestedPattern: 'mandala',
    suggestedFolds: 8,
    suggestedSymmetry: 'radial-8',
    material: {
      translucency: 0.84,
      iridescence: 0.52,
      roughness: 0.14,
      leadThickness: 0.46,
      chromaticDispersion: 0.34,
      microTexture: 0.48,
      emissiveVeins: 0.18,
      filigreeMix: 0.42,
      shardMetalness: 0.38,
      shardRoughness: 0.12,
      shardClearcoat: 1.0,
      ior: 1.58,
      surfaceFinish: 'waterglass',
      shardStyle: 'leaded-jewel',
      materialNote: 'Album-synced stained glass · live color crossfade',
    },
  };
}

function rgbToNumberMix(a: RgbColor, b: RgbColor, t: number): number {
  const r = Math.round(clamp(a.r * (1 - t) + b.r * t, 0, 255));
  const g = Math.round(clamp(a.g * (1 - t) + b.g * t, 0, 255));
  const bl = Math.round(clamp(a.b * (1 - t) + b.b * t, 0, 255));
  return (r << 16) | (g << 8) | bl;
}

/**
 * Loads an album cover image into a downscaled 64x64 offscreen HTML5 canvas
 * (`crossOrigin = "anonymous"`) and extracts 5 luminous stained-glass colors.
 */
export async function extractPaletteFromImageUrl(imageUrl: string): Promise<ExtractedGlassPalette> {
  const cached = urlPaletteCache.get(imageUrl);
  if (cached) return cached;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.referrerPolicy = 'no-referrer';
    el.decoding = 'async';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load album artwork for palette extraction'));
    el.src = imageUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('2D canvas unavailable for palette extraction');
  }

  ctx.drawImage(img, 0, 0, 64, 64);
  const { data } = ctx.getImageData(0, 0, 64, 64);
  const extracted = extractGlassPaletteFromPixels(data);

  if (urlPaletteCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = urlPaletteCache.keys().next().value;
    if (oldestKey) urlPaletteCache.delete(oldestKey);
  }
  urlPaletteCache.set(imageUrl, extracted);
  return extracted;
}
