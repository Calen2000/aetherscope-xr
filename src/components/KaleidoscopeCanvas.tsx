import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  AudioEnvelope,
  CosinePalette,
  KaleidoscopeConfig,
  ShardStyleId,
  ZERO_AUDIO_ENVELOPE,
  computeStereoOffsets,
  deriveShardLayout,
  getPalette,
  getPatternShaderIndex,
  getQualityLevelIndex,
  getSurfaceFinishIndex,
  getSymmetryMode,
  stepAudioEnvelope,
} from '../kaleidoscope/math';
import { ExtractedGlassPalette } from '../kaleidoscope/albumPaletteExtractor';
import { BeatClock } from '../kaleidoscope/beatClock';
import { DeviceAudioListener } from '../kaleidoscope/audioInput';
import { KALEIDOSCOPE_FRAGMENT_SHADER, KALEIDOSCOPE_VERTEX_SHADER } from '../kaleidoscope/shader';
import {
  HapticPattern,
  XrBarrelInteractionTracker,
  triggerHapticPulse,
} from '../kaleidoscope/xrInteractions';
import {
  EQ_SLOT_COUNT,
  EQ_SLOT_HAT_FLICKER,
  EQ_SLOT_KICK,
  EQ_SLOT_KICK_HIT,
  EQ_SLOT_LOW_MID,
  EQ_SLOT_MID,
  EQ_SLOT_SNARE,
  EQ_SLOT_SNARE_HIT,
  EQ_SLOT_SUB,
  EQ_SLOT_TREBLE,
  EqTelemetryMeta,
} from '../kaleidoscope/workletProtocol';

export interface KaleidoscopeCanvasHandle {
  captureSnapshot: () => string | null;
  enterWebXr: (mode: 'immersive-vr' | 'immersive-ar') => Promise<boolean>;
  exitWebXr: () => Promise<void>;
  recenterGaze: () => void;
  tapTempo: () => { bpm: number; tapsCount: number };
  triggerHaptic: (pattern: HapticPattern) => void;
}

interface KaleidoscopeCanvasProps {
  config: KaleidoscopeConfig;
  dynamicPalette?: CosinePalette | null;
  extractedPalette?: ExtractedGlassPalette | null;
  scatterToken: number;
  audioListener: DeviceAudioListener;
  onScatter: () => void;
  onAudioSample?: (envelope: AudioEnvelope) => void;
  onBeatFrame?: (
    beatPulse: number,
    bpm: number,
    tempoLocked: boolean,
    intensityFast: number,
    intensityMacro: number,
    boom: number,
    uh: number,
    tizz: number
  ) => void;
  onEqFrame?: (eqBuf: Float32Array, meta: EqTelemetryMeta) => void;
  onFpsSample?: (fps: number) => void;
  onReady?: () => void;
  onContextLostChange?: (lost: boolean) => void;
  onXrSupportChange?: (support: { vr: boolean; ar: boolean }) => void;
  onXrSessionChange?: (active: boolean) => void;
  onGyroStateChange?: (supported: boolean, active: boolean) => void;
}

const MAX_SHARDS = 120; // 18 folds * 5 rings = 90 (headroom up to 120)
const MAX_BEADS = 72;   // Orbiting refracting glass cabochon beads
const DUST_COUNT = 320;

function getShardProportions(style: ShardStyleId): [number, number, number] {
  switch (style) {
    case 'millefiori-disc':
    case 'planetary-orb':
      return [1.35, 0.72, 1.45];
    case 'dichroic-ribbon':
    case 'filigree-star':
      return [0.78, 1.42, 0.55];
    case 'star-bead':
      return [0.85, 0.52, 0.85];
    case 'obsidian-ember':
    case 'baroque-leaf':
      return [1.18, 0.92, 1.15];
    case 'fractured-mirror':
    case 'frost-prism':
      return [0.72, 1.38, 0.42];
    default:
      return [1.0, 1.0, 1.0];
  }
}

