import {
  AudioBands,
  AudioInputSource,
  IntensityCurve,
  analyzeFrequencyBands,
} from './math';
import { computeLowEndEnergy } from './beatClock';
import {
  IntensitySnapshot,
  IntensityTracker,
  computeTimeDomainRms,
} from './intensityEngine';
import {
  MultiBandTransientTracker,
  TransientSnapshot,
  ZERO_TRANSIENT_SNAPSHOT,
} from './transientEngine';
import { DemoGrooveSynth } from './grooveSynth';
import {
  EQ_SAB_BYTE_LENGTH,
  EQ_SAB_DATA_OFFSET,
  EQ_SLOT_BLOCKS,
  EQ_SLOT_COUNT,
  EQ_SLOT_HAT_FLICKER,
  EQ_SLOT_KICK,
  EQ_SLOT_KICK_HIT,
  EQ_SLOT_LOW_MID,
  EQ_SLOT_MID,
  EQ_SLOT_QUANTUM_HZ,
  EQ_SLOT_RMS,
  EQ_SLOT_SAMPLE_RATE,
  EQ_SLOT_SNARE,
  EQ_SLOT_SNARE_HIT,
  EQ_SLOT_SUB,
  EQ_SLOT_TREBLE,
  isSharedArrayBufferAvailable,
} from './workletProtocol';
import eqWorkletCode from '../../public/audio/eq-worklet.js?raw';

export interface AudioStartResult {
  ok: boolean;
  source: AudioInputSource;
  errorMessage?: string;
}

/**
 * Captures live device audio (microphone, system/tab audio stream, or built-in Demo groove)
 * and drives BOTH:
 * 1. An off-main-thread 375 Hz AudioWorkletProcessor (128-sample render quantum at 48 kHz)
 *    with strict 6-band biquad EQ isolation, sub-frame peak holding, and zero-allocation
 *    SharedArrayBuffer / MessagePort transport.
 * 2. Low-latency 2048-pt FFT analysers for BPM BeatClock & RMS loudness envelope.
 */
export class DeviceAudioListener {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private onsetAnalyser: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private silentSink: GainNode | null = null;
  private stream: MediaStream | null = null;

