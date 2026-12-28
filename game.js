"use strict";
// Griddle in the browser: a port of the App and Game classes in griddle_v8.py.

const R = GRIDDLE.rules;
const W = 1440, H = 810, SIZE = 4, CELL = 120, CAKE = 116;
const PAN_X = 720, PAN_Y = 421, PAN_R = 334;
const BOARD_X = PAN_X - CELL * SIZE / 2, BOARD_Y = PAN_Y - CELL * SIZE / 2;
const DIAL = [166, 134], ORDER = [34, 264, 264, 366], CHECK = [1138, 24, 272, 578];
const CARD = [985, 45, 405, 710], FAR_Y = 380, NEAR_Y = 470;
const ESPRESSO = [62, 36, 28], BROWN = [134, 92, 62], CREAM = [242, 230, 209],
  PAPER = [250, 242, 224], WHITE = [255, 255, 255], RED = [207, 62, 52],
  DEEP_RED = [142, 36, 38], BLUSH = [240, 178, 160], TEAL = [62, 146, 138],
  DEEP_TEAL = [30, 92, 92], MINT = [174, 208, 188], BUTTER = [246, 212, 122];
const INK = [43, 24, 38], FLASH_YELLOW = [255, 214, 74], PIX = 3;
const FLIP_TIME = 0.55, SMOKE_TIME = 2.6, SUNRISE = 40, SMOKE_PUFFS = 26, SMOKE_ALPHA = 75;
const SKY = [[[112, 138, 150], [206, 164, 146], [240, 186, 138]],
             [[146, 190, 184], [224, 222, 198], [248, 220, 172]]];
const NIGHT_SKY = [[[20, 24, 42], [36, 39, 62], [62, 57, 78]],
                   [[20, 28, 48], [33, 45, 71], [62, 74, 98]]];
const PIXEL_FONT = {};
for (const [ch, rows] of Object.entries({
  T: "#####/..#../..#../..#../..#../..#../..#..", I: "#####/..#../..#../..#../..#../..#../#####",
  M: "#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#", E: "#####/#..../#..../####./#..../#..../#####",
  O: ".###./#...#/#...#/#...#/#...#/#...#/.###.", U: "#...#/#...#/#...#/#...#/#...#/#...#/.###.",
  H: "#...#/#...#/#...#/#####/#...#/#...#/#...#", ".": "...../...../...../...../...../.##../.##..",
  0: ".###./#...#/#..##/#.#.#/##..#/#...#/.###.", 1: "..#../.##../..#../..#../..#../..#../.###.",
  2: ".###./#...#/....#/...#./..#../.#.../#####", 3: "#####/...#./..#../...#./....#/#...#/.###.",
  "?": ".###./#...#/....#/...#./..#../...../..#..", " ": "...../...../...../...../...../...../.....",
})) PIXEL_FONT[ch] = rows.split("/");

// ------------------------------------------------------------------ game logic
const range = n => Array.from({ length: n }, (_, i) => i);
const randInt = n => Math.floor(Math.random() * n);
const uniform = (a, b) => a + Math.random() * (b - a);

function neighbors(i) {
  const r = Math.floor(i / SIZE), c = i % SIZE, out = [];
  for (let y = Math.max(r - 1, 0); y < Math.min(r + 2, SIZE); y++)
    for (let x = Math.max(c - 1, 0); x < Math.min(c + 2, SIZE); x++)
      if (y !== r || x !== c) out.push(y * SIZE + x);
  return out;
}

function points(word) {
  const n = word.length;
  if (n < R.MIN_LETTERS) return 0;
  if (n <= 4) return 10;
  return { 5: 20, 6: 30, 7: 50 }[n] || 100 + 10 * (n - 8);
}

class Game {
  constructor(words, removed) {
    this.words = words;
    this.removed = removed;
    this.prefixes = new Set();
    for (const w of words)
      for (let n = 1; n <= w.length; n++) this.prefixes.add(w.slice(0, n));
    this.board = []; this.solutions = new Set();
    this.found = []; this.score = 0; this.stack = 0;
  }

  newBoard() {
    let best = null;
    for (let tries = 0; tries < 200; tries++) {
      const dice = [...R.DICE];
      for (let i = dice.length - 1; i > 0; i--) {
        const j = randInt(i + 1);
        [dice[i], dice[j]] = [dice[j], dice[i]];
      }
      this.board = dice.map(d => { const f = d[randInt(d.length)]; return f === "Q" ? "QU" : f; });
      const solutions = this.solve();
      if (!best || solutions.size > best[1].size) best = [this.board, solutions];
      if (solutions.size >= R.MIN_WORDS) break;
    }
    [this.board, this.solutions] = best;
    this.found = []; this.score = 0; this.stack = 0;
  }

  solve() {
    const result = new Set(), used = new Set();
    const walk = (i, text) => {
      text += this.board[i];
      if (!this.prefixes.has(text)) return;
      if (this.words.has(text)) result.add(text);
      used.add(i);
      for (const j of neighbors(i)) if (!used.has(j)) walk(j, text);
      used.delete(i);
    };
    range(SIZE * SIZE).forEach(i => walk(i, ""));
    return result;
  }

  findPath(word) {
    const walk = (i, rest, path) => {
      if (!rest.startsWith(this.board[i])) return null;
      path = [...path, i];
      rest = rest.slice(this.board[i].length);
      if (!rest) return path;
      for (const j of neighbors(i))
        if (!path.includes(j)) { const got = walk(j, rest, path); if (got) return got; }
      return null;
    };
    for (let i = 0; i < SIZE * SIZE; i++) { const got = walk(i, word, []); if (got) return got; }
    return null;
  }

  wordFor(path) { return path.map(i => this.board[i]).join(""); }

  submit(word) {
    if (this.removed.has(word)) return ["removed", 0];
    if (word.length < R.MIN_LETTERS) return ["short", 0];
    if (this.found.includes(word)) return ["used", 0];
    if (!this.solutions.has(word)) return [this.words.has(word) ? "apart" : "invalid", 0];
    this.found.push(word);
    this.score += points(word);
    const total = this.stack + Math.floor(points(word) / R.PANCAKE_POINTS);
    this.stack = total % R.STACK_SIZE;
    return ["ok", Math.floor(total / R.STACK_SIZE)];
  }
}

