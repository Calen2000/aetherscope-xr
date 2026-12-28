/**
 * Built-in Web Audio rhythmic groove synthesizer for Spotify Demo preview and
 * instant live verification of BOOM (kick/sub), UH (snare/vocal-formant stab),
 * and TIZZ (crisp hi-hats/shakers) optical synchronization.
 * Routes cleanly into a caller-supplied AudioContext + destination node (such as
 * DeviceAudioListener's live FFT analyser bus).
 */
export interface GrooveTrackProfile {
  bpm: number;
  rootHz: number;
  /** 16-step pattern arrays (values 0..1) */
  kick: number[];
  snareUh: number[];
  hihatTizz: number[];
  chordStab: number[];
}

const TRACK_GROOVES: Record<string, GrooveTrackProfile> = {
  'demo-solaris-horizon': {
    bpm: 118,
    rootHz: 146.83, // D3
    kick:      [1, 0, 0, 0, 0.9, 0, 0.35, 0, 1, 0, 0.45, 0, 0.95, 0, 0, 0.3],
    snareUh:   [0, 0, 0, 0, 1,   0, 0,    0.35, 0, 0, 0, 0, 1, 0, 0.4, 0],
    hihatTizz: [0.4, 0.25, 0.9, 0.3, 0.45, 0.25, 0.95, 0.45, 0.4, 0.3, 0.9, 0.35, 0.5, 0.3, 1.0, 0.6],
    chordStab: [0.85, 0, 0, 0.55, 0, 0, 0.7, 0, 0, 0, 0.65, 0, 0, 0.45, 0, 0],
  },
  'demo-emerald-echo': {
    bpm: 124,
    rootHz: 164.81, // E3
    kick:      [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0.45, 1, 0, 0.5, 0],
    snareUh:   [0, 0, 0, 0, 0.95, 0, 0.3, 0, 0, 0, 0.4, 0, 1, 0, 0, 0.35],
    hihatTizz: [0.35, 0.6, 1.0, 0.4, 0.35, 0.65, 1.0, 0.55, 0.4, 0.6, 0.95, 0.45, 0.4, 0.7, 1.0, 0.75],
    chordStab: [0.9, 0, 0.5, 0, 0, 0.6, 0, 0, 0.8, 0, 0, 0.65, 0, 0, 0.55, 0],
  },
  'demo-crimson-velvet': {
    bpm: 106,
    rootHz: 123.47, // B2
    kick:      [1, 0, 0, 0.75, 0, 0, 0.9, 0, 0, 0.45, 1, 0, 0, 0.6, 0, 0],
    snareUh:   [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0.35, 1, 0, 0.5, 0],
    hihatTizz: [0.5, 0.3, 0.85, 0.5, 0.35, 0.35, 0.9, 0.6, 0.5, 0.35, 0.85, 0.55, 0.4, 0.45, 1.0, 0.7],
    chordStab: [0.95, 0, 0, 0, 0.6, 0, 0, 0.75, 0, 0, 0.7, 0, 0, 0, 0.6, 0],
  },
};

export function getGrooveProfile(trackId?: string | null): GrooveTrackProfile {
  if (trackId && TRACK_GROOVES[trackId]) {
    return TRACK_GROOVES[trackId];
  }
  return TRACK_GROOVES['demo-solaris-horizon'];
}

export class DemoGrooveSynth {
  private ctx: AudioContext | null = null;
  private outputNode: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timerId = 0;
  private nextStepTime = 0;
  private stepIdx = 0;
  private profile: GrooveTrackProfile = TRACK_GROOVES['demo-solaris-horizon'];
  private running = false;

  isRunning(): boolean {
    return this.running;
  }

  setTrack(trackId?: string | null): void {
    this.profile = getGrooveProfile(trackId);
  }