  // Pre-allocated typed arrays (zero allocations in render hot path)
  private bins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(1024));
  private onsetBins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(1024));
  private timeDomainSamples: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(2048 * 4));
  private readonly portEqBuf = new Float32Array(EQ_SLOT_COUNT);
  private sabCtrl: Int32Array | null = null;
  private sabData: Float32Array | null = null;
  private transportMode: 'sab' | 'port' | 'fft' = 'fft';
  private workletActive = false;

  private intensityTracker: IntensityTracker = new IntensityTracker();
  private transientTracker: MultiBandTransientTracker = new MultiBandTransientTracker();
  private demoSynth: DemoGrooveSynth = new DemoGrooveSynth();
  private activeSource: AudioInputSource = 'off';
  private onEndedCallback: (() => void) | null = null;

  getSource(): AudioInputSource {
    return this.activeSource;
  }

  isActive(): boolean {
    return this.activeSource !== 'off' && this.analyser !== null;
  }

  getTransportMode(): 'sab' | 'port' | 'fft' {
    return this.transportMode;
  }

  /** Audio render thread rate in Hz (128-sample quantum: 48000 / 128 = 375 Hz). */
  getAudioThreadRateHz(): number {
    if (this.ctx && this.ctx.sampleRate > 0) {
      return this.ctx.sampleRate / 128;
    }
    return 375;
  }

  /** Total browser-reported audio pipeline latency in ms (baseLatency + outputLatency). */
  getReportedLatencyMs(): number {
    if (!this.ctx) return 0;
    const base = typeof this.ctx.baseLatency === 'number' && Number.isFinite(this.ctx.baseLatency)
      ? this.ctx.baseLatency
      : 0;
    const output = typeof this.ctx.outputLatency === 'number' && Number.isFinite(this.ctx.outputLatency)
      ? this.ctx.outputLatency
      : 0;
    return Math.max(0, (base + output) * 1000);
  }

  /** Safely resumes a suspended AudioContext after any user gesture. */
  async ensureResumed(): Promise<void> {
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // ignore autoplay restriction
      }
    }
  }

  setDemoTrack(trackId?: string | null): void {
    this.demoSynth.setTrack(trackId);
  }

  async start(
    source: Exclude<AudioInputSource, 'off'>,
    onStreamEnded?: () => void,
    options?: { demoTrackId?: string | null }
  ): Promise<AudioStartResult> {
    this.stop();
    this.onEndedCallback = onStreamEnded ?? null;

    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        : null;

    if (!AudioCtx) {
      return {
        ok: false,
        source: 'off',
        errorMessage: 'Web Audio API is unavailable',
      };
    }

    // Built-in Demo Groove Synth routed directly through the 375 Hz AudioWorklet + FFT pipeline
    if (source === 'demo') {
      try {
        this.ctx = new AudioCtx({ latencyHint: 'interactive' });
        if (this.ctx.state === 'suspended') {
          await this.ctx.resume();
        }
        this.initAnalysers(this.ctx);

        const mixBus = this.ctx.createGain();
        mixBus.gain.value = 1.0;
        mixBus.connect(this.analyser!);
        mixBus.connect(this.onsetAnalyser!);
        mixBus.connect(this.ctx.destination);

        await this.attachEqWorklet(this.ctx, mixBus);

        this.demoSynth.start(this.ctx, mixBus, options?.demoTrackId);
        this.activeSource = 'demo';
        return { ok: true, source: 'demo' };
      } catch {
        this.stop();
        return {
          ok: false,
          source: 'off',
          errorMessage: 'Could not start demo audio groove',
        };
      }
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
      return {
        ok: false,
        source: 'off',
        errorMessage: 'Device audio capture is unavailable in this browser',
      };
    }

    try {
      let mediaStream: MediaStream;

      if (source === 'mic') {
        if (typeof navigator.mediaDevices.getUserMedia !== 'function') {
          return {
            ok: false,
            source: 'off',
            errorMessage: 'Microphone capture is not supported on this device',
          };
        }
        mediaStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          video: false,
        });
      } else {
        if (typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
          return {
            ok: false,
            source: 'off',
            errorMessage: 'System audio capture is not supported in this browser; try Microphone',
          };
        }
        mediaStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
        mediaStream.getVideoTracks().forEach((track) => track.stop());

        if (mediaStream.getAudioTracks().length === 0) {
          mediaStream.getTracks().forEach((track) => track.stop());
          return {
            ok: false,
            source: 'off',
            errorMessage: 'No audio track was shared — enable "Share audio" in the prompt',
          };
        }
      }

      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      this.initAnalysers(this.ctx);

      this.sourceNode = this.ctx.createMediaStreamSource(mediaStream);
      this.silentSink = this.ctx.createGain();
      this.silentSink.gain.value = 0;

      this.sourceNode.connect(this.analyser!);
      this.sourceNode.connect(this.onsetAnalyser!);
      this.analyser!.connect(this.silentSink);
      this.onsetAnalyser!.connect(this.silentSink);
      this.silentSink.connect(this.ctx.destination);

      await this.attachEqWorklet(this.ctx, this.sourceNode);

      this.stream = mediaStream;
      this.activeSource = source;

      mediaStream.getAudioTracks().forEach((track) => {
        track.addEventListener('ended', () => {
          this.stop();
          this.onEndedCallback?.();
        });
      });

      return { ok: true, source };
    } catch (err) {
      this.stop();
      const name = err instanceof DOMException ? err.name : '';
      let message = 'Could not access device audio';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        message =
          source === 'mic'
            ? 'Microphone permission was denied'
            : 'Audio sharing was cancelled';
      } else if (name === 'NotFoundError') {
        message = 'No microphone was found on this device';
      } else if (name === 'NotSupportedError') {
        message = 'Audio capture is not supported in this context';
      }
      return { ok: false, source: 'off', errorMessage: message };
    }
  }

  private async attachEqWorklet(ctx: AudioContext, inputNode: AudioNode): Promise<void> {
    this.workletActive = false;
    this.transportMode = 'fft';
    this.sabCtrl = null;
    this.sabData = null;
    this.portEqBuf.fill(0);

    if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') {
      return;
    }

    try {
      let moduleUrl = '/audio/eq-worklet.js';
      let blobUrl: string | null = null;
      if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && eqWorkletCode) {
        blobUrl = URL.createObjectURL(new Blob([eqWorkletCode], { type: 'application/javascript' }));
        moduleUrl = blobUrl;
      }
      try {
        await ctx.audioWorklet.addModule(moduleUrl);
      } finally {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
      }

      let sab: SharedArrayBuffer | null = null;
      if (isSharedArrayBufferAvailable()) {
        sab = new SharedArrayBuffer(EQ_SAB_BYTE_LENGTH);
        this.sabCtrl = new Int32Array(sab, 0, 4);
        this.sabData = new Float32Array(sab, EQ_SAB_DATA_OFFSET, EQ_SLOT_COUNT);
      }

      const node = new AudioWorkletNode(ctx, 'aetherscope-eq-375hz', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        processorOptions: sab ? { sab } : {},
      });

      if (!sab) {
        node.port.onmessage = (ev: MessageEvent<Float32Array>) => {
          const data = ev.data;
          if (data && data.length >= EQ_SLOT_COUNT) {
            for (let i = 0; i < EQ_SLOT_COUNT; i++) {
              // Preserve sub-frame peaks if multiple port messages arrived before next XR frame
              if (i <= EQ_SLOT_RMS) {
                if (data[i] > this.portEqBuf[i]) this.portEqBuf[i] = data[i];
              } else {
                this.portEqBuf[i] = data[i];
              }
            }
          }
        };
      }

      // Connect through a zero-gain sink so Chromium/Safari keep the worklet active cleanly
      if (!this.silentSink) {
        this.silentSink = ctx.createGain();
        this.silentSink.gain.value = 0;
        this.silentSink.connect(ctx.destination);
      }
      inputNode.connect(node);
      node.connect(this.silentSink);

      this.workletNode = node;
      this.workletActive = true;
      this.transportMode = sab ? 'sab' : 'port';
    } catch {
      // Fallback transparently to 2048-pt FFT bands when AudioWorklet cannot load
      this.workletActive = false;
      this.transportMode = 'fft';
    }
  }

  /**
   * Zero-allocation read of the latest 375 Hz 6-band EQ & transient frame.
   * Flushes held sub-frame peaks cleanly so zero micro-transients are dropped between XR frames.
   */
  readEqFrame(out: Float32Array, fallbackBands?: AudioBands, fallbackTransients?: TransientSnapshot): boolean {
    if (!this.isActive()) {
      for (let i = 0; i < EQ_SLOT_COUNT; i++) {
        out[i] *= 0.82;
      }
      out[EQ_SLOT_SAMPLE_RATE] = this.ctx?.sampleRate ?? 48000;
      out[EQ_SLOT_QUANTUM_HZ] = this.getAudioThreadRateHz();
      return false;
    }

    if (this.workletActive && this.sabData && this.sabCtrl) {
      for (let i = 0; i < EQ_SLOT_COUNT; i++) {
        out[i] = this.sabData[i];
      }
      // Lock-free flush request: AudioWorklet resets sub-frame peaks on its very next 128-sample block
      Atomics.store(this.sabCtrl, 1, 1);
      return true;
    }

    if (this.workletActive && this.workletNode) {
      for (let i = 0; i < EQ_SLOT_COUNT; i++) {
        out[i] = this.portEqBuf[i];
      }
      // Decay local port peaks and signal worklet to flush sub-frame accumulators
      for (let i = 0; i <= EQ_SLOT_RMS; i++) {
        this.portEqBuf[i] *= 0.35;
      }
      this.workletNode.port.postMessage('flush');
      return true;
    }

    // Fallback projection when AudioWorklet is unavailable
    const b = fallbackBands;
    const t = fallbackTransients;
    out[EQ_SLOT_SUB] = b ? Math.min(1, b.bass * 0.95) : 0;
    out[EQ_SLOT_KICK] = Math.min(1, Math.max(b ? b.bass : 0, t ? t.boom : 0));
    out[EQ_SLOT_LOW_MID] = b ? Math.min(1, b.bass * 0.5 + b.mid * 0.5) : 0;
    out[EQ_SLOT_MID] = b ? Math.min(1, b.mid) : 0;
    out[EQ_SLOT_SNARE] = Math.min(1, Math.max(b ? b.mid * 0.8 : 0, t ? t.uh : 0));
    out[EQ_SLOT_TREBLE] = Math.min(1, Math.max(b ? b.high : 0, t ? t.tizz : 0));
    out[EQ_SLOT_KICK_HIT] = t ? t.boom : 0;
    out[EQ_SLOT_SNARE_HIT] = t ? t.uh : 0;
    out[EQ_SLOT_HAT_FLICKER] = t ? t.tizz : 0;
    out[EQ_SLOT_RMS] = b ? b.energy : 0;
    out[EQ_SLOT_SAMPLE_RATE] = this.ctx?.sampleRate ?? 48000;
    out[EQ_SLOT_QUANTUM_HZ] = this.getAudioThreadRateHz();
    out[EQ_SLOT_BLOCKS] += 1;
    return true;
  }

  private initAnalysers(ctx: AudioContext): void {
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.55;
    this.bins = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    this.timeDomainSamples = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
    this.intensityTracker.reset();
    this.transientTracker.reset();

    // Dedicated ultra-fast analyser for instantaneous BOOM / UH / TIZZ transient detection
    this.onsetAnalyser = ctx.createAnalyser();
    this.onsetAnalyser.fftSize = 2048;
    this.onsetAnalyser.smoothingTimeConstant = 0.08;
    this.onsetBins = new Uint8Array(new ArrayBuffer(this.onsetAnalyser.frequencyBinCount));
  }

  sampleBands(sensitivity: number): AudioBands {
    if (!this.analyser || !this.ctx || this.activeSource === 'off') {
      return { bass: 0, mid: 0, high: 0, energy: 0 };
    }
    this.analyser.getByteFrequencyData(this.bins);
    return analyzeFrequencyBands(
      this.bins,
      this.ctx.sampleRate,
      this.analyser.fftSize,
      sensitivity
    );
  }

  sampleOnsetEnergy(): number {
    if (!this.onsetAnalyser || !this.ctx || this.activeSource === 'off') {
      return 0;
    }
    this.onsetAnalyser.getByteFrequencyData(this.onsetBins);
    return computeLowEndEnergy(
      this.onsetBins,
      this.ctx.sampleRate,
      this.onsetAnalyser.fftSize
    );
  }

  sampleTransients(dtSec: number, sensitivity: number): TransientSnapshot {
    if (!this.onsetAnalyser || !this.ctx || this.activeSource === 'off') {
      return this.transientTracker.update(
        this.onsetBins,
        48000,
        2048,
        dtSec,
        sensitivity,
        false
      );
    }
    this.onsetAnalyser.getByteFrequencyData(this.onsetBins);
    return this.transientTracker.update(
      this.onsetBins,
      this.ctx.sampleRate,
      this.onsetAnalyser.fftSize,
      dtSec,
      sensitivity,
      true
    );
  }

  sampleLoudnessRms(): number {
    if (!this.analyser || this.activeSource === 'off') {
      return 0;
    }
    this.analyser.getFloatTimeDomainData(this.timeDomainSamples);
    return computeTimeDomainRms(this.timeDomainSamples);
  }

  sampleIntensity(
    dtSec: number,
    sensitivity: number,
    curve: IntensityCurve
  ): IntensitySnapshot {
    const rms = this.sampleLoudnessRms();
    return this.intensityTracker.update({
      dtSec,
      rms,
      sensitivity,
      curve,
      audioActive: this.isActive(),
    });
  }

  stop(): void {
    this.activeSource = 'off';
    this.workletActive = false;
    this.transportMode = 'fft';
    this.sabCtrl = null;
    this.sabData = null;
    this.portEqBuf.fill(0);
    this.demoSynth.stop();
    this.intensityTracker.reset();
    this.transientTracker.reset();

    if (this.workletNode) {
      try {
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      } catch {
        // ignore
      }
      this.workletNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceNode = null;
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // ignore
      }
      this.analyser = null;
    }
    if (this.onsetAnalyser) {
      try {
        this.onsetAnalyser.disconnect();
      } catch {
        // ignore
      }
      this.onsetAnalyser = null;
    }
    if (this.silentSink) {
      try {
        this.silentSink.disconnect();
      } catch {
        // ignore
      }
      this.silentSink = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}

export { DeviceAudioListener as AudioEQEngine, ZERO_TRANSIENT_SNAPSHOT };