// ----------------------------------------------------------------------- sound
const Sounds = {
  muted: false, bank: {}, loop: null, context: null,
  async load() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;                                    // play silently
    this.context = new Context();
    await Promise.all(GRIDDLE.sounds.map(async name => {
      try {
        const data = await (await fetch(`assets/sounds/${name}.wav`)).arrayBuffer();
        this.bank[name] = await new Promise((ok, no) => this.context.decodeAudioData(data, ok, no));
      } catch (e) { console.warn("No sound:", name, e); }
    }));
  },
  // browsers only allow sound after the player has touched or typed something
  wake() { if (this.context && this.context.state !== "running") this.context.resume(); },
  source(name) {
    const node = this.context.createBufferSource();
    node.buffer = this.bank[name];
    node.connect(this.context.destination);
    return node;
  },
  play(name) { if (!this.muted && this.bank[name]) this.source(name).start(); },
  sizzle(on) {
    on = on && !this.muted && !!this.bank.sizzle;
    if (on && !this.loop) { this.loop = this.source("sizzle"); this.loop.loop = true; this.loop.start(); }
    else if (!on && this.loop) { this.loop.stop(); this.loop = null; }
  },
};

// -------------------------------------------------------------------- pictures
const arts = {};
const BIG = ["stove", "far", "near", "far_dawn", "near_dawn", "card", "title"];

function loadImage(src) {
  return new Promise((ok, no) => {
    const image = new Image();
    image.onload = () => ok(image);
    image.onerror = () => no(new Error("Could not load " + src));
    image.src = src;
  });
}

// The large scenes are files of their own; everything small is cut from one sheet.
function loadArt(dark) {
  const mode = dark ? "night" : "day";
  if (!arts[mode]) {
    arts[mode] = Promise.all([...BIG, "sprites"].map(n => loadImage(`assets/art/${mode}/${n}.webp`)))
      .then(images => {
        const sheet = images.pop();
        const art = Object.fromEntries(BIG.map((n, i) => [n, images[i]]));
        for (const [name, [x, y, w, h]] of Object.entries(GRIDDLE.sprites[mode])) {
          const cut = document.createElement("canvas");
          cut.width = w; cut.height = h;
          cut.getContext("2d").drawImage(sheet, x, y, w, h, 0, 0, w, h);
          art[name] = cut;
        }
        return art;
      });
    arts[mode].catch(() => delete arts[mode]);
  }
  return arts[mode];
}

// ------------------------------------------------------------- drawing toolkit
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const mix = (a, b, t) => {
  t = Math.max(0, Math.min(1, t));
  return a.map((x, i) => Math.floor(x + (b[i] - x) * t));
};
const fontFor = (size, bold) => `${bold ? 700 : 500} ${size}px Poppins, sans-serif`;
const PHONETIC = '17px "Segoe UI", "Lucida Sans Unicode", "DejaVu Sans", sans-serif';

function width(value, size, bold = true) {
  ctx.font = fontFor(size, bold);
  return ctx.measureText(value).width;
}

function picture(image, x, y, alpha = 255, w = image.width, h = image.height) {
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha / 255));
  ctx.drawImage(image, x, y, w, h);
  ctx.globalAlpha = 1;
}

function rect(color, x, y, w, h, alpha = 255) {
  ctx.fillStyle = css(color, Math.max(0, Math.min(1, alpha / 255)));
  ctx.fillRect(x, y, w, h);
}

function round(color, x, y, w, h, r) {
  ctx.fillStyle = css(color);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.fill();
}

// A pancake letter with its halo, sized by the true height of its capitals.
const letters = new Map();
function letterImage(face, color, halo) {
  const key = face + color + halo;
  if (!letters.has(key)) {
    const square = CAKE + 24, scale = 2, c = document.createElement("canvas");
    c.width = c.height = square * scale;
    const g = c.getContext("2d");
    g.scale(scale, scale);
    const font = s => `${s}px GriddleLetters, Poppins, sans-serif`;
    g.font = font(100);
    const cap = g.measureText("H").actualBoundingBoxAscent;
    let size = Math.round(100 * R.LETTER_TALL * (face.length > 1 ? 0.6 : 1) / cap);
    g.font = font(size);
    let box = g.measureText(face);
    const wide = box.actualBoundingBoxLeft + box.actualBoundingBoxRight;
    if (wide > 84) size = Math.floor(size * 84 / wide);
    g.font = font(size);
    box = g.measureText(face);
    const x = square / 2 + (box.actualBoundingBoxLeft - box.actualBoundingBoxRight) / 2;
    const y = square / 2 + g.measureText("H").actualBoundingBoxAscent / 2;
    g.fillStyle = css(halo);
    for (let k = 0; k < 16; k++) {
      const a = k * Math.PI / 8;
      g.fillText(face, x + 4 * Math.cos(a), y + 4 * Math.sin(a));
    }
    g.fillStyle = css(color);
    g.fillText(face, x, y);
    letters.set(key, c);
  }
  return letters.get(key);
}

// The time out face: the player's own "raised eyebrow" emoji, turned into pixel art.
let faceArt = null;
function timeoutFace() {
  if (faceArt) return faceArt;
  const size = 60;
  const big = document.createElement("canvas");
  big.width = big.height = 160;
  const g = big.getContext("2d", { willReadFrequently: true });
  g.font = '128px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("\u{1F928}", 80, 86);
  const data = g.getImageData(0, 0, 160, 160).data;
  let x0 = 160, y0 = 160, x1 = 0, y1 = 0;
  for (let y = 0; y < 160; y++)
    for (let x = 0; x < 160; x++)
      if (data[(y * 160 + x) * 4 + 3] > 128) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
  const small = document.createElement("canvas");
  small.width = small.height = size;
  const s = small.getContext("2d", { willReadFrequently: true });
  if (x1 > x0) s.drawImage(big, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0, 0, size, size);
  const image = s.getImageData(0, 0, size, size), p = image.data;
  for (let i = 0; i < p.length; i += 4) {
    for (let k = 0; k < 3; k++) p[i + k] = Math.min(255, Math.floor(p[i + k] / 20) * 20 + 10);
    p[i + 3] = p[i + 3] > 128 ? 255 : 0;
  }
  s.putImageData(image, 0, 0);
  faceArt = small;
  return small;
}

