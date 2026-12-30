"use strict";
// Makes the small animated picture that Share sends. gifMaker(first frame's canvas) gives
// add(canvas, hundredths of a second) and finish(). Every frame shares one palette, taken
// from the canvas passed in, and only the part that changed is stored.
function gifMaker(sample) {
  const w = sample.width, h = sample.height, bytes = [];
  const pixels = c => c.getContext("2d").getImageData(0, 0, w, h).data;
  const bin = (d, i) => (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3;

  const sums = new Map(), look = pixels(sample);         // the 256 most common colors
  for (let i = 0; i < look.length; i += 4) {
    const k = bin(look, i), s = sums.get(k) || [0, 0, 0, 0];
    s[0]++; s[1] += look[i]; s[2] += look[i + 1]; s[3] += look[i + 2];
    sums.set(k, s);
  }
  const palette = [...sums.values()].sort((a, b) => b[0] - a[0]).slice(0, 256)
    .map(([n, r, g, b]) => [Math.round(r / n), Math.round(g / n), Math.round(b / n)]);
  while (palette.length < 256) palette.push([0, 0, 0]);
  const nearest = new Int16Array(1 << 15).fill(-1);
  const colorOf = (d, i) => {
    const k = bin(d, i);
    if (nearest[k] < 0) {
      let best = Infinity;
      palette.forEach(([r, g, b], n) => {
        const far = (r - d[i]) ** 2 + (g - d[i + 1]) ** 2 + (b - d[i + 2]) ** 2;
        if (far < best) { best = far; nearest[k] = n; }
      });
    }
    return nearest[k];
  };

  const word = n => bytes.push(n & 255, n >> 8 & 255);
  const table = new Uint16Array(1 << 20);                // (code, next color) -> longer code
  function squeeze(data) {                               // LZW, as the GIF format wants it
    const out = [];
    let hold = 0, held = 0, size = 9, next = 258;
    const put = code => {
      hold |= code << held; held += size;
      while (held >= 8) { out.push(hold & 255); hold >>>= 8; held -= 8; }
    };
    table.fill(0);
    put(256);
    let code = data[0];
    for (let i = 1; i < data.length; i++) {
      const key = code << 8 | data[i];
      if (table[key]) { code = table[key]; continue; }
      put(code);
      if (next < 4096) {
        if (next === 1 << size) size++;
        table[key] = next++;
      } else { put(256); table.fill(0); size = 9; next = 258; }
      code = data[i];
    }
    put(code);
    if (next === 1 << size && size < 12) size++;         // the reader has caught up by now
    put(257);
    if (held) out.push(hold & 255);
    bytes.push(8);
    for (let i = 0; i < out.length; i += 255) {
      const part = out.slice(i, i + 255);
      bytes.push(part.length, ...part);
    }
    bytes.push(0);
  }

  bytes.push(...[..."GIF89a"].map(c => c.charCodeAt(0)));
  word(w); word(h);
  bytes.push(0xf7, 0, 0, ...palette.flat());
  let before = null;
  return {
    add(canvas, delay) {
      const data = pixels(canvas), now = new Uint8Array(w * h);
      for (let n = 0; n < now.length; n++) now[n] = colorOf(data, n * 4);
      let x0 = 0, y0 = 0, x1 = w - 1, y1 = h - 1;
      if (before) {
        x0 = w; y0 = h; x1 = 0; y1 = 0;
        for (let y = 0, n = 0; y < h; y++)
          for (let x = 0; x < w; x++, n++)
            if (now[n] !== before[n]) {
              if (x < x0) x0 = x;
              if (x > x1) x1 = x;
              if (y < y0) y0 = y;
              y1 = y;
            }
        if (x1 < x0) x0 = y0 = x1 = y1 = 0;              // nothing moved: one pixel will do
      }
      before = now;
      const fw = x1 - x0 + 1, fh = y1 - y0 + 1, part = new Uint8Array(fw * fh);
      for (let y = 0; y < fh; y++)
        part.set(now.subarray((y0 + y) * w + x0, (y0 + y) * w + x0 + fw), y * fw);
      bytes.push(0x21, 0xf9, 4, 4); word(delay); bytes.push(0, 0);
      bytes.push(0x2c); word(x0); word(y0); word(fw); word(fh); bytes.push(0);
      squeeze(part);
    },
    finish() {                                           // no repeat: it rests on the last frame
      bytes.push(0x3b);
      return new Blob([new Uint8Array(bytes)], { type: "image/gif" });
    },
  };
}
