import type { Cue } from './levels';

export class Sound {
  private ctx?: AudioContext;
  private level?: GainNode;
  private index = 0;
  private voices = 0;
  private last = -Infinity;
  private enabled = true;
  unlock() {
    if (!this.enabled || typeof AudioContext === 'undefined') return;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.level = this.ctx.createGain();
      this.level.gain.value = 0.19;
      this.level.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
  }
  enable(enabled: boolean) {
    this.enabled = enabled;
    if (this.ctx && this.level) this.level.gain.setTargetAtTime(enabled ? 0.19 : 0, this.ctx.currentTime, 0.03);
  }
  private note(pitch: number, when: number, length: number, volume: number) {
    const ctx = this.ctx;
    if (!ctx || !this.level || !this.enabled || this.voices >= 18) return;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    const time = ctx.currentTime + when;
    osc.type = 'sine';
    osc.frequency.value = 220 * 2 ** (pitch / 12);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.019);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
    osc.connect(gain); gain.connect(this.level);
    osc.start(time); osc.stop(time + length + 0.03);
    this.voices++;
    osc.onended = () => { osc.disconnect(); gain.disconnect(); this.voices--; };
  }
  cue = (event: Cue) => {
    let notes: number[];
    if (event.startsWith('chime:')) {
      const pitch = Number(event.slice(6));
      notes = [pitch, pitch + 7];
    } else {
      const cues: Record<Exclude<Cue, `chime:${number}`>, number[]> = {
        miss: [-10, -13], step: [7], pulse: [0, 7, 12], clear: [7, 12, 14, 19, 21],
        retry: [7, 5, 0], take: [14, 21], choice: [0, 14, 16, 23]
      };
      notes = cues[event as keyof typeof cues];
    }
    notes.forEach((v, i) => this.note(v, i * 0.109, event === 'step' ? 0.22 : 1.74, event === 'step' ? 0.27 : 0.62));
  };
  music(chapter: number) {
    if (!this.ctx || !this.enabled || this.ctx.currentTime - this.last < 1.33) return;
    this.last = this.ctx.currentTime;
    const step = this.index++ % 16;
    const base = [-12, -8, -15, -17][(chapter + (step >> 2)) % 4];
    this.note(base, 0, 4.8, 0.32);
    this.note(base + [12, 19, 26, 16][step % 4], 0.22, 3.2, 0.17);
    if (step % 3 === 1) this.note(base + 28, 0.8, 2.5, 0.13);
  }
}