// ---------------------------------------------------------------------- the app
const center = i => [BOARD_X + (i % SIZE) * CELL + CELL / 2, BOARD_Y + Math.floor(i / SIZE) * CELL + CELL / 2];

const App = {
  now: () => performance.now() / 1000,
  settings: { muted: false, soft_flash: false, dark: false },
  state: "menu", page: "main", mouse: [-1, -1], buttons: [], wordSpots: [],
  art: null, game: null, defs: {}, opened: 0,

  loadSettings() {
    this.settings.soft_flash = matchMedia("(prefers-reduced-motion: reduce)").matches;
    try {
      const saved = JSON.parse(localStorage.getItem("griddle_settings") || "{}");
      for (const k in this.settings) if (k in saved) this.settings[k] = !!saved[k];
    } catch (e) { /* private browsing: keep the defaults */ }
  },

  resetRound() {
    Object.assign(this, {
      path: [], typed: "", dragging: false, lastXY: [0, 0], note: null, deadline: 0,
      flips: new Map(), timeoutAt: null, bonusAt: null, bonusSeconds: 0, smoke: [],
      lastTick: null, shown: 0, queued: 0, nextDrop: 0, droppedAt: 0, clearAt: null,
    });
  },

  // ---- round control
  startRound() {
    this.resetRound();
    this.game.newBoard();
    this.deadline = this.now() + R.START_SECONDS;
    this.state = "playing";
    Sounds.play("click");
    Sounds.sizzle(true);
  },
  showMenu() {
    this.resetRound();
    this.state = "menu"; this.page = "main";
    Sounds.sizzle(false);
    Sounds.play("click");
  },
  openPage(page) { this.page = page; Sounds.play("click"); },
  async toggle(name) {
    this.settings[name] = !this.settings[name];
    Sounds.muted = this.settings.muted;
    if (Sounds.muted) Sounds.sizzle(false);
    Sounds.play("click");
    try { localStorage.setItem("griddle_settings", JSON.stringify(this.settings)); } catch (e) { /* ok */ }
    if (name === "dark") {
      const dark = this.settings.dark;
      try {
        const art = await loadArt(dark);
        if (dark !== this.settings.dark) return;
        this.art = art; this.dark = dark;
        this.opened = this.now();                    // watch the sun or moon come up
      } catch (e) { console.warn(e); this.settings.dark = this.dark; }
    }
  },
  canFullscreen() { return !!document.documentElement.requestFullscreen; },
  toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (this.canFullscreen()) document.documentElement.requestFullscreen().catch(() => {});
  },
  secondsLeft() { return Math.max(0, this.deadline - this.now()); },
  timedOut() { return this.timeoutAt !== null && this.now() - this.timeoutAt < R.TIMEOUT_SECONDS; },
  canPlay() { return this.state === "playing" && this.secondsLeft() > 0 && !this.timedOut(); },
  burn() {
    const left = this.secondsLeft();
    if (left >= R.BURN_SECONDS) return 0;
    return Math.min(5, 1 + Math.floor((R.BURN_SECONDS - left) / R.BURN_SECONDS * 5));
  },

  enterWord(word, path) {
    if (!this.canPlay()) return;
    const now = this.now(), oldBurn = this.burn();
    const [status, filled] = this.game.submit(word);
    if (status === "removed") {
      Object.assign(this, { timeoutAt: now, path: [], typed: "", dragging: false, note: null });
      Sounds.play("bang");
      return;
    }
    const gained = points(word);
    const [message, color] = {
      ok: [`${word}  +${gained}`, MINT],
      used: [`${word} already found`, BUTTER],
      short: ["3 letters minimum", BLUSH],
      invalid: [`${word} is not a valid word`, BLUSH],
      apart: [`${word} is not connected`, BLUSH],
    }[status];
    this.note = [message, color, now + 1];
    if (status !== "ok") { Sounds.play("bad"); return; }
    Sounds.play("word");
    Sounds.play("flip");
    this.queued += Math.floor(gained / R.PANCAKE_POINTS);
    path.forEach((i, n) => this.flips.set(i, [now + n * 0.06, oldBurn, false]));
    if (filled) {
      this.deadline += R.STACK_BONUS * filled;
      this.bonusAt = now; this.bonusSeconds = R.STACK_BONUS * filled;
      if (oldBurn)                                     // saved! everything flips over
        for (let i = 0; i < SIZE * SIZE; i++)
          this.flips.set(i, [now + (Math.floor(i / SIZE) + i % SIZE) * 0.05, oldBurn, true]);
    }
  },

  update() {
    const now = this.now();
    if (this.state !== "playing") return;
    for (const [i, f] of this.flips) if (now >= f[0] + FLIP_TIME) this.flips.delete(i);
    if (this.note && now > this.note[2]) this.note = null;
    if (this.clearAt !== null) {
      if (now > this.clearAt + 0.55) { this.shown = 0; this.clearAt = null; }
    } else if (this.queued && now >= this.nextDrop) {
      this.queued--; this.shown++;
      this.droppedAt = now; this.nextDrop = now + 0.08;
      Sounds.play("plop");
      if (this.shown === R.STACK_SIZE) { this.clearAt = now + 0.12; Sounds.play("stack"); }
    }
    const left = this.secondsLeft(), burn = this.burn();
    if (burn) {
      if (Math.random() < burn * 0.015) {
        const [x, y] = center(randInt(SIZE * SIZE));
        this.smoke.push([x + randInt(61) - 30, y - 20, now, uniform(-14, 14)]);
      }
      if (Math.floor(left) !== this.lastTick) { this.lastTick = Math.floor(left); Sounds.play("tick"); }
    }
    this.smoke = this.smoke.filter(p => now - p[2] < SMOKE_TIME);
    if (left <= 0) {
      Object.assign(this, { state: "over", path: [], typed: "", dragging: false, timeoutAt: null });
      Sounds.sizzle(false);
      Sounds.play("over");
    }
  },

  // ---- input
  cellAt(x, y) {
    for (let i = 0; i < SIZE * SIZE; i++) {
      const [cx, cy] = center(i);
      if ((x - cx) ** 2 + (y - cy) ** 2 <= (CELL * 0.4) ** 2) return i;
    }
    return null;
  },
  extend(i) {
    if (i === null) return;
    const p = this.path;
    if (p.length > 1 && i === p[p.length - 2]) p.pop();
    else if (!p.includes(i) && neighbors(p[p.length - 1]).includes(i)) { p.push(i); Sounds.play("pop"); }
  },
  onPress(x, y) {
    this.mouse = [x, y];
    for (const [[bx, by, bw, bh], action] of this.buttons)
      if (bx <= x && x < bx + bw && by <= y && y < by + bh) { action(); return; }
    if (!this.canPlay()) return;
    const i = this.cellAt(x, y);
    if (i !== null) {
      Object.assign(this, { dragging: true, path: [i], typed: "", note: null, lastXY: [x, y] });
      Sounds.play("pop");
    }
  },
  onDrag(x, y) {
    const [x0, y0] = this.lastXY;
    const steps = Math.floor(Math.max(Math.abs(x - x0), Math.abs(y - y0)) / 12) + 1;
    for (let k = 1; k <= steps; k++)                   // don't skip cells on fast drags
      this.extend(this.cellAt(x0 + (x - x0) * k / steps, y0 + (y - y0) * k / steps));
    this.lastXY = [x, y];
  },
  onRelease() {
    if (!this.dragging) return;
    this.dragging = false;
    const path = this.path;
    this.path = [];
    if (path.length > 1) this.enterWord(this.game.wordFor(path), path);
  },
  onKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const enter = event.key === "Enter", escape = event.key === "Escape";
    if (enter || event.key === "Backspace") event.preventDefault();
    if (this.state === "menu") {
      if (escape && this.page !== "main") this.openPage("main");
      else if (enter && this.page === "main") this.startRound();
    } else if (this.state === "over") {
      if (enter) this.startRound();
      else if (escape) this.showMenu();
    } else if (this.dragging || !this.canPlay()) {
      return;
    } else if (enter) {
      const word = this.typed;
      this.typed = "";
      if (word) this.enterWord(word, this.game.findPath(word) || []);
    } else if (event.key === "Backspace") {
      this.typed = this.typed.slice(0, -1);
    } else if (escape) {
      this.typed = "";
    } else if (/^[a-z]$/i.test(event.key)) {
      this.typed = (this.typed + event.key.toUpperCase()).slice(0, 20);
      this.note = null;
      Sounds.play("pop");
    }
  },

  // ---- drawing helpers
  ink(c) { return (this.dark && GRIDDLE.nightInk[c.join(",")]) || c; },
  paper(c) { return (this.dark && GRIDDLE.nightCard[c.join(",")]) || c; },

  // y is the middle of the capitals; x is the left, center or right
  text(value, x, y, size, color = ESPRESSO, anchor = "left", bold = true, halo = null, fit = null) {
    while (fit && size > 12 && width(value, size, bold) > fit) size--;
    ctx.font = fontFor(size, bold);
    ctx.textAlign = anchor;
    const base = y + size * 0.35;
    if (halo) {
      ctx.fillStyle = css(this.paper(halo));
      for (let k = 0; k < 16; k++) {
        const a = k * Math.PI / 8;
        ctx.fillText(value, x + 4 * Math.cos(a), base + 4 * Math.sin(a));
      }
    }
    ctx.fillStyle = css(this.ink(color));
    ctx.fillText(value, x, base);
    ctx.textAlign = "left";
  },
  // a scrap of card with a soft shadow
  panel(x, y, w, h, color, edge = null, r = 10) {
    ctx.save();
    ctx.shadowColor = "rgba(60,44,36,0.3)";
    ctx.shadowBlur = 4 * this.scale;
    ctx.shadowOffsetY = 3 * this.scale;
    round(edge ? this.paper(edge) : mix(this.paper(color), ESPRESSO, 0.25), x, y, w, h, r);
    ctx.restore();
    round(this.paper(color), x + 2, y + 2, w - 4, h - 4, Math.max(2, r - 2));
  },
  hover(x, y, w, h) {
    const [mx, my] = this.mouse;
    return x <= mx && mx < x + w && y <= my && my < y + h;
  },
  button(x, y, w, h, label, action, color = RED) {
    this.buttons.push([[x, y, w, h], action]);
    let face = this.paper(color);
    if (this.hover(x, y, w, h)) face = mix(face, WHITE, this.dark ? 0.08 : 0.16);
    this.panel(x, y, w, h, face, mix(face, ESPRESSO, 0.45), 11);
    this.text(label, x + w / 2, y + h / 2, 20, PAPER, "center");
  },

  // ---- screens
  draw() {
    this.buttons = []; this.wordSpots = [];
    if (this.state === "menu") {
      this.drawScene();
      this.drawCard();
    } else {
      this.drawStove();
      if (this.state === "over") this.drawReceipt();
      if (!(this.dragging || this.timedOut())) this.drawDefinition();
      if (!this.dark) {                                // easier on the eyes, same colors
        const v = Math.floor(R.DAY_BRIGHTNESS * 255 / 100);
        ctx.globalCompositeOperation = "multiply";
        rect([v, v, v], 0, 0, W, H);
        ctx.globalCompositeOperation = "source-over";
      }
      if (this.timedOut()) this.drawTimeout();         // the flash itself is never dimmed
    }
  },

  // ---- menu: sunrise over a faraway diner, or moonrise in dark mode
  drawScene() {
    const t = this.now() - this.opened, art = this.art;
    let p = Math.min(1, t / SUNRISE);
    p = p * p * (3 - 2 * p);
    const sky = this.dark ? NIGHT_SKY : SKY;
    const [top, middle, low] = [0, 1, 2].map(n => mix(sky[0][n], sky[1][n], p));
    const fade = ctx.createLinearGradient(0, 0, 0, H);
    fade.addColorStop(0, css(top));
    fade.addColorStop(0.31, css(middle));
    fade.addColorStop(0.62, css(low));
    fade.addColorStop(1, css(low));
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, W, H);
    if (this.dark)
      for (const [kind, x, y, bright, speed, phase] of GRIDDLE.stars)
        picture(art["star" + kind], x - 8, y - 8, bright * (0.62 + 0.38 * Math.sin(t * speed + phase)));
    picture(art.sun, 120, Math.floor(515 - 118 * p) - 210);
    [[64, 3.2, 130], [300, 2.1, 110], [190, 4.0, 90]].forEach(([y, speed, alpha], n) =>
      picture(art["cloud" + n], (n * 560 + 60 + t * speed) % (W + 380) - 370, y, alpha));
    picture(art.far, 0, FAR_Y);
    if (p < 1) picture(art.far_dawn, 0, FAR_Y, 255 * (1 - p));
    [[458, 5.0], [486, -3.5]].forEach(([y, speed], n) =>
      picture(art.mist, 380 * Math.sin(t * speed / 380 + n * 2.4) + 40 + n * 420 - 200, y, 210 - 90 * p));
    picture(art.near, 0, NEAR_Y);
    if (p < 1) picture(art.near_dawn, 0, NEAR_Y, 255 * (1 - p));
    for (let n = 0; n < SMOKE_PUFFS; n++) {
      const f = (t * 0.045 + n / SMOKE_PUFFS) % 1, size = 12 + f * 40;
      const sway = f * (46 * f + 9 * Math.sin(f * 7 - t * 0.35));
      picture(art.wisp, 766 + sway - size / 2, 543 - 150 * f - size / 2,
        SMOKE_ALPHA * Math.min(1, f * 25) * (1 - f) ** 1.3, size, size);
    }
    picture(art.title, 8, 26);
  },

  // ---- menu: the printed card
  drawCard() {
    const [x, y, w, h] = CARD;
    picture(this.art.card, x - 10, y - 10);
    const page = { main: this.pageMain, rules: this.pageRules, settings: this.pageSettings }[this.page];
    page.call(this, x + 66, y, w - 132, h);
  },
  ruleLine(x, y, w) {
    const step = w / 8;
    for (let n = 0; n < 8; n++)
      rect(this.ink([206, 178, 146]), Math.floor(x + n * step + 5), Math.floor(y + (n * 7 % 3) - 1),
        Math.floor(step - 11), 3);
  },
  choice(x, y, w, h, name, blurb, action) {
    this.buttons.push([[x, y, w, h], action]);
    const lit = this.hover(x, y, w, h);
    if (lit) this.panel(x, y, w, h, [250, 228, 176], [228, 196, 132], 12);
    this.text(name, x + w / 2, y + h * 0.38, 46, lit ? DEEP_RED : RED, "center");
    this.text(blurb, x + w / 2, y + h * 0.76, 21, DEEP_TEAL, "center", false);
  },
  pageMain(x, y, w) {
    const items = [["PLAY", `${SIZE}x${SIZE}, ${R.START_SECONDS} seconds`, () => this.startRound()],
      ["RULES", "How to play", () => this.openPage("rules")],
      ["SETTINGS", 'The "Kitchen"', () => this.openPage("settings")]];
    items.forEach(([name, blurb, action], n) => {
      const top = y + 66 + n * 214;
      this.choice(x + 2, top, w - 4, 150, name, blurb, action);
      if (n < 2) this.ruleLine(x + 8, top + 182, w - 16);
    });
  },
  pageRules(x, y, w, h) {
    this.text("RULES", x + w / 2, y + 78, 46, RED, "center");
    this.ruleLine(x + 8, y + 126, w - 16);
    let top = y + 180;
    for (const line of ["Make as many 3+ letter words as possible before the timer runs out",
      "Bigger words are worth more pancakes", "A stack of six pancakes adds more time"]) {
      let row = "";
      for (const word of [...line.split(" "), null]) {
        const longer = `${row} ${word || ""}`.trim();
        if (word && width(longer, 22, false) <= w + 16) { row = longer; continue; }
        this.text(row, x + w / 2, top, 22, ESPRESSO, "center", false);
        row = word; top += 34;
      }
      top += 30;
    }
    this.button(x + w / 2 - 70, y + h - 92, 140, 46, "Back", () => this.openPage("main"));
  },
  pageSettings(x, y, w, h) {
    this.text("SETTINGS", x + w / 2, y + 78, 46, RED, "center");
    this.ruleLine(x + 8, y + 126, w - 16);
    const s = this.settings;
    const rows = [
      ["Sound", s.muted ? "Off" : "On", () => this.toggle("muted")],
      ["Bright effects", s.soft_flash ? "Soft" : "Full", () => this.toggle("soft_flash")],
      ["Dark mode", s.dark ? "On" : "Off", () => this.toggle("dark")],
    ];
    if (this.canFullscreen())
      rows.push(["Screen", document.fullscreenElement ? "Full" : "Window", () => this.toggleFullscreen()]);
    rows.forEach(([name, value, action], n) => {
      const top = y + 158 + n * 84;
      this.buttons.push([[x, top, w, 64], action]);
      if (this.hover(x, top, w, 64)) this.panel(x, top, w, 64, [250, 228, 176], [228, 196, 132], 12);
      this.text(name, x + 14, top + 32, 22, ESPRESSO);
      this.text(value, x + w - 14, top + 32, 22, DEEP_TEAL, "right");
    });
    this.button(x + w / 2 - 70, y + h - 92, 140, 46, "Back", () => this.openPage("main"));
  },

  // ---- playing: the pan
  drawStove() {
    const now = this.now(), art = this.art;
    picture(art.stove, 0, 0);
    const burn = this.state === "playing" ? this.burn() : 5;
    picture(art.glow, PAN_X - PAN_R, PAN_Y - PAN_R, 70 + burn * 14 + 8 * Math.sin(now * 1.6));
    const path = this.dragging ? this.path : [];
    const airborne = [], half = art.cake00.width / 2;
    for (let i = 0; i < SIZE * SIZE; i++) {
      const [x, y] = center(i);
      const beat = (now * 0.5 + i * 0.37) % 1;
      const a = i * 2.4 + Math.floor(now * 0.5 + i * 0.37) * 2.1;
      picture(art.bubble, x + CAKE * 0.51 * Math.cos(a) - 4, y + CAKE * 0.51 * Math.sin(a) - 4,
        80 * Math.sin(Math.PI * beat));
      const flip = this.flips.get(i);
      const f = flip ? (now - flip[0]) / FLIP_TIME : -1;
      picture(art.shadow, x - 64, y - 60);
      if (f >= 0 && f < 1) { airborne.push([i, f, flip]); continue; }
      const shownBurn = flip && flip[2] ? flip[1] : burn;
      const look = (i * 7 + Math.floor(i / 4)) % 4;
      if (path.includes(i)) {
        const lit = art[`lit${look}${shownBurn}`];
        picture(lit, x - lit.width / 2, y - lit.height / 2);
      } else picture(art[`cake${look}${shownBurn}`], x - half, y - half);
    }
    for (let n = 1; n < path.length; n++) {            // syrup between the pancakes
      const [ax, ay] = center(path[n - 1]), [bx, by] = center(path[n]);
      picture(art[`link_${(bx - ax) / CELL}_${(by - ay) / CELL}`], ax - CELL, ay - CELL);
    }
    for (const [i, f, flip] of airborne) {             // tossed: up, over and down
      const [x, y] = center(i);
      const turn = f * 3;
      const size = half * 2 * (1 + 0.12 * Math.sin(Math.PI * f));
      const h = Math.max(10, size * Math.abs(Math.cos(Math.PI * turn)));
      const up = 34 * Math.sin(Math.PI * f);
      const shownBurn = flip[2] ? (f > 0.5 ? 0 : flip[1]) : burn;
      const look = (i * 7 + Math.floor(i / 4) + Math.floor(turn + 0.5) + 1) % 4;
      picture(art[`cake${look}${shownBurn}`], x - size / 2, y - up - h / 2, 255, size, h);
    }
    const [dark, bright, halo] = this.dark ? [[46, 30, 26], [116, 34, 32], [184, 156, 112]]
      : [ESPRESSO, DEEP_RED, [252, 228, 172]];
    for (let i = 0; i < SIZE * SIZE; i++) {            // letters never move
      const [x, y] = center(i), face = this.game.board[i];
      const image = letterImage(face === "QU" ? "Qu" : face, path.includes(i) ? bright : dark, halo);
      picture(image, x - (CAKE + 24) / 2, y - (CAKE + 24) / 2, 255, CAKE + 24, CAKE + 24);
    }
    for (const [x, y, born, drift] of this.smoke) {
      const f = (now - born) / SMOKE_TIME;
      if (f < 1) {
        const size = 40 + f * 60;
        picture(art.puff, x + drift * f - size / 2, y - 60 * f - size / 2,
          110 * Math.sin(Math.PI * f), size, size);
      }
    }
    this.drawBanner();
    this.drawTimer();
    this.drawStack(now);
    this.drawCheck();
  },
  drawBanner() {
    let message = "", color = PAPER;
    if (this.dragging) message = this.game.wordFor(this.path);
    else if (this.typed) message = this.typed;
    else if (this.note) [message, color] = this.note;
    if (!message) return;
    let size = 38;
    while (size > 20 && width(message, size) > 540) size -= 2;
    const w = Math.floor((width(message, size) + 60) / 2) * 2;
    this.panel(PAN_X - w / 2, 14, w, 62, color, null, 14);
    this.text(message, PAN_X, 45, size, ESPRESSO, "center");
  },
  drawTimer() {
    const left = this.secondsLeft(), [cx, cy] = DIAL, hot = left < R.BURN_SECONDS;
    picture(this.art.dial, cx - 120, cy - 120);
    for (let n = 0; n < R.START_SECONDS; n++) {
      const a = n * Math.PI * 2 / R.START_SECONDS - Math.PI / 2;
      const mark = this.art[left > n ? (hot ? "tick_hot" : "tick_on") : "tick_off"];
      picture(mark, Math.round(cx + 78 * Math.cos(a)) - 7, Math.round(cy + 78 * Math.sin(a)) - 7);
    }
    const whole = Math.floor(left + 0.999);
    this.text(`${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`, cx, cy, 54,
      hot ? RED : ESPRESSO, "center");
  },
  drawStack(now) {
    const [x, y, w, h] = ORDER, art = this.art;
    this.panel(x, y, w, h, PAPER, null, 12);
    this.text("SHORT STACK", x + w / 2, y + 34, 24, DEEP_TEAL, "center");
    this.text(`${R.STACK_SIZE} pancakes = +${R.STACK_BONUS} sec`, x + w / 2, y + 64, 18, BROWN, "center", false);
    const mid = x + w / 2, base = y + h - 74;
    picture(art.plate, mid - 115, base - 20);
    let lift = 0;
    if (this.clearAt !== null && now > this.clearAt) lift = Math.min(1, (now - this.clearAt) / 0.55);
    const spot = n => [mid - 90 + (n * 7 % 5) * 2 - 4, base - 30 - n * 29];
    for (let n = this.shown; n < R.STACK_SIZE; n++) picture(art["empty" + n % 3], ...spot(n));
    for (let n = 0; n < this.shown; n++) {
      let [px, py] = spot(n);
      if (n === this.shown - 1 && !lift) py -= 34 * Math.max(0, 1 - (now - this.droppedAt) / 0.12);
      picture(art["side" + n % 3], px, py - 34 * lift, 255 * (1 - lift));
    }
    if (this.shown && now - this.droppedAt > 0.12)
      picture(art.butter, mid - 24, base - 40 - (this.shown - 1) * 29 - 34 * lift, 255 * (1 - lift));
    this.text(`${this.shown} / ${R.STACK_SIZE}`, mid, y + h - 30, 26, ESPRESSO, "center");
    if (this.bonusAt !== null && now - this.bonusAt < 1.6)
      this.text(`+${this.bonusSeconds} sec!`, DIAL[0], DIAL[1] + 78 - 10 * (now - this.bonusAt) / 1.6,
        40, RED, "center", true, PAPER);
  },
  drawCheck() {
    const [x, y, w, h] = CHECK;
    this.panel(x, y, w, h, [240, 240, 218], null, 6);
    this.panel(x, y, w, 50, TEAL, DEEP_TEAL, 6);
    this.text("GUEST CHECK", x + w / 2, y + 26, 25, PAPER, "center");
    const rows = 14, step = 32;
    for (let row = 0; row < rows; row++)
      rect(this.ink([200, 216, 194]), x + 12, y + 91 + row * step, w - 24, 1);
    rect(this.ink([226, 160, 144]), x + w - 66, y + 56, 1, h - 112);
    this.game.found.slice(-rows).reverse().forEach((word, row) => {
      const line = y + 76 + row * step;
      this.text(word, x + 16, line, 21, ESPRESSO, "left", false, null, w - 92);
      this.text(String(points(word)), x + w - 14, line, 21, DEEP_RED, "right");
      if (this.state === "playing") this.wordSpots.push([[x + 8, line - step / 2, w - 16, step], word]);
    });
    this.panel(x + 8, y + h - 58, w - 16, 50, [250, 226, 164], [222, 190, 120], 8);
    const count = this.game.found.length;
    this.text(`${count} word${count === 1 ? "" : "s"}`, x + 24, y + h - 33, 20, BROWN, "left", false);
    this.text(String(this.game.score), x + w - 22, y + h - 33, 30, DEEP_RED, "right");
    if (this.state === "playing") this.button(x + w - 116, H - 66, 116, 44, "Menu", () => this.showMenu());
  },

  // ---- the dictionary card that follows the mouse (or the last tap)
  // Definitions are fetched one first letter at a time, only when asked for.
  lookup(word) {
    const letter = word[0].toLowerCase();
    if (!(letter in this.defs)) {
      this.defs[letter] = null;                        // on its way
      fetch(`data/defs/${letter}.json`)
        .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(found => { this.defs[letter] = found; })
        .catch(() => {                                 // say so, then try again later
          this.defs[letter] = false;
          setTimeout(() => delete this.defs[letter], 5000);
        });
    }
    const found = this.defs[letter];
    return found ? (Object.hasOwn(found, word) ? found[word] : []) : found;
  },
  wrap(value, size, max) {
    const out = [];
    let line = "";
    for (const word of value.split(/\s+/).filter(Boolean)) {
      const trial = `${line} ${word}`.trim();
      if (width(trial, size, false) <= max) { line = trial; continue; }
      if (line) out.push(line);
      line = word;
      while (width(line, size, false) > max && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && width(line.slice(0, cut), size, false) > max) cut--;
        out.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    if (line) out.push(line);
    return out;
  },
  definitionRows(lines, max) {
    const rows = [];
    const add = (value, size, color, indent = 0, gap = 0, extra = {}) =>
      this.wrap(value, size, max - indent).forEach((part, n) =>
        rows.push({ part, size, color, indent, gap: n ? 0 : gap, ...extra }));
    if (!lines || !lines.length) {
      add(lines === null ? "Looking it up..." : lines === false ? "Could not load the definition."
        : "No definition found for this word.", 15, ESPRESSO);
      return rows;
    }
    const entries = lines.map(line => line.split("\t"));
    if (entries[0][0]) rows.push({ part: entries[0][0], size: 14, color: BROWN, indent: 0, gap: 0, sound: true });
    for (const [, kind, first, second, example] of entries.filter(e => e.length >= 5)) {
      add(kind, 15, DEEP_RED, 0, 8);
      [first, second].filter(Boolean).forEach((meaning, n) => {
        const number = { part: `${n + 1}.`, size: 15, color: BROWN, indent: 0, gap: null };
        const start = rows.length;
        add(meaning, 15, ESPRESSO, 20, 2);
        rows.splice(start, 0, number);                 // shares the next line
      });
      if (example) add(`"${example}"`, 14, BROWN, 20, 3);
    }
    return rows;
  },
  drawDefinition() {
    const spot = this.wordSpots.find(([r]) => this.hover(...r));
    if (!spot) return;
    const word = spot[1], lines = this.lookup(word);
    const w = 380, pad = 16, head = 40, step = 20;
    const rows = this.definitionRows(lines, w - pad * 2);
    const tall = rows.reduce((sum, r) => sum + (r.gap === null ? 0 : step + r.gap), 0);
    const h = Math.min(head + tall + 30, H - 16);
    const [mx, my] = this.mouse;
    const x = Math.max(8, Math.floor(mx + 22 + w <= W - 8 ? mx + 22 : mx - 22 - w));
    const y = Math.max(8, Math.floor(Math.min(my - 24, H - 8 - h)));
    this.panel(x, y, w, h, [240, 240, 218], null, 8);
    this.panel(x, y, w, head, TEAL, DEEP_TEAL, 8);
    this.text(word.toLowerCase(), x + pad, y + head / 2 + 1, 20, PAPER, "left", true, null, w - pad * 2);
    let line = y + head + 14;
    for (const row of rows) {
      if (line + (row.gap || 0) > y + h - 24) break;
      if (row.gap === null) { this.text(row.part, x + pad, line + 2, row.size, row.color, "left", false); continue; }
      line += row.gap;
      if (row.sound) {
        ctx.font = PHONETIC;
        ctx.fillStyle = css(this.ink(row.color));
        ctx.textBaseline = "middle";
        ctx.fillText(row.part, x + pad, line);
        ctx.textBaseline = "alphabetic";
      } else this.text(row.part, x + pad + row.indent, line, row.size, row.color, "left", false);
      line += step;
    }
    this.text("Wiktionary, CC BY-SA", x + w - 10, y + h - 9, 12, BROWN, "right", false);
  },

  // ---- time out: flashbang, then a fading, unimpressed face
  drawTimeout() {
    const t = this.now() - this.timeoutAt, soft = this.settings.soft_flash, total = R.TIMEOUT_SECONDS;
    rect(INK, 0, 0, W, H, 110 * Math.max(0, 1 - t / total));
    const white = t < 0.2 ? 255 : 255 * Math.max(0, 1 - (t - 0.2) / 1.2);
    rect(WHITE, 0, 0, W, H, white * (soft ? 0.35 : 1));
    const fade = t < 0.2 ? 1 : Math.max(0, 1 - (t - 0.2) / (total - 0.2));
    if (t > 0.08 || soft) {
      ctx.imageSmoothingEnabled = false;
      picture(timeoutFace(), 180 * PIX, 62 * PIX, 255 * fade, 120 * PIX, 120 * PIX);
      ctx.imageSmoothingEnabled = true;
    }
    this.pixelText(`TIME OUT ${Math.ceil(total - t)}`, 240, 194, FLASH_YELLOW, 3, INK, 255 * fade);
  },
  pixelText(value, x, y, color, scale, outline, alpha) {
    x -= Math.floor(Math.max(0, value.length * 6 - 1) * scale / 2);
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha / 255));
    const stamp = (dx, dy, fill) => {
      ctx.fillStyle = css(fill);
      [...value].forEach((ch, n) => (PIXEL_FONT[ch] || PIXEL_FONT["?"]).forEach((row, r) =>
        [...row].forEach((on, c) => {
          if (on === "#") ctx.fillRect((x + dx + (n * 6 + c) * scale) * PIX, (y + dy + r * scale) * PIX,
            scale * PIX, scale * PIX);
        })));
    };
    for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) stamp(dx, dy, outline);
    stamp(0, 0, color);
    ctx.globalAlpha = 1;
  },

  // ---- time's up
  drawReceipt() {
    const g = this.game, w = 820, h = 730, x = (W - w) / 2, y = (H - h) / 2, mid = x + w / 2;
    rect(ESPRESSO, 0, 0, W, H, 120);
    this.panel(x, y, w, h, PAPER, null, 14);
    for (let n = 0; n < 40; n++)
      rect(this.paper(n % 2 ? [214, 88, 78] : CREAM), x + 10 + n * 20, y + 12, 20, 12);
    this.text("Order up!", mid, y + 66, 50, RED, "center");
    this.text(`${g.score} points`, mid, y + 122, 34, ESPRESSO, "center");
    this.text(`${g.found.length} of ${g.solutions.size} words`, mid, y + 158, 21, BROWN, "center", false);
    const ranked = words => [...words].sort((a, b) => b.length - a.length || (a < b ? -1 : 1)).slice(0, 11);
    const found = new Set(g.found), wide = w / 2 - 55;
    const columns = [[x + 40, "Your best", ranked(g.found), TEAL],
      [x + w / 2 + 15, "You missed", ranked([...g.solutions].filter(s => !found.has(s))), RED]];
    for (const [cx, title, words, color] of columns) {
      this.panel(cx, y + 186, wide, 42, color, mix(color, ESPRESSO, 0.4), 8);
      this.text(title, cx + wide / 2, y + 207, 22, PAPER, "center");
      words.forEach((word, n) => {
        const line = y + 252 + n * 34;
        this.text(word, cx + 14, line, 22, ESPRESSO, "left", false);
        this.text(String(points(word)), cx + wide - 14, line, 22, color, "right");
        this.wordSpots.push([[cx, line - 17, wide, 34], word]);
      });
      if (!words.length) this.text("None", cx + wide / 2, y + 258, 22, BROWN, "center", false);
    }
    this.button(mid - 220, y + h - 78, 250, 54, "Play again", () => this.startRound());
    this.button(mid + 50, y + h - 78, 170, 54, "Menu", () => this.showMenu(), TEAL);
  },
};

