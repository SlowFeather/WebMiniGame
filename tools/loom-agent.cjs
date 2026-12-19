// Infer each orientation from the neighboring thread ends; no seed or generated answer is needed.
module.exports = function solve({ width: n, loom: { fixed } }, { spools }) {
  const rotate = v => (v << 1 & 15) | (v >> 3);
  const graph = spools.map((_, i) => [
    i % n === n - 1 ? -1 : i + 1, i + n >= n * n ? -1 : i + n, i % n ? i - 1 : -1, i - n
  ]);
  const options = spools.map((v, i) => {
    const domain = [v];
    if (!fixed.includes(i)) for (let u = rotate(v); u !== v; u = rotate(u)) domain.push(u);
    return domain;
  });
  let attempts = 0;
  function infer(domains) {
    if (++attempts > 40000) throw Error('Thread solver exceeded branch budget');
    let changed;
    do {
      changed = false;
      for (const [i, domain] of domains.entries()) {
        const valid = domain.filter(v => graph[i].every((j, d) => {
          const pin = !!(v & (1 << d));
          return j < 0 ? !pin : domains[j].some(u => !!(u & (1 << (d ^ 2))) === pin);
        }));
        if (!valid.length) return;
        if (valid.length !== domain.length) { domains[i] = valid; changed = true; }
      }
    } while (changed);
    const seen = new Set([0]);
    for (const i of seen) graph[i].forEach((j, d) => {
      if (j >= 0 && domains[i].some(v => v & (1 << d))) seen.add(j);
    });
    if (seen.size !== domains.length) return;
    let next = -1;
    domains.forEach((a, i) => {
      if (a.length > 1 && (next === -1 || domains[next].length > a.length)) next = i;
    });
    if (next < 0) return domains.map(a => a[0]);
    for (const v of domains[next]) {
      const draft = domains.slice();
      draft[next] = [v];
      const result = infer(draft);
      if (result) return result;
    }
  }
  const answer = infer(options);
  if (!answer) throw Error('Unsolvable thread network');
  const commands = [];
  spools.forEach((tile, i) => {
    while (tile !== answer[i]) { commands.push(i); tile = rotate(tile); }
  });
  return commands;
};
