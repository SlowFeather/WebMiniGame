const edgeColors = ['#d88c71', '#d8ad69', '#6daea6', '#897caf'];

export type DimensionShift = { from: number; to: number; progress: number };

export function drawDimensionTransition(
  ctx: CanvasRenderingContext2D, width: number, height: number,
  from: number, to: number, progress: number, animate = true
) {
  ctx.clearRect(0, 0, width, height);
  const t = Math.max(0, Math.min(1, progress));
  const veil = Math.sin(Math.PI * t);
  if (veil < 0.005 || to <= from) return;

  ctx.fillStyle = `rgba(255,239,208,${veil * 0.94})`;
  ctx.fillRect(0, 0, width, height);

  const cx = width * 0.5, cy = height * 0.49;
  const size = Math.min(width, height) * 0.19;
  const shape = animate ? t : 0.5;
  const ease = shape * shape * (3 - 2 * shape);
  const axisScale = Array.from({ length: to }, (_, axis) => axis < from ? 1 : ease);
  const vertices = Array.from({ length: 1 << to }, (_, index) => {
    const axis = Array.from({ length: to }, (_, bit) => index & (1 << bit) ? 1 : -1)
      .map((value, bit) => value * axisScale[bit]);
    const x = (axis[0] ?? 0) + (axis[2] ?? 0) * 0.36 + (axis[3] ?? 0) * 0.75;
    const y = (axis[1] ?? 0) - (axis[2] ?? 0) * 0.3 + (axis[3] ?? 0) * 0.62;
    return [cx + x * size, cy + y * size] as const;
  });

  ctx.save();
  ctx.lineCap = 'round';
  for (let bit = 0; bit < to; bit++) {
    ctx.beginPath();
    for (let i = 0; i < vertices.length; i++) {
      if (i & (1 << bit)) continue;
      const a = vertices[i], b = vertices[i | (1 << bit)];
      ctx.moveTo(...a);
      ctx.lineTo(...b);
    }
    ctx.strokeStyle = edgeColors[bit];
    ctx.globalAlpha = veil * (bit < from ? 0.8 : 0.45 + ease * 0.45);
    ctx.lineWidth = bit === to - 1 ? 2.2 : 1.55;
    ctx.shadowColor = edgeColors[bit];
    ctx.shadowBlur = 13;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#fff8e6';
    ctx.globalAlpha *= 0.68;
    ctx.lineWidth = 0.65;
    ctx.stroke();
  }

  for (let i = 0; i < vertices.length; i++) {
    const [x, y] = vertices[i];
    const radius = i === 0 ? 3.1 : 1.8;
    const color = i === 0 ? '#fff8e6' : edgeColors[(Math.log2(i & -i) | 0) % to];
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.globalAlpha = veil * 0.86;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.fill();
  }
  ctx.restore();
}