// ------------------------------------------------------------------- the window
function resize() {
  const ww = window.innerWidth, wh = window.innerHeight;
  const scale = Math.min(ww / W, wh / H);
  const w = W * scale, h = H * scale, dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.style.width = w + "px";
  canvas.style.height = h + "px";
  canvas.style.left = (ww - w) / 2 + "px";
  canvas.style.top = (wh - h) / 2 + "px";
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  App.scale = canvas.width / W;
}

function toCanvas(event) {
  const box = canvas.getBoundingClientRect();
  return [(event.clientX - box.left) * W / box.width, (event.clientY - box.top) * H / box.height];
}

function listen() {
  let finger = null;                                   // one finger at a time
  canvas.addEventListener("pointerdown", e => {
    if (e.button !== 0 || finger !== null) return;
    e.preventDefault();
    Sounds.wake();
    window.focus();                                    // for typing when embedded
    finger = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    App.onPress(...toCanvas(e));
  });
  canvas.addEventListener("pointermove", e => {
    if (finger !== null && e.pointerId !== finger) return;
    App.mouse = toCanvas(e);
    if (App.dragging) App.onDrag(...App.mouse);
  });
  // some browsers only unlock sound when the finger lifts
  canvas.addEventListener("pointerup", e => {
    Sounds.wake();
    if (e.pointerId !== finger) return;
    finger = null;
    App.onRelease();
  });
  canvas.addEventListener("pointercancel", e => {
    if (e.pointerId !== finger) return;
    finger = null;
    App.dragging = false; App.path = [];
  });
  canvas.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") App.mouse = [-1, -1]; });
  canvas.addEventListener("contextmenu", e => e.preventDefault());
  window.addEventListener("keydown", e => { Sounds.wake(); App.onKey(e); });
  window.addEventListener("resize", resize);
}

