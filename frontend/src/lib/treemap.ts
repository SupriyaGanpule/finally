// Squarified treemap (Bruls, Huizing & van Wijk). Rectangles are in the container's units.

export interface TreemapInput<T> {
  value: number;
  data: T;
}

export interface TreemapRect<T> {
  x: number;
  y: number;
  w: number;
  h: number;
  value: number;
  data: T;
}

/** Worst aspect ratio of a row of areas laid along a side of the given length. */
function worst(row: number[], side: number): number {
  const sum = row.reduce((a, b) => a + b, 0);
  const max = Math.max(...row);
  const min = Math.min(...row);
  const s2 = side * side;
  return Math.max((s2 * max) / (sum * sum), (sum * sum) / (s2 * min));
}

export function squarify<T>(items: TreemapInput<T>[], width: number, height: number): TreemapRect<T>[] {
  const valid = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const total = valid.reduce((s, i) => s + i.value, 0);
  if (!valid.length || width <= 0 || height <= 0 || total <= 0) return [];

  const scale = (width * height) / total;
  const areas = valid.map((i) => i.value * scale);
  const out: TreemapRect<T>[] = [];
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;
  let idx = 0;

  while (idx < areas.length) {
    const side = Math.min(w, h);
    const row = [areas[idx]];
    let next = idx + 1;
    while (next < areas.length && worst([...row, areas[next]], side) <= worst(row, side)) {
      row.push(areas[next]);
      next++;
    }
    const rowSum = row.reduce((a, b) => a + b, 0);
    if (w >= h) {
      // Vertical strip on the left.
      const stripW = rowSum / h;
      let cy = y;
      row.forEach((a, k) => {
        const ch = a / stripW;
        out.push({ x, y: cy, w: stripW, h: ch, value: valid[idx + k].value, data: valid[idx + k].data });
        cy += ch;
      });
      x += stripW;
      w -= stripW;
    } else {
      // Horizontal strip on top.
      const stripH = rowSum / w;
      let cx = x;
      row.forEach((a, k) => {
        const cw = a / stripH;
        out.push({ x: cx, y, w: cw, h: stripH, value: valid[idx + k].value, data: valid[idx + k].data });
        cx += cw;
      });
      y += stripH;
      h -= stripH;
    }
    idx = next;
  }
  return out;
}