  start(ctx: AudioContext, destination: AudioNode, trackId?: string | null): void {
    this.stop();
    this.ctx = ctx;
    this.profile = getGrooveProfile(trackId);
    this.outputNode = ctx.createGain();
    this.outputNode.gain.value = 0.62;
    this.outputNode.connect(destination);

    // Pre-generate crisp white noise buffer for metallic hi-hats (TIZZ) and snare crack (UH)
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;

    this.stepIdx = 0;
    this.nextStepTime = ctx.currentTime + 0.04;
    this.running = true;

    const scheduleAhead = 0.12;
    const tick = () => {
      if (!this.running || !this.ctx || !this.outputNode) return;
      const stepDur = 60 / this.profile.bpm / 4; // 16th note duration
      while (this.nextStepTime < this.ctx.currentTime + scheduleAhead) {
        this.scheduleStep(this.stepIdx, this.nextStepTime);
        this.nextStepTime += stepDur;
        this.stepIdx = (this.stepIdx + 1) % 16;
      }
    };

    tick();
    this.timerId = window.setInterval(tick, 28);
  }

  private scheduleStep(step: number, t: number): void {
    const ctx = this.ctx;
    const out = this.outputNode;
    if (!ctx || !out) return;

    const kickVel = this.profile.kick[step] ?? 0;
    if (kickVel > 0.05) {
      this.triggerBoomKick(ctx, out, t, kickVel);
    }

    const uhVel = this.profile.snareUh[step] ?? 0;
    if (uhVel > 0.05) {
      this.triggerUhSnareVocal(ctx, out, t, uhVel);
    }

    const tizzVel = this.profile.hihatTizz[step] ?? 0;
    if (tizzVel > 0.05) {
      this.triggerTizzHat(ctx, out, t, tizzVel, step % 4 === 2);
    }

    const stabVel = this.profile.chordStab[step] ?? 0;
    if (stabVel > 0.05) {
      this.triggerWarmStab(ctx, out, t, stabVel, step);
    }
  }

  private triggerBoomKick(ctx: AudioContext, out: AudioNode, t: number, vel: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(132, t);
    osc.frequency.exponentialRampToValueAtTime(46, t + 0.075);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.24);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.92 * vel, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.29);

    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.31);
  }

  private triggerUhSnareVocal(ctx: AudioContext, out: AudioNode, t: number, vel: number): void {
    // Punchy mid-body resonant formant + snare snap (250–1900 Hz)
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(360, t);
    bodyOsc.frequency.exponentialRampToValueAtTime(195, t + 0.09);

    bodyGain.gain.setValueAtTime(0.0001, t);
    bodyGain.gain.linearRampToValueAtTime(0.42 * vel, t + 0.005);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(out);
    bodyOsc.start(t);
    bodyOsc.stop(t + 0.16);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1280, t);
      bp.Q.value = 1.4;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, t);
      nGain.gain.linearRampToValueAtTime(0.46 * vel, t + 0.004);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(out);
      noise.start(t);
      noise.stop(t + 0.17);
    }
  }

  private triggerTizzHat(
    ctx: AudioContext,
    out: AudioNode,
    t: number,
    vel: number,
    openHat: boolean
  ): void {
    if (!this.noiseBuffer) return;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(6800, t);
    hp.Q.value = 0.9;

    const gain = ctx.createGain();
    const dur = openHat ? 0.14 : 0.055;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.32 * vel, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    noise.connect(hp);
    hp.connect(gain);
    gain.connect(out);
    noise.start(t);
    noise.stop(t + dur + 0.02);
  }

  private triggerWarmStab(
    ctx: AudioContext,
    out: AudioNode,
    t: number,
    vel: number,
    step: number
  ): void {
    const intervals = [1, 1.25, 1.5];
    const root = this.profile.rootHz * (step >= 8 ? 1.122 : 1.0);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(920, t);
    filter.frequency.exponentialRampToValueAtTime(480, t + 0.22);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.2 * vel, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);

    filter.connect(gain);
    gain.connect(out);

    intervals.forEach((ratio) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(root * ratio * 2, t);
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  stop(): void {
    this.running = false;
    window.clearInterval(this.timerId);
    this.timerId = 0;
    if (this.outputNode) {
      try {
        this.outputNode.disconnect();
      } catch {
        // ignore
      }
      this.outputNode = null;
    }
    this.ctx = null;
    this.noiseBuffer = null;
  }
}