// Reusable math temporaries allocated once outside the frame loop
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export const KaleidoscopeCanvas = forwardRef<KaleidoscopeCanvasHandle, KaleidoscopeCanvasProps>(
  function KaleidoscopeCanvas(
    {
      config,
      dynamicPalette = null,
      extractedPalette = null,
      scatterToken,
      audioListener,
      onScatter,
      onAudioSample,
      onBeatFrame,
      onEqFrame,
      onFpsSample,
      onReady,
      onContextLostChange,
      onXrSupportChange,
      onXrSessionChange,
      onGyroStateChange,
    },
    ref
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const configRef = useRef<KaleidoscopeConfig>(config);
    const dynamicPaletteRef = useRef<CosinePalette | null>(dynamicPalette);
    const extractedPaletteRef = useRef<ExtractedGlassPalette | null>(extractedPalette);
    const audioListenerRef = useRef<DeviceAudioListener>(audioListener);
    const beatClockRef = useRef<BeatClock>(new BeatClock());
    const callbacksRef = useRef({
      onScatter,
      onAudioSample,
      onBeatFrame,
      onEqFrame,
      onFpsSample,
      onReady,
      onContextLostChange,
      onXrSupportChange,
      onXrSessionChange,
      onGyroStateChange,
    });
    const scatterFlashRef = useRef(0);
    const lastScatterTokenRef = useRef(scatterToken);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const renderOnceRef = useRef<(() => void) | null>(null);
    const xrSessionRef = useRef<XRSession | null>(null);
    const gazeTargetRef = useRef({ yaw: 0, pitch: 0, roll: 0, zoomBias: 0 });
    const gazeSmoothRef = useRef({ yaw: 0, pitch: 0, roll: 0, zoomBias: 0 });
    const gyroOffsetRef = useRef({ yaw: 0, pitch: 0, roll: 0 });
    const audioEnvRef = useRef<AudioEnvelope>({ ...ZERO_AUDIO_ENVELOPE });
    const activeLayoutKeyRef = useRef('');

    configRef.current = config;
    dynamicPaletteRef.current = dynamicPalette;
    extractedPaletteRef.current = extractedPalette;
    audioListenerRef.current = audioListener;
    callbacksRef.current = {
      onScatter,
      onAudioSample,
      onBeatFrame,
      onEqFrame,
      onFpsSample,
      onReady,
      onContextLostChange,
      onXrSupportChange,
      onXrSessionChange,
      onGyroStateChange,
    };

    useEffect(() => {
      if (scatterToken !== lastScatterTokenRef.current) {
        lastScatterTokenRef.current = scatterToken;
        scatterFlashRef.current = 1.0;
      }
    }, [scatterToken]);

    useImperativeHandle(ref, () => ({
      captureSnapshot: () => {
        const renderer = rendererRef.current;
        if (!renderer) return null;
        renderOnceRef.current?.();
        try {
          return renderer.domElement.toDataURL('image/png');
        } catch {
          return null;
        }
      },
      enterWebXr: async (mode) => {
        const renderer = rendererRef.current;
        const nav = navigator as Navigator & { xr?: XRSystem };
        if (!renderer || !nav.xr) return false;
        try {
          const supported = await nav.xr.isSessionSupported(mode);
          if (!supported) return false;
          const sessionInit: XRSessionInit = {
            optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
          };
          const session = await nav.xr.requestSession(mode, sessionInit);
          xrSessionRef.current = session;
          session.addEventListener('end', () => {
            xrSessionRef.current = null;
            callbacksRef.current.onXrSessionChange?.(false);
          });
          await renderer.xr.setSession(session);
          callbacksRef.current.onXrSessionChange?.(true);
          return true;
        } catch {
          return false;
        }
      },
      exitWebXr: async () => {
        if (xrSessionRef.current) {
          await xrSessionRef.current.end();
        }
      },
      recenterGaze: () => {
        gazeTargetRef.current = { yaw: 0, pitch: 0, roll: 0, zoomBias: 0 };
      },
      tapTempo: () => {
        const res = beatClockRef.current.registerTap(performance.now());
        audioEnvRef.current = {
          ...audioEnvRef.current,
          bpm: res.bpm,
          beatPulse: 1.0,
          boom: Math.max(audioEnvRef.current.boom, 0.85),
          tempoLocked: res.tapsCount >= 2,
        };
        callbacksRef.current.onBeatFrame?.(
          1.0,
          res.bpm,
          res.tapsCount >= 2,
          audioEnvRef.current.intensityFast,
          audioEnvRef.current.intensityMacro,
          audioEnvRef.current.boom,
          audioEnvRef.current.uh,
          audioEnvRef.current.tizz
        );
        callbacksRef.current.onAudioSample?.(audioEnvRef.current);
        return res;
      },
      triggerHaptic: (pattern) => {
        triggerHapticPulse(xrSessionRef.current, pattern);
      },
    }));

    // Optional Android / mobile device orientation sensor listener
    useEffect(() => {
      const supported = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
      if (!config.gyroEnabled || !supported) {
        gyroOffsetRef.current = { yaw: 0, pitch: 0, roll: 0 };
        callbacksRef.current.onGyroStateChange?.(supported, false);
        return;
      }

      const handleOrientation = (event: DeviceOrientationEvent) => {
        const gamma = event.gamma ?? 0; // left/right tilt [-90, 90]
        const beta = event.beta ?? 45; // front/back tilt [-180, 180]
        const alpha = event.alpha ?? 0;
        gyroOffsetRef.current.yaw = THREE.MathUtils.clamp((gamma / 45) * 0.48, -0.55, 0.55);
        gyroOffsetRef.current.pitch = THREE.MathUtils.clamp(((beta - 45) / 45) * 0.38, -0.45, 0.45);
        gyroOffsetRef.current.roll = THREE.MathUtils.degToRad(alpha * 0.25);
      };

      let lastMobileShakeMs = 0;
      const handleDeviceMotion = (event: DeviceMotionEvent) => {
        const acc = event.accelerationIncludingGravity ?? event.acceleration;
        if (!acc) return;
        const mag = Math.hypot(acc.x ?? 0, acc.y ?? 0, acc.z ?? 0);
        const now = performance.now();
        if (mag > 22.5 && now - lastMobileShakeMs > 1200) {
          lastMobileShakeMs = now;
          triggerHapticPulse(xrSessionRef.current, 'glassClink');
          callbacksRef.current.onScatter();
        }
      };

      window.addEventListener('deviceorientation', handleOrientation);
      window.addEventListener('devicemotion', handleDeviceMotion);
      callbacksRef.current.onGyroStateChange?.(true, true);

      return () => {
        window.removeEventListener('deviceorientation', handleOrientation);
        window.removeEventListener('devicemotion', handleDeviceMotion);
        gyroOffsetRef.current = { yaw: 0, pitch: 0, roll: 0 };
      };
    }, [config.gyroEnabled]);

    // Check WebXR capability once on mount
    useEffect(() => {
      const nav = navigator as Navigator & { xr?: XRSystem };
      if (!nav.xr || typeof nav.xr.isSessionSupported !== 'function') {
        callbacksRef.current.onXrSupportChange?.({ vr: false, ar: false });
        return;
      }
      let cancelled = false;
      Promise.all([
        nav.xr.isSessionSupported('immersive-vr').catch(() => false),
        nav.xr.isSessionSupported('immersive-ar').catch(() => false),
      ]).then(([vr, ar]) => {
        if (!cancelled) {
          callbacksRef.current.onXrSupportChange?.({ vr, ar });
        }
      });
      return () => {
        cancelled = true;
      };
    }, []);

    // Initialize WebGL / Three.js scene once
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = (() => {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.95;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = false;
      renderer.xr.enabled = true;
      renderer.domElement.setAttribute('data-testid', 'kaleidoscope-canvas');
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;
      renderer.setSize(width, height, false);

      const resolveActivePalette = (cfg: KaleidoscopeConfig): CosinePalette =>
        cfg.palette === 'spotify' && dynamicPaletteRef.current
          ? dynamicPaletteRef.current
          : getPalette(cfg.palette);

      const scene = new THREE.Scene();
      const initialPalette = resolveActivePalette(configRef.current);
      const sceneBgColor = new THREE.Color(initialPalette.bgTint);
      const sceneFog = new THREE.FogExp2(initialPalette.bgTint, 0.045);
      scene.background = sceneBgColor;
      scene.fog = sceneFog;

      // Studio environment reflections for metallic brass rings and faceted glass crystals
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTexture;
      pmremGenerator.dispose();

      const camera = new THREE.PerspectiveCamera(62, width / height, 0.1, 160);
      camera.position.set(0, 0, 2.2);

      // Stereo cameras for side-by-side Android XR lens preview
      const stereoLeftCam = new THREE.PerspectiveCamera(62, (width * 0.5) / height, 0.1, 160);
      const stereoRightCam = new THREE.PerspectiveCamera(62, (width * 0.5) / height, 0.1, 160);

      // Balanced warm/cool lighting rig for the 3D crystal & brass assembly
      const keyLight = new THREE.DirectionalLight(0xffe7c2, 2.3);
      keyLight.position.set(4, 5, 6);
      scene.add(keyLight);

      const hemiLight = new THREE.HemisphereLight(0x88b8ff, 0x2b2016, 0.95);
      scene.add(hemiLight);

      const rimLight = new THREE.PointLight(initialPalette.rimLight, 8, 28, 1.4);
      rimLight.position.set(0, 0, -5);
      scene.add(rimLight);

      // WebXR tactile controller tracking: grab-to-twist barrel, tilt-to-gravity, shake-to-scatter
      const xrTracker = new XrBarrelInteractionTracker();
      const xrController0 = renderer.xr.getController(0);
      const xrController1 = renderer.xr.getController(1);
      scene.add(xrController0);
      scene.add(xrController1);

      const onXrGrabStart = () => {
        xrTracker.setGrabbing(true);
        triggerHapticPulse(xrSessionRef.current, 'uiClick');
      };
      const onXrGrabEnd = () => {
        xrTracker.setGrabbing(false);
      };
      const onXrSecondarySelect = () => {
        triggerHapticPulse(xrSessionRef.current, 'glassClink');
        callbacksRef.current.onScatter();
      };

      xrController0.addEventListener('squeezestart', onXrGrabStart);
      xrController0.addEventListener('squeezeend', onXrGrabEnd);
      xrController0.addEventListener('selectstart', onXrGrabStart);
      xrController0.addEventListener('selectend', onXrGrabEnd);
      xrController1.addEventListener('squeezestart', onXrGrabStart);
      xrController1.addEventListener('squeezeend', onXrGrabEnd);
      xrController1.addEventListener('selectstart', onXrSecondarySelect);

      // 1. Infinite 360-degree spherical kaleidoscope vault
      const vaultGeo = new THREE.SphereGeometry(58, isSoftwareGl ? 32 : 48, isSoftwareGl ? 24 : 36);
      const initialSpot1 = new THREE.Color(extractedPaletteRef.current?.primaryGlass ?? '#26b5b0');
      const initialSpot2 = new THREE.Color(extractedPaletteRef.current?.secondaryGlass ?? '#e3bf54');
      const initialSpot3 = new THREE.Color(extractedPaletteRef.current?.accentJewel ?? '#74d7d0');
      const initialSpotLead = new THREE.Color(extractedPaletteRef.current?.deepShadowLead ?? '#102429');
      const initialSpotBack = new THREE.Color(extractedPaletteRef.current?.backlightGlow ?? '#9cf0ea');

      const vaultUniforms = {
        uTime: { value: 0 },
        uFolds: { value: configRef.current.folds },
        uSymmetryType: { value: getSymmetryMode(configRef.current.symmetryMode).shaderType },
        uPattern: { value: getPatternShaderIndex(configRef.current.pattern) },
        uTwist: { value: configRef.current.twist },
        uDepth: { value: configRef.current.depth },
        uSeed: { value: configRef.current.seed },
        uGaze: { value: new THREE.Vector2(0, 0) },
        uGravityTilt: { value: new THREE.Vector2(0, 0) },
        uPalBase: { value: new THREE.Vector3(...initialPalette.base) },
        uPalAmp: { value: new THREE.Vector3(...initialPalette.amp) },
        uPalFreq: { value: new THREE.Vector3(...initialPalette.freq) },
        uPalPhase: { value: new THREE.Vector3(...initialPalette.phase) },
        uMatProps: {
          value: new THREE.Vector4(
            initialPalette.material.translucency,
            initialPalette.material.iridescence,
            initialPalette.material.roughness,
            initialPalette.material.leadThickness
          ),
        },
        uThemeFx: {
          value: new THREE.Vector4(
            initialPalette.material.chromaticDispersion,
            initialPalette.material.microTexture,
            initialPalette.material.emissiveVeins,
            initialPalette.material.filigreeMix
          ),
        },
        uIor: { value: initialPalette.material.ior },
        uSurfaceFinish: { value: getSurfaceFinishIndex(initialPalette.material.surfaceFinish) },
        uQualityLevel: { value: getQualityLevelIndex(configRef.current.qualityTier) },
        uComfortVignette: { value: configRef.current.comfortVignette },
        uSoftPulseGuard: { value: configRef.current.softPulseGuard ? 1.0 : 0.0 },
        uScatterFlash: { value: 0 },
        uBass: { value: 0 },
        uMid: { value: 0 },
        uHigh: { value: 0 },
        uBeat: { value: 0 },
        uBPM: { value: 120.0 },
        uBeatPhase: { value: 0.0 },
        uBeatPulse: { value: 0.0 },
        uBarPhase: { value: 0.0 },
        uLoudness: { value: 0.0 },
        uIntensityFast: { value: 0.15 },
        uIntensityMacro: { value: 0.15 },
        uBoom: { value: 0.0 },
        uBoomBody: { value: 0.0 },
        uUh: { value: 0.0 },
        uUhBody: { value: 0.0 },
        uTizz: { value: 0.0 },
        uTizzAir: { value: 0.0 },
        uTumblePhase: { value: 0.0 },
        uSub: { value: 0.0 },
        uKick: { value: 0.0 },
        uLowMid: { value: 0.0 },
        uMidEq: { value: 0.0 },
        uSnare: { value: 0.0 },
        uTreble: { value: 0.0 },
        uKickHit: { value: 0.0 },
        uSnareHit: { value: 0.0 },
        uHatFlicker: { value: 0.0 },
        uSpotifyMix: { value: configRef.current.palette === 'spotify' && extractedPaletteRef.current ? 1.0 : 0.0 },
        uSpotCol1: { value: new THREE.Vector3(initialSpot1.r, initialSpot1.g, initialSpot1.b) },
        uSpotCol2: { value: new THREE.Vector3(initialSpot2.r, initialSpot2.g, initialSpot2.b) },
        uSpotCol3: { value: new THREE.Vector3(initialSpot3.r, initialSpot3.g, initialSpot3.b) },
        uSpotLead: { value: new THREE.Vector3(initialSpotLead.r, initialSpotLead.g, initialSpotLead.b) },
        uSpotBacklight: { value: new THREE.Vector3(initialSpotBack.r, initialSpotBack.g, initialSpotBack.b) },
      };

      const vaultMat = new THREE.ShaderMaterial({
        uniforms: vaultUniforms,
        vertexShader: KALEIDOSCOPE_VERTEX_SHADER,
        fragmentShader: KALEIDOSCOPE_FRAGMENT_SHADER,
        side: THREE.BackSide,
        depthWrite: false,
      });

      const vaultMesh = new THREE.Mesh(vaultGeo, vaultMat);
      vaultMesh.renderOrder = -10;
      scene.add(vaultMesh);

      // 2. Machined antique-brass optical barrel baffles (3D stereoscopic depth anchors)
      const barrelGroup = new THREE.Group();
      scene.add(barrelGroup);

      const brassMat = new THREE.MeshStandardMaterial({
        color: 0xd9b366,
        metalness: 0.96,
        roughness: 0.24,
        transparent: true,
        opacity: 0.42,
      });

      const innerChamferMat = new THREE.MeshStandardMaterial({
        color: 0xf4dca0,
        metalness: 0.98,
        roughness: 0.14,
        transparent: true,
        opacity: 0.28,
      });

      const apertureRings: THREE.Mesh[] = [];
      const ringGeoMain = new THREE.TorusGeometry(3.35, 0.022, 12, isSoftwareGl ? 64 : 96);
      const ringGeoInner = new THREE.TorusGeometry(3.29, 0.008, 10, isSoftwareGl ? 64 : 96);

      for (let i = 0; i < 3; i++) {
        const ringGroup = new THREE.Group();
        ringGroup.position.z = -2.8 - i * 4.2;
        const mainRing = new THREE.Mesh(ringGeoMain, brassMat);
        const chamferRing = new THREE.Mesh(ringGeoInner, innerChamferMat);
        ringGroup.add(mainRing);
        ringGroup.add(chamferRing);
        barrelGroup.add(ringGroup);
        apertureRings.push(mainRing);
      }

      // 3. Instanced multi-faceted dichroic gemstone crystals orbiting inside the optical tunnel
      const shardGeo = new THREE.OctahedronGeometry(0.36, 0);
      const shardMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        metalness: 0.22,
        roughness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        iridescence: 0.9,
        iridescenceIOR: 1.55,
        specularIntensity: 1.0,
        flatShading: true,
        emissive: new THREE.Color(initialPalette.shardEmissive),
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.56,
      });

      const shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, MAX_SHARDS);
      shardMesh.frustumCulled = false;
      barrelGroup.add(shardMesh);

      // 3b. Instanced delicate jewel-cut micro-beads orbiting the outer chamber perimeter
      const beadGeo = new THREE.IcosahedronGeometry(0.11, 1);
      const beadMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        metalness: 0.35,
        roughness: 0.06,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        iridescence: 1.0,
        iridescenceIOR: 1.62,
        specularIntensity: 1.0,
        flatShading: true,
        emissive: new THREE.Color(initialPalette.shardEmissive),
        emissiveIntensity: 0.5,
        transparent: true,
        opacity: 0.52,
      });

      const beadMesh = new THREE.InstancedMesh(beadGeo, beadMat, MAX_BEADS);
      beadMesh.frustumCulled = false;
      barrelGroup.add(beadMesh);

      // 4. Soft radial bokeh texture for floating optical dust motes
      const bokehCanvas = document.createElement('canvas');
      bokehCanvas.width = 64;
      bokehCanvas.height = 64;
      const bCtx = bokehCanvas.getContext('2d');
      if (bCtx) {
        const grad = bCtx.createRadialGradient(32, 32, 0, 32, 32, 30);
        grad.addColorStop(0, 'rgba(255, 248, 232, 1)');
        grad.addColorStop(0.32, 'rgba(250, 226, 174, 0.7)');
        grad.addColorStop(1, 'rgba(246, 220, 165, 0)');
        bCtx.fillStyle = grad;
        bCtx.fillRect(0, 0, 64, 64);
      }
      const bokehTex = new THREE.CanvasTexture(bokehCanvas);
      bokehTex.colorSpace = THREE.SRGBColorSpace;

      const dustPositions = new Float32Array(DUST_COUNT * 3);
      for (let i = 0; i < DUST_COUNT; i++) {
        const angle = Math.random() * Math.PI * 2;
        const rad = 0.7 + Math.random() * 6.5;
        dustPositions[i * 3] = Math.cos(angle) * rad;
        dustPositions[i * 3 + 1] = Math.sin(angle) * rad;
        dustPositions[i * 3 + 2] = -Math.random() * 24 + 2;
      }
      const dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
      const dustMat = new THREE.PointsMaterial({
        color: 0xf4e4bf,
        map: bokehTex,
        size: 0.11,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const dustPoints = new THREE.Points(dustGeo, dustMat);
      scene.add(dustPoints);

      // 5. Crisp HDR optical bloom composer (high threshold so only diamond glints bloom!)
      let composer: EffectComposer | null = null;
      let bloomPass: UnrealBloomPass | null = null;
      if (!isSoftwareGl) {
        composer = new EffectComposer(renderer);
        composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        composer.setSize(width, height);
        const renderPass = new RenderPass(scene, camera);
        bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.18, 0.36, 0.92);
        const outputPass = new OutputPass();
        composer.addPass(renderPass);
        composer.addPass(bloomPass);
        composer.addPass(outputPass);
      }

      // Smoothly tracked 3D crystal & lighting palette colors for seamless 2.5s track transitions
      const curShardColorA = new THREE.Color(initialPalette.shardColorA);
      const curShardColorB = new THREE.Color(initialPalette.shardColorB);
      const curShardEmissive = new THREE.Color(initialPalette.shardEmissive);
      const curRimLight = new THREE.Color(initialPalette.rimLight);
      const targetShardColorA = new THREE.Color(initialPalette.shardColorA);
      const targetShardColorB = new THREE.Color(initialPalette.shardColorB);
      const targetShardEmissive = new THREE.Color(initialPalette.shardEmissive);
      const targetRimLight = new THREE.Color(initialPalette.rimLight);
      const targetBgColor = new THREE.Color(initialPalette.bgTint);
      const tmpSpot1 = new THREE.Color();
      const tmpSpot2 = new THREE.Color();
      const tmpSpot3 = new THREE.Color();
      const tmpSpotLead = new THREE.Color();
      const tmpSpotBack = new THREE.Color();

      const paintShardColors = () => {
        const count = Math.min(shardPlacements.length, MAX_SHARDS);
        shardMesh.count = count;
        for (let i = 0; i < count; i++) {
          const p = shardPlacements[i];
          _color.copy(curShardColorA).lerp(curShardColorB, p.hueMix);
          shardMesh.setColorAt(i, _color);
        }
        if (shardMesh.instanceColor) {
          shardMesh.instanceColor.needsUpdate = true;
        }

        const beadCount = Math.min(beadPlacements.length, MAX_BEADS);
        beadMesh.count = beadCount;
        for (let i = 0; i < beadCount; i++) {
          const p = beadPlacements[i];
          _color.copy(curShardColorB).lerp(curRimLight, p.hueMix * 0.65);
          beadMesh.setColorAt(i, _color);
        }
        if (beadMesh.instanceColor) {
          beadMesh.instanceColor.needsUpdate = true;
        }
      };

      // Helper to rebuild symmetric crystal & bead placements when seed or folds change
      let shardPlacements = deriveShardLayout(configRef.current.seed, configRef.current.folds, 5);
      let beadPlacements = deriveShardLayout(configRef.current.seed ^ 0x51a7, configRef.current.folds, 3);
      const rebuildShardGeometry = (seed: number, folds: KaleidoscopeConfig['folds']) => {
        shardPlacements = deriveShardLayout(seed, folds, 5);
        beadPlacements = deriveShardLayout(seed ^ 0x51a7, folds, 3);
        paintShardColors();
      };

      rebuildShardGeometry(configRef.current.seed, configRef.current.folds);
      activeLayoutKeyRef.current = `${configRef.current.seed}-${configRef.current.folds}`;

      // Pointer drag & wheel interactions
      let isDragging = false;
      let lastX = 0;
      let lastY = 0;
      let lastTapTime = 0;

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        isDragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        const now = performance.now();
        if (now - lastTapTime < 280) {
          callbacksRef.current.onScatter();
          lastTapTime = 0;
        } else {
          lastTapTime = now;
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        if (!isDragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        gazeTargetRef.current.yaw = THREE.MathUtils.clamp(gazeTargetRef.current.yaw - dx * 0.0032, -0.75, 0.75);
        gazeTargetRef.current.pitch = THREE.MathUtils.clamp(gazeTargetRef.current.pitch - dy * 0.0028, -0.58, 0.58);
        gazeTargetRef.current.roll = THREE.MathUtils.clamp(gazeTargetRef.current.roll + dx * 0.0014, -0.5, 0.5);
      };

      const onPointerUp = () => {
        isDragging = false;
      };

      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        gazeTargetRef.current.zoomBias = THREE.MathUtils.clamp(
          gazeTargetRef.current.zoomBias - e.deltaY * 0.0012,
          -1.0,
          1.2
        );
      };

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
          gazeTargetRef.current.yaw = THREE.MathUtils.clamp(gazeTargetRef.current.yaw + 0.08, -0.75, 0.75);
        } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
          gazeTargetRef.current.yaw = THREE.MathUtils.clamp(gazeTargetRef.current.yaw - 0.08, -0.75, 0.75);
        } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
          gazeTargetRef.current.pitch = THREE.MathUtils.clamp(gazeTargetRef.current.pitch + 0.06, -0.58, 0.58);
        } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
          gazeTargetRef.current.pitch = THREE.MathUtils.clamp(gazeTargetRef.current.pitch - 0.06, -0.58, 0.58);
        }
      };

      const canvas = renderer.domElement;
      canvas.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('wheel', onWheel, { passive: false });
      window.addEventListener('keydown', onKeyDown);

      // WebGL context loss & automatic GPU recovery
      let contextLost = false;
      const onContextLost = (e: Event) => {
        e.preventDefault();
        contextLost = true;
        callbacksRef.current.onContextLostChange?.(true);
      };
      const onContextRestored = () => {
        contextLost = false;
        try {
          renderer.compile(scene, camera);
        } catch {
          // ignore transient recompile errors
        }
        callbacksRef.current.onContextLostChange?.(false);
      };
      canvas.addEventListener('webglcontextlost', onContextLost);
      canvas.addEventListener('webglcontextrestored', onContextRestored);

      const handleResize = () => {
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        if (w <= 0 || h <= 0) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        stereoLeftCam.aspect = Math.max(0.5, (w * 0.5) / h);
        stereoLeftCam.updateProjectionMatrix();
        stereoRightCam.aspect = Math.max(0.5, (w * 0.5) / h);
        stereoRightCam.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        composer?.setSize(w, h);
        bloomPass?.resolution.set(w, h);
      };
      window.addEventListener('resize', handleResize);
      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);

      // Pre-compile PBR optical shaders on boot for stutter-free theme/chamber switching in XR
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
      callbacksRef.current.onReady?.();

      let lastPerfTime = performance.now();
      let lastMeterReportTime = 0;
      let lastBeatTwistTime = 0;
      let lastFpsReportTime = performance.now();
      let fpsFrames = 0;
      let appliedQualityTier: KaleidoscopeConfig['qualityTier'] | null = null;
      let simTime = 0;
      let tumblePhase = 0;
      let frameId = 0;
      let disposed = false;

      const applyQualitySettings = (tier: KaleidoscopeConfig['qualityTier']) => {
        if (appliedQualityTier === tier) return;
        appliedQualityTier = tier;
        const dprCap = isSoftwareGl ? 1 : tier === 'ultra' ? 2 : tier === 'high' ? 1.5 : 1;
        const nextPr = Math.min(window.devicePixelRatio || 1, dprCap);
        renderer.setPixelRatio(nextPr);
        composer?.setPixelRatio(nextPr);
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        if (w > 0 && h > 0) {
          renderer.setSize(w, h, false);
          composer?.setSize(w, h);
          bloomPass?.resolution.set(w, h);
        }
        // Adjust WebXR native framebuffer scale factor when supported
        if (typeof renderer.xr.setFramebufferScaleFactor === 'function') {
          renderer.xr.setFramebufferScaleFactor(tier === 'ultra' ? 1.1 : tier === 'high' ? 1.0 : 0.78);
        }
        // Adaptive dust mote draw budget
        const dustBudget = tier === 'ultra' ? DUST_COUNT : tier === 'high' ? 220 : 120;
        dustGeo.setDrawRange(0, dustBudget);
      };

      applyQualitySettings(configRef.current.qualityTier);

      // Zero-allocation pre-allocated 375 Hz 6-band EQ buffer & telemetry object
      const eqFrameBuf = new Float32Array(EQ_SLOT_COUNT);
      const eqMeta: EqTelemetryMeta = {
        threadHz: 375,
        latencyMs: 0,
        fps: 60,
        transport: 'fft',
      };

      const nextDelta = () => {
        const now = performance.now();
        const dt = (now - lastPerfTime) / 1000;
        lastPerfTime = now;
        return dt;
      };

      const updateScene = (delta: number) => {
        const cfg = configRef.current;
        const clampedDt = Math.min(delta, 0.1);
        const nowMs = performance.now();

        applyQualitySettings(cfg.qualityTier);

        // Track smoothed FPS telemetry (~2 Hz callback, zero per-frame React overhead)
        fpsFrames++;
        if (nowMs - lastFpsReportTime >= 500) {
          const fps = Math.round((fpsFrames * 1000) / Math.max(1, nowMs - lastFpsReportTime));
          fpsFrames = 0;
          lastFpsReportTime = nowMs;
          eqMeta.fps = fps;
          callbacksRef.current.onFpsSample?.(fps);
        }

        // Sample 375 Hz AudioWorklet 6-band EQ (zero-allocation sub-frame peak read),
        // smoothed FFT bands, low-latency 40-160 Hz onset energy, and RMS loudness intensity
        const dtSec = clampedDt || 0.016;
        const listener = audioListenerRef.current;
        const rawBands = listener.sampleBands(cfg.audioSensitivity);
        const onsetEnergy = listener.sampleOnsetEnergy();
        const transients = listener.sampleTransients(dtSec, cfg.audioSensitivity);
        const intensitySnap = listener.sampleIntensity(
          dtSec,
          cfg.audioSensitivity,
          cfg.intensityCurve
        );
        listener.readEqFrame(eqFrameBuf, rawBands, transients);

        const reportedLatencyMs = listener.getReportedLatencyMs();
        eqMeta.threadHz = listener.getAudioThreadRateHz();
        eqMeta.latencyMs = reportedLatencyMs;
        eqMeta.transport = listener.getTransportMode();
        callbacksRef.current.onEqFrame?.(eqFrameBuf, eqMeta);

        const { envelope, triggeredBeat } = stepAudioEnvelope(audioEnvRef.current, rawBands, dtSec);
        const beatSnap = beatClockRef.current.update({
          nowMs,
          dtSec,
          lowEndEnergy: onsetEnergy,
          sensitivity: cfg.audioSensitivity,
          syncOffsetMs: cfg.audioSyncOffsetMs,
          reportedLatencyMs,
          audioActive: listener.isActive(),
        });

        audioEnvRef.current = {
          ...envelope,
          bpm: beatSnap.bpm,
          beatPhase: beatSnap.beatPhase,
          beatPulse: beatSnap.beatPulse,
          barPhase: beatSnap.barPhase,
          tempoLocked: beatSnap.tempoLocked,
          loudness: intensitySnap.loudness,
          intensityFast: intensitySnap.intensityFast,
          intensityMacro: intensitySnap.intensityMacro,
          boom: transients.boom,
          uh: transients.uh,
          tizz: transients.tizz,
          impact: transients.impact,
        };

        // Direct 60fps imperative Beat LED, Intensity Meter & BOOM/UH/TIZZ bar drive
        callbacksRef.current.onBeatFrame?.(
          beatSnap.beatPulse,
          beatSnap.bpm,
          beatSnap.tempoLocked,
          intensitySnap.intensityFast,
          intensitySnap.intensityMacro,
          transients.boom,
          transients.uh,
          transients.tizz
        );

        const onsetOrBeat = beatSnap.onsetTriggered || triggeredBeat;
        if (cfg.beatTwist && onsetOrBeat && nowMs - lastBeatTwistTime > 1550) {
          lastBeatTwistTime = nowMs;
          callbacksRef.current.onScatter();
        }

        if (nowMs - lastMeterReportTime > 95) {
          lastMeterReportTime = nowMs;
          if (
            audioListenerRef.current.isActive() ||
            envelope.energy > 0.005 ||
            beatSnap.tempoLocked ||
            intensitySnap.intensityFast > 0.16 ||
            transients.impact > 0.01
          ) {
            callbacksRef.current.onAudioSample?.(audioEnvRef.current);
          }
        }

        const tempoScale = THREE.MathUtils.clamp(beatSnap.bpm / 120.0, 0.55, 1.65);
        const macroMotionScale = THREE.MathUtils.lerp(0.48, 1.65, intensitySnap.intensityMacro);
        const effectivePulse = Math.max(
          beatSnap.beatPulse * THREE.MathUtils.lerp(0.28, 1.38, intensitySnap.intensityFast),
          transients.boom * 0.92
        );

        if (!cfg.paused) {
          const cappedSpeed = Math.min(Math.max(0.05, cfg.speed), cfg.maxRotationSpeed);
          const audioBoost =
            1 +
            envelope.bass * 0.55 +
            transients.boom * 0.65 +
            transients.uh * 0.42 +
            intensitySnap.intensityFast * 0.35;
          simTime += clampedDt * cappedSpeed * tempoScale * macroMotionScale * audioBoost;
          // Integrate physical object-cell tumble on every UH (snare/vocal) + BOOM kick
          tumblePhase +=
            clampedDt *
            (transients.uh * 2.4 + transients.boom * 0.75 + transients.uhBody * 0.32) *
            Math.min(Math.max(0.35, cfg.speed), cfg.maxRotationSpeed);
        }

        // Decay scatter flash smoothly
        scatterFlashRef.current = THREE.MathUtils.damp(scatterFlashRef.current, 0, 3.6, clampedDt);

        const pal = resolveActivePalette(cfg);
        const layoutKey = `${cfg.seed}-${cfg.folds}`;
        if (layoutKey !== activeLayoutKeyRef.current) {
          activeLayoutKeyRef.current = layoutKey;
          rebuildShardGeometry(cfg.seed, cfg.folds);
        }

        // Smooth 2.5s exponential crossfade for Spotify album tracks (~97.3% settled at 2.5s)
        const dampRate = cfg.palette === 'spotify' ? 1.45 : 4.2;
        const colorStepAlpha = 1 - Math.exp(-dampRate * clampedDt);

        targetShardColorA.setHex(pal.shardColorA);
        targetShardColorB.setHex(pal.shardColorB);
        targetShardEmissive.setHex(pal.shardEmissive);
        targetRimLight.setHex(pal.rimLight);
        targetBgColor.set(pal.bgTint);

        const colorDelta =
          Math.abs(curShardColorA.r - targetShardColorA.r) +
          Math.abs(curShardColorA.g - targetShardColorA.g) +
          Math.abs(curShardColorA.b - targetShardColorA.b) +
          Math.abs(curShardColorB.r - targetShardColorB.r) +
          Math.abs(curShardColorB.g - targetShardColorB.g) +
          Math.abs(curShardColorB.b - targetShardColorB.b);

        if (colorDelta > 0.002 && colorStepAlpha > 0) {
          curShardColorA.lerp(targetShardColorA, colorStepAlpha);
          curShardColorB.lerp(targetShardColorB, colorStepAlpha);
          curShardEmissive.lerp(targetShardEmissive, colorStepAlpha);
          curRimLight.lerp(targetRimLight, colorStepAlpha);
          sceneBgColor.lerp(targetBgColor, colorStepAlpha);
          sceneFog.color.copy(sceneBgColor);
          shardMat.emissive.copy(curShardEmissive);
          beadMat.emissive.copy(curShardEmissive);
          rimLight.color.copy(curRimLight);
          dustMat.color.copy(curRimLight);
          paintShardColors();
        }

        // Smoothly damp exact 5-slot Spotify album stained-glass colors directly into the optical shader
        const extPal = extractedPaletteRef.current;
        const targetSpotifyMix = cfg.palette === 'spotify' && extPal ? 1.0 : 0.0;
        vaultUniforms.uSpotifyMix.value = THREE.MathUtils.damp(
          vaultUniforms.uSpotifyMix.value,
          targetSpotifyMix,
          dampRate,
          clampedDt
        );
        if (extPal) {
          tmpSpot1.set(extPal.primaryGlass);
          tmpSpot2.set(extPal.secondaryGlass);
          tmpSpot3.set(extPal.accentJewel);
          tmpSpotLead.set(extPal.deepShadowLead);
          tmpSpotBack.set(extPal.backlightGlow);

          vaultUniforms.uSpotCol1.value.x = THREE.MathUtils.damp(vaultUniforms.uSpotCol1.value.x, tmpSpot1.r, dampRate, clampedDt);
          vaultUniforms.uSpotCol1.value.y = THREE.MathUtils.damp(vaultUniforms.uSpotCol1.value.y, tmpSpot1.g, dampRate, clampedDt);
          vaultUniforms.uSpotCol1.value.z = THREE.MathUtils.damp(vaultUniforms.uSpotCol1.value.z, tmpSpot1.b, dampRate, clampedDt);

          vaultUniforms.uSpotCol2.value.x = THREE.MathUtils.damp(vaultUniforms.uSpotCol2.value.x, tmpSpot2.r, dampRate, clampedDt);
          vaultUniforms.uSpotCol2.value.y = THREE.MathUtils.damp(vaultUniforms.uSpotCol2.value.y, tmpSpot2.g, dampRate, clampedDt);
          vaultUniforms.uSpotCol2.value.z = THREE.MathUtils.damp(vaultUniforms.uSpotCol2.value.z, tmpSpot2.b, dampRate, clampedDt);

          vaultUniforms.uSpotCol3.value.x = THREE.MathUtils.damp(vaultUniforms.uSpotCol3.value.x, tmpSpot3.r, dampRate, clampedDt);
          vaultUniforms.uSpotCol3.value.y = THREE.MathUtils.damp(vaultUniforms.uSpotCol3.value.y, tmpSpot3.g, dampRate, clampedDt);
          vaultUniforms.uSpotCol3.value.z = THREE.MathUtils.damp(vaultUniforms.uSpotCol3.value.z, tmpSpot3.b, dampRate, clampedDt);

          vaultUniforms.uSpotLead.value.x = THREE.MathUtils.damp(vaultUniforms.uSpotLead.value.x, tmpSpotLead.r, dampRate, clampedDt);
          vaultUniforms.uSpotLead.value.y = THREE.MathUtils.damp(vaultUniforms.uSpotLead.value.y, tmpSpotLead.g, dampRate, clampedDt);
          vaultUniforms.uSpotLead.value.z = THREE.MathUtils.damp(vaultUniforms.uSpotLead.value.z, tmpSpotLead.b, dampRate, clampedDt);

          vaultUniforms.uSpotBacklight.value.x = THREE.MathUtils.damp(vaultUniforms.uSpotBacklight.value.x, tmpSpotBack.r, dampRate, clampedDt);
          vaultUniforms.uSpotBacklight.value.y = THREE.MathUtils.damp(vaultUniforms.uSpotBacklight.value.y, tmpSpotBack.g, dampRate, clampedDt);
          vaultUniforms.uSpotBacklight.value.z = THREE.MathUtils.damp(vaultUniforms.uSpotBacklight.value.z, tmpSpotBack.b, dampRate, clampedDt);
        }

        shardMat.metalness = THREE.MathUtils.damp(shardMat.metalness, pal.material.shardMetalness, dampRate, clampedDt);
        shardMat.roughness = THREE.MathUtils.damp(shardMat.roughness, pal.material.shardRoughness, dampRate, clampedDt);
        shardMat.clearcoat = THREE.MathUtils.damp(shardMat.clearcoat, pal.material.shardClearcoat, dampRate, clampedDt);
        shardMat.iridescence = THREE.MathUtils.damp(shardMat.iridescence, 0.35 + pal.material.iridescence * 0.65, dampRate, clampedDt);
        shardMat.opacity = THREE.MathUtils.damp(shardMat.opacity, 0.34 + pal.material.translucency * 0.28, dampRate, clampedDt);

        beadMat.iridescence = THREE.MathUtils.damp(beadMat.iridescence, 0.55 + pal.material.iridescence * 0.45, dampRate, clampedDt);
        beadMat.opacity = THREE.MathUtils.damp(beadMat.opacity, 0.28 + pal.material.translucency * 0.26, dampRate, clampedDt);

        vaultUniforms.uPalBase.value.x = THREE.MathUtils.damp(vaultUniforms.uPalBase.value.x, pal.base[0], dampRate, clampedDt);
        vaultUniforms.uPalBase.value.y = THREE.MathUtils.damp(vaultUniforms.uPalBase.value.y, pal.base[1], dampRate, clampedDt);
        vaultUniforms.uPalBase.value.z = THREE.MathUtils.damp(vaultUniforms.uPalBase.value.z, pal.base[2], dampRate, clampedDt);

        vaultUniforms.uPalAmp.value.x = THREE.MathUtils.damp(vaultUniforms.uPalAmp.value.x, pal.amp[0], dampRate, clampedDt);
        vaultUniforms.uPalAmp.value.y = THREE.MathUtils.damp(vaultUniforms.uPalAmp.value.y, pal.amp[1], dampRate, clampedDt);
        vaultUniforms.uPalAmp.value.z = THREE.MathUtils.damp(vaultUniforms.uPalAmp.value.z, pal.amp[2], dampRate, clampedDt);

        vaultUniforms.uPalFreq.value.x = THREE.MathUtils.damp(vaultUniforms.uPalFreq.value.x, pal.freq[0], dampRate, clampedDt);
        vaultUniforms.uPalFreq.value.y = THREE.MathUtils.damp(vaultUniforms.uPalFreq.value.y, pal.freq[1], dampRate, clampedDt);
        vaultUniforms.uPalFreq.value.z = THREE.MathUtils.damp(vaultUniforms.uPalFreq.value.z, pal.freq[2], dampRate, clampedDt);

        vaultUniforms.uPalPhase.value.x = THREE.MathUtils.damp(vaultUniforms.uPalPhase.value.x, pal.phase[0], dampRate, clampedDt);
        vaultUniforms.uPalPhase.value.y = THREE.MathUtils.damp(vaultUniforms.uPalPhase.value.y, pal.phase[1], dampRate, clampedDt);
        vaultUniforms.uPalPhase.value.z = THREE.MathUtils.damp(vaultUniforms.uPalPhase.value.z, pal.phase[2], dampRate, clampedDt);

        vaultUniforms.uMatProps.value.x = THREE.MathUtils.damp(vaultUniforms.uMatProps.value.x, pal.material.translucency, dampRate, clampedDt);
        vaultUniforms.uMatProps.value.y = THREE.MathUtils.damp(vaultUniforms.uMatProps.value.y, pal.material.iridescence, dampRate, clampedDt);
        vaultUniforms.uMatProps.value.z = THREE.MathUtils.damp(vaultUniforms.uMatProps.value.z, pal.material.roughness, dampRate, clampedDt);
        vaultUniforms.uMatProps.value.w = THREE.MathUtils.damp(vaultUniforms.uMatProps.value.w, pal.material.leadThickness, dampRate, clampedDt);

        vaultUniforms.uThemeFx.value.x = THREE.MathUtils.damp(vaultUniforms.uThemeFx.value.x, pal.material.chromaticDispersion, dampRate, clampedDt);
        vaultUniforms.uThemeFx.value.y = THREE.MathUtils.damp(vaultUniforms.uThemeFx.value.y, pal.material.microTexture, dampRate, clampedDt);
        vaultUniforms.uThemeFx.value.z = THREE.MathUtils.damp(vaultUniforms.uThemeFx.value.z, pal.material.emissiveVeins, dampRate, clampedDt);
        vaultUniforms.uThemeFx.value.w = THREE.MathUtils.damp(vaultUniforms.uThemeFx.value.w, pal.material.filigreeMix, dampRate, clampedDt);
        vaultUniforms.uIor.value = THREE.MathUtils.damp(vaultUniforms.uIor.value, pal.material.ior, dampRate, clampedDt);
        vaultUniforms.uSurfaceFinish.value = getSurfaceFinishIndex(pal.material.surfaceFinish);
        vaultUniforms.uQualityLevel.value = getQualityLevelIndex(cfg.qualityTier);
        vaultUniforms.uComfortVignette.value = THREE.MathUtils.damp(
          vaultUniforms.uComfortVignette.value,
          cfg.comfortVignette,
          6.0,
          clampedDt
        );
        vaultUniforms.uSoftPulseGuard.value = THREE.MathUtils.damp(
          vaultUniforms.uSoftPulseGuard.value,
          cfg.softPulseGuard ? 1.0 : 0.0,
          6.0,
          clampedDt
        );

        const symMode = getSymmetryMode(cfg.symmetryMode);
        vaultUniforms.uTime.value = simTime;
        vaultUniforms.uFolds.value = cfg.folds;
        vaultUniforms.uSymmetryType.value = symMode.shaderType;
        vaultUniforms.uPattern.value = getPatternShaderIndex(cfg.pattern);
        vaultUniforms.uTwist.value = THREE.MathUtils.damp(
          vaultUniforms.uTwist.value,
          cfg.twist + audioEnvRef.current.mid * 0.28 + transients.uh * 0.42,
          8.0,
          clampedDt
        );
        vaultUniforms.uDepth.value = THREE.MathUtils.damp(
          vaultUniforms.uDepth.value,
          cfg.depth * THREE.MathUtils.lerp(0.86, 1.24, intensitySnap.intensityMacro) +
            audioEnvRef.current.bass * 0.22 +
            transients.boom * 0.35,
          8.0,
          clampedDt
        );
        vaultUniforms.uSeed.value = cfg.seed;
        vaultUniforms.uScatterFlash.value = scatterFlashRef.current;
        vaultUniforms.uBass.value = audioEnvRef.current.bass;
        vaultUniforms.uMid.value = audioEnvRef.current.mid;
        vaultUniforms.uHigh.value = audioEnvRef.current.high;
        vaultUniforms.uBeat.value = Math.max(audioEnvRef.current.beat, beatSnap.beatPulse, transients.boom);
        vaultUniforms.uBPM.value = beatSnap.bpm;
        vaultUniforms.uBeatPhase.value = beatSnap.beatPhase;
        vaultUniforms.uBeatPulse.value = beatSnap.beatPulse;
        vaultUniforms.uBarPhase.value = beatSnap.barPhase;
        vaultUniforms.uLoudness.value = intensitySnap.loudness;
        vaultUniforms.uIntensityFast.value = intensitySnap.intensityFast;
        vaultUniforms.uIntensityMacro.value = intensitySnap.intensityMacro;
        vaultUniforms.uBoom.value = transients.boom;
        vaultUniforms.uBoomBody.value = transients.boomBody;
        vaultUniforms.uUh.value = transients.uh;
        vaultUniforms.uUhBody.value = transients.uhBody;
        vaultUniforms.uTizz.value = transients.tizz;
        vaultUniforms.uTizzAir.value = transients.tizzAir;
        vaultUniforms.uTumblePhase.value = tumblePhase;

        // Zero-allocation 375 Hz 6-band "Boots & Cats" isolated shader uniforms
        const eqSens = THREE.MathUtils.clamp(cfg.audioSensitivity, 0.5, 2.5);
        vaultUniforms.uSub.value = THREE.MathUtils.clamp(eqFrameBuf[EQ_SLOT_SUB] * eqSens, 0, 1.25);
        vaultUniforms.uKick.value = THREE.MathUtils.clamp(eqFrameBuf[EQ_SLOT_KICK] * eqSens, 0, 1.35);
        vaultUniforms.uLowMid.value = THREE.MathUtils.clamp(eqFrameBuf[EQ_SLOT_LOW_MID] * eqSens, 0, 1.25);
        vaultUniforms.uMidEq.value = THREE.MathUtils.clamp(eqFrameBuf[EQ_SLOT_MID] * eqSens, 0, 1.25);
        vaultUniforms.uSnare.value = THREE.MathUtils.clamp(eqFrameBuf[EQ_SLOT_SNARE] * eqSens, 0, 1.35);
        vaultUniforms.uTreble.value = THREE.MathUtils.clamp(eqFrameBuf[EQ_SLOT_TREBLE] * eqSens, 0, 1.35);
        vaultUniforms.uKickHit.value = THREE.MathUtils.clamp(
          Math.max(eqFrameBuf[EQ_SLOT_KICK_HIT] * eqSens, transients.boom),
          0,
          1.35
        );
        vaultUniforms.uSnareHit.value = THREE.MathUtils.clamp(
          Math.max(eqFrameBuf[EQ_SLOT_SNARE_HIT] * eqSens, transients.uh),
          0,
          1.35
        );
        vaultUniforms.uHatFlicker.value = THREE.MathUtils.clamp(
          Math.max(eqFrameBuf[EQ_SLOT_HAT_FLICKER] * eqSens, transients.tizz),
          0,
          1.35
        );

        // Smooth camera gaze combining pointer drag + optional gyro orientation + BOOM optical breath
        const desiredYaw = gazeTargetRef.current.yaw + gyroOffsetRef.current.yaw;
        const desiredPitch = gazeTargetRef.current.pitch + gyroOffsetRef.current.pitch;
        const desiredRoll = gazeTargetRef.current.roll + gyroOffsetRef.current.roll;
        const desiredZoom = gazeTargetRef.current.zoomBias;

        gazeSmoothRef.current.yaw = THREE.MathUtils.damp(gazeSmoothRef.current.yaw, desiredYaw, 5.2, clampedDt);
        gazeSmoothRef.current.pitch = THREE.MathUtils.damp(gazeSmoothRef.current.pitch, desiredPitch, 5.2, clampedDt);
        gazeSmoothRef.current.roll = THREE.MathUtils.damp(gazeSmoothRef.current.roll, desiredRoll, 4.0, clampedDt);
        gazeSmoothRef.current.zoomBias = THREE.MathUtils.damp(gazeSmoothRef.current.zoomBias, desiredZoom, 4.8, clampedDt);

        // Poll WebXR controller grab-to-twist, tilt-to-gravity, and shake-to-scatter
        let gravX = THREE.MathUtils.clamp(gyroOffsetRef.current.yaw * 1.4, -1, 1);
        let gravY = THREE.MathUtils.clamp(gyroOffsetRef.current.pitch * 1.4, -1, 1);
        if (renderer.xr.isPresenting) {
          const xrInput = xrTracker.updateFromController(xrController0, dtSec, nowMs, xrSessionRef.current);
          if (xrInput.twistDelta !== 0) {
            tumblePhase += xrInput.twistDelta * 2.2;
          }
          if (xrInput.shakeTriggered) {
            callbacksRef.current.onScatter();
          }
          gravX = THREE.MathUtils.clamp(gravX + xrInput.gravityX, -1, 1);
          gravY = THREE.MathUtils.clamp(gravY + xrInput.gravityY, -1, 1);
        }

        vaultUniforms.uGaze.value.set(gazeSmoothRef.current.yaw, gazeSmoothRef.current.pitch);
        vaultUniforms.uGravityTilt.value.set(gravX, gravY);

        if (!renderer.xr.isPresenting) {
          camera.position.set(
            0,
            0,
            2.2 - gazeSmoothRef.current.zoomBias * 1.15 - effectivePulse * 0.14 - transients.boom * 0.22
          );
          camera.rotation.order = 'YXZ';
          camera.rotation.set(
            gazeSmoothRef.current.pitch,
            gazeSmoothRef.current.yaw,
            gazeSmoothRef.current.roll * 0.25 +
              Math.sin(beatSnap.barPhase * Math.PI * 2) * (0.02 + 0.04 * intensitySnap.intensityMacro) +
              transients.uh * 0.032 * Math.sin(tumblePhase * 1.3)
          );
        }

        // Update 3D brass aperture baffles gliding with tempo and kicking cleanly on BOOM + TIZZ
        const isFluid = cfg.pattern === 'fluid-wand';
        const isFunnel = cfg.pattern === 'tapered-funnel';
        const isContra = cfg.pattern === 'contra-wheels';
        const isGeode = cfg.pattern === 'crystal-geode';

        innerChamferMat.opacity = THREE.MathUtils.clamp(
          0.32 + transients.tizz * 0.62 + transients.tizzAir * 0.22,
          0.25,
          0.95
        );

        apertureRings.forEach((ring, i) => {
          const parent = ring.parent;
          if (!parent) return;
          const travel = ((simTime * (isFluid ? 0.18 : 0.36) * cfg.depth + i * 3.8) % 11.4) - 10.6;
          parent.position.z = travel + transients.boom * 0.34;
          const rotDir = isContra ? (i % 2 === 0 ? 1 : -1.4) : i % 2 === 0 ? 0.07 : -0.05;
          parent.rotation.z =
            simTime * (isContra ? 0.26 * rotDir * THREE.MathUtils.lerp(0.75, 1.4, intensitySnap.intensityMacro) : rotDir) +
            cfg.twist * 0.18 +
            tumblePhase * 0.24 * (i % 2 === 0 ? 1 : -1);
          const funnelScale = isFunnel ? THREE.MathUtils.clamp((travel + 12.0) / 11.0, 0.38, 1.15) : 1.0;
          const s =
            (0.92 +
              0.12 * Math.sin(beatSnap.beatPhase * Math.PI * 2 + i) +
              effectivePulse * 0.12 +
              transients.boom * 0.16) *
            funnelScale;
          parent.scale.setScalar(s);
        });

        // Sync backlight glow, crystal emissive, bokeh dust sparkle, and HDR bloom directly to BOOM / UH / TIZZ
        rimLight.intensity =
          THREE.MathUtils.lerp(6.0, 12.6, intensitySnap.intensityMacro) +
          effectivePulse * 5.2 +
          transients.boom * 9.5 +
          transients.uh * 3.2;

        shardMat.emissiveIntensity =
          THREE.MathUtils.lerp(0.52, 1.25, intensitySnap.intensityMacro) +
          pal.material.emissiveVeins * 0.68 +
          transients.boom * 0.85 +
          transients.uh * 0.92 +
          transients.tizz * 0.45;

        beadMat.emissiveIntensity =
          THREE.MathUtils.lerp(0.42, 1.05, intensitySnap.intensityMacro) +
          transients.boom * 0.72 +
          transients.tizz * 1.15;

        dustMat.opacity = THREE.MathUtils.clamp(
          THREE.MathUtils.lerp(0.36, 0.72, intensitySnap.intensityMacro) +
            pal.material.microTexture * 0.18 +
            transients.tizz * 0.65 +
            transients.tizzAir * 0.28,
          0.32,
          1.0
        );
        dustMat.size = 0.13 + transients.tizz * 0.11 + transients.boom * 0.04;

        if (bloomPass) {
          bloomPass.strength = THREE.MathUtils.clamp(
            0.15 +
              intensitySnap.intensityMacro * 0.08 +
              transients.boom * 0.14 +
              transients.tizz * 0.12,
            0.14,
            0.38
          );
        }

        // Update instanced faceted gemstone crystals (scaled by Adaptive Quality tier)
        const tierShardCap = cfg.qualityTier === 'performance' ? 48 : cfg.qualityTier === 'high' ? 84 : MAX_SHARDS;
        const count = Math.min(shardPlacements.length, tierShardCap);
        shardMesh.count = count;
        const speedTravel = simTime * (isFluid ? 0.26 : 0.55) * cfg.depth;
        const [propX, propY, propZ] = getShardProportions(pal.material.shardStyle);
        const tumbleRate = THREE.MathUtils.lerp(0.45, 1.45, intensitySnap.intensityMacro);

        for (let i = 0; i < count; i++) {
          const sp = shardPlacements[i];
          const zCycle = ((((sp.z + speedTravel) % 12.5) + 12.5) % 12.5) - 11.2;
          const ringDir = isContra ? (sp.ringIndex % 2 === 0 ? 1.8 : -2.1) : sp.ringIndex % 2 === 0 ? 1 : -1;
          const angle =
            sp.angle +
            simTime * (isFluid ? 0.06 : 0.12) * ringDir +
            tumblePhase * 0.34 * ringDir +
            cfg.twist * 0.18 * (sp.ringIndex + 1);
          const funnelPinch = isFunnel ? THREE.MathUtils.clamp((zCycle + 11.8) / 10.5, 0.32, 1.12) : 1.0;
          const geodeOffset = isGeode ? Math.cos(sp.ringIndex * 2.1 + sp.index) * 0.24 : 0;
          const radialPulse =
            (sp.radius * 1.12 +
              geodeOffset +
              Math.sin(beatSnap.beatPhase * Math.PI * 2 + sp.ringIndex * 1.3) *
                (isFluid ? 0.24 : 0.15) *
                THREE.MathUtils.lerp(0.6, 1.35, intensitySnap.intensityMacro) +
              transients.boom * 0.42 +
              audioEnvRef.current.bass * 0.20) *
            funnelPinch;
          _dummy.position.set(
            Math.cos(angle) * radialPulse,
            Math.sin(angle) * radialPulse,
            zCycle + transients.boom * 0.36
          );
          _dummy.rotation.set(
            sp.rotX +
              simTime * (isGeode ? 0.42 : isFluid ? 0.09 : 0.22) * tumbleRate +
              tumblePhase * 0.85 * ringDir +
              transients.uh * 0.65 * ringDir,
            sp.rotY +
              simTime * (isGeode ? 0.36 : isFluid ? 0.08 : 0.18) * tumbleRate +
              transients.tizz * 0.72 +
              transients.uh * 0.48,
            sp.rotZ + simTime * 0.08 * ringDir + transients.tizz * 0.35
          );
          const depthFade =
            THREE.MathUtils.clamp((zCycle + 11.2) / 3.2, 0.25, 1.0) *
            (1 + transients.boom * 0.32 + transients.tizz * 0.16);
          _dummy.scale.set(
            sp.scaleX * propX * depthFade,
            sp.scaleY * propY * depthFade,
            sp.scaleZ * propZ * depthFade
          );
          _dummy.updateMatrix();
          shardMesh.setMatrixAt(i, _dummy.matrix);
        }
        shardMesh.instanceMatrix.needsUpdate = true;

        // Update instanced jewel-cut micro-beads along the outer optical barrel perimeter
        const tierBeadCap = cfg.qualityTier === 'performance' ? 24 : cfg.qualityTier === 'high' ? 48 : MAX_BEADS;
        const beadCount = Math.min(beadPlacements.length, tierBeadCap);
        beadMesh.count = beadCount;
        for (let i = 0; i < beadCount; i++) {
          const bp = beadPlacements[i];
          const zCycle = ((((bp.z + speedTravel * 0.82) % 12.5) + 12.5) % 12.5) - 11.4;
          const ringDir = bp.ringIndex % 2 === 0 ? -1.15 : 1.15;
          const angle =
            bp.angle +
            simTime * (isFluid ? 0.05 : 0.1) * ringDir -
            tumblePhase * 0.42 * ringDir +
            cfg.twist * 0.14 * (bp.ringIndex + 1);
          const funnelPinch = isFunnel ? THREE.MathUtils.clamp((zCycle + 11.8) / 10.5, 0.34, 1.12) : 1.0;
          const radial =
            (bp.radius * 1.18 +
              Math.cos(beatSnap.beatPhase * Math.PI * 2 + bp.ringIndex) * 0.12 +
              transients.boom * 0.32 +
              transients.uh * 0.18) *
            funnelPinch;
          _dummy.position.set(
            Math.cos(angle) * radial,
            Math.sin(angle) * radial,
            zCycle + transients.boom * 0.24
          );
          _dummy.rotation.set(
            bp.rotX + tumblePhase * 0.6,
            bp.rotY + simTime * 0.25,
            bp.rotZ
          );
          const bScale =
            THREE.MathUtils.clamp((zCycle + 11.4) / 3.4, 0.26, 0.92) *
            (0.6 + bp.hueMix * 0.45) *
            (1 + transients.tizz * 0.36 + transients.boom * 0.22);
          _dummy.scale.setScalar(bScale);
          _dummy.updateMatrix();
          beadMesh.setMatrixAt(i, _dummy.matrix);
        }
        beadMesh.instanceMatrix.needsUpdate = true;

        // Drift optical dust motes continuously forward, surging on BOOM & TIZZ
        const dustAttr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
        const dustVel = cfg.paused
          ? 0.08
          : (0.48 + intensitySnap.intensityMacro * 1.1 + transients.boom * 2.4 + transients.tizz * 1.2) *
            cfg.depth *
            Math.max(0.2, cfg.speed);
        for (let i = 0; i < DUST_COUNT; i++) {
          let dz = dustAttr.getZ(i) + clampedDt * dustVel;
          if (dz > 3.5) dz = -22;
          dustAttr.setZ(i, dz);
        }
        dustAttr.needsUpdate = true;
      };

      const renderFrame = () => {
        if (contextLost) return;
        const cfg = configRef.current;
        const w = renderer.domElement.width / renderer.getPixelRatio();
        const h = renderer.domElement.height / renderer.getPixelRatio();

        if (!renderer.xr.isPresenting && cfg.xrMode === 'stereo-xr') {
          const { leftX, rightX } = computeStereoOffsets(cfg.ipdMm);
          renderer.setScissorTest(true);

          // Left eye viewport
          stereoLeftCam.position.copy(camera.position);
          stereoLeftCam.quaternion.copy(camera.quaternion);
          stereoLeftCam.translateX(leftX * 3.6);
          stereoLeftCam.aspect = Math.max(0.4, (w * 0.5) / h);
          stereoLeftCam.updateProjectionMatrix();
          renderer.setViewport(0, 0, w * 0.5, h);
          renderer.setScissor(0, 0, w * 0.5, h);
          renderer.render(scene, stereoLeftCam);

          // Right eye viewport
          stereoRightCam.position.copy(camera.position);
          stereoRightCam.quaternion.copy(camera.quaternion);
          stereoRightCam.translateX(rightX * 3.6);
          stereoRightCam.aspect = Math.max(0.4, (w * 0.5) / h);
          stereoRightCam.updateProjectionMatrix();
          renderer.setViewport(w * 0.5, 0, w * 0.5, h);
          renderer.setScissor(w * 0.5, 0, w * 0.5, h);
          renderer.render(scene, stereoRightCam);

          renderer.setScissorTest(false);
          renderer.setViewport(0, 0, w, h);
        } else if (!renderer.xr.isPresenting && composer && cfg.qualityTier !== 'performance') {
          renderer.setScissorTest(false);
          renderer.setViewport(0, 0, w, h);
          composer.render();
        } else {
          renderer.setScissorTest(false);
          renderer.setViewport(0, 0, w, h);
          renderer.render(scene, camera);
        }
      };

      renderOnceRef.current = () => {
        updateScene(0);
        renderFrame();
      };

      // Use afterDraw sync pacing on software WebGL so headless verification never stalls
      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 6);
      }

      if (isSoftwareGl) {
        const tickSoftware = () => {
          if (disposed) return;
          updateScene(nextDelta());
          renderFrame();
          afterDraw(tickSoftware);
        };
        tickSoftware();
      } else {
        renderer.setAnimationLoop(() => {
          if (disposed) return;
          updateScene(nextDelta());
          renderFrame();
        });
      }

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        renderer.setAnimationLoop(null);
        resizeObserver.disconnect();
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('keydown', onKeyDown);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('wheel', onWheel);
        canvas.removeEventListener('webglcontextlost', onContextLost);
        canvas.removeEventListener('webglcontextrestored', onContextRestored);
        xrController0.removeEventListener('squeezestart', onXrGrabStart);
        xrController0.removeEventListener('squeezeend', onXrGrabEnd);
        xrController0.removeEventListener('selectstart', onXrGrabStart);
        xrController0.removeEventListener('selectend', onXrGrabEnd);
        xrController1.removeEventListener('squeezestart', onXrGrabStart);
        xrController1.removeEventListener('squeezeend', onXrGrabEnd);
        xrController1.removeEventListener('selectstart', onXrSecondarySelect);
        xrTracker.reset();
        composer?.dispose();
        vaultGeo.dispose();
        vaultMat.dispose();
        ringGeoMain.dispose();
        ringGeoInner.dispose();
        brassMat.dispose();
        innerChamferMat.dispose();
        shardGeo.dispose();
        shardMat.dispose();
        beadGeo.dispose();
        beadMat.dispose();
        bokehTex.dispose();
        dustGeo.dispose();
        dustMat.dispose();
        envTexture.dispose();
        renderer.dispose();
        if (canvas.parentElement === container) {
          container.removeChild(canvas);
        }
        rendererRef.current = null;
        renderOnceRef.current = null;
      };
    }, []);

    return <div ref={mountRef} className="w-full h-full relative overflow-hidden" />;
  }
);
