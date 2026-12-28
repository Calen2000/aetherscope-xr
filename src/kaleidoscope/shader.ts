export const KALEIDOSCOPE_VERTEX_SHADER = /* glsl */ `
varying vec3 vDir;

void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const KALEIDOSCOPE_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec3 vDir;

uniform float uTime;
uniform float uFolds;
uniform float uSymmetryType;
uniform float uPattern;
uniform float uTwist;
uniform float uDepth;
uniform float uSeed;
uniform vec2 uGaze;
uniform vec2 uGravityTilt;
uniform vec3 uPalBase;
uniform vec3 uPalAmp;
uniform vec3 uPalFreq;
uniform vec3 uPalPhase;
uniform vec4 uMatProps; // x=translucency, y=iridescence, z=roughness, w=leadThickness
uniform vec4 uThemeFx;  // x=chromaticDispersion, y=microTexture, z=emissiveVeins, w=filigreeMix
uniform float uIor;     // Physical Index of Refraction (1.50..1.75)
uniform float uSurfaceFinish; // 0=seedy, 1=waterglass, 2=frosted, 3=obsidian, 4=dichroic
uniform float uQualityLevel;  // 0=performance, 1=high, 2=ultra
uniform float uComfortVignette; // 0..1 peripheral motion comfort vignette
uniform float uSoftPulseGuard;  // 0..1 photosensitivity flash ceiling
uniform float uScatterFlash;

// Legacy 3-band + BeatClock + RMS intensity uniforms
uniform float uBass;
uniform float uMid;
uniform float uHigh;
uniform float uBeat;
uniform float uBPM;
uniform float uBeatPhase;
uniform float uBeatPulse;
uniform float uBarPhase;
uniform float uLoudness;
uniform float uIntensityFast;
uniform float uIntensityMacro;

// 3-voice transient uniforms (compatible with legacy & 6-band worklet)
uniform float uBoom;
uniform float uBoomBody;
uniform float uUh;
uniform float uUhBody;
uniform float uTizz;
uniform float uTizzAir;
uniform float uTumblePhase;

// Strict 6-band "Boots & Cats" EQ + transient trigger uniforms (Phase 4 375 Hz AudioWorklet)
uniform float uSub;        // 20-60 Hz rumble
uniform float uKick;       // 60-150 Hz punch
uniform float uLowMid;     // 150-500 Hz bassline groove
uniform float uMidEq;      // 500-2000 Hz vocals & melodies
uniform float uSnare;      // 2-6 kHz snare/clap snap
uniform float uTreble;     // 6-18 kHz hi-hats & air
uniform float uKickHit;    // instant kick transient trigger
uniform float uSnareHit;   // instant snare/clap trigger
uniform float uHatFlicker; // ultra-fast 35ms hi-hat shimmer trigger

// Direct 5-slot Spotify / YouTube Music album stained-glass colors
uniform float uSpotifyMix;
uniform vec3 uSpotCol1;
uniform vec3 uSpotCol2;
uniform vec3 uSpotCol3;
uniform vec3 uSpotLead;
uniform vec3 uSpotBacklight;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

mat2 rot2(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.56);
  return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2(vec2 p) {
  float v = 0.0;
  float amp = 0.55;
  mat2 m = mat2(0.80, -0.60, 0.60, 0.80);
  v += amp * vnoise(p);
  p = m * p * 2.07 + vec2(1.7, 9.2);
  amp *= 0.5;
  v += amp * vnoise(p);
  if (uQualityLevel > 0.5) {
    p = m * p * 2.03 + vec2(8.3, 2.8);
    amp *= 0.5;
    v += amp * vnoise(p);
  }
  return v;
}

// Physical Schlick Fresnel reflectance derived from exact Index of Refraction (IOR)
float fresnelSchlickIor(float cosTheta, float ior) {
  float r0 = (ior - 1.0) / (ior + 1.0);
  float f0 = r0 * r0;
  return f0 + (1.0 - f0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

// GGX microfacet specular term for physically plausible glass & metallic lead/brass
float ggxSpec(vec3 N, vec3 V, vec3 L, float roughness) {
  vec3 H = normalize(V + L);
  float NdotH = max(dot(N, H), 0.0);
  float a = max(0.035, roughness * roughness);
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 0.001);
}

// Real-time backlit optical caustic interference web
float evalBacklitCaustic(vec2 p, float t) {
  vec2 q1 = rot2(0.45) * p * 2.6 + vec2(t * 0.28, -t * 0.19);
  vec2 q2 = rot2(-0.62) * p * 3.1 + vec2(-t * 0.22, t * 0.31);
  float w1 = sin(q1.x + sin(q1.y * 1.4 + t * 0.4));
  float w2 = cos(q2.y + cos(q2.x * 1.3 - t * 0.35));
  float ridge = 1.0 - abs(w1 + w2) * 0.5;
  return pow(clamp(ridge, 0.0, 1.0), 5.0);
}

// Rich jewel-toned stained-glass color evaluation (deep saturated chroma, zero milky washout)
vec3 evalPalette(float t) {
  vec3 cosCol = clamp(uPalBase + uPalAmp * cos(TAU * (uPalFreq * t + uPalPhase)), 0.0, 1.0);
  vec3 jewel = pow(cosCol, vec3(1.65)) * 1.12;

  if (uSpotifyMix > 0.005) {
    float w = fract(t);
    vec3 sCol;
    if (w < 0.34) {
      sCol = mix(uSpotCol1, uSpotCol2, smoothstep(0.0, 0.34, w));
    } else if (w < 0.68) {
      sCol = mix(uSpotCol2, uSpotCol3, smoothstep(0.34, 0.68, w));
    } else {
      sCol = mix(uSpotCol3, uSpotCol1, smoothstep(0.68, 1.0, w));
    }
    sCol = pow(clamp(sCol, 0.0, 1.0), vec3(1.16)) * 1.08;
    jewel = mix(jewel, sCol, uSpotifyMix);
  }
  return jewel;
}

// Optical thin-film interference spectrum (dichroic glass coating)
vec3 dichroicSpectrum(float opd) {
  return 0.5 + 0.5 * cos(TAU * opd + vec3(0.0, 2.094, 4.188));
}

// Optical front-surface mirror folds: straight crisp mirror boundaries + bounce order
vec2 foldPolar(vec2 p, float folds, out float seamDist, out float bounceOrder) {
  float r = length(p);
  float a = atan(p.y, p.x);
  float sector = TAU / max(folds, 2.0);
  float sectorIdx = floor((a + sector * 0.5) / sector);
  float wrapped = mod(a + sector * 0.5, sector) - sector * 0.5;
  seamDist = abs(wrapped) * max(r, 0.14);
  bounceOrder = abs(mod(sectorIdx + folds * 0.5, folds) - folds * 0.5);
  float folded = abs(wrapped);
  return vec2(cos(folded), sin(folded)) * r;
}

vec2 foldEquilateral60(vec2 p, out float seamDist, out float bounceOrder) {
  float s = 1.15;
  float h = 0.86602540378 * s;
  vec2 q = p * 0.92;
  float r2 = q.y / h;
  float q2 = q.x / s - 0.5 * r2;
  float s2 = -q2 - r2;

  float rq = floor(q2 + 0.5);
  float rr = floor(r2 + 0.5);
  float rs = floor(s2 + 0.5);

  float dq = abs(rq - q2);
  float dr = abs(rr - r2);
  float ds = abs(rs - s2);
  if (dq > dr && dq > ds) {
    rq = -rr - rs;
  } else if (dr > ds) {
    rr = -rq - rs;
  }

  vec2 center = vec2((rq + rr * 0.5) * s, rr * h);
  vec2 rel = q - center;
  float localSeam = 0.0;
  float localBounce = 0.0;
  vec2 folded = foldPolar(rel, 6.0, localSeam, localBounce);
  float edgeDist = abs(0.5 * s - length(rel) * cos(atan(folded.y, folded.x)));
  seamDist = min(localSeam, edgeDist);
  bounceOrder = max(abs(rq), max(abs(rr), abs(rs))) + localBounce * 0.35;
  return folded * 1.45;
}

vec2 foldIsosceles45(vec2 p, out float seamDist, out float bounceOrder) {
  vec2 cell = floor((p * 1.05 + 1.0) * 0.5);
  vec2 q = abs(mod(p * 1.05 + 1.0, 2.0) - 1.0);
  float diagFlip = 0.0;
  if (q.x < q.y) {
    q = q.yx;
    diagFlip = 1.0;
  }
  seamDist = min(min(q.y, 1.0 - q.x), abs(q.x - q.y) * 0.7071);
  bounceOrder = abs(cell.x) + abs(cell.y) + diagFlip * 0.5;
  return q * 1.35;
}

vec2 foldBoxMatrix(vec2 p, out float seamDist, out float bounceOrder) {
  vec2 span = vec2(1.0, 0.78);
  vec2 cell = floor((p * 1.15 + span) / (2.0 * span));
  vec2 q = abs(mod(p * 1.15 + span, 2.0 * span) - span);
  seamDist = min(min(q.x, span.x - q.x), min(q.y, span.y - q.y));
  bounceOrder = abs(cell.x) + abs(cell.y);
  return q * 1.35;
}

vec2 foldPolyhedral3D(vec3 dir, float timeRot, out float seamDist, out float bounceOrder) {
  vec3 p = normalize(dir);
  p.xy = rot2(timeRot) * p.xy;
  vec3 n = vec3(-0.5, -0.809016994, 0.309016994);
  float flips = 0.0;
  for (int i = 0; i < 6; i++) {
    if (p.x < 0.0) flips += 0.35;
    if (p.y < 0.0) flips += 0.35;
    p.xy = abs(p.xy);
    float t = dot(p, n);
    if (t < 0.0) {
      p -= 2.0 * t * n;
      flips += 0.8;
    }
  }
  seamDist = min(min(p.x, p.y), max(0.0, dot(p, n)));
  bounceOrder = flips;
  return (p.xy / (0.34 + abs(p.z))) * 2.15;
}

// Exact 2-pass Voronoi cellular stained-glass tessellation
void voronoiStainedGlass(
  vec2 x,
  float jitter,
  float animPhase,
  out float edgeDist,
  out vec2 cellId,
  out vec2 localOff,
  out vec2 edgeNormal
) {
  vec2 n = floor(x);
  vec2 f = fract(x);

  vec2 mg = vec2(0.0);
  vec2 mr = vec2(0.0);
  float md = 8.0;

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      o = 0.5 + (0.42 * jitter) * sin(animPhase + TAU * o);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) {
        md = d;
        mr = r;
        mg = g;
      }
    }
  }

  float mdEdge = 8.0;
  vec2 bestDir = vec2(1.0, 0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      o = 0.5 + (0.42 * jitter) * sin(animPhase + TAU * o);
      vec2 r = g + o - f;
      vec2 diff = r - mr;
      float lenDiff = length(diff);
      if (lenDiff > 0.0002) {
        vec2 bisectorDir = diff / lenDiff;
        float distToEdge = dot(0.5 * (mr + r), bisectorDir);
        if (distToEdge < mdEdge) {
          mdEdge = distToEdge;
          bestDir = bisectorDir;
        }
      }
    }
  }

  edgeDist = mdEdge;
  cellId = n + mg;
  localOff = -mr;
  edgeNormal = bestDir;
}

float sdEmeraldGem(vec2 p, vec2 size, float chamfer) {
  vec2 q = abs(p) - size;
  float box = max(q.x, q.y);
  float diag = (abs(p.x) + abs(p.y) - (size.x + size.y - chamfer)) * 0.70710678;
  return max(box, diag);
}

float sdMarquise(vec2 p, float r, float pinch) {
  p = abs(p);
  float b = sqrt(max(0.001, r * r - pinch * pinch));
  return ((p.y - b) * pinch > p.x * b)
    ? length(p - vec2(0.0, b))
    : length(p - vec2(-pinch, 0.0)) - r;
}

// Evaluates a physically lit PBR stained-glass & crystal layer inside the optical cell
vec3 evaluateOpticalChamberLayer(
  vec2 p,
  float layerId,
  float zFrac,
  float seedOffset,
  float patternIdx,
  vec3 lightDir,
  vec3 viewDir,
  out float outOpacity,
  out vec3 outFilterTint,
  out vec2 outRefractShift
) {
  float isFluid = step(3.5, patternIdx) * step(patternIdx, 4.5);
  float isContra = step(5.5, patternIdx) * step(patternIdx, 6.5);
  float isGeode = step(6.5, patternIdx) * step(patternIdx, 7.5);
  float isPolarizer = step(7.5, patternIdx) * step(patternIdx, 8.5);
  float isMillefiori = step(9.5, patternIdx) * step(patternIdx, 10.5);

  float intensityMacro = clamp(uIntensityMacro, 0.0, 1.0);
  float pulseGuardMul = mix(1.0, 0.35, clamp(uSoftPulseGuard, 0.0, 1.0));

  // Unified 6-band + 3-voice optical modulation (Boots & Cats transparency)
  float subRumble = clamp(max(uSub, uBoomBody * 0.85), 0.0, 1.25);
  float kickPunch = clamp(max(max(uKick, uKickHit), uBoom), 0.0, 1.25) * pulseGuardMul;
  float bassGroove = clamp(max(uLowMid, uBoomBody * 0.5), 0.0, 1.25);
  float vocalFlow = clamp(max(uMidEq, uUhBody), 0.0, 1.25);
  float snareSnap = clamp(max(max(uSnare, uSnareHit), uUh), 0.0, 1.25) * pulseGuardMul;
  float hatShimmer = clamp(max(max(uTreble, uHatFlicker), uTizz), 0.0, 1.25) * pulseGuardMul;

  float contraDir = mod(layerId, 2.0) < 0.5 ? 1.0 : -1.32;
  float rotSpeed = mix(
    0.030 + 0.012 * sin(layerId * 1.7) + bassGroove * 0.045,
    0.12 * contraDir * mix(0.8, 1.35, intensityMacro + bassGroove * 0.35),
    isContra
  );
  rotSpeed = mix(rotSpeed, 0.018 + bassGroove * 0.025, isFluid);

  float tempoFactor = clamp(uBPM / 120.0, 0.55, 1.7) * mix(0.6, 1.45, intensityMacro);

  // Sub-bass swells Z-depth; Kick punches focal magnification; Low-Mid/Snare drives chamber tumble
  float scale = mix(1.05, 3.25, pow(zFrac, 1.25)) * (1.0 - kickPunch * 0.095 - subRumble * 0.055);
  scale *= mix(1.0, 1.38, isMillefiori);

  float rLocal = length(p);
  float chamberTwist = rLocal * (uTwist * 0.42 + vocalFlow * 0.14)
                     + uTumblePhase * (0.34 * contraDir)
                     + snareSnap * 0.14 * contraDir;
  float layerRot = layerId * 0.785 + seedOffset * 0.21 + uTime * rotSpeed * tempoFactor + chamberTwist;

  // Apply physical gravity tilt from XR controller / mobile gyro to shift tumbling glass shards
  vec2 tiltedP = p + uGravityTilt * (0.14 * (1.0 - zFrac));
  vec2 q = rot2(layerRot) * (tiltedP * scale);

  // Midrange vocals & melodies modulate organic waterglass/baroque surface refraction warp
  float warpAmp = (0.020 + vocalFlow * 0.055 + isFluid * (0.08 + bassGroove * 0.04));
  q += warpAmp * vec2(
    sin(q.y * 2.6 + uTime * 0.30 + seedOffset),
    cos(q.x * 2.5 - uTime * 0.25 - seedOffset)
  );

  // --- 1. CRISP VORONOI LEADED STAINED-GLASS TESSERAE ---
  float vorScale = mix(1.75, 2.55, isMillefiori);
  float jitter = mix(0.92, 0.62, isGeode);
  float cellAnim = uTime * (0.20 + isFluid * 0.16 + bassGroove * 0.12)
                 + uTumblePhase * 0.42
                 + layerId * 1.9
                 + seedOffset * 0.7;

  float edgeDist = 0.0;
  vec2 vCellId = vec2(0.0);
  vec2 vLocal = vec2(0.0);
  vec2 vEdgeNorm = vec2(1.0, 0.0);
  voronoiStainedGlass(q * vorScale, jitter, cellAnim, edgeDist, vCellId, vLocal, vEdgeNorm);

  float cellHash = hash21(vCellId + vec2(layerId * 11.3, seedOffset * 3.7));
  float cellHash2 = hash21(vCellId * 1.93 + vec2(seedOffset * 7.1, layerId * 5.9));

  float translucency = uMatProps.x;
  float iridescence = uMatProps.y;
  float baseRoughness = uMatProps.z;
  float leadThickness = uMatProps.w;

  // Tactile glass surface finish flags (0=seedy, 1=waterglass, 2=frosted, 3=obsidian, 4=dichroic)
  float isSeedyFinish = 1.0 - step(0.5, uSurfaceFinish);
  float isWaterFinish = step(0.5, uSurfaceFinish) * (1.0 - step(1.5, uSurfaceFinish));
  float isFrostedFinish = step(1.5, uSurfaceFinish) * (1.0 - step(2.5, uSurfaceFinish));
  float isObsidianFinish = step(2.5, uSurfaceFinish) * (1.0 - step(3.5, uSurfaceFinish));
  float isDichroicFinish = step(3.5, uSurfaceFinish);

  // Lead came border & 3D beveled facet profile
  float leadHalfW = 0.028 + leadThickness * 0.045;
  float bevelW = 0.072 + (1.0 - baseRoughness) * 0.042;
  float insideGlass = smoothstep(leadHalfW - 0.005, leadHalfW + 0.012, edgeDist);
  float bevelFactor = smoothstep(leadHalfW + bevelW, leadHalfW + 0.008, edgeDist) * insideGlass;

  // Hand-rolled marbled cathedral glass swirls + procedural tactile micro-normals
  vec2 marbleUv = vLocal * (3.6 + cellHash * 2.6) + vec2(cellHash * 17.0, cellHash2 * 23.0);
  float swirlA = fbm2(marbleUv + (0.65 + vocalFlow * 0.25) * vec2(sin(marbleUv.y * 2.5), cos(marbleUv.x * 2.3)));
  float swirlB = fbm2(marbleUv * 1.95 + vec2(swirlA * 1.7, -swirlA * 1.4));
  float marbleVein = smoothstep(0.24, 0.80, swirlB);

  // Surface-specific micro-normal & roughness modulation
  vec2 microGrad = vec2(
    sin(marbleUv.x * 6.0 + swirlA * 4.2),
    cos(marbleUv.y * 6.0 - swirlB * 4.2)
  ) * (0.10 + isWaterFinish * 0.14 + vocalFlow * 0.06);

  // Frosted / sandblasted micro-crystalline grain
  float frostGrain = vnoise(vLocal * 46.0 + vCellId * 9.3);
  vec2 frostGrad = vec2(frostGrain - 0.5, vnoise(vLocal * 46.0 + vec2(11.3, 4.7)) - 0.5) * 0.34;
  microGrad = mix(microGrad, frostGrad, isFrostedFinish * 0.85);

  // Crackled obsidian sharp micro-fractures
  float crackle = abs(fbm2(vLocal * 8.5 + vec2(cellHash * 9.0)) - 0.5);
  float crackLine = smoothstep(0.055, 0.008, crackle) * isObsidianFinish;
  microGrad += vec2(sign(swirlA - 0.5), sign(swirlB - 0.5)) * crackLine * 0.45;

  float effectiveRoughness = clamp(
    baseRoughness + isFrostedFinish * 0.32 + isObsidianFinish * 0.14 - bevelFactor * 0.12,
    0.04,
    0.92
  );

  vec2 bevelTilt = -vEdgeNorm * (bevelFactor * (0.80 + kickPunch * 0.16));
  vec3 glassNormal = normalize(vec3(bevelTilt + microGrad, 1.0));

  // --- 2. PHYSICAL CUT GEMSTONES, CABOCHONS & MILLEFIORI CANES INSIDE THE CELL ---
  vec2 objLocal = rot2(cellHash * TAU + uTumblePhase * 0.42 * contraDir) * vLocal;
  float objR = length(vLocal);
  float objType = fract(cellHash2 * 3.7);
  float objMask = 0.0;
  float objRimLead = 0.0;
  vec3 objNormal = glassNormal;
  float objThickness = 0.55;
  float objCaustic = 0.0;
  float objCaneRing = 0.0;

  if (isMillefiori > 0.5 || objType < 0.34) {
    float beadRad = (isMillefiori > 0.5 ? 0.31 : (0.14 + 0.10 * cellHash)) * (1.0 + kickPunch * 0.07);
    float dBead = objR - beadRad;
    objMask = smoothstep(0.010, -0.010, dBead) * insideGlass;
    objRimLead = smoothstep(0.018, 0.002, abs(dBead)) * insideGlass;
    vec2 domeUv = vLocal / max(beadRad, 0.001);
    float r2 = clamp(dot(domeUv, domeUv), 0.0, 0.99);
    float domeZ = sqrt(1.0 - r2);
    objNormal = normalize(vec3(domeUv * 0.94, domeZ));
    objThickness = domeZ;
    float lightSide = max(0.0, dot(normalize(-domeUv + vec2(1e-4)), normalize(lightDir.xy)));
    objCaustic = pow(lightSide, 3.2) * smoothstep(0.30, 0.90, sqrt(r2)) * objMask;
    if (isMillefiori > 0.5 || cellHash > 0.55) {
      float petals = 5.0 + floor(cellHash2 * 5.0);
      float ang = atan(objLocal.y, objLocal.x);
      float caneStar = 0.5 + 0.5 * cos(ang * petals + sqrt(r2) * 7.0);
      objCaneRing = (0.5 + 0.5 * sin(sqrt(r2) * 28.0)) * (0.45 + 0.55 * caneStar) * objMask;
    }
  } else if (objType < 0.72) {
    vec2 gemSize = vec2(0.14 + 0.08 * cellHash, 0.19 + 0.09 * cellHash2) * (1.0 + snareSnap * 0.06);
    float dGem = sdEmeraldGem(objLocal, gemSize, 0.07);
    if (isGeode > 0.5) {
      dGem = min(dGem, sdMarquise(objLocal, 0.27 + 0.06 * cellHash, 0.13));
    }
    objMask = smoothstep(0.010, -0.008, dGem) * insideGlass;
    objRimLead = smoothstep(0.016, 0.002, abs(dGem)) * insideGlass;
    float tableEdge = smoothstep(-0.065, -0.010, dGem);
    vec2 facetSign = sign(objLocal) * (abs(objLocal.x) > abs(objLocal.y) ? vec2(1.0, 0.25) : vec2(0.25, 1.0));
    objNormal = normalize(vec3(facetSign * tableEdge * 0.92, 1.0));
    objThickness = clamp(0.45 - dGem * 2.2, 0.22, 1.0);
    objCaustic = tableEdge * objMask * 0.75;
  } else {
    float dMarq = sdMarquise(objLocal, 0.23 + 0.07 * cellHash, 0.12 + 0.03 * cellHash2);
    objMask = smoothstep(0.010, -0.008, dMarq) * insideGlass;
    objRimLead = smoothstep(0.016, 0.002, abs(dMarq)) * insideGlass;
    float ridge = smoothstep(0.0, 0.13, abs(objLocal.x));
    objNormal = normalize(vec3(sign(objLocal.x) * (0.76 - ridge * 0.25), objLocal.y * 1.4, 0.90));
    objThickness = clamp(0.55 - dMarq * 2.4, 0.25, 1.0);
    objCaustic = (1.0 - ridge) * objMask * 0.65;
  }

  vec3 N = normalize(mix(glassNormal, objNormal, objMask));

  // Physical Snell's Law refraction (IOR ~1.52 stained glass, ~1.66-1.75 beveled crystal jewels)
  float localIor = mix(clamp(uIor, 1.48, 1.76), min(1.78, uIor + 0.14), max(objMask, bevelFactor * 0.65));
  vec3 refractedRay = refract(-viewDir, N, 1.0 / localIor);
  outRefractShift = refractedRay.xy * (0.14 + objMask * 0.16);

  // Physical Schlick Fresnel at grazing angles
  float NdotV = clamp(dot(N, viewDir), 0.0, 1.0);
  float fresnel = fresnelSchlickIor(NdotV, localIor);

  // --- 3. JEWEL COLOR, BEER-LAMBERT ABSORPTION & CHROMATIC DISPERSION ---
  float paletteT = cellHash * 0.85
                 + layerId * 0.23
                 + swirlA * 0.16
                 + length(p) * 0.15
                 + uTime * 0.022
                 + vocalFlow * 0.11
                 + snareSnap * 0.07
                 + 0.04 * sin(uBarPhase * TAU);

  float iridStrength = (iridescence + isDichroicFinish * 0.35) * mix(0.6, 1.5, intensityMacro * 0.5 + hatShimmer * 0.5);
  float thinFilmOpd = 2.0 * localIor * (0.35 + 0.45 * NdotV) + paletteT * 0.75 + uGaze.x * 0.45 + hatShimmer * 0.38;
  float iridShift = iridStrength * (0.36 * fresnel + 0.15 * sin(dot(N.xy, vec2(4.0, -3.2)) + uGaze.x * 2.0 + uTumblePhase * 0.5));

  vec3 baseGlass = evalPalette(paletteT + iridShift);
  vec3 marbleGlass = evalPalette(paletteT + 0.28 + iridShift * 0.5);
  vec3 glassTint = mix(baseGlass, marbleGlass, marbleVein * (0.42 + uThemeFx.y * 0.34));

  if (objMask > 0.01) {
    vec3 gemTint = evalPalette(paletteT + 0.45 + cellHash2 * 0.25);
    gemTint = mix(gemTint, evalPalette(paletteT + 0.76), objCaneRing * 0.72);
    glassTint = mix(glassTint, gemTint * 1.12, objMask * 0.86);
  }

  // Abbe-style prism RGB chromatic dispersion along sharp bevels & cut gems (bursts on Treble/Hi-Hats!)
  float dispAmt = (uThemeFx.x * 0.095 + (localIor - 1.48) * 0.18 + hatShimmer * 0.16 + uTizzAir * 0.045)
                * (bevelFactor * 0.95 + objCaustic * 1.15 + fresnel * 0.65);
  if (dispAmt > 0.008) {
    vec3 prism = vec3(
      evalPalette(paletteT + iridShift + dispAmt).r,
      glassTint.g,
      evalPalette(paletteT + iridShift - dispAmt).b
    );
    glassTint = mix(glassTint, prism * 1.12, clamp(dispAmt * 4.4, 0.0, 0.88));
  }

  if (isPolarizer > 0.5) {
    float opd = length(p) * 1.85 + dot(N.xy, vec2(1.8, -1.3)) + uGaze.x * 1.2 + uTime * 0.18 + vocalFlow * 0.35;
    glassTint = mix(glassTint, dichroicSpectrum(opd) * 1.12, 0.58 * insideGlass);
  } else if (iridescence > 0.30 || isDichroicFinish > 0.5) {
    vec3 film = dichroicSpectrum(thinFilmOpd);
    glassTint = mix(glassTint, glassTint * 0.60 + film * 0.62, clamp(fresnel * iridStrength * 0.75, 0.0, 0.72));
  }

  // Beer-Lambert optical absorption: Sub-bass deepens jewel color richness; thin beveled edges glow brightly!
  float glassDepth = mix(0.58 + 0.52 * (1.0 - bevelFactor), 0.35 + 0.92 * objThickness, objMask);
  vec3 absorbance = max(vec3(0.08), vec3(1.0) - clamp(glassTint, 0.0, 0.95));
  vec3 transmitted = exp(-absorbance * ((1.62 + subRumble * 0.42) * glassDepth + 0.34));
  outFilterTint = mix(vec3(1.0), transmitted, clamp(insideGlass * translucency, 0.0, 0.92));

  // Real-time backlit caustics projected through translucent glass shards
  float causticField = (uQualityLevel > 0.5)
    ? evalBacklitCaustic(q * 0.85 + refractedRay.xy * 0.8, uTime * 0.45 + uBarPhase * 1.5)
    : 0.0;
  float frostedScatter = isFrostedFinish * (0.14 + 0.12 * frostGrain);

  // Backlit lightbox illumination: rich & deep on Sub/Kick without clipping to flat white
  float diffuserGlow = mix(0.26, 1.04, translucency)
                     * (0.66 + 0.36 * (1.0 - zFrac) + kickPunch * 0.40 + subRumble * 0.24 + vocalFlow * 0.16)
                     * mix(0.86, 1.15, intensityMacro);
  vec3 backlightTint = mix(vec3(1.0, 0.97, 0.93), mix(vec3(1.0), uSpotBacklight, 0.45), uSpotifyMix);
  vec3 col = glassTint * transmitted * backlightTint * (diffuserGlow + frostedScatter) * insideGlass;

  // Add subtle backlit caustic shimmer inside translucent glass panes
  col += glassTint * backlightTint * causticField * translucency * (0.18 + uLoudness * 0.32 + hatShimmer * 0.28) * insideGlass;

  // --- 4. PBR GGX SPECULAR GLINTS, BEVEL CAUSTICS, MICRO-BUBBLES & AVENTURINE ---
  vec3 lightDir2 = normalize(vec3(-lightDir.x * 0.85, -lightDir.y * 0.7, 0.74));
  float spec1 = ggxSpec(N, viewDir, lightDir, effectiveRoughness) * 0.18;
  float spec2 = ggxSpec(N, viewDir, lightDir2, effectiveRoughness * 1.25) * 0.08;

  // Snare ("Cats") snaps crisp white-gold flashes onto beveled edges; Treble/Hats dance across micro-facets
  float glintGain = (0.55 + hatShimmer * 1.75 + snareSnap * 1.25 + uTizzAir * 0.55);
  vec3 specTint = mix(glassTint * 1.2 + vec3(0.22), vec3(1.0, 0.98, 0.92), 0.62);
  col += specTint * clamp(spec1 + spec2, 0.0, 2.2) * glintGain * insideGlass;

  // Bevel & cabochon edge light-catching caustics
  vec3 causticCol = mix(glassTint * 1.55, vec3(1.0, 0.92, 0.74), 0.28);
  float bevelLit = bevelFactor * (0.35 + 0.65 * max(0.0, dot(N.xy, lightDir.xy))) * (0.42 + kickPunch * 0.36 + snareSnap * 0.78);
  col += causticCol * (bevelLit * 0.52 + objCaustic * (0.60 + kickPunch * 0.38 + vocalFlow * 0.30)) * insideGlass;

  // Physical Fresnel grazing reflections
  col += mix(glassTint, vec3(1.0, 0.98, 0.95), 0.52) * fresnel * (0.45 + 0.55 * objMask + hatShimmer * 0.85) * insideGlass;

  // Seedy glass trapped micro-bubbles & gold aventurine flecks (Treble/Hi-Hat micro-sparkle!)
  vec2 bubbleGrid = fract(vLocal * 14.0) - 0.5;
  vec2 bubbleId = floor(vLocal * 14.0) + vCellId * 7.3;
  float bHash = hash21(bubbleId);
  float bubbleDist = length(bubbleGrid - (hash22(bubbleId) - 0.5) * 0.45);
  float seedBubble = smoothstep(0.14, 0.06, bubbleDist) * smoothstep(0.02, 0.08, bubbleDist) * step(0.64 - isSeedyFinish * 0.14, bHash);
  float aventurineFleck = smoothstep(0.91, 0.996, hash21(floor(vLocal * 24.0) + vCellId * 5.1))
                        * (0.5 + 0.5 * sin(uTime * 3.8 + bHash * 40.0 + uGaze.x * 8.0));
  vec3 goldDust = vec3(1.0, 0.84, 0.42);
  col += vec3(0.95, 0.98, 1.0) * seedBubble * (uThemeFx.y * 0.45 + isSeedyFinish * 0.35) * (1.0 + hatShimmer * 1.45) * insideGlass;
  col += mix(goldDust, specTint, 0.30) * aventurineFleck * (uThemeFx.y * 0.55 + hatShimmer * 1.45) * (0.9 + hatShimmer * 1.5) * insideGlass;

  // Obsidian volcanic crackle glow
  col += mix(glassTint * 1.8, vec3(1.0, 0.42, 0.08), 0.6) * crackLine * uThemeFx.z * (0.55 + kickPunch * 0.65) * insideGlass;

  // Inlaid brass filigree wire catching Snare ("Cats") & Treble rim sparkle
  float filigreeLine = exp(-abs(edgeDist - (leadHalfW + 0.052)) * 84.0) * (uThemeFx.w * 0.88 + snareSnap * 0.72 + hatShimmer * 0.35);
  col += vec3(0.95, 0.78, 0.40) * filigreeLine * 0.48 * insideGlass;

  // --- 5. METALLIC PBR LEAD CAME / COPPER FOIL SOLDER WITH SPECULAR WEAR ---
  float leadMask = max(smoothstep(leadHalfW + 0.010, leadHalfW - 0.006, edgeDist), objRimLead * 0.72);
  if (leadMask > 0.005) {
    float leadT = clamp(edgeDist / max(leadHalfW, 0.001), 0.0, 1.0);
    float leadRidge = sqrt(max(0.0, 1.0 - leadT * leadT));
    // Subtle micro-wear along soldered metal seams
    float metalWear = vnoise(q * 28.0 + vec2(layerId * 3.1));
    float leadRough = clamp(0.24 + metalWear * 0.22, 0.14, 0.52);
    vec3 leadNorm = normalize(vec3(vEdgeNorm * leadT * 0.88 + (metalWear - 0.5) * 0.14, leadRidge + 0.18));
    float leadGgx = clamp(ggxSpec(leadNorm, viewDir, lightDir, leadRough) * 0.16, 0.0, 1.8);
    float leadFresnel = fresnelSchlickIor(clamp(dot(leadNorm, viewDir), 0.0, 1.0), 2.4);

    // Antique gunmetal lead vs warm copper-foil/brass patina
    vec3 baseMetal = mix(
      mix(vec3(0.032, 0.036, 0.044), vec3(0.14, 0.09, 0.05), uThemeFx.w * 0.45),
      uSpotLead * 0.38,
      uSpotifyMix * 0.65
    );
    vec3 metalSpecCol = mix(vec3(0.56, 0.53, 0.48), vec3(0.96, 0.78, 0.44), uThemeFx.w * 0.65);
    vec3 litLead = baseMetal * (0.35 + 0.65 * leadRidge)
                 + metalSpecCol * (leadGgx + leadFresnel * 0.22) * (0.45 + snareSnap * 1.35 + hatShimmer * 0.55);

    vec3 moltenCrack = mix(glassTint * 2.1, vec3(1.0, 0.44, 0.06), 0.58) * (0.85 + kickPunch * 0.65 + snareSnap * 0.35);
    vec3 cameCol = mix(litLead, moltenCrack, uThemeFx.z);
    col = mix(col, cameCol, leadMask * (0.96 - uThemeFx.z * 0.08));
  }

  float alpha = smoothstep(0.0, 0.16, zFrac) * smoothstep(1.0, 0.34, zFrac);
  outOpacity = clamp((insideGlass * (0.74 + objMask * 0.22) + leadMask * 0.96) * alpha, 0.0, 1.0);
  return col * alpha;
}

void main() {
  vec3 dir = normalize(vDir);
  dir.xy = rot2(uGaze.x * 0.16) * dir.xy;
  float zForward = max(0.08, -dir.z + 0.24);
  float elev = acos(clamp(dir.z, -1.0, 1.0));

  float intensityMacro = clamp(uIntensityMacro, 0.0, 1.0);
  float pulseGuardMul = mix(1.0, 0.35, clamp(uSoftPulseGuard, 0.0, 1.0));
  float subRumble = clamp(max(uSub, uBoomBody * 0.85), 0.0, 1.25);
  float kickPunch = clamp(max(max(uKick, uKickHit), uBoom), 0.0, 1.25) * pulseGuardMul;
  float bassGroove = clamp(max(uLowMid, uBoomBody * 0.5), 0.0, 1.25);
  float vocalFlow = clamp(max(uMidEq, uUhBody), 0.0, 1.25);
  float snareSnap = clamp(max(max(uSnare, uSnareHit), uUh), 0.0, 1.25) * pulseGuardMul;
  float hatShimmer = clamp(max(max(uTreble, uHatFlicker), uTizz), 0.0, 1.25) * pulseGuardMul;

  // Base optical chamber projection (uPattern 0..11)
  vec2 uv = (dir.xy / zForward) * 0.95;
  if (uPattern > 0.5 && uPattern < 1.5) {
    float rDome = tan(elev * 0.46) * 1.18;
    uv = normalize(dir.xy + vec2(1e-5)) * rDome;
  } else if (uPattern >= 1.5 && uPattern < 2.5) {
    uv = dir.xy / (0.42 + 0.68 * abs(dir.z)) * 1.48;
  } else if (uPattern >= 2.5 && uPattern < 3.5) {
    uv = dir.xy * 1.92;
  } else if (uPattern >= 3.5 && uPattern < 4.5) {
    uv = dir.xy * 1.65;
    uv += (0.09 + vocalFlow * 0.045) * vec2(sin(uv.y * 2.8 + uTime * 0.24), cos(uv.x * 2.6 - uTime * 0.19));
  } else if (uPattern >= 4.5 && uPattern < 5.5) {
    vec2 lensUv = dir.xy / max(0.32, -dir.z + 0.36);
    float rl = length(lensUv);
    float sphereMask = smoothstep(1.15, 0.0, rl);
    float bend = 1.0 - (0.36 + kickPunch * 0.08) * sqrt(max(0.0, 1.0 - clamp(rl * rl * 0.72, 0.0, 1.0)));
    uv = lensUv * mix(1.25, bend * 1.55, sphereMask);
  } else if (uPattern >= 5.5 && uPattern < 6.5) {
    uv = dir.xy * 1.78;
  } else if (uPattern >= 6.5 && uPattern < 7.5) {
    uv = (dir.xy / (0.38 + 0.62 * abs(dir.z))) * 1.55;
  } else if (uPattern >= 7.5 && uPattern < 8.5) {
    uv = dir.xy * 1.85;
  } else if (uPattern >= 8.5 && uPattern < 9.5) {
    float rawR = max(0.035, length(dir.xy));
    float wellStep = exp(mod(log(rawR) - uTime * 0.22 * uDepth, 0.62)) * 1.25;
    uv = normalize(dir.xy + vec2(1e-5)) * wellStep;
  } else if (uPattern >= 9.5 && uPattern < 10.5) {
    uv = dir.xy * 2.12;
  } else if (uPattern >= 10.5) {
    float rawR = length(dir.xy);
    uv = dir.xy / (0.36 + 0.64 * rawR) * 1.38;
  }

  float r = length(uv);
  float seedMod = mod(uSeed * 0.0713, 64.0);

  // Kick ("Boots") physical radial shockwave + Sub-bass focal breathing
  float kickWaveRadius = (1.0 - clamp(kickPunch, 0.0, 1.0)) * 1.55;
  float kickShock = exp(-abs(r - kickWaveRadius) * 12.0) * kickPunch;
  uv *= 1.0 - (kickPunch * 0.068 + subRumble * 0.035) * exp(-r * 0.65) + kickShock * 0.038;

  // Straight front-surface mirror planes rotating smoothly with Low-Mid groove + Snare micro-snap
  float fluidSlow = (uPattern > 3.5 && uPattern < 4.5) ? 0.55 : 1.0;
  float tempoRatio = clamp(uBPM / 120.0, 0.55, 1.7) * mix(0.6, 1.45, intensityMacro);
  float barrelRot = uTime * (0.052 + bassGroove * 0.038) * fluidSlow * tempoRatio
                  + sin(uBarPhase * TAU) * (0.032 + 0.062 * intensityMacro)
                  + uTumblePhase * 0.065
                  + snareSnap * 0.042;
  uv = rot2(barrelRot) * uv;

  // Symmetry Folding across 13 Polar + Optical Geometric Mirror Rigs
  float seamDist = 1.0;
  float bounceOrder = 0.0;
  vec2 k = uv;
  if (uSymmetryType < 0.5) {
    k = foldPolar(uv, uFolds, seamDist, bounceOrder);
  } else if (uSymmetryType < 1.5) {
    k = foldEquilateral60(uv, seamDist, bounceOrder);
  } else if (uSymmetryType < 2.5) {
    k = foldIsosceles45(uv, seamDist, bounceOrder);
  } else if (uSymmetryType < 3.5) {
    k = foldBoxMatrix(uv, seamDist, bounceOrder);
  } else {
    k = foldPolyhedral3D(dir, barrelRot + uTwist * 0.18, seamDist, bounceOrder);
  }

  // Secondary chamber coordinate sculpting
  if (uPattern >= 1.5 && uPattern < 2.5) {
    vec2 tri = k;
    tri.x = abs(tri.x - 0.55) - 0.24;
    k = mix(k, tri, 0.48);
  } else if (uPattern >= 2.5 && uPattern < 3.5) {
    k *= 1.0 + sin(r * 5.2 - uTime * 0.45) * (0.10 + kickPunch * 0.04);
  } else if (uPattern >= 6.5 && uPattern < 7.5) {
    k = mix(k, abs(fract(k * 1.4) - 0.5) * 1.6, 0.34);
  }

  vec3 lightDir = normalize(vec3(
    0.42 + uGaze.x * 0.55 + sin(uTime * 0.3 + uBarPhase * TAU) * 0.22,
    0.52 + uGaze.y * 0.45 + cos(uTime * 0.24) * 0.18,
    0.90
  ));
  vec3 viewDir = normalize(vec3(-dir.xy * 0.32, 1.0));

  vec3 color = evalPalette(r * 0.16 + seedMod * 0.04) * 0.08 + vec3(0.010, 0.013, 0.020);

  // Adaptive Quality LOD: 2 layers in Performance mode for locked 120 FPS XR, 3 layers in High/Ultra
  float activeLayers = uQualityLevel < 0.5 ? 2.0 : 3.0;
  float depthRate = 0.085 * uDepth * fluidSlow * mix(0.58, 1.45, intensityMacro);
  vec2 accumRefract = vec2(0.0);

  for (float i = 0.0; i < 3.0; i++) {
    if (i >= activeLayers) break;
    float sliceIdx = (activeLayers - 1.0) - i;
    float rawZ = (uTime * depthRate) + sliceIdx / activeLayers;
    float zFrac = fract(rawZ);
    float layerId = floor(rawZ) + sliceIdx * 3.17;
    float opacity = 0.0;
    vec3 filterTint = vec3(1.0);
    vec2 refractShift = vec2(0.0);

    vec2 sliceCoord = k + accumRefract * (0.48 + 0.42 * zFrac);
    vec3 sliceCol = evaluateOpticalChamberLayer(
      sliceCoord,
      layerId,
      zFrac,
      seedMod,
      uPattern,
      lightDir,
      viewDir,
      opacity,
      filterTint,
      refractShift
    );
    accumRefract = accumRefract * 0.42 + refractShift;

    float blendW = opacity * (0.58 + 0.36 * (1.0 - zFrac));
    color = mix(color * mix(vec3(1.0), filterTint, opacity * 0.55), sliceCol, blendW);
  }

  // Authentic front-surface silvered mirror reflectivity attenuation per bounce order
  float mirrorReflect = pow(0.968, min(bounceOrder, 8.0));
  vec3 mirrorTint = mix(vec3(1.0), vec3(0.96, 1.0, 0.985), clamp(bounceOrder * 0.10, 0.0, 0.4));
  color *= mirrorReflect * mirrorTint;

  // Teleidoscope Ball Lens spherical caustic rim
  if (uPattern >= 4.5 && uPattern < 5.5) {
    float lensRim = exp(-abs(length(dir.xy / max(0.32, -dir.z + 0.36)) - 0.96) * 28.0);
    color += evalPalette(uTime * 0.08 + 0.3) * lensRim * (0.42 + hatShimmer * 0.45);
  }

  // Contra-Rotating Wheels moire interference sheen
  if (uPattern >= 5.5 && uPattern < 6.5) {
    float ang = atan(uv.y, uv.x);
    float wheelA = sin(r * 22.0 + ang * uFolds + uTime * (0.9 + bassGroove * 0.5) + uTumblePhase * 0.4);
    float wheelB = sin(r * 22.0 - ang * uFolds - uTime * (0.7 + bassGroove * 0.4) - uTumblePhase * 0.4);
    float moire = pow(max(0.0, wheelA * wheelB), 2.0);
    color += evalPalette(r * 0.4 + 0.25) * moire * (0.24 + snareSnap * 0.30);
  }

  // Crisp front-surface mirror-seam hairline bevel catching Snare ("Cats") & Treble rim sparkle
  float seamWidth = uSymmetryType < 0.5 ? 115.0 : 72.0;
  float seamDarkGroove = exp(-seamDist * seamWidth * 1.55) * smoothstep(0.02, 0.22, r);
  float seamGlint = exp(-abs(seamDist - 0.005) * seamWidth * 1.35) * smoothstep(0.04, 0.35, r);
  vec3 seamMetal = mix(evalPalette(uTime * 0.05 + 0.22), vec3(0.96, 0.84, 0.56), 0.72);
  color *= (1.0 - seamDarkGroove * 0.46);
  color += seamMetal * seamGlint * (0.14 + uThemeFx.w * 0.24 + snareSnap * 0.62 + hatShimmer * 0.42);

  // Precision central jeweled rosette + Kick backlit thump + Hi-hat pinpoint star rays
  float rawAngle = atan(uv.y, uv.x);
  float starFreq = uSymmetryType < 0.5 ? uFolds : 6.0;
  float starR = r * (1.0 + (0.18 + kickPunch * 0.14) * cos(rawAngle * starFreq));
  float rosetteLead = smoothstep(0.024, 0.008, abs(starR - 0.12));
  float rosetteBevel = exp(-abs(starR - 0.13) * 65.0) * (0.26 + kickPunch * 0.44 + snareSnap * 0.34);
  float centerJewel = smoothstep(0.065, 0.015, r);
  vec3 coreJewelCol = evalPalette(uTime * 0.06 + seedMod * 0.03 + uBarPhase * 0.15);
  color = mix(color, vec3(0.025, 0.028, 0.036), rosetteLead * 0.75);
  color += mix(coreJewelCol * 1.25, vec3(1.0, 0.92, 0.74), 0.35) * (rosetteBevel + centerJewel * (0.22 + kickPunch * 0.36));

  float hatStarBurst = pow(max(0.0, cos(rawAngle * starFreq)), 22.0) * exp(-r * 4.5) * (hatShimmer * 0.68);
  color += mix(coreJewelCol * 1.35, vec3(1.0, 0.96, 0.86), 0.45) * (kickShock * 0.28 + hatStarBurst);

  // Brief optical shimmer on barrel twist/scatter (softened under Soft-Pulse Guard)
  color += mix(coreJewelCol, vec3(1.0, 0.94, 0.78), 0.4) * uScatterFlash * pulseGuardMul * exp(-r * 1.8) * 0.34;

  // Authentic brass eyepiece barrel vignette + optional Comfort peripheral tunnel mask
  float comfortRadius = mix(3.15, 1.45, clamp(uComfortVignette, 0.0, 1.0));
  float comfortSoft = mix(0.55, 0.72, clamp(uComfortVignette, 0.0, 1.0));
  float vignette = smoothstep(comfortRadius, comfortSoft, r);
  float barrelLip = exp(-abs(r - 2.30) * 8.0) * 0.12;
  color = color * mix(mix(0.14, 0.02, uComfortVignette), 1.0, vignette)
        + vec3(0.45, 0.34, 0.16) * barrelLip * (0.4 + uThemeFx.w * 0.6) * (1.0 - uComfortVignette * 0.7);

  // Linear HDR output (ACESFilmicToneMapping + sRGB handled cleanly by renderer/OutputPass)
  color = clamp(color * 0.90, 0.0, 1.85);
  gl_FragColor = vec4(color, 1.0);
}
`;
