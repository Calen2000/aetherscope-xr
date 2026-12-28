export type SymmetryFold = 3 | 4 | 5 | 6 | 7 | 8 | 10 | 12 | 16 | 18;

export type SymmetryModeId =
  | 'radial-4'
  | 'radial-6'
  | 'radial-8'
  | 'radial-12'
  | 'radial-16'
  | 'equilateral-3'
  | 'isosceles-3'
  | 'box-4'
  | 'pentagonal-5'
  | 'heptagonal-7'
  | 'decagonal-10'
  | 'rotational-18'
  | 'polyhedral-3d';

export type PatternMode =
  | 'vortex'
  | 'dome'
  | 'lattice'
  | 'mandala'
  | 'fluid-wand'
  | 'teleidoscope'
  | 'contra-wheels'
  | 'crystal-geode'
  | 'polarizer'
  | 'infinity-well'
  | 'millefiori'
  | 'tapered-funnel';

export type XrViewMode = 'full-space' | 'stereo-xr' | 'home-space';

export type PaletteId =
  | 'banff'
  | 'jasper'
  | 'victorian'
  | 'aurora'
  | 'constellations'
  | 'solar'
  | 'summer'
  | 'winter'
  | 'autumn'
  | 'spring'
  | 'magma'
  | 'cyberpunk'
  | 'spotify';

export type ShardStyleId =
  | 'beveled-prism'
  | 'filigree-star'
  | 'leaded-jewel'
  | 'dichroic-ribbon'
  | 'star-bead'
  | 'planetary-orb'
  | 'seedy-petal'
  | 'frost-prism'
  | 'baroque-leaf'
  | 'millefiori-disc'
  | 'obsidian-ember'
  | 'fractured-mirror';

export type AudioInputSource = 'off' | 'mic' | 'system' | 'demo';

export type IntensityCurve = 'chill' | 'balanced' | 'hyper';

export type QualityTier = 'ultra' | 'high' | 'performance';

export type SurfaceFinishId = 'seedy' | 'waterglass' | 'frosted' | 'obsidian' | 'dichroic';

export interface AudioBands {
  bass: number;
  mid: number;
  high: number;
  energy: number;
}

export interface AudioEnvelope extends AudioBands {
  beat: number;
  avgBass: number;
  cooldown: number;
  bpm: number;
  beatPhase: number;
  beatPulse: number;
  barPhase: number;
  tempoLocked: boolean;
  loudness: number;
  intensityFast: number;
  intensityMacro: number;
  boom: number;
  uh: number;
  tizz: number;
  impact: number;
}

export interface GlassMaterialPreset {
  translucency: number; // 0..1: light transmission through glass body
  iridescence: number; // 0..1: view-angle / Fresnel dichroic shift
  roughness: number; // 0..1: surface micro-frost / baroque / obsidian matte
  leadThickness: number; // 0..1: dark lead came / solder / seam weight
  chromaticDispersion: number; // 0..1: prism RGB split at facets
  microTexture: number; // 0..1: silt bubbles, seedy glass, veined baroque, or star dust
  emissiveVeins: number; // 0..1: molten seam / luminous groove emission
  filigreeMix: number; // 0..1: fine brass filigree / star-map line intensity
  shardMetalness: number; // 0..1: PBR metalness for 3D instanced shards
  shardRoughness: number; // 0..1: PBR roughness for 3D instanced shards
  shardClearcoat: number; // 0..1: PBR clearcoat for 3D instanced shards
  ior: number; // 1.48..1.78: physical Index of Refraction (1.52 cathedral glass, 1.68+ crystal jewel)
  surfaceFinish: SurfaceFinishId; // procedural tactile glass finish
  shardStyle: ShardStyleId;
  materialNote: string;
}

export interface CosinePalette {
  id: PaletteId;
  name: string;
  description: string;
  swatches: [string, string, string, string];
  base: [number, number, number];
  amp: [number, number, number];
  freq: [number, number, number];
  phase: [number, number, number];
  bgTint: string;
  accentHex: string;
  shardColorA: number;
  shardColorB: number;
  shardEmissive: number;
  rimLight: number;
  suggestedPattern: PatternMode;
  suggestedFolds: SymmetryFold;
  suggestedSymmetry: SymmetryModeId;
  material: GlassMaterialPreset;
}

export interface SymmetryModeOption {
  id: SymmetryModeId;
  shortLabel: string;
  label: string;
  angleLabel: string;
  folds: SymmetryFold;
  /** 0 = polar rotational, 1 = 60-60-60 equilateral, 2 = 45-45-90 isosceles, 3 = 4-mirror box matrix, 4 = 3D polyhedral */
  shaderType: 0 | 1 | 2 | 3 | 4;
  group: 'polar' | 'optical';
  description: string;
}

export interface PatternOption {
  id: PatternMode;
  label: string;
  shortLabel: string;
  shaderIndex: number;
  description: string;
}

export interface KaleidoscopeConfig {
  folds: SymmetryFold;
  symmetryMode: SymmetryModeId;
  pattern: PatternMode;
  palette: PaletteId;
  xrMode: XrViewMode;
  qualityTier: QualityTier;
  speed: number; // 0.0 to 2.5
  depth: number; // 0.4 to 2.2
  twist: number; // -2.0 to 2.0
  seed: number;
  paused: boolean;
  audioEnabled: boolean;
  audioSource: AudioInputSource;
  audioSensitivity: number; // 0.5 to 3.0
  audioSyncOffsetMs: number; // -250 to +250 ms
  intensityCurve: IntensityCurve;
  beatTwist: boolean;
  gyroEnabled: boolean;
  ipdMm: number; // 58 to 72 mm for Stereo XR
  comfortVignette: number; // 0.0 to 1.0 peripheral motion-comfort vignette
  maxRotationSpeed: number; // 0.3 to 2.5 rad/s ceiling for comfort
  softPulseGuard: boolean; // caps rapid strobe-like flashes for photosensitivity
  zenAutoHide: boolean; // auto-hide UI after inactivity
}

