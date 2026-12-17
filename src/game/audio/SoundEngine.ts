import type { EntranceStyle, WeaponStyle } from '../types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private masterVolume = 0.75;

  public configure(muted: boolean, masterVolume: number): void {
    this.muted = muted;
    this.masterVolume = Math.max(0, Math.min(1, masterVolume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime);
    }
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
        compressor.knee.setValueAtTime(18, this.ctx.currentTime);
        compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
        compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
        compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime);
        this.masterGain.connect(compressor);
        compressor.connect(this.ctx.destination);

        // Pre-bake reusable white noise buffer for filtered whooshes and impact crunches
        const sampleRate = this.ctx.sampleRate;
        const length = Math.floor(sampleRate * 0.6);
        this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private getDest(): AudioNode | null {
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return null;
    return this.masterGain;
  }

  private playFilteredNoise(
    duration: number,
    startFreq: number,
    endFreq: number,
    peakGain: number,
    type: BiquadFilterType = 'bandpass',
  ): void {
    const dest = this.getDest();
    if (!this.ctx || !this.noiseBuffer || !dest) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    filter.Q.setValueAtTime(1.6, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(peakGain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public playSwing(heavy = false): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;

    this.playFilteredNoise(heavy ? 0.19 : 0.11, heavy ? 950 : 1450, heavy ? 220 : 420, heavy ? 0.24 : 0.15);

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 220 : 390, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 70 : 125, now + (heavy ? 0.16 : 0.1));

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.17 : 0.11));

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + (heavy ? 0.18 : 0.12));
  }

  public playHit(heavy = false, weaponStyle: WeaponStyle = 'repulsors'): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;

    const now = this.ctx.currentTime;
    this.playFilteredNoise(heavy ? 0.16 : 0.08, heavy ? 1600 : 2200, 180, heavy ? 0.32 : 0.2, 'lowpass');

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(
      weaponStyle === 'heavy_fist' ? (heavy ? 118 : 165) : heavy ? 155 : 210,
      now,
    );
    osc.frequency.exponentialRampToValueAtTime(30, now + (heavy ? 0.24 : 0.14));

    gain.gain.setValueAtTime(heavy ? 0.45 : 0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.25 : 0.15));

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + (heavy ? 0.26 : 0.16));

    // Character weapon timbral signature
    if (weaponStyle === 'shield') {
      const ring = this.ctx.createOscillator();
      const ringGain = this.ctx.createGain();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime(1180, now);
      ring.frequency.exponentialRampToValueAtTime(790, now + 0.18);
      ringGain.gain.setValueAtTime(0.18, now);
      ringGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      ring.connect(ringGain);
      ringGain.connect(dest);
      ring.start(now);
      ring.stop(now + 0.2);
    } else if (weaponStyle === 'claws' || weaponStyle === 'dual_blades') {
      this.playFilteredNoise(0.09, 3400, 1100, 0.22, 'highpass');
      const slice = this.ctx.createOscillator();
      const sGain = this.ctx.createGain();
      slice.type = 'triangle';
      slice.frequency.setValueAtTime(1650, now);
      slice.frequency.exponentialRampToValueAtTime(620, now + 0.08);
      sGain.gain.setValueAtTime(0.14, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      slice.connect(sGain);
      sGain.connect(dest);
      slice.start(now);
      slice.stop(now + 0.09);
    } else if (weaponStyle === 'hammer' || weaponStyle === 'heavy_fist') {
      const thunder = this.ctx.createOscillator();
      const tGain = this.ctx.createGain();
      thunder.type = 'sawtooth';
      thunder.frequency.setValueAtTime(weaponStyle === 'heavy_fist' ? 88 : 110, now);
      thunder.frequency.exponentialRampToValueAtTime(36, now + 0.24);
      tGain.gain.setValueAtTime(0.22, now);
      tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      thunder.connect(tGain);
      tGain.connect(dest);
      thunder.start(now);
      thunder.stop(now + 0.27);
    } else {
      const snap = this.ctx.createOscillator();
      const snapGain = this.ctx.createGain();
      snap.type = 'sawtooth';
      snap.frequency.setValueAtTime(heavy ? 640 : 880, now);
      snap.frequency.exponentialRampToValueAtTime(120, now + 0.06);
      snapGain.gain.setValueAtTime(0.15, now);
      snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      snap.connect(snapGain);
      snapGain.connect(dest);
      snap.start(now);
      snap.stop(now + 0.07);
    }
  }

  public playBlock(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.1);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.12);
    this.playFilteredNoise(0.07, 2600, 900, 0.14, 'highpass');
  }

  public playGuardBreak(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    this.playFilteredNoise(0.28, 3200, 240, 0.36, 'bandpass');
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.35);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  public playDodge(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    this.playFilteredNoise(0.13, 600, 1800, 0.14, 'bandpass');
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.11);
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playEntrance(style: EntranceStyle): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    if (style === 'portal_step' || style === 'hex_descend' || style === 'illusion_reveal') {
      this.playFilteredNoise(0.32, 320, 1450, 0.16, 'bandpass');
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.28);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.34);
    } else if (style === 'claw_unsheathe') {
      this.playFilteredNoise(0.14, 3800, 1800, 0.24, 'highpass');
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1950, now);
      osc.frequency.exponentialRampToValueAtTime(1240, now + 0.16);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.2);
    } else {
      this.playFilteredNoise(0.24, 1400, 180, 0.22, 'lowpass');
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.24);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.27);
    }
  }

  public playEnergyBlast(ultimate = false, weaponStyle: WeaponStyle = 'repulsors'): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    this.playFilteredNoise(ultimate ? 0.52 : 0.24, ultimate ? 450 : 750, ultimate ? 2800 : 1600, ultimate ? 0.32 : 0.2);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = weaponStyle === 'chaos_orbs' ? 'sine' : 'sawtooth';
    const baseFreq = weaponStyle === 'cosmic_staff' ? 140 : weaponStyle === 'shield' ? 540 : 320;
    osc.frequency.setValueAtTime(ultimate ? baseFreq * 0.65 : baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(ultimate ? 960 : 720, now + (ultimate ? 0.25 : 0.12));
    osc.frequency.exponentialRampToValueAtTime(90, now + (ultimate ? 0.55 : 0.28));

    gain.gain.setValueAtTime(ultimate ? 0.34 : 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (ultimate ? 0.58 : 0.3));

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + (ultimate ? 0.6 : 0.32));
  }

  public playTag(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.16);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playKO(): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const now = this.ctx.currentTime;
    this.playFilteredNoise(0.55, 1400, 90, 0.38, 'lowpass');
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.65);
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.7);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
    }
  }
}
