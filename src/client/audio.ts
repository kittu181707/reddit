import type { Grade } from '../shared/types';

export type AudioMode = 'full' | 'sfx' | 'muted';

type Chord = {
  bass: number;
  fifth: number;
  pad: [number, number, number];
  arp: [number, number, number, number];
};

type MusicNodes = {
  padFilter: BiquadFilterNode;
  padBus: GainNode;
  bassBus: GainNode;
  pluckBus: GainNode;
  stabBus: GainNode;
  heartBus: GainNode;
  hatBus: GainNode;
  noiseBuffer: AudioBuffer;
  ambienceGain: GainNode;
  delay: DelayNode;
  delayWet: GainNode;
  delayFeedback: GainNode;
};

const STORAGE_KEY = 'vaultline:audio-mode';

// A minor heist loop: Am - F - Dm - E. Four bars of 16th notes.
const CHORDS: Chord[] = [
  {
    bass: 110,
    fifth: 164.81,
    pad: [220, 261.63, 329.63],
    arp: [440, 523.25, 659.25, 523.25],
  },
  {
    bass: 87.31,
    fifth: 130.81,
    pad: [174.61, 220, 261.63],
    arp: [349.23, 440, 523.25, 440],
  },
  {
    bass: 73.42,
    fifth: 110,
    pad: [146.83, 174.61, 220],
    arp: [293.66, 349.23, 440, 349.23],
  },
  {
    bass: 82.41,
    fifth: 123.47,
    pad: [164.81, 207.65, 246.94],
    arp: [329.63, 415.3, 493.88, 415.3],
  },
];