export interface ShardPlacement {
  index: number;
  ringIndex: number;
  angle: number;
  radius: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  hueMix: number;
}

export const SYMMETRY_OPTIONS: SymmetryFold[] = [3, 4, 5, 6, 7, 8, 10, 12, 16, 18];

export const SYMMETRY_MODES: SymmetryModeOption[] = [
  {
    id: 'radial-4',
    shortLabel: '4',
    label: '4-Fold Cross (90°)',
    angleLabel: '90°',
    folds: 4,
    shaderType: 0,
    group: 'polar',
    description: 'Four-mirror orthogonal rosette.',
  },
  {
    id: 'pentagonal-5',
    shortLabel: '5',
    label: '5-Fold Pentagonal (72°)',
    angleLabel: '72°',
    folds: 5,
    shaderType: 0,
    group: 'polar',
    description: 'Pentagrammatic rosette symmetry with organic quasi-crystalline geometry.',
  },
  {
    id: 'radial-6',
    shortLabel: '6',
    label: '6-Fold Hexagonal (60°)',
    angleLabel: '60°',
    folds: 6,
    shaderType: 0,
    group: 'polar',
    description: 'Classic six-mirror cathedral snowflake symmetry.',
  },
  {
    id: 'heptagonal-7',
    shortLabel: '7',
    label: '7-Fold Heptagonal (51.4°)',
    angleLabel: '51.4°',
    folds: 7,
    shaderType: 0,
    group: 'polar',
    description: 'Odd-numbered 7-point rosette with dense overlapping geometry.',
  },
  {
    id: 'radial-8',
    shortLabel: '8',
    label: '8-Fold Octagonal (45°)',
    angleLabel: '45°',
    folds: 8,
    shaderType: 0,
    group: 'polar',
    description: 'Eight-mirror radial symmetry.',
  },
  {
    id: 'decagonal-10',
    shortLabel: '10',
    label: '10-Fold Decagonal (36°)',
    angleLabel: '36°',
    folds: 10,
    shaderType: 0,
    group: 'polar',
    description: 'Ten-pointed star mandala with rich secondary overlapping layers.',
  },
  {
    id: 'radial-12',
    shortLabel: '12',
    label: '12-Fold Dodecagonal (30°)',
    angleLabel: '30°',
    folds: 12,
    shaderType: 0,
    group: 'polar',
    description: 'Twelve-mirror grand rose-window mandala.',
  },
  {
    id: 'radial-16',
    shortLabel: '16',
    label: '16-Fold Radial (22.5°)',
    angleLabel: '22.5°',
    folds: 16,
    shaderType: 0,
    group: 'polar',
    description: 'Fine sixteen-fold faceted optical mandala.',
  },
  {
    id: 'rotational-18',
    shortLabel: '18',
    label: '18-Fold Rotational (20°)',
    angleLabel: '20°',
    folds: 18,
    shaderType: 0,
    group: 'polar',
    description: 'Ultra-fine jewel-like radial facets for high-density rosette mandalas.',
  },
  {
    id: 'equilateral-3',
    shortLabel: '60° Tri',
    label: '3-Mirror Equilateral (60°-60°-60°)',
    angleLabel: '60°×3',
    folds: 6,
    shaderType: 1,
    group: 'optical',
    description: 'Infinite edge-to-edge hexagonal honeycomb tessellation across the field of view.',
  },
  {
    id: 'isosceles-3',
    shortLabel: '45° Tri',
    label: '3-Mirror Isosceles (45°-45°-90°)',
    angleLabel: '45°/90°',
    folds: 4,
    shaderType: 2,
    group: 'optical',
    description: 'Endless repeating square-grid tessellation with crisp 90-degree reflections.',
  },
  {
    id: 'box-4',
    shortLabel: 'Box Grid',
    label: '4-Mirror Box Matrix',
    angleLabel: 'Rect',
    folds: 4,
    shaderType: 3,
    group: 'optical',
    description: 'Four parallel front-surface mirrors forming an infinite rectangular grid tunnel.',
  },
  {
    id: 'polyhedral-3d',
    shortLabel: '3D Dome',
    label: '3D Tapered Polyhedral',
    angleLabel: '3D Poly',
    folds: 12,
    shaderType: 4,
    group: 'optical',
    description: 'Three converging mirrors creating a 3D geodesic polyhedral sphere in XR space.',
  },
];

export const PATTERN_OPTIONS: PatternOption[] = [
  { id: 'vortex', label: 'Vortex', shortLabel: 'Vortex', shaderIndex: 0, description: 'Helical perspective mirror tunnel' },
  { id: 'dome', label: 'Dome', shortLabel: 'Dome', shaderIndex: 1, description: 'Cathedral rose-window spherical projection' },
  { id: 'lattice', label: 'Lattice', shortLabel: 'Lattice', shaderIndex: 2, description: 'Hyperbolic crystal prism chamber' },
  { id: 'mandala', label: 'Mandala', shortLabel: 'Mandala', shaderIndex: 3, description: 'Concentric polar astrolabe mandala' },
  {
    id: 'fluid-wand',
    label: 'Fluid Wand',
    shortLabel: 'Fluid Wand',
    shaderIndex: 4,
    description: 'Slow viscous suspension with floating shards, micro-beads, and gold leaf',
  },
  {
    id: 'teleidoscope',
    label: 'Teleidoscope Ball Lens',
    shortLabel: 'Ball Lens',
    shaderIndex: 5,
    description: 'Refractive spherical ball lens warping and multiplying ambient light',
  },
  {
    id: 'contra-wheels',
    label: 'Contra-Rotating Wheels',
    shortLabel: 'Contra',
    shaderIndex: 6,
    description: 'Two overlapping translucent discs counter-rotating for live moiré blending',
  },
  {
    id: 'crystal-geode',
    label: 'Crystal Geode',
    shortLabel: 'Geode',
    shaderIndex: 7,
    description: 'Jagged angular quartz and amethyst clusters inside a rocky crystal cavity',
  },
  {
    id: 'polarizer',
    label: 'Polarizing Waveplate',
    shortLabel: 'Waveplate',
    shaderIndex: 8,
    description: 'Birefringent stressed glass shifting through synthetic interference rainbows',
  },
  {
    id: 'infinity-well',
    label: 'Infinity Well',
    shortLabel: 'Infinity',
    shaderIndex: 9,
    description: 'Two-way semi-reflective mirror well with endlessly receding depth layers',
  },
  {
    id: 'millefiori',
    label: 'Millefiori',
    shortLabel: 'Millefiori',
    shaderIndex: 10,
    description: 'Densely packed cross-cut floral glass canes and micro-mosaic discs',
  },
  {
    id: 'tapered-funnel',
    label: 'Tapered Funnel',
    shortLabel: 'Funnel',
    shaderIndex: 11,
    description: 'Conical chamber pulling shards inward with anamorphic focal distortion',
  },
];

