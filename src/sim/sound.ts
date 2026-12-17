class SoundFX {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(freq: number, duration: number, type: OscillatorType, gainPeak: number, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playDropCrate() {
    this.tone(330, 0.14, "triangle", 0.06, 0);
    this.tone(440, 0.18, "triangle", 0.06, 0.08);
    this.tone(554.37, 0.24, "sine", 0.05, 0.16);
  }

  playDirectGift() {
    this.tone(523.25, 0.12, "sine", 0.05, 0);
    this.tone(659.25, 0.2, "sine", 0.05, 0.07);
  }

  playGlobalEvent() {
    this.tone(246.94, 0.22, "sawtooth", 0.03, 0);
    this.tone(220.0, 0.3, "triangle", 0.05, 0.14);
  }

  playCouncilShift() {
    this.tone(392.0, 0.16, "sine", 0.05, 0);
    this.tone(493.88, 0.16, "sine", 0.05, 0.1);
    this.tone(587.33, 0.28, "sine", 0.05, 0.2);
  }
}

export const soundFX = new SoundFX();