const PLUCK_STEPS = [0, 2, 3, 6, 8, 10, 11, 14];
const PLUCK_INDEX = [0, 1, 2, 3, 2, 3, 1, 2];
const BASS_STEPS = [0, 3, 6, 10, 12, 14];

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
        this.master.gain.value = this.modeValue === 'muted' ? 0.0001 : 0.85;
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

  private musicNote(
    destination: AudioNode,
    freq: number,
    start: number,
    duration: number,
    type: OscillatorType,
    gainValue: number,
    attack = 0.012,
    release = 0.12,
    detune = 0,
    pan = 0,
    slideTo?: number
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (slideTo !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, slideTo),
          start + duration
        );
      }
      if (detune !== 0) osc.detune.setValueAtTime(detune, start);

      const gain = ctx.createGain();
      const peak = Math.max(0.0002, gainValue);
      const attackEnd = start + Math.max(0.005, attack);
      const releaseStart = Math.max(
        attackEnd + 0.01,
        start + duration - release
      );
      const end = Math.max(releaseStart + 0.03, start + duration);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, attackEnd);
      gain.gain.setValueAtTime(peak, releaseStart);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);

      osc.connect(gain);
      if (pan !== 0) {
        const panner = ctx.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, pan));
        gain.connect(panner);
        panner.connect(destination);
      } else {
        gain.connect(destination);
      }
      osc.start(start);
      osc.stop(end + 0.03);
    } catch {
      // ignore WebAudio failures in restricted environments
    }
  }

  private noiseTick(start: number, gainValue: number, duration = 0.045): void {
    const ctx = this.ctx;
    const music = this.music;
    if (!ctx || !music) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = music.noiseBuffer;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.0002, gainValue), start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      src.connect(gain);
      gain.connect(music.hatBus);
      src.start(start);
      src.stop(start + duration + 0.02);
    } catch {
      // ignore WebAudio failures in restricted environments
    }
  }

  private buildMusic(ctx: AudioContext): void {
    if (!this.musicBus || this.music) return;

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 700;
    padFilter.Q.value = 0.6;
    const padBus = ctx.createGain();
    padBus.gain.value = 1;
    padBus.connect(padFilter);
    padFilter.connect(this.musicBus);

    const bassFilter = ctx.createBiquadFilter();
    bassFilter.type = 'lowpass';
    bassFilter.frequency.value = 320;
    const bassBus = ctx.createGain();
    bassBus.gain.value = 1;
    bassBus.connect(bassFilter);
    bassFilter.connect(this.musicBus);

    const pluckFilter = ctx.createBiquadFilter();
    pluckFilter.type = 'lowpass';
    pluckFilter.frequency.value = 2600;
    const pluckBus = ctx.createGain();
    pluckBus.gain.value = 1;
    pluckBus.connect(pluckFilter);
    pluckFilter.connect(this.musicBus);

    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.27;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.2;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.32;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1800;
    pluckFilter.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delay);
    delay.connect(delayWet);
    delayWet.connect(this.musicBus);

    const stabFilter = ctx.createBiquadFilter();
    stabFilter.type = 'lowpass';
    stabFilter.frequency.value = 1100;
    const stabBus = ctx.createGain();
    stabBus.gain.value = 1;
    stabBus.connect(stabFilter);
    stabFilter.connect(this.musicBus);

    const heartBus = ctx.createGain();
    heartBus.gain.value = 1;
    heartBus.connect(this.musicBus);

    const hatFilter = ctx.createBiquadFilter();
    hatFilter.type = 'highpass';
    hatFilter.frequency.value = 6500;
    const hatBus = ctx.createGain();
    hatBus.gain.value = 1;
    hatBus.connect(hatFilter);
    hatFilter.connect(this.musicBus);

    const bufferSize = Math.floor(ctx.sampleRate * 1.5);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 480;
    noiseFilter.Q.value = 0.4;
    const ambienceGain = ctx.createGain();
    ambienceGain.gain.value = 0.006;
    noise.connect(noiseFilter);
    noiseFilter.connect(ambienceGain);
    ambienceGain.connect(this.musicBus);
    noise.start();

    this.music = {
      padFilter,
      padBus,
      bassBus,
      pluckBus,
      stabBus,
      heartBus,
      hatBus,
      noiseBuffer,
      ambienceGain,
      delay,
      delayWet,
      delayFeedback,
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
    this.musicBus.gain.exponentialRampToValueAtTime(0.62, now + 1.4);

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

    this.smoothedTension += (this.tension - this.smoothedTension) * 0.06;
    const t = this.smoothedTension;

    music.padFilter.frequency.setTargetAtTime(520 + t * 1500, now, 0.3);
    music.ambienceGain.gain.setTargetAtTime(0.004 + t * 0.006, now, 0.5);

    while (this.nextNoteTime < now + 0.35) {
      this.scheduleStep(this.step, this.nextNoteTime, t);
      const bpm = 78 + t * 26;
      this.nextNoteTime += 60 / bpm / 4;
      this.step = (this.step + 1) % 64;
    }
  }

  private scheduleStep(step: number, time: number, tension: number): void {
    const music = this.music;
    if (!music) return;

    const chord = CHORDS[Math.floor(step / 16) % CHORDS.length]!;
    const local = step % 16;
    const bpm = 78 + tension * 26;
    const barDuration = (60 / bpm) * 4;

    // Slow, breathing pad chord on each bar.
    if (local === 0) {
      for (const note of chord.pad) {
        this.musicNote(
          music.padBus,
          note,
          time,
          barDuration * 0.96,
          'sawtooth',
          0.016,
          0.4,
          1,
          -7
        );
        this.musicNote(
          music.padBus,
          note,
          time,
          barDuration * 0.96,
          'sawtooth',
          0.012,
          0.55,
          1,
          7
        );
      }
      this.musicNote(
        music.bassBus,
        chord.bass / 2,
        time,
        barDuration * 0.8,
        'sine',
        0.1,
        0.04,
        0.5
      );
    }

    // Walking sub bass gives the loop its pulse.
    if (BASS_STEPS.includes(local)) {
      const freq =
        local === 10 ? chord.fifth : local === 6 ? chord.bass * 2 : chord.bass;
      const gain = local === 0 ? 0.15 : local === 14 ? 0.06 : 0.095;
      this.musicNote(
        music.bassBus,
        freq,
        time,
        local === 0 ? 0.42 : 0.2,
        'triangle',
        gain,
        0.008,
        0.12
      );
    }

    // Sparse plucked motif with stereo delay. It carries the melody from
    // the first bar so the score never settles into a flat drone.
    const pluckPos = PLUCK_STEPS.indexOf(local);
    if (pluckPos >= 0) {
      const base = chord.arp[PLUCK_INDEX[pluckPos]!]!;
      const freq =
        tension > 0.7 && (local === 11 || local === 14) ? base * 2 : base;
      this.musicNote(
        music.pluckBus,
        freq,
        time,
        0.24,
        'triangle',
        0.032 + tension * 0.04,
        0.006,
        0.16,
        0,
        pluckPos % 2 === 0 ? -0.22 : 0.22
      );
    }

    // Short chord stabs on the off-grid accents.
    if (local === 0 || local === 10) {
      for (const note of chord.pad) {
        this.musicNote(
          music.stabBus,
          note * 2,
          time,
          0.16,
          'sawtooth',
          0.008 + tension * 0.006,
          0.006,
          0.1
        );
      }
    }

    // Heartbeat only when the floor is genuinely dangerous.
    if (tension > 0.5 && (local === 0 || local === 8)) {
      const strength = (tension - 0.5) * 2;
      this.musicNote(
        music.heartBus,
        58,
        time,
        0.16,
        'sine',
        0.24 * strength,
        0.004,
        0.1,
        0,
        0,
        38
      );
      this.musicNote(
        music.heartBus,
        52,
        time + 0.17,
        0.12,
        'sine',
        0.16 * strength,
        0.004,
        0.08,
        0,
        0,
        36
      );
    }

    // Quiet hi-hat ticks keep time without turning into noise.
    if (local === 2 || local === 6 || local === 10 || local === 14) {
      this.noiseTick(time, 0.012 + tension * 0.018);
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