export const XR_MODE_OPTIONS: Array<{ id: XrViewMode; label: string; shortLabel: string; hint: string }> = [
  {
    id: 'full-space',
    label: 'Full Space',
    shortLabel: 'Full Space',
    hint: 'Immersive 360° infinite chamber',
  },
  {
    id: 'stereo-xr',
    label: 'Stereo XR',
    shortLabel: 'Stereo XR',
    hint: 'Dual-eye stereoscopic lens preview',
  },
  {
    id: 'home-space',
    label: 'Home Space',
    shortLabel: 'Home Space',
    hint: 'Floating spatial window frame',
  },
];

export const PALETTES: CosinePalette[] = [
  {
    id: 'banff',
    name: 'Banff Glacial',
    description: 'Lake Louise turquoise, icy aquamarine, golden larch, slate grey, and pine green',
    swatches: ['#102429', '#20a8a8', '#d6b24c', '#74d7d0'],
    base: [0.32, 0.48, 0.48],
    amp: [0.36, 0.42, 0.38],
    freq: [1.0, 1.0, 1.0],
    phase: [0.12, 0.24, 0.38],
    bgTint: '#060c0f',
    accentHex: '#63d5ce',
    shardColorA: 0x26b5b0,
    shardColorB: 0xe3bf54,
    shardEmissive: 0x0b3538,
    rimLight: 0x9cf0ea,
    suggestedPattern: 'dome',
    suggestedFolds: 12,
    suggestedSymmetry: 'radial-12',
    material: {
      translucency: 0.84,
      iridescence: 0.38,
      roughness: 0.16,
      leadThickness: 0.42,
      chromaticDispersion: 0.28,
      microTexture: 0.55,
      emissiveVeins: 0.08,
      filigreeMix: 0.35,
      shardMetalness: 0.28,
      shardRoughness: 0.12,
      shardClearcoat: 1.0,
      ior: 1.54,
      surfaceFinish: 'seedy',
      shardStyle: 'beveled-prism',
      materialNote: 'Glacial-silt micro-bubbles · crisp beveled highlights',
    },
  },
  {
    id: 'jasper',
    name: 'Jasper Dark Sky',
    description: 'Midnight indigo, alpine spruce, glacier ice-blue, and gold aventurine filigree',
    swatches: ['#091024', '#16386b', '#1b5a50', '#dfb555'],
    base: [0.22, 0.34, 0.48],
    amp: [0.34, 0.36, 0.44],
    freq: [1.0, 1.0, 0.95],
    phase: [0.06, 0.22, 0.48],
    bgTint: '#050812',
    accentHex: '#dfb555',
    shardColorA: 0x3b7ad9,
    shardColorB: 0xdfb555,
    shardEmissive: 0x0b1c3d,
    rimLight: 0x9fc7ff,
    suggestedPattern: 'mandala',
    suggestedFolds: 10,
    suggestedSymmetry: 'decagonal-10',
    material: {
      translucency: 0.72,
      iridescence: 0.46,
      roughness: 0.18,
      leadThickness: 0.52,
      chromaticDispersion: 0.22,
      microTexture: 0.65,
      emissiveVeins: 0.18,
      filigreeMix: 0.92,
      shardMetalness: 0.52,
      shardRoughness: 0.14,
      shardClearcoat: 0.95,
      ior: 1.66,
      surfaceFinish: 'dichroic',
      shardStyle: 'filigree-star',
      materialNote: 'Gold aventurine sparkle · fine brass filigree',
    },
  },
  {
    id: 'victorian',
    name: 'Victorian Leaded',
    description: 'Rich ruby red, antique amber, forest green, and deep cobalt cathedral glass',
    swatches: ['#1d0b10', '#b52836', '#c98a2c', '#234a8a'],
    base: [0.46, 0.28, 0.30],
    amp: [0.44, 0.36, 0.38],
    freq: [1.0, 0.9, 1.1],
    phase: [0.02, 0.16, 0.54],
    bgTint: '#0b0608',
    accentHex: '#d99c3e',
    shardColorA: 0xb82937,
    shardColorB: 0xd99c3e,
    shardEmissive: 0x360c14,
    rimLight: 0xffcfa0,
    suggestedPattern: 'mandala',
    suggestedFolds: 12,
    suggestedSymmetry: 'radial-12',
    material: {
      translucency: 0.68,
      iridescence: 0.22,
      roughness: 0.26,
      leadThickness: 0.95,
      chromaticDispersion: 0.16,
      microTexture: 0.38,
      emissiveVeins: 0.05,
      filigreeMix: 0.62,
      shardMetalness: 0.42,
      shardRoughness: 0.18,
      shardClearcoat: 0.9,
      ior: 1.52,
      surfaceFinish: 'waterglass',
      shardStyle: 'leaded-jewel',
      materialNote: 'Thick dark lead came · beveled jewels · rosette accents',
    },
  },
  {
    id: 'aurora',
    name: 'Aurora Borealis',
    description: 'Swirling translucent emerald, electric cyan, and deep violet over obsidian',
    swatches: ['#070d16', '#16b586', '#21d4e8', '#7d4fe0'],
    base: [0.24, 0.46, 0.54],
    amp: [0.34, 0.44, 0.42],
    freq: [1.0, 1.0, 1.0],
    phase: [0.38, 0.14, 0.04],
    bgTint: '#050810',
    accentHex: '#2dd4bf',
    shardColorA: 0x1fc496,
    shardColorB: 0x8a5cf5,
    shardEmissive: 0x0a2e2c,
    rimLight: 0x9bf5ff,
    suggestedPattern: 'polarizer',
    suggestedFolds: 8,
    suggestedSymmetry: 'radial-8',
    material: {
      translucency: 0.88,
      iridescence: 0.96,
      roughness: 0.1,
      leadThickness: 0.3,
      chromaticDispersion: 0.48,
      microTexture: 0.28,
      emissiveVeins: 0.32,
      filigreeMix: 0.25,
      shardMetalness: 0.48,
      shardRoughness: 0.08,
      shardClearcoat: 1.0,
      ior: 1.62,
      surfaceFinish: 'dichroic',
      shardStyle: 'dichroic-ribbon',
      materialNote: 'View-angle dichroic iridescence over smoky obsidian',
    },
  },
  {
    id: 'constellations',
    name: 'Constellations',
    description: 'Midnight navy and celestial blue speckled with gold aventurine star maps',
    swatches: ['#070c1c', '#18377a', '#4f7bd4', '#e8ca74'],
    base: [0.24, 0.34, 0.52],
    amp: [0.32, 0.36, 0.44],
    freq: [1.0, 1.0, 0.9],
    phase: [0.05, 0.22, 0.50],
    bgTint: '#040712',
    accentHex: '#e8ca74',
    shardColorA: 0x4b79db,
    shardColorB: 0xe8ca74,
    shardEmissive: 0x0c1a3c,
    rimLight: 0xc2d8ff,
    suggestedPattern: 'infinity-well',
    suggestedFolds: 12,
    suggestedSymmetry: 'radial-12',
    material: {
      translucency: 0.78,
      iridescence: 0.42,
      roughness: 0.14,
      leadThickness: 0.34,
      chromaticDispersion: 0.24,
      microTexture: 0.88,
      emissiveVeins: 0.22,
      filigreeMix: 0.96,
      shardMetalness: 0.65,
      shardRoughness: 0.12,
      shardClearcoat: 0.95,
      ior: 1.68,
      surfaceFinish: 'seedy',
      shardStyle: 'star-bead',
      materialNote: 'Gold dust speckles · silver star beads · star-map wire',
    },
  },
  {
    id: 'solar',
    name: 'Solar Systems',
    description: 'Marbled terracotta slag glass, molten copper flares, and orbital brass rings',
    swatches: ['#170c07', '#9c4324', '#de7a28', '#f0b865'],
    base: [0.54, 0.32, 0.16],
    amp: [0.42, 0.34, 0.26],
    freq: [1.0, 1.0, 1.0],
    phase: [0.0, 0.08, 0.20],
    bgTint: '#0b0604',
    accentHex: '#e88b35',
    shardColorA: 0xd96629,
    shardColorB: 0xf2c16b,
    shardEmissive: 0x3b1708,
    rimLight: 0xffd39c,
    suggestedPattern: 'tapered-funnel',
    suggestedFolds: 8,
    suggestedSymmetry: 'radial-8',
    material: {
      translucency: 0.62,
      iridescence: 0.34,
      roughness: 0.34,
      leadThickness: 0.6,
      chromaticDispersion: 0.2,
      microTexture: 0.62,
      emissiveVeins: 0.45,
      filigreeMix: 0.88,
      shardMetalness: 0.62,
      shardRoughness: 0.22,
      shardClearcoat: 0.85,
      ior: 1.56,
      surfaceFinish: 'waterglass',
      shardStyle: 'planetary-orb',
      materialNote: 'Marbled slag spheres · orbital brass rings · solar flares',
    },
  },
  {
    id: 'summer',
    name: 'High Summer',
    description: 'Marigold yellow, poppy coral, cornflower blue, and vivid meadow green glass',
    swatches: ['#171910', '#f0b429', '#ea5b48', '#2eb36b'],
    base: [0.52, 0.44, 0.30],
    amp: [0.44, 0.40, 0.42],
    freq: [1.0, 1.0, 1.0],
    phase: [0.02, 0.18, 0.42],
    bgTint: '#0a0c08',
    accentHex: '#f0b429',
    shardColorA: 0xef6b45,
    shardColorB: 0x3b8beb,
    shardEmissive: 0x2c2008,
    rimLight: 0xffe8a3,
    suggestedPattern: 'fluid-wand',
    suggestedFolds: 7,
    suggestedSymmetry: 'heptagonal-7',
    material: {
      translucency: 0.9,
      iridescence: 0.58,
      roughness: 0.16,
      leadThickness: 0.36,
      chromaticDispersion: 0.3,
      microTexture: 0.78,
      emissiveVeins: 0.1,
      filigreeMix: 0.4,
      shardMetalness: 0.24,
      shardRoughness: 0.1,
      shardClearcoat: 1.0,
      ior: 1.53,
      surfaceFinish: 'seedy',
      shardStyle: 'seedy-petal',
      materialNote: 'Bubbly seedy glass · warm honey iridescence',
    },
  },
  {
    id: 'winter',
    name: 'Crisp Winter',
    description: 'Frosted ice-blue waterglass, opalescent snow white, and silver bevels',
    swatches: ['#0c1522', '#6eb8e8', '#b8dcf5', '#eef6fc'],
    base: [0.46, 0.56, 0.66],
    amp: [0.28, 0.28, 0.26],
    freq: [1.0, 1.0, 1.0],
    phase: [0.18, 0.12, 0.04],
    bgTint: '#070c14',
    accentHex: '#9ed4fa',
    shardColorA: 0x8cc9f2,
    shardColorB: 0xf2f8ff,
    shardEmissive: 0x10253b,
    rimLight: 0xffffff,
    suggestedPattern: 'teleidoscope',
    suggestedFolds: 6,
    suggestedSymmetry: 'equilateral-3',
    material: {
      translucency: 0.94,
      iridescence: 0.52,
      roughness: 0.08,
      leadThickness: 0.24,
      chromaticDispersion: 0.56,
      microTexture: 0.48,
      emissiveVeins: 0.04,
      filigreeMix: 0.48,
      shardMetalness: 0.72,
      shardRoughness: 0.06,
      shardClearcoat: 1.0,
      ior: 1.72,
      surfaceFinish: 'frosted',
      shardStyle: 'frost-prism',
      materialNote: 'Opalescent waterglass · multi-faceted silver prisms',
    },
  },
  {
    id: 'autumn',
    name: 'Autumn Harvest',
    description: 'Burnt sienna, deep copper, pumpkin amber, and forest burgundy baroque glass',
    swatches: ['#1a0b07', '#9e3819', '#d67824', '#691b22'],
    base: [0.50, 0.28, 0.14],
    amp: [0.42, 0.30, 0.20],
    freq: [1.0, 0.95, 1.0],
    phase: [0.0, 0.10, 0.22],
    bgTint: '#0c0604',
    accentHex: '#dc8029',
    shardColorA: 0xc94a22,
    shardColorB: 0xe39632,
    shardEmissive: 0x361309,
    rimLight: 0xffc78c,
    suggestedPattern: 'crystal-geode',
    suggestedFolds: 5,
    suggestedSymmetry: 'pentagonal-5',
    material: {
      translucency: 0.64,
      iridescence: 0.28,
      roughness: 0.48,
      leadThickness: 0.68,
      chromaticDispersion: 0.14,
      microTexture: 0.85,
      emissiveVeins: 0.12,
      filigreeMix: 0.5,
      shardMetalness: 0.46,
      shardRoughness: 0.32,
      shardClearcoat: 0.75,
      ior: 1.55,
      surfaceFinish: 'waterglass',
      shardStyle: 'baroque-leaf',
      materialNote: 'Heavy veined baroque texture · warm copper patina',
    },
  },
  {
    id: 'spring',
    name: 'Spring Botanical',
    description: 'Pale blush pink, chartreuse, lilac, and fresh green millefiori glass',
    swatches: ['#151218', '#e89bb4', '#b6d94c', '#b78ee6'],
    base: [0.48, 0.46, 0.46],
    amp: [0.38, 0.38, 0.38],
    freq: [1.0, 1.0, 1.0],
    phase: [0.08, 0.30, 0.62],
    bgTint: '#0a080d',
    accentHex: '#b6d94c',
    shardColorA: 0xe89bb4,
    shardColorB: 0xb6d94c,
    shardEmissive: 0x26182c,
    rimLight: 0xf7d6e6,
    suggestedPattern: 'millefiori',
    suggestedFolds: 18,
    suggestedSymmetry: 'rotational-18',
    material: {
      translucency: 0.88,
      iridescence: 0.44,
      roughness: 0.12,
      leadThickness: 0.28,
      chromaticDispersion: 0.26,
      microTexture: 0.72,
      emissiveVeins: 0.06,
      filigreeMix: 0.32,
      shardMetalness: 0.18,
      shardRoughness: 0.1,
      shardClearcoat: 1.0,
      ior: 1.52,
      surfaceFinish: 'seedy',
      shardStyle: 'millefiori-disc',
      materialNote: 'Dew-clear glass · sliced floral millefiori canes',
    },
  },
  {
    id: 'magma',
    name: 'Volcanic Magma',
    description: 'Cracked black obsidian with glowing molten crimson, orange, and yellow veins',
    swatches: ['#0c0808', '#a81818', '#ea5815', '#f7be2d'],
    base: [0.46, 0.18, 0.08],
    amp: [0.48, 0.34, 0.18],
    freq: [1.0, 1.0, 1.0],
    phase: [0.0, 0.07, 0.16],
    bgTint: '#080404',
    accentHex: '#f5691d',
    shardColorA: 0xd9261c,
    shardColorB: 0xf7be2d,
    shardEmissive: 0x5c1106,
    rimLight: 0xff9f45,
    suggestedPattern: 'contra-wheels',
    suggestedFolds: 4,
    suggestedSymmetry: 'isosceles-3',
    material: {
      translucency: 0.32,
      iridescence: 0.2,
      roughness: 0.82,
      leadThickness: 0.86,
      chromaticDispersion: 0.18,
      microTexture: 0.7,
      emissiveVeins: 0.98,
      filigreeMix: 0.2,
      shardMetalness: 0.22,
      shardRoughness: 0.54,
      shardClearcoat: 0.35,
      ior: 1.50,
      surfaceFinish: 'obsidian',
      shardStyle: 'obsidian-ember',
      materialNote: 'Matte cracked obsidian · glowing molten veins',
    },
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk Prism',
    description: 'Neon magenta, electric cyan, acid green, and holographic dichroic mirrors',
    swatches: ['#0a0714', '#e825a8', '#15d4f0', '#70ed3b'],
    base: [0.44, 0.40, 0.52],
    amp: [0.48, 0.46, 0.46],
    freq: [1.1, 1.0, 1.05],
    phase: [0.0, 0.33, 0.66],
    bgTint: '#06050d',
    accentHex: '#22d3ee',
    shardColorA: 0xe825a8,
    shardColorB: 0x15d4f0,
    shardEmissive: 0x3b0d47,
    rimLight: 0xa6f7ff,
    suggestedPattern: 'lattice',
    suggestedFolds: 12,
    suggestedSymmetry: 'polyhedral-3d',
    material: {
      translucency: 0.8,
      iridescence: 0.98,
      roughness: 0.08,
      leadThickness: 0.38,
      chromaticDispersion: 0.96,
      microTexture: 0.36,
      emissiveVeins: 0.42,
      filigreeMix: 0.58,
      shardMetalness: 0.88,
      shardRoughness: 0.06,
      shardClearcoat: 1.0,
      ior: 1.74,
      surfaceFinish: 'dichroic',
      shardStyle: 'fractured-mirror',
      materialNote: 'Fractured mirrors · holographic chromatic dispersion',
    },
  },
];