const credits = document.getElementById("credits");
function frame() {
  App.update();
  ctx.setTransform(App.scale, 0, 0, App.scale, 0, 0);
  App.draw();
  credits.hidden = App.state !== "menu";
  requestAnimationFrame(frame);
}

async function wordSet(url) {
  const reply = await fetch(url);
  if (!reply.ok) throw new Error("Could not load " + url);
  return new Set((await reply.text()).split(/\s+/).filter(Boolean));
}

async function main() {
  const loading = document.getElementById("loading");
  try {
    App.loadSettings();
    const fonts = [["Poppins", "Poppins-Bold", 700], ["Poppins", "Poppins-Medium", 500],
      ["GriddleLetters", "Outfit-Bold", 400]].map(async ([family, file, weight]) => {
      const face = new FontFace(family, `url(assets/fonts/${file}.ttf)`, { weight: String(weight) });
      document.fonts.add(await face.load());
    });
    const [words, removed, art] = await Promise.all([
      wordSet("data/words.txt"), wordSet("data/removed.txt"), loadArt(App.settings.dark),
      Sounds.load(), ...fonts]);
    Sounds.muted = App.settings.muted;
    App.game = new Game(words, removed);
    App.art = art;
    App.dark = App.settings.dark;
    App.resetRound();
    App.opened = App.now();
    resize();
    listen();
    loading.hidden = true;
    requestAnimationFrame(frame);
  } catch (error) {
    console.error(error);
    loading.textContent = location.protocol === "file:"
      ? "Browsers block games opened straight from a folder. Run play_locally.bat instead."
      : "The stove would not light. Check your connection and reload the page.";
  }
}
main();
