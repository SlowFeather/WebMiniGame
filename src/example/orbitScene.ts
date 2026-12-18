import { GameObject, Renderer, RenderContext, Script, ShapeRenderer } from '../engine';
import { bitmap, orbitArt, randomSource } from './orbitArt';

class PixelSprite extends Renderer {
  image!: HTMLCanvasElement;
  getTypeName() { return 'PixelSprite'; }
  getLocalBounds() {
    const { width, height } = this.image;
    return { x: -width / 2, y: -height / 2, width, height };
  }
  render(ctx: RenderContext): void {
    ctx.save();
    this.transform.applyTo(ctx);
    ctx.drawImage(this.image, -this.image.width / 2, -this.image.height / 2);
    ctx.restore();
  }
}

const routes = [
  { radius: 0.68, start: 3.62, speed: 0.23 },
  { radius: 0.68, start: 0.48, speed: 0.23 },
  { radius: 1, start: 2.25, speed: -0.14 },
  { radius: 1, start: -0.85, speed: -0.14 }
];

export class OrbitScene extends Script {
  private art = orbitArt();
  private stars: { object: GameObject; x: number; y: number; offset: number }[] = [];
  private ships: GameObject[] = [];
  private objects: GameObject[] = [];
  private time = 0;
  private width = 0;
  private height = 0;
  private rx = 0;
  private ry = 0;
  private tilt = 0;

  getTypeName() { return 'OrbitScene'; }
  start(): void {}

  private sprite(name: string, image: HTMLCanvasElement, layer: number) {
    const object = new GameObject(name);
    const sprite = object.addComponent(PixelSprite);
    sprite.layer = layer;
    sprite.image = image;
    return object;
  }

  onInit(): void {
    super.onInit();
    const random = randomSource(47);
    const colors = ['#303556', '#343e61', '#52618b', '#6988a7', '#acbbdd', '#fbccbb'];
    for (let i = 0; i < 1000; i++) {
      const object = i % 35 === 0 ? this.sprite('Beacon', this.art.star, 0) : new GameObject('Star');
      let offset = 0.5;
      if (object.name === 'Star') {
        const dot = object.addComponent(ShapeRenderer);
        const size = random();
        dot.width = dot.height = size > 0.974 ? 3 : size > 0.67 ? 2 : 1;
        offset = (dot.width % 2) / 2;
        dot.fillColor = colors[Math.floor(random() ** 2 * colors.length)];
      }
      this.stars.push({ object, x: random(), y: random(), offset });
    }
    const { ship, satellite, saucer } = this.art;
    this.ships = [ship, saucer, satellite, ship].map(image => this.sprite('Orbiter', image, 4));
  }

  resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    const portrait = height > width;
    this.rx = width * (portrait ? 0.41 : 0.405);
    this.ry = height * (portrait ? 0.385 : 0.38);
    this.tilt = portrait ? 0.09 : -0.105;
    const scale = Math.min(width / (portrait ? 510 : 635), height / 310);
    const unit = Math.min(3.6, Math.max(1.35, scale * 1.32));
    for (const object of this.objects) object.destroy();
    this.objects.length = 0;
    const place = (image: HTMLCanvasElement, x: number, y: number, size: number, layer = 2) => {
      const object = this.sprite('Scenery', image, layer);
      const w = image.width * size, h = image.height * size;
      object.transform.setPosition(Math.round(x * width - w / 2) + w / 2, Math.round(y * height - h / 2) + h / 2);
      object.transform.scale.set(size, size);
      this.objects.push(object);
    };
    this.stars.forEach(({ object, x, y, offset }, i) => {
      object.setActive(i < Math.min(1000, Math.max(240, width * height / 820)));
      object.transform.setPosition(Math.floor(x * width) + offset, Math.floor(y * height) + offset);
    });
    const tracks = bitmap(width, height, ctx => {
      ctx.translate(width / 2, height / 2);
      ctx.rotate(this.tilt);
      ctx.setLineDash([4, 8]);
      ctx.strokeStyle = '#475675';
      for (const radius of [0.68, 1]) {
        ctx.beginPath();
        ctx.ellipse(0, 0, radius * this.rx, radius * this.ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    });
    place(tracks, 0.5, 0.5, 1, 1);
    place(this.art.sun, 0.5, 0.5, scale * 1.1);
    place(this.art.ice, portrait ? 0.04 : 0.065, 0.945, unit * 1.14);
    place(this.art.iris, portrait ? 0.94 : 0.91, 0.145, unit * 0.72);
    const random = randomSource(8);
    for (const [x, y] of [[0.125, 0.29], [0.84, 0.8], [0.62, 0.075], [0.31, 0.82]]) {
      for (let i = 0; i < 4; i++) {
        place(this.art.asteroid, x + (random() - 0.5) * 0.11, y + (random() - 0.5) * 0.14,
          unit * (i ? 0.2 + random() * 0.4 : 1.12));
      }
    }
    this.ships.forEach(ship => ship.transform.scale.set(unit, unit));
    this.update(0);
  }

  reset(): void {
    this.time = 0;
    this.update(0);
  }

  update(dt: number): void {
    this.time += dt;
    const cos = Math.cos(this.tilt), sin = Math.sin(this.tilt);
    this.ships.forEach((ship, i) => {
      const { start, speed, radius } = routes[i];
      const angle = start + speed * this.time;
      const x = Math.cos(angle) * this.rx * radius;
      const y = Math.sin(angle) * this.ry * radius;
      ship.transform.setPosition(this.width / 2 + x * cos - y * sin, this.height / 2 + x * sin + y * cos);
      const heading = Math.atan2(this.ry * Math.cos(angle) * speed, -this.rx * Math.sin(angle) * speed);
      ship.transform.rotation = i === 1 ? 0 : i === 2 ? -22 : (heading + this.tilt) * 180 / Math.PI;
    });
  }
}