export const DEFAULT_CONFIG: KaleidoscopeConfig = {
  folds: 8,
  symmetryMode: 'radial-8',
  pattern: 'vortex',
  palette: 'banff',
  xrMode: 'full-space',
  qualityTier: 'high',
  speed: 0.75,
  depth: 1.05,
  twist: 0.45,
  seed: 4207,
  paused: false,
  audioEnabled: false,
  audioSource: 'off',
  audioSensitivity: 1.35,
  audioSyncOffsetMs: 0,
  intensityCurve: 'balanced',
  beatTwist: false,
  gyroEnabled: false,
  ipdMm: 64,
  comfortVignette: 0,
  maxRotationSpeed: 2.5,
  softPulseGuard: false,
  zenAutoHide: false,
};

export const ZERO_AUDIO_ENVELOPE: AudioEnvelope = {
  bass: 0,
  mid: 0,
  high: 0,
  energy: 0,
  beat: 0,
  avgBass: 0,
  cooldown: 0,
  bpm: 120,
  beatPhase: 0,
  beatPulse: 0,
  barPhase: 0,
  tempoLocked: false,
  loudness: 0,
  intensityFast: 0.15,
  intensityMacro: 0.15,
  boom: 0,
  uh: 0,
  tizz: 0,
  impact: 0,
};

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function getSurfaceFinishIndex(finish: SurfaceFinishId): number {
  switch (finish) {
    case 'seedy':
      return 0;
    case 'waterglass':
      return 1;
    case 'frosted':
      return 2;
    case 'obsidian':
      return 3;
    case 'dichroic':
      return 4;
    default:
      return 1;
  }
}

