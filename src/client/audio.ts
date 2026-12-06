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

  public playStep(): void {
    this.tone(240, 0.06, 'triangle', 0.08);
  }

  public playWait(): void {
    this.tone(175, 0.05, 'sine', 0.05);
  }

  public playVent(): void {
    this.tone(330, 0.09, 'sine', 0.08, 0);
    this.tone(520, 0.12, 'triangle', 0.07, 0.05);
  }

  public playLatch(): void {
    this.tone(420, 0.05, 'square', 0.05, 0);
    this.tone(720, 0.09, 'triangle', 0.08, 0.045);
  }

  public playLoot(): void {
    this.playLatch();
    this.tone(587.33, 0.11, 'sine', 0.1, 0.06);
    this.tone(880, 0.18, 'sine', 0.1, 0.13);
  }

  public playBonus(): void {
    this.tone(659.25, 0.09, 'sine', 0.09, 0);
    this.tone(987.77, 0.15, 'triangle', 0.09, 0.06);
  }

  public playCaught(): void {
    this.tone(180, 0.14, 'sawtooth', 0.09, 0);
    this.tone(125, 0.24, 'sawtooth', 0.08, 0.1);
  }

  public playCleared(): void {
    this.tone(440, 0.12, 'triangle', 0.09, 0);
    this.tone(554.37, 0.12, 'triangle', 0.09, 0.08);
    this.tone(659.25, 0.28, 'sine', 0.11, 0.16);
  }
}

export const sound = new SoundEngine();
