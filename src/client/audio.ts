import type { Grade } from '../shared/types';

export type AudioMode = 'full' | 'sfx' | 'muted';

type MusicNodes = {
  filter: BiquadFilterNode;
  droneGain: GainNode;
  pulseGain: GainNode;
  arpGain: GainNode;
  heartGain: GainNode;
  noiseGain: GainNode;
  lfo: OscillatorNode;
  lfoGain: GainNode;
  oscillators: OscillatorNode[];
  noise: AudioBufferSourceNode;
};

const STORAGE_KEY = 'vaultline:audio-mode';

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private music: MusicNodes | null = null;
  private schedulerId: number | null = null;
  private nextNoteTime = 0;
  private step = 0;
  private tension = 0.15;
  private smoothedTension = 0.15;
  private lastNearMiss = 0;
  private modeValue: AudioMode = 'full';

  constructor() {
    this.modeValue = this.loadMode();
    if (typeof window === 'undefined') return;

    const unlock = () => {
      this.startMusic();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) {
        void this.ctx.suspend().catch(() => {
          // ignore browser audio suspension errors
        });
      } else if (this.modeValue !== 'muted') {
        void this.ctx.resume().catch(() => {
          // ignore browser audio resume errors
        });
      }
    });
  }

  public get mode(): AudioMode {
    return this.modeValue;
  }

  public get muted(): boolean {
    return this.modeValue === 'muted';
  }

  public set muted(value: boolean) {
    this.setMode(value ? 'muted' : 'full');
  }

  private loadMode(): AudioMode {
    if (typeof window === 'undefined') return 'full';
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === 'full' || raw === 'sfx' || raw === 'muted') return raw;
    } catch {
      // localStorage can be blocked inside the iframe
    }
    return 'full';
  }

  private saveMode(mode: AudioMode): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // ignore storage failures
    }
  }

  public setMode(mode: AudioMode): AudioMode {
    this.modeValue = mode;
    this.saveMode(mode);
    const ctx = this.ensureCtx();
    if (!ctx || !this.master) return mode;
    const now = ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(
      mode === 'muted' ? 0.0001 : 0.85,
      now,
      0.04
    );
    if (mode === 'full') {
      this.startMusic();
    } else {
      this.stopMusic();
    }
    return mode;
  }

  public cycleMode(): AudioMode {
    const next: AudioMode =
      this.modeValue === 'full'
        ? 'sfx'
        : this.modeValue === 'sfx'
          ? 'muted'
          : 'full';
    return this.setMode(next);
  }

  public setTension(value: number): void {
    this.tension = clamp01(value);
  }

  public vibrate(pattern: number | number[]): void {
    if (this.modeValue === 'muted') return;
    try {
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.vibrate === 'function'
      ) {
        navigator.vibrate(pattern);
      }
    } catch {
      // ignore unsupported platforms (e.g. iOS Safari)
    }
  }

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!Ctor) return null;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value =
          this.modeValue === 'muted' ? 0.0001 : 0.85;
        this.master.connect(this.ctx.destination);

        this.sfxBus = this.ctx.createGain();
        this.sfxBus.gain.value = 1;
        this.sfxBus.connect(this.master);

        this.musicBus = this.ctx.createGain();
        this.musicBus.gain.value = 0.0001;
        this.musicBus.connect(this.master);
      }
      if (this.ctx.state === 'suspended' && this.modeValue !== 'muted') {
        void this.ctx.resume().catch(() => {
          // ignore autoplay restriction errors
        });
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private scheduleTone(
    destination: AudioNode,
    freq: number,
    start: number,
    duration: number,
    type: OscillatorType,
    gainValue: number,
    slideTo?: number
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (slideTo !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, slideTo),
          start + duration
        );
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(
        Math.max(0.0002, gainValue),
        start + 0.012
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(destination);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    } catch {
      // ignore WebAudio failures in restricted environments
    }
  }

  private buildMusic(ctx: AudioContext): void {
    if (!this.musicBus || this.music) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.8;
    filter.connect(this.musicBus);

    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.14;
    droneGain.connect(filter);

    const droneA = ctx.createOscillator();
    droneA.type = 'sawtooth';
    droneA.frequency.value = 73.42;
    const droneB = ctx.createOscillator();
    droneB.type = 'triangle';
    droneB.frequency.value = 110;
    droneB.detune.value = 7;
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = 36.71;

    const subGain = ctx.createGain();
    subGain.gain.value = 0.35;
    sub.connect(subGain);
    subGain.connect(droneGain);
    droneA.connect(droneGain);
    droneB.connect(droneGain);
    droneA.start();
    droneB.start();
    sub.start();

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 120;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    const pulseGain = ctx.createGain();
    pulseGain.gain.value = 0.12;
    pulseGain.connect(filter);

    const arpFilter = ctx.createBiquadFilter();
    arpFilter.type = 'highpass';
    arpFilter.frequency.value = 240;
    const arpGain = ctx.createGain();
    arpGain.gain.value = 0.0001;
    arpGain.connect(arpFilter);
    arpFilter.connect(this.musicBus);

    const heartGain = ctx.createGain();
    heartGain.gain.value = 0.0001;
    heartGain.connect(this.musicBus);

    const bufferSize = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 900;
    noiseFilter.Q.value = 0.55;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.012;
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.musicBus);
    noise.start();

    this.music = {
      filter,
      droneGain,
      pulseGain,
      arpGain,
      heartGain,
      noiseGain,
      lfo,
      lfoGain,
      oscillators: [droneA, droneB, sub],
      noise,
    };
  }

  public startMusic(): void {
    if (this.modeValue !== 'full') return;
    const ctx = this.ensureCtx();
    if (!ctx || !this.musicBus) return;
    this.buildMusic(ctx);
    if (!this.music) return;

    const now = ctx.currentTime;
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setValueAtTime(
      Math.max(0.0001, this.musicBus.gain.value),
      now
    );
    this.musicBus.gain.exponentialRampToValueAtTime(0.7, now + 1.4);

    if (this.schedulerId === null) {
      this.nextNoteTime = now + 0.08;
      this.step = 0;
      this.schedulerId = window.setInterval(() => this.scheduler(), 120);
    }
  }

  public stopMusic(): void {
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const now = ctx.currentTime;
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setValueAtTime(
      Math.max(0.0001, this.musicBus.gain.value),
      now
    );
    this.musicBus.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
  }

  private scheduler(): void {
    const ctx = this.ctx;
    const music = this.music;
    if (!ctx || !music) return;
    const now = ctx.currentTime;
    if (this.nextNoteTime < now - 0.5) this.nextNoteTime = now + 0.05;

    this.smoothedTension += (this.tension - this.smoothedTension) * 0.08;
    const t = this.smoothedTension;

    music.filter.frequency.setTargetAtTime(280 + t * 1550, now, 0.25);
    music.pulseGain.gain.setTargetAtTime(0.05 + t * 0.17, now, 0.3);
    music.arpGain.gain.setTargetAtTime(
      t > 0.3 ? 0.018 + (t - 0.3) * 0.1 : 0.0001,
      now,
      0.4
    );
    music.heartGain.gain.setTargetAtTime(
      t > 0.5 ? (t - 0.5) * 0.26 : 0.0001,
      now,
      0.2
    );
    music.noiseGain.gain.setTargetAtTime(0.006 + t * 0.018, now, 0.5);

    const beat = 60 / (74 + t * 20);
    while (this.nextNoteTime < now + 0.4) {
      this.scheduleStep(this.step, this.nextNoteTime, t);
      this.nextNoteTime += beat / 2;
      this.step = (this.step + 1) % 16;
    }
  }

  private scheduleStep(step: number, time: number, tension: number): void {
    const music = this.music;
    if (!music) return;

    const bassNotes = [73.42, 73.42, 87.31, 65.41];
    if (step % 4 === 0) {
      const freq = bassNotes[(step / 4) % bassNotes.length]!;
      this.scheduleTone(
        music.pulseGain,
        freq,
        time,
        0.26,
        'triangle',
        0.16 + tension * 0.08
      );
    }

    if (tension > 0.48 && (step === 0 || step === 8)) {
      this.scheduleTone(
        music.heartGain,
        62,
        time,
        0.12,
        'sine',
        0.34,
        42
      );
      this.scheduleTone(
        music.heartGain,
        58,
        time + 0.16,
        0.1,
        'sine',
        0.24,
        40
      );
    }

    if (tension > 0.34 && step % 2 === 1) {
      const arpNotes = [293.66, 349.23, 440, 523.25];
      const freq = arpNotes[(step >> 1) % arpNotes.length]!;
      this.scheduleTone(
        music.arpGain,
        freq,
        time,
        0.18,
        'triangle',
        0.05 + tension * 0.04
      );
    }
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    gainVal: number,
    delay = 0,
    slideTo?: number
  ): void {
    if (this.modeValue === 'muted') return;
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    const start = ctx.currentTime + delay;
    this.scheduleTone(
      this.sfxBus,
      freq,
      start,
      duration,
      type,
      gainVal,
      slideTo
    );
  }

  public playGuardBeat(heat = 0): void {
    const pitchBoost = Math.min(heat, 5) * 28;
    const tempo = Math.max(0.035, 0.07 - Math.min(heat, 4) * 0.007);
    this.tone(135 + pitchBoost, 0.035, 'triangle', 0.035, 0.02);
    this.tone(105 + pitchBoost, 0.035, 'sine', 0.025, 0.02 + tempo);
  }

  public playStep(heat = 0): void {
    this.tone(240, 0.06, 'triangle', 0.08);
    this.playGuardBeat(heat);
    this.vibrate(8);
  }

  public playWait(heat = 0): void {
    this.tone(175, 0.05, 'sine', 0.05);
    this.playGuardBeat(heat);
    this.vibrate(6);
  }

  public playVent(heat = 1): void {
    this.tone(330, 0.09, 'sine', 0.08, 0, 180);
    this.tone(520, 0.12, 'triangle', 0.07, 0.05);
    this.playGuardBeat(heat);
    this.vibrate([10, 20, 12]);
  }

  public playLatch(): void {
    this.tone(420, 0.05, 'square', 0.05, 0);
    this.tone(720, 0.09, 'triangle', 0.08, 0.045);
  }

  public playLoot(heat = 0): void {
    this.playLatch();
    this.tone(587.33, 0.11, 'sine', 0.1, 0.06);
    this.tone(880, 0.18, 'sine', 0.1, 0.13);
    this.playGuardBeat(heat);
    this.vibrate([12, 18, 18]);
  }

  public playBonus(heat = 0): void {
    this.tone(659.25, 0.09, 'sine', 0.09, 0);
    this.tone(987.77, 0.15, 'triangle', 0.09, 0.06);
    this.playGuardBeat(heat);
    this.vibrate(14);
  }

  public playCaught(): void {
    this.tone(220, 0.12, 'sawtooth', 0.09, 0);
    this.tone(155, 0.18, 'sawtooth', 0.08, 0.09, 110);
    this.tone(110, 0.28, 'triangle', 0.08, 0.18);
    this.vibrate([35, 30, 50]);
  }

  public playCleared(): void {
    this.tone(440, 0.12, 'triangle', 0.09, 0);
    this.tone(554.37, 0.12, 'triangle', 0.09, 0.08);
    this.tone(659.25, 0.28, 'sine', 0.11, 0.16);
    this.vibrate([15, 25, 25]);
  }

  public playStamp(grade: Grade): void {
    this.tone(95, 0.14, 'triangle', 0.12, 0.04);
    if (grade === 'S' || grade === 'A') {
      this.tone(523.25, 0.14, 'sine', 0.09, 0.12);
      this.tone(659.25, 0.16, 'sine', 0.09, 0.18);
      this.tone(783.99, 0.28, 'triangle', 0.1, 0.24);
    } else {
      this.tone(392, 0.14, 'triangle', 0.08, 0.12);
      this.tone(493.88, 0.2, 'sine', 0.08, 0.18);
    }
  }

  public playNearMiss(): void {
    const now = Date.now();
    if (now - this.lastNearMiss < 1200) return;
    this.lastNearMiss = now;
    this.tone(92, 0.1, 'sine', 0.12, 0, 62);
    this.tone(1240, 0.04, 'triangle', 0.035, 0.03);
  }

  public playAlarm(): void {
    this.tone(220, 0.16, 'sawtooth', 0.04, 0, 176);
    this.tone(880, 0.06, 'square', 0.028, 0.02);
    this.tone(740, 0.08, 'square', 0.024, 0.14);
  }

  public playLevelUp(): void {
    this.tone(293.66, 0.14, 'triangle', 0.08, 0);
    this.tone(349.23, 0.14, 'triangle', 0.08, 0.1);
    this.tone(440, 0.16, 'triangle', 0.09, 0.2);
    this.tone(587.33, 0.34, 'sine', 0.12, 0.3);
  }

  public playAchievement(): void {
    this.tone(880, 0.1, 'sine', 0.08, 0);
    this.tone(1174.66, 0.14, 'sine', 0.08, 0.08);
    this.tone(1567.98, 0.26, 'sine', 0.09, 0.16);
  }

  public playUi(): void {
    this.tone(620, 0.035, 'triangle', 0.04);
  }
}

export const sound = new SoundEngine();