export function getQualityLevelIndex(tier: QualityTier): 0 | 1 | 2 {
  if (tier === 'performance') return 0;
  if (tier === 'ultra') return 2;
  return 1;
}

export function getSymmetryMode(id: SymmetryModeId): SymmetryModeOption {
  return SYMMETRY_MODES.find((m) => m.id === id) ?? SYMMETRY_MODES[4];
}

export function symmetryModeFromFolds(folds: number): SymmetryModeOption {
  const match = SYMMETRY_MODES.find((m) => m.group === 'polar' && m.folds === folds);
  return match ?? getSymmetryMode('radial-8');
}

export function clampConfig(config: KaleidoscopeConfig): KaleidoscopeConfig {
  const validModeObj = SYMMETRY_MODES.find((m) => m.id === config.symmetryMode);
  const validFolds: SymmetryFold = SYMMETRY_OPTIONS.includes(config.folds)
    ? config.folds
    : (validModeObj?.folds ?? 8);
  const resolvedMode = validModeObj ?? symmetryModeFromFolds(validFolds);

  const validPattern: PatternMode = PATTERN_OPTIONS.some((p) => p.id === config.pattern)
    ? config.pattern
    : 'vortex';
  const validPalette: PaletteId =
    config.palette === 'spotify' || PALETTES.some((p) => p.id === config.palette)
      ? config.palette
      : 'banff';
  const validXrMode: XrViewMode = XR_MODE_OPTIONS.some((m) => m.id === config.xrMode)
    ? config.xrMode
    : 'full-space';
  const validQualityTier: QualityTier =
    config.qualityTier === 'ultra' || config.qualityTier === 'performance' ? config.qualityTier : 'high';
  const validAudioSource: AudioInputSource =
    config.audioSource === 'mic' || config.audioSource === 'system' || config.audioSource === 'demo'
      ? config.audioSource
      : 'off';
  const validIntensityCurve: IntensityCurve =
    config.intensityCurve === 'chill' || config.intensityCurve === 'hyper' ? config.intensityCurve : 'balanced';

  return {
    folds: validModeObj ? validModeObj.folds : validFolds,
    symmetryMode: resolvedMode.id,
    pattern: validPattern,
    palette: validPalette,
    xrMode: validXrMode,
    qualityTier: validQualityTier,
    speed: clamp(config.speed, 0, 2.5),
    depth: clamp(config.depth, 0.4, 2.2),
    twist: clamp(config.twist, -2.0, 2.0),
    seed: Math.abs(Math.floor(Number.isFinite(config.seed) ? config.seed : DEFAULT_CONFIG.seed)) % 999999,
    paused: Boolean(config.paused),
    audioEnabled: Boolean(config.audioEnabled),
    audioSource: validAudioSource,
    audioSensitivity: clamp(config.audioSensitivity ?? DEFAULT_CONFIG.audioSensitivity, 0.5, 3.0),
    audioSyncOffsetMs: clamp(config.audioSyncOffsetMs ?? DEFAULT_CONFIG.audioSyncOffsetMs, -250, 250),
    intensityCurve: validIntensityCurve,
    beatTwist: Boolean(config.beatTwist),
    gyroEnabled: Boolean(config.gyroEnabled),
    ipdMm: clamp(config.ipdMm, 58, 72),
    comfortVignette: clamp(config.comfortVignette ?? DEFAULT_CONFIG.comfortVignette, 0, 1),
    maxRotationSpeed: clamp(config.maxRotationSpeed ?? DEFAULT_CONFIG.maxRotationSpeed, 0.3, 2.5),
    softPulseGuard: Boolean(config.softPulseGuard),
    zenAutoHide: Boolean(config.zenAutoHide),
  };
}

