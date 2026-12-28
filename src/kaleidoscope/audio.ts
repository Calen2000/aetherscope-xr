import { PaletteId, SymmetryFold, harmonicFrequencies } from './math';

/**
 * Procedural Web Audio glass-harp / singing-bowl ambient engine.
 * Zero external audio assets; unlocked cleanly on user interaction.
 */
export class OpticalAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private oscillators: OscillatorNode[] = [];
  private lfo: OscillatorNode | null = null;
  private active = false;

  start(folds: SymmetryFold, paletteId: PaletteId): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 720;
      this.filter.Q.value = 1.6;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0001;

      this.filter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      const freqs = harmonicFrequencies(folds, paletteId);
      const types: OscillatorType[] = ['sine', 'triangle', 'sine', 'sine'];

      this.oscillators = freqs.map((freq, idx) => {
        const osc = this.ctx!.createOscillator();
        const oscGain = this.ctx!.createGain();
        osc.type = types[idx % types.length];
        osc.frequency.value = freq;
        osc.detune.value = (idx - 1.5) * 4.5;
        oscGain.gain.value = idx === 0 ? 0.34 : 0.16 / idx;
        osc.connect(oscGain);
        oscGain.connect(this.filter!);
        osc.start();
        return osc;
      });

      this.lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      this.lfo.frequency.value = 0.11;
      lfoGain.gain.value = 180;
      this.lfo.connect(lfoGain);
      lfoGain.connect(this.filter.frequency);
      this.lfo.start();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    this.masterGain?.gain.cancelScheduledValues(now);
    this.masterGain?.gain.setTargetAtTime(0.11, now, 0.45);
    this.active = true;
  }

  update(folds: SymmetryFold, paletteId: PaletteId, speed: number): void {
    if (!this.ctx || !this.active) return;
    const now = this.ctx.currentTime;
    const freqs = harmonicFrequencies(folds, paletteId);

    this.oscillators.forEach((osc, idx) => {
      const target = freqs[idx] ?? freqs[0];
      osc.frequency.setTargetAtTime(target, now, 0.35);
    });

    if (this.filter) {
      const cutoff = 480 + Math.min(2.5, Math.max(0, speed)) * 420;
      this.filter.frequency.setTargetAtTime(cutoff, now, 0.3);
    }
    if (this.lfo) {
      this.lfo.frequency.setTargetAtTime(0.06 + speed * 0.08, now, 0.4);
    }
  }

  triggerScatterChime(): void {
    if (!this.ctx || !this.active || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const chime = this.ctx.createOscillator();
    const chimeGain = this.ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(587.33, now);
    chime.frequency.exponentialRampToValueAtTime(880, now + 0.35);
    chimeGain.gain.setValueAtTime(0.0001, now);
    chimeGain.gain.linearRampToValueAtTime(0.07, now + 0.03);
    chimeGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
    chime.connect(chimeGain);
    chimeGain.connect(this.masterGain);
    chime.start(now);
    chime.stop(now + 1.15);
  }

  stop(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.0001, now, 0.25);
    this.active = false;
  }

  dispose(): void {
    this.active = false;
    this.oscillators.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        // already stopped
      }
    });
    if (this.lfo) {
      try {
        this.lfo.stop();
      } catch {
        // already stopped
      }
    }
    this.oscillators = [];
    this.lfo = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
