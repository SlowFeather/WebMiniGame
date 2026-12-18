export type Quality = 'auto' | 'eco' | 'high';

const profiles = {
  eco: { dpr: 1, pixels: 900000 },
  auto: { dpr: 1.75, pixels: 2400000 },
  high: { dpr: 2, pixels: 4000000 }
};

export class Resolution {
  private scale = 1;
  private samples = 0;
  private elapsed = 0;

  constructor(public quality: Quality) {}

  ratio(width: number, height: number, dpr: number): number {
    const budget = profiles[this.quality];
    return this.scale * Math.min(dpr, budget.dpr, Math.sqrt(budget.pixels / (width * height)),
      4096 / Math.max(width, height));
  }

  // Only sample consecutive draws. A slow first shader compile or a long idle gap is not sustained load.
  sample(seconds: number, targetFPS: number): boolean {
    if (this.quality !== 'auto' || seconds <= 0) return false;
    this.elapsed += seconds;
    if (++this.samples < 45) return false;
    const average = this.elapsed / this.samples;
    const budget = 1 / Math.min(60, targetFPS);
    const previous = this.scale;
    if (average > budget * 1.35) this.scale = Math.max(0.6, this.scale - 0.1);
    else if (average < budget * 1.08) this.scale = Math.min(1, this.scale + 0.05);
    this.resetSamples();
    return previous !== this.scale;
  }

  resetSamples(): void {
    this.elapsed = this.samples = 0;
  }
}