export function getPalette(id: PaletteId): CosinePalette {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0];
}

export function getPatternOption(id: PatternMode): PatternOption {
  return PATTERN_OPTIONS.find((p) => p.id === id) ?? PATTERN_OPTIONS[0];
}

export function getPatternShaderIndex(id: PatternMode): number {
  return getPatternOption(id).shaderIndex;
}

/** Full angular width (radians) of a single kaleidoscope mirror sector. */
export function sectorAngleRad(folds: SymmetryFold): number {
  return (Math.PI * 2) / folds;
}

/**
 * Mirrors an arbitrary polar angle (radians) into [0, sectorAngle / 2].
 * Matches the GLSL kaleidoscope mirror fold operation.
 */
export function foldPolarAngle(angle: number, folds: SymmetryFold): number {
  const sector = sectorAngleRad(folds);
  const half = sector * 0.5;
  let wrapped = ((angle % sector) + sector) % sector;
  wrapped = Math.abs(wrapped - half);
  return half - wrapped;
}

/**
 * Pure 3-mirror equilateral (60°-60°-60°) reflection fold onto the fundamental honeycomb triangle.
 * Returns mirrored local (x, y) inside a 60° sector of the nearest hexagonal Voronoi cell.
 */
export function foldEquilateral60(x: number, y: number, scale = 1.0): [number, number] {
  const px = x * scale;
  const py = y * scale;
  const s = 1.15;
  const h = 0.8660254037844386 * s; // sqrt(3)/2 * s
  const r2 = (py / h);
  const q2 = px / s - 0.5 * r2;
  const s2 = -q2 - r2;

  let rq = Math.round(q2);
  let rr = Math.round(r2);
  const rs = Math.round(s2);

  const dq = Math.abs(rq - q2);
  const dr = Math.abs(rr - r2);
  const ds = Math.abs(rs - s2);
  if (dq > dr && dq > ds) {
    rq = -rr - rs;
  } else if (dr > ds) {
    rr = -rq - rs;
  }

  const cx = (rq + rr * 0.5) * s;
  const cy = rr * h;
  const lx = px - cx;
  const ly = py - cy;
  const rad = Math.hypot(lx, ly);
  const foldedA = foldPolarAngle(Math.atan2(ly, lx), 6);
  return [Math.cos(foldedA) * rad, Math.sin(foldedA) * rad];
}

