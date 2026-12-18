// Small, nearest-neighbour textures generated once, independent of the game loop.
export function bitmap(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  paint(image.getContext('2d')!);
  return image;
}

export function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const sunset = ['#fff5b8', '#ffdc89', '#ffa465', '#fb775f', '#e14e63', '#ae3969', '#792f6a', '#50255d', '#30204e', '#1b193e'];
const ice = ['#dcffea', '#8effee', '#48dcd7', '#20afc0', '#1987a9', '#176189', '#22416b', '#212851', '#181939', '#14122b'];
const iris = ['#f6d9ff', '#d6acff', '#b285ee', '#895cd7', '#6843ae', '#4b3385', '#352866', '#251d50', '#19193b', '#14122b'];

function planet(colors: string[], radius: number, rings = false) {
  const random = randomSource(76);
  const w = rings ? radius * 2.16 : radius;
  return bitmap(Math.ceil(w * 2 + 2), radius * 2 + 2, ctx => {
    for (let row = 0; row < ctx.canvas.height; row++) {
      for (let col = 0; col < ctx.canvas.width; col++) {
        const x = (col - w - 1) / radius;
        const y = (row - radius - 1) / radius;
        const u = x * 0.957 - y * 0.29;
        const v = y * 0.957 + x * 0.29;
        const d = x * x + y * y;
        const ring = Math.hypot(u, v * 4.7);
        let color: string | undefined;
        if (d <= 1) {
          const z = Math.sqrt(1 - d);
          const latitude = v - z * 0.19 + Math.sin(u * 7 + v * 12) * 0.017;
          const bands = Math.sin(latitude * 33) * 0.52 + Math.sin(latitude * 84 + u) * 0.24
            + Math.sin(latitude * 12 - 1) * 0.8 + Math.sin(latitude * 148 + u * 6) * 0.22;
          const sun = -x * 0.68 - y * 0.67 + z * 0.32;
          let shade = 3.8 - sun * 2.9 + bands + (random() - 0.5) * 0.48;
          if (sun < 0.04) shade += 2.4;
          if (rings && v > z * 0.22 + 0.05 && v < z * 0.22 + 0.22) shade += 2;
          if (d > 0.942) shade = sun > 0 ? 0 : 5;
          color = colors[Math.max(0, Math.min(9, Math.floor(shade)))];
        }
        if (rings && (d > 1 || v > 0) && ring < 2.12 && ring > 1.26) {
          const shadow = u > 0.75 && v < -0.08;
          const palette = shadow
            ? ['#754a91', '#553678', '#32265b', '#251b45']
            : ['#fff5ca', '#ffd793', '#e68d78', '#a65375'];
          if (ring > 2.08 || ring < 1.29) color = palette[2];
          else if (ring > 1.89 && ring < 2.03) color = palette[ring > 2 ? 0 : 2];
          else if (ring > 1.4 && ring < 1.84) {
            const stripe = Math.sin(ring * 76) + Math.sin(ring * 39) + random() * 0.48;
            color = palette[ring > 1.81 || ring < 1.44 ? 0 : stripe > 1 ? 2 : stripe < -0.7 ? 0 : 1];
          } else if (ring < 1.37 || random() < 0.12) color = palette[3];
        }
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(col, row, 1, 1);
        }
      }
    }
  });
}

const palette: Record<string, string> = {
  X: '#10132d', W: '#fffbed', s: '#b5cfe4', m: '#667eac', b: '#303e76',
  R: '#ed504c', r: '#9c2f54', O: '#ff963d', Y: '#ffe884', L: '#a3ffec',
  T: '#2dd3da', t: '#307daa', P: '#a27af2', p: '#6e53ad'
};

function pixels(rows: string[]) {
  // Keep opaque texels away from the antialiased edge of a rotated drawImage.
  return bitmap(Math.max(...rows.map(row => row.length)) + 2, rows.length + 2, ctx => {
    rows.forEach((row, y) => [...row].forEach((code, x) => {
      if (!palette[code]) return;
      ctx.fillStyle = palette[code];
      ctx.fillRect(x + 1, y + 1, 1, 1);
    }));
  });
}

export function orbitArt() {
  const ship = pixels([
    '         XX', '         XRX', '         XRRX', '         XWRRX',
    '        XXsWWsXXXXX', '        XmmsWWWWWWWXXX', '      XXXbWsWWWXLLtXWWXXX',
    '    OOXmbbWsWWWXTTtXWWWWRXX', ' OOYYOXmbbWsWWWWXXXWWWRRRRX',
    'OYYWWYXmbbWWWWWWWWWsssrrrXX', '  OYYOXmbbWsssssssssmmXXX',
    '    OOXmbbmmsWWssmmXXX', '      XXXbmsWWmXXXX', '        XXmRRX',
    '         XrrX', '         XrX', '         XX'
  ]);
  const satellite = pixels([
    '            X', '           XYX', '            X',
    '          XXXXX', '         XWsWWsX', ' XXXXXX  XsWWsmX  XXXXXX',
    'XLTTtTtXXmWWWWsmXXLTTtTtX', 'XTttbtbXXmWOOOsmXXTttbtbX',
    'XLLTtTtssmWOYOsmssLLTtTtX', 'XTttbtbXXmWOOOsmXXTttbtbX',
    'XttbtbtXXbssssmbXXttbtbtX', ' XXXXXX  XmbbbmX  XXXXXX',
    '          XsmmX', '         XWWWWWX', '        XssmmmmsX', '         XXXXXXX'
  ]);
  const saucer = pixels([
    '          XXX', '        XXLTTXX', '       XLWLLTTtX', '      XLWLLTTTttX',
    '     XXLLTTTttttXX', '   XXssWWWWWWWWWssXX', ' XXWWWWsssssssssWWWWXX',
    'XssPPpPPpPPpPPpPPpPPssX', 'XmbbYYbbYYbbbYYbbYYbbmX', ' XXmbbbbbbbbbbbbbbbmXX',
    '   XXXssmmmmmmmssXXX', '      XXXTTTTTXXX', '         XLLLX', '          XTX'
  ]);
  const asteroid = pixels([
    '     XXXXXX', '   XXsWssmmXX', '  XssmmmsmmmbX', ' XsmmmbbmmmmmbX', ' XsmmmbbsmbbmbX',
    'XsmmsmmmmbbbbXX', 'XsmmmmmmbbbbpbX', 'XmmmmmbbbpbppbX', ' XmbbbmbbppbbX',
    ' XbmmmbbppbbbX', '  XXbbbbbbbXX', '    XXXXXXX'
  ]);
  const star = pixels(['   s', '   s', '  sWs', 'ssWWWss', '  sWs', '   s', '   s']);
  return { ship, satellite, saucer, asteroid, star, sun: planet(sunset, 56, true), ice: planet(ice, 36), iris: planet(iris, 24) };
}
