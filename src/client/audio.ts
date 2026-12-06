import type { Grade } from '../shared/types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (Ctor) {
          this.ctx = new Ctor();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // ignore autoplay restriction errors
        });
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public vibrate(pattern: number | number[]): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // ignore unsupported platforms (e.g. iOS Safari)
    }
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    gainVal: number,
    delay = 0
  ): void {
    try {
      const ctx = this.ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // ignore WebAudio failures in restricted environments
    }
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
    this.tone(330, 0.09, 'sine', 0.08, 0);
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
    this.tone(155, 0.18, 'sawtooth', 0.08, 0.09);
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
    // Low rubber-stamp thud + harmonic stinger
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
}

export const sound = new SoundEngine();