/**
 * Pure 3-mirror isosceles (45°-45°-90°) square-grid triangle reflection fold.
 */
export function foldIsosceles45(x: number, y: number, scale = 1.0): [number, number] {
  const px = x * scale;
  const py = y * scale;
  const wrap = (v: number) => Math.abs((((v + 1.0) % 2.0) + 2.0) % 2.0 - 1.0);
  const qx = wrap(px);
  const qy = wrap(py);
  return qx >= qy ? [qx, qy] : [qy, qx];
}

/**
 * Pure 4-mirror box matrix reflection fold forming an infinite rectangular tunnel.
 */
export function foldBoxMatrix(x: number, y: number, width = 1.0, height = 0.78): [number, number] {
  const wrap = (v: number, span: number) =>
    Math.abs((((v + span) % (2 * span)) + 2 * span) % (2 * span) - span);
  return [wrap(x, width), wrap(y, height)];
}

/**
 * Pure 3D Schwarz (2,3,5) icosahedral geodesic fold across 3 converging mirror planes.
 */
export function foldPolyhedral3D(x: number, y: number, z: number): [number, number, number] {
  let px = x;
  let py = y;
  let pz = z;
  const nx = -0.5;
  const ny = -0.8090169943749474; // -cos(PI/5)
  const nz = 0.3090169943749474; // cos(2*PI/5)
  for (let i = 0; i < 6; i++) {
    px = Math.abs(px);
    py = Math.abs(py);
    const t = px * nx + py * ny + pz * nz;
    if (t < 0) {
      px -= 2 * t * nx;
      py -= 2 * t * ny;
      pz -= 2 * t * nz;
    }
  }
  return [px, py, pz];
}

/** Deterministic PRNG for repeatable crystal chamber scatter. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generates a deterministic new optical seed like twisting a physical kaleidoscope barrel. */
export function nextSeed(current: number): number {
  const rng = mulberry32(current ^ 0x9e3779b9);
  return 1000 + Math.floor(rng() * 8999);
}

/**
 * Evaluates a cosine color palette at normalized t, returning RGB in [0, 1].
 */
export function sampleCosinePalette(palette: CosinePalette, t: number): [number, number, number] {
  const twoPi = Math.PI * 2;
  const r = clamp(palette.base[0] + palette.amp[0] * Math.cos(twoPi * (palette.freq[0] * t + palette.phase[0])), 0, 1);
  const g = clamp(palette.base[1] + palette.amp[1] * Math.cos(twoPi * (palette.freq[1] * t + palette.phase[1])), 0, 1);
  const b = clamp(palette.base[2] + palette.amp[2] * Math.cos(twoPi * (palette.freq[2] * t + palette.phase[2])), 0, 1);
  return [r, g, b];
}

/**
 * Computes symmetric 3D crystal shard placements arranged in concentric rings
 * matching the active kaleidoscope mirror symmetry fold.
 */
export function deriveShardLayout(seed: number, folds: SymmetryFold, ringCount = 5): ShardPlacement[] {
  const rng = mulberry32(seed);
  const placements: ShardPlacement[] = [];
  const sector = sectorAngleRad(folds);
  let index = 0;

  for (let ring = 0; ring < ringCount; ring++) {
    const baseRadius = 2.0 + ring * 0.62 + rng() * 0.45;
    const baseZ = -2.2 - ring * 2.15;
    const tiltX = (rng() - 0.5) * 1.1;
    const tiltY = (rng() - 0.5) * 1.1;
    const twistZ = rng() * Math.PI;
    const sx = 0.14 + rng() * 0.16;
    const sy = 0.34 + rng() * 0.42;
    const sz = 0.08 + rng() * 0.12;
    const hueMix = rng();

    for (let f = 0; f < folds; f++) {
      const mirrorSign = f % 2 === 0 ? 1 : -1;
      const sectorOffset = f * sector;
      placements.push({
        index: index++,
        ringIndex: ring,
        angle: sectorOffset + (ring % 2 === 0 ? 0 : sector * 0.5),
        radius: baseRadius,
        z: baseZ,
        scaleX: sx,
        scaleY: sy,
        scaleZ: sz,
        rotX: tiltX,
        rotY: tiltY * mirrorSign,
        rotZ: twistZ * mirrorSign + sectorOffset,
        hueMix,
      });
    }
  }

  return placements;
}

/**
 * Calculates left and right eye horizontal camera offsets (meters)
 * for Android XR stereoscopic dual-eye rendering.
 */
export function computeStereoOffsets(ipdMm: number): { leftX: number; rightX: number; ipdMeters: number } {
  const safeIpdMm = clamp(ipdMm, 58, 72);
  const ipdMeters = safeIpdMm / 1000;
  return {
    leftX: -ipdMeters * 0.5,
    rightX: ipdMeters * 0.5,
    ipdMeters,
  };
}

/**
 * Returns glass-harp / singing-bowl harmonic frequencies (Hz) tuned to the
 * active palette and symmetry fold count.
 */
export function harmonicFrequencies(folds: SymmetryFold, paletteId: PaletteId): number[] {
  const roots: Record<PaletteId, number> = {
    banff: 146.83,
    jasper: 130.81,
    victorian: 123.47,
    aurora: 164.81,
    constellations: 138.59,
    solar: 110.0,
    summer: 174.61,
    winter: 196.0,
    autumn: 116.54,
    spring: 185.0,
    magma: 98.0,
    cyberpunk: 155.56,
    spotify: 146.83,
  };
  const root = roots[paletteId] ?? 146.83;
  const intervalsByFold: Record<SymmetryFold, number[]> = {
    3: [1, 1.5, 2, 3],
    4: [1, 1.5, 2, 2.5],
    5: [1, 1.25, 1.5, 2.25],
    6: [1, 1.25, 1.5, 2],
    7: [1, 1.189, 1.498, 1.888],
    8: [1, 1.189, 1.498, 2],
    10: [1, 1.2, 1.5, 1.8],
    12: [1, 1.25, 1.5, 1.875],
    16: [1, 1.335, 1.5, 2.25],
    18: [1, 1.25, 1.667, 2.5],
  };
  const ratios = intervalsByFold[folds] ?? [1, 1.25, 1.5, 2];
  return ratios.map((r) => Number((root * r).toFixed(2)));
}

export function formatAngleDegrees(folds: SymmetryFold): string {
  const deg = 360 / folds;
  return Number.isInteger(deg) ? `${deg}°` : `${deg.toFixed(1)}°`;
}

export function formatSeedCode(seed: number): string {
  return String(Math.abs(Math.floor(seed)) % 10000).padStart(4, '0');
}

/**
 * Extracts normalized Bass (20–250 Hz), Mid (250–2000 Hz), High (2000–9000 Hz),
 * and weighted overall energy from an AnalyserNode byte frequency buffer.
 */
export function analyzeFrequencyBands(
  bins: Uint8Array,
  sampleRate: number,
  fftSize: number,
  sensitivity = 1.0
): AudioBands {
  if (bins.length === 0 || sampleRate <= 0 || fftSize <= 0) {
    return { bass: 0, mid: 0, high: 0, energy: 0 };
  }

  const hzPerBin = sampleRate / fftSize;
  const maxIdx = bins.length - 1;

  const rangeScore = (lowHz: number, highHz: number): number => {
    const start = clamp(Math.floor(lowHz / hzPerBin), 0, maxIdx);
    const end = clamp(Math.ceil(highHz / hzPerBin), start, maxIdx);
    let sum = 0;
    let peak = 0;
    let count = 0;
    for (let i = start; i <= end; i++) {
      const v = bins[i] / 255;
      sum += v;
      if (v > peak) peak = v;
      count++;
    }
    const mean = count > 0 ? sum / count : 0;
    return mean * 0.62 + peak * 0.38;
  };

  const gain = clamp(sensitivity, 0.5, 3.0);
  const bass = clamp(Math.pow(rangeScore(20, 250), 1.05) * 1.15 * gain, 0, 1.5);
  const mid = clamp(Math.pow(rangeScore(250, 2000), 1.0) * 1.2 * gain, 0, 1.5);
  const high = clamp(Math.pow(rangeScore(2000, 9000), 0.95) * 1.3 * gain, 0, 1.5);
  const energy = clamp(bass * 0.48 + mid * 0.34 + high * 0.18, 0, 1.5);

  return { bass, mid, high, energy };
}

/**
 * Smooths raw FFT bands with fast attack / organic decay and detects transient beat hits.
 */
export function stepAudioEnvelope(
  prev: AudioEnvelope,
  target: AudioBands,
  dt: number
): { envelope: AudioEnvelope; triggeredBeat: boolean } {
  const safeDt = clamp(dt, 0.001, 0.1);
  const smoothChannel = (curr: number, next: number) => {
    const rate = next > curr ? 22 : 6.5;
    const alpha = 1 - Math.exp(-rate * safeDt);
    return curr + (next - curr) * alpha;
  };

  const bass = smoothChannel(prev.bass, target.bass);
  const mid = smoothChannel(prev.mid, target.mid);
  const high = smoothChannel(prev.high, target.high);
  const energy = smoothChannel(prev.energy, target.energy);

  const avgAlpha = 1 - Math.exp(-2.2 * safeDt);
  const avgBass = prev.avgBass + (target.bass - prev.avgBass) * avgAlpha;
  const cooldown = Math.max(0, prev.cooldown - safeDt);

  let beat = prev.beat * Math.exp(-8.5 * safeDt);
  let triggeredBeat = false;

  if (cooldown <= 0 && target.bass > 0.24 && target.bass > prev.avgBass * 1.38 + 0.06) {
    beat = 1.0;
    triggeredBeat = true;
  }

  return {
    envelope: {
      bass,
      mid,
      high,
      energy,
      beat: clamp(beat, 0, 1),
      avgBass,
      cooldown: triggeredBeat ? 0.24 : cooldown,
      bpm: prev.bpm ?? 120,
      beatPhase: prev.beatPhase ?? 0,
      beatPulse: prev.beatPulse ?? 0,
      barPhase: prev.barPhase ?? 0,
      tempoLocked: prev.tempoLocked ?? false,
      loudness: prev.loudness ?? 0,
      intensityFast: prev.intensityFast ?? 0.15,
      intensityMacro: prev.intensityMacro ?? 0.15,
      boom: prev.boom ?? 0,
      uh: prev.uh ?? 0,
      tizz: prev.tizz ?? 0,
      impact: prev.impact ?? 0,
    },
    triggeredBeat,
  };
}
