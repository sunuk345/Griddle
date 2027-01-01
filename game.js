"use strict";
// Griddle v11b in the browser: a port of the App and Game classes in griddle_v9b.py, plus
// what only exists here: the Game Modes menu, Kitchen Master, Line Cook, Infinite, the
// share picture and the upright layout for phones.

const R = GRIDDLE.rules;
// The size of the scene. Computers and sideways phones always get 1440 by 810. An upright
// phone gets a layout of its own (tall), at least 720 wide and 1130 high; see resize().
let W = 1440, H = 810, tall = false;
const CELL = 120, CAKE = 116;
const PAN_X = 720, PAN_Y = 421, PAN_R = 334;
const TALL_PAN = 616, TALL_ART = 960, TALL_ROW = 692;     // upright: pan height, picture and row width
const DIAL = [166, 134], ORDER = [34, 264, 264, 366], CHECK = [1138, 24, 272, 578];
const CARD = [985, 45, 405, 710], FAR_Y = 380, NEAR_Y = 470;
const ESPRESSO = [62, 36, 28], BROWN = [134, 92, 62], CREAM = [242, 230, 209],
  PAPER = [250, 242, 224], WHITE = [255, 255, 255], RED = [207, 62, 52],
  DEEP_RED = [142, 36, 38], BLUSH = [240, 178, 160], TEAL = [62, 146, 138],
  DEEP_TEAL = [30, 92, 92], MINT = [174, 208, 188], BUTTER = [246, 212, 122];
const INK = [43, 24, 38], FLASH_YELLOW = [255, 214, 74], PIX = 3;
const FLIP_TIME = 0.55, SMOKE_TIME = 2.6, SUNRISE = 40, SMOKE_PUFFS = 26, SMOKE_ALPHA = 75;
// How the modes differ. stack: pancakes in a full stack. bonus: the seconds it adds.
// swaps: the first letter of every word you make turns into a new one as its pancake flips.
// plates: a full stack finishes the griddle, adds plateBonus seconds and slides in a new one.
// fewE: a board with two Es is only sometimes kept, and one with three or more never is.
// maxWords: boards with more words than this are rolled again.
// seconds: the starting timer, if it isn't the usual one.
const MODES = {
  daily: { name: "Daily", size: 4, words: R.MIN_WORDS, stack: R.STACK_SIZE, bonus: R.STACK_BONUS },
  infinite: { name: "Infinite", size: 4, words: R.MIN_WORDS, stack: R.STACK_SIZE, bonus: R.STACK_BONUS },
  kitchen: { name: "Kitchen Master", size: 4, words: R.MIN_WORDS, stack: 6, bonus: 10, swaps: true },
  line: { name: "Line Cook", size: 3, words: 25, maxWords: 80, fewE: true, stack: 6, seconds: 90,
    plates: true, plateBonus: 3 },
};
// Kitchen Master's new letters get wilder over the first hotAfter words. At the start they
// come up about as often as on the dice and at least `easy` words are left to find. By the
// end, `wild` of the odds are spread evenly over A to Z and only `hard` words are promised.
const DOUBLE_E = 0.22;                                 // how often a second E gets through (fewE)
const KITCHEN = { hotAfter: 25, wild: 0.7, easy: 30, hard: 4 };
const SLIDE_WAIT = 0.75, SLIDE_TIME = 0.8;              // Line Cook: the last flip, then the new pan
const SHARE_W = 600, SHARE_H = 640, SHARE_SCALE = 1.2, SHARE_TIME = 2.2;     // the share picture
const SHINE_TIME = 1.6;                                 // how long a new letter glows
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

// ------------------------------------------------------- daily board and sharing
// The day changes at midnight US Central time, wherever the player is.
const centralToday = () => new Intl.DateTimeFormat("en-CA",
  { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const prettyDay = day => `${MONTHS[day.slice(5, 7) - 1]} ${+day.slice(8)}`;
const FETCHING = "Fetching the scores...";
const newId = () => crypto.randomUUID ? crypto.randomUUID()
  : "p-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);

const countWords = (n, outOf) => outOf ? `${n} of ${outOf} words` : `${n} word${n === 1 ? "" : "s"}`;
const total = words => words.reduce((sum, w) => sum + points(w), 0);

// Griddle #1 is the first daily board, December 28, 2026.
const FIRST_DAY = "2026-12-28";
const dayNumber = day => Math.round((Date.parse(day) - Date.parse(FIRST_DAY)) / 864e5) + 1;

// How many words of each size, 3 to 8 letters, and the sizes of any longer ones.
function wordSizes(words) {
  const counts = [3, 4, 5, 6, 7, 8].map(n => words.filter(w => w.length === n).length);
  return { counts, longer: words.map(w => w.length).filter(n => n > 8).sort((a, b) => b - a) };
}
const specialOrder = longer => longer.length > 1
  ? `Special order: ${longer.length} words over 8 letters!` : `Special order: a ${longer[0]}-letter word!`;

// The message to send to friends. It gives no words away. bars: draw the graph with emoji,
// for when the picture isn't going along.
function shareText(day, words, link, bars, top) {
  const { counts, longer } = wordSizes(words), most = Math.max(...counts);
  const lines = [`Griddle #${dayNumber(day)} - ${prettyDay(day)}`,
    `${countWords(words.length)}, ${total(words)} points${top ? ", " + top : ""}`];
  if (bars) counts.forEach((n, k) =>
    lines.push(`${k + 3} \u2615${"\u{1F7EB}".repeat(Math.ceil(n * Math.min(1, 8 / most)) || 0)} ${n}`));
  if (longer.length) lines.push(`\u{1F95E} ${specialOrder(longer)}`);
  return [...lines, `Play today's Griddle: ${link}`].join("\n");
}

// ------------------------------------------------------------------ game logic
const range = n => Array.from({ length: n }, (_, i) => i);
const randInt = n => Math.floor(Math.random() * n);
const uniform = (a, b) => a + Math.random() * (b - a);

function neighbors(i, size) {
  const r = Math.floor(i / size), c = i % size, out = [];
  for (let y = Math.max(r - 1, 0); y < Math.min(r + 2, size); y++)
    for (let x = Math.max(c - 1, 0); x < Math.min(c + 2, size); x++)
      if (y !== r || x !== c) out.push(y * size + x);
  return out;
}

function points(word) {
  const n = word.length;
  if (n < R.MIN_LETTERS) return 0;
  if (n <= 4) return 10;
  return { 5: 20, 6: 30, 7: 50 }[n] || 100 + 10 * (n - 8);
}

// How likely each pancake face is. wild 0: as often as on the dice. wild 1: all the same.
function letterOdds(wild) {
  const faces = R.DICE.join(""), odds = new Map();
  for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ")
    odds.set(ch === "Q" ? "QU" : ch, (1 - wild) * (faces.split(ch).length - 1) / faces.length + wild / 26);
  return odds;
}

// Takes one face out of the odds, at random.
function draw(odds) {
  let at = Math.random() * [...odds.values()].reduce((sum, w) => sum + w, 0), face;
  for (const [key, weight] of odds) {
    face = key;
    at -= weight;
    if (at < 0) break;
  }
  odds.delete(face);
  return face;
}

class Game {
  constructor(words, removed) {
    this.words = words;
    this.removed = removed;
    this.prefixes = new Set();
    for (const w of words)
      for (let n = 1; n <= w.length; n++) this.prefixes.add(w.slice(0, n));
    this.size = 4; this.board = []; this.solutions = new Set();
    this.minWords = R.MIN_WORDS; this.stackSize = R.STACK_SIZE;
    this.restart();
    this.dice = []; this.seen = new Set();              // for Kitchen Master
  }

  // A new game. found: words on this board. log: every word of the game, which is the
  // same thing except in Line Cook, where plates counts the griddles finished.
  // rounds: the finished griddles of a Line Cook game, which the leaderboard checks.
  restart() { this.found = []; this.log = []; this.score = 0; this.stack = 0; this.plates = 0; this.rounds = []; }
  round() { return { board: this.board, words: this.found }; }

  setRules({ size, words, stack, maxWords = Infinity, fewE = false }) {
    this.size = size; this.minWords = words; this.stackSize = stack;
    this.maxWords = maxWords; this.fewE = fewE;
  }

  newBoard() {
    let best = null, missBy = Infinity;
    for (let tries = 0; tries < 200; tries++) {
      const dice = [...R.DICE];
      for (let i = dice.length - 1; i > 0; i--) {
        const j = randInt(i + 1);
        [dice[i], dice[j]] = [dice[j], dice[i]];
      }
      dice.length = this.size ** 2;
      this.board = dice.map(d => { const f = d[randInt(d.length)]; return f === "Q" ? "QU" : f; });
      const es = this.board.filter(f => f === "E").length;
      if (this.fewE && tries < 199 && (es > 2 || es === 2 && Math.random() >= DOUBLE_E)) continue;
      const solutions = this.solve();
      // how far the word count is from what this mode wants; the closest board is kept
      const off = Math.max(0, this.minWords - solutions.size, solutions.size - this.maxWords);
      if (off < missBy) [best, missBy] = [[this.board, solutions, dice], off];
      if (!off) break;
    }
    [this.board, this.solutions, this.dice] = best;
    this.seen = new Set(this.solutions);
    this.found = []; this.stack = 0;
  }

  // Kitchen Master: a new letter for pancake i, always a different one. used: the pancakes
  // of the word just made. The new letter is drawn at random. It is only drawn again if it
  // would spell a new word using nothing but those pancakes, or leave too little to find.
  swapLetter(i, used) {
    const old = this.board[i], found = new Set(this.found);
    const heat = Math.min(1, this.found.length / KITCHEN.hotAfter);
    const floor = Math.round(KITCHEN.easy + (KITCHEN.hard - KITCHEN.easy) * heat);
    const odds = letterOdds(KITCHEN.wild * heat);
    odds.delete(old);
    const others = used.filter(cell => cell !== i);
    let best = null;
    while (odds.size) {
      const face = draw(odds);
      this.board[i] = face;
      const solutions = this.solve();
      let fresh = 0;
      for (const w of solutions) if (!found.has(w)) fresh++;
      const without = this.solve(others);
      const gift = [...this.solve(used)].some(w => !found.has(w) && !without.has(w));
      const good = !gift && fresh >= floor;
      const worth = good ? Infinity : fresh + (gift ? 0 : 1e6);    // the best of a bad lot
      if (!best || worth > best[2]) best = [face, solutions, worth];
      if (good) break;
    }
    [this.board[i], this.solutions] = best;
    for (const w of this.solutions) this.seen.add(w);
    return old;
  }

  setBoard(board) {                                   // today's board, from the website
    this.board = board;
    this.solutions = this.solve();
  }

  // every word on the board, or only those that stay on the pancakes listed in `only`
  solve(only = range(this.size ** 2)) {
    const inside = new Set(only);
    const result = new Set(), used = new Set();
    const walk = (i, text) => {
      text += this.board[i];
      if (!this.prefixes.has(text)) return;
      if (this.words.has(text)) result.add(text);
      used.add(i);
      for (const j of neighbors(i, this.size)) if (inside.has(j) && !used.has(j)) walk(j, text);
      used.delete(i);
    };
    inside.forEach(i => walk(i, ""));
    return result;
  }

  findPath(word) {
    const walk = (i, rest, path) => {
      if (!rest.startsWith(this.board[i])) return null;
      path = [...path, i];
      rest = rest.slice(this.board[i].length);
      if (!rest) return path;
      for (const j of neighbors(i, this.size))
        if (!path.includes(j)) { const got = walk(j, rest, path); if (got) return got; }
      return null;
    };
    for (let i = 0; i < this.size ** 2; i++) { const got = walk(i, word, []); if (got) return got; }
    return null;
  }

  wordFor(path) { return path.map(i => this.board[i]).join(""); }

  submit(word) {
    if (this.removed.has(word)) return ["removed", 0];
    if (word.length < R.MIN_LETTERS) return ["short", 0];
    if (this.found.includes(word)) return ["used", 0];
    if (!this.solutions.has(word)) return [this.words.has(word) ? "apart" : "invalid", 0];
    this.found.push(word);
    this.log.push(word);
    this.score += points(word);
    const total = this.stack + Math.floor(points(word) / R.PANCAKE_POINTS);
    this.stack = total % this.stackSize;
    return ["ok", Math.floor(total / this.stackSize)];
  }
}

// ----------------------------------------------------------------------- sound
const Sounds = {
  muted: false, bank: {}, loop: null, context: null, master: null, volume: 1,
  async load() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;                                    // play silently
    this.context = new Context();
    this.master = this.context.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.context.destination);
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
    node.connect(this.master);
    return node;
  },
  setVolume(percent) {
    this.volume = percent / 100;
    if (this.master) this.master.gain.value = this.volume;
  },
  play(name) { if (!this.muted && this.bank[name]) this.source(name).start(); },
  sizzle(on) {
    on = on && !this.muted && !!this.bank.sizzle;
    if (on && !this.loop) { this.loop = this.source("sizzle"); this.loop.loop = true; this.loop.start(); }
    else if (!on && this.loop) { this.loop.stop(); this.loop = null; }
  },
};

// ------------------------------------------------------------------------- ads
// Off until a publisher ID is pasted into owner.js. Then Google's Ad Placement API may show
// a full-screen ad between games, never during one and never in place of the daily board.
const Ads = {
  ready: false, busy: false,
  start() {
    const owner = window.GRIDDLE_OWNER || {};
    if (!/^ca-pub-\d{10,}$/.test(owner.adsenseId || "")) return;
    window.adsbygoogle = window.adsbygoogle || [];
    const tag = document.createElement("script");
    tag.async = true;
    tag.crossOrigin = "anonymous";
    tag.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + owner.adsenseId;
    tag.dataset.adClient = owner.adsenseId;
    tag.dataset.adFrequencyHint = "120s";
    if (owner.testAds) tag.dataset.adbreakTest = "on";
    document.head.appendChild(tag);
    window.adsbygoogle.push({ preloadAdBreaks: "on", sound: Sounds.muted ? "off" : "on",
      onReady: () => { this.ready = true; } });
  },
  // Carry on with `next`, after an ad if Google has one. Blocked or not ready: at once.
  between(name, next) {
    if (this.busy) return;
    if (!this.ready) { next(); return; }
    this.busy = true;
    const muted = Sounds.muted;
    window.adsbygoogle.push({ type: "next", name,
      beforeAd: () => { Sounds.muted = true; Sounds.sizzle(false); },
      afterAd: () => { Sounds.muted = muted; },
      adBreakDone: () => { this.busy = false; next(); } });
  },
};

// -------------------------------------------------------------------- pictures
const arts = {};
const ART = GRIDDLE.artScale || 1;                      // picture pixels per screen unit
const artFile = (dark, name) => `assets/art/${dark ? "night" : "day"}/${name}${ART > 1 ? `_${ART}x` : ""}.webp`;
// Pictures only some screens need. They load after the game has started.
const MORE = ["modes", "bare", "pan"], MORE_TALL = ["tall", "pan", "modes_tall"];
const BIG = ["stove", "far", "near", "far_dawn", "near_dawn", "card", "title"];

function loadImage(src) {
  return new Promise((ok, no) => {
    const image = new Image();
    image.onload = () => { image.res = ART; ok(image); };
    image.onerror = () => no(new Error("Could not load " + src));
    image.src = src;
  });
}

// The large scenes are files of their own; everything small is cut from one sheet.
function loadArt(dark) {
  const mode = dark ? "night" : "day";
  if (!arts[mode]) {
    arts[mode] = Promise.all([...BIG, "sprites"].map(n => loadImage(artFile(dark, n))))
      .then(images => {
        const sheet = images.pop();
        const art = Object.fromEntries(BIG.map((n, i) => [n, images[i]]));
        for (const [name, [x, y, w, h]] of Object.entries(GRIDDLE.sprites[mode])) {
          const cut = document.createElement("canvas");
          cut.width = w; cut.height = h; cut.res = ART;
          cut.getContext("2d").drawImage(sheet, x, y, w, h, 0, 0, w, h);
          art[name] = cut;
        }
        return art;
      });
    arts[mode].catch(() => delete arts[mode]);
  }
  return arts[mode];
}

function loadMore(art, dark) {
  art.asked = art.asked || {};
  return Promise.all((tall ? MORE_TALL : MORE).map(name => art.asked[name] = art.asked[name] ||
    loadImage(artFile(dark, name)).then(image => { art[name] = image; })
      .catch(e => { console.warn(e); delete art.asked[name]; })));     // ask again next time
}

// ------------------------------------------------------------------ gold pancakes
// Spell the name of the game and you get extra time, and gold pancakes until the game is over.
const GOLD_WORD = "GRIDDLE", GOLD_SECONDS = 30;
const GOLD_STOPS = [[0, [58, 32, 4]], [70, [132, 78, 6]], [125, [204, 142, 14]], [165, [244, 188, 32]],
  [200, [255, 218, 72]], [255, [255, 250, 205]]];
function gild(source) {                                  // the same pancake, recoloured by how light it is
  const cut = document.createElement("canvas");
  cut.width = source.width; cut.height = source.height; cut.res = source.res;
  const g = cut.getContext("2d");
  g.drawImage(source, 0, 0);
  const data = g.getImageData(0, 0, cut.width, cut.height), p = data.data;
  for (let i = 0; i < p.length; i += 4) {
    if (!p[i + 3]) continue;
    const light = Math.max(0, Math.min(255, (0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2] - 150) * 1.35 + 162));
    let k = 1;
    while (GOLD_STOPS[k][0] < light) k++;
    const [a, from] = GOLD_STOPS[k - 1], [b, to] = GOLD_STOPS[k], t = (light - a) / (b - a);
    for (let n = 0; n < 3; n++) p[i + n] = from[n] + (to[n] - from[n]) * t;
  }
  g.putImageData(data, 0, 0);
  g.globalCompositeOperation = "source-atop";            // a metal sheen from the top left
  const sheen = g.createLinearGradient(0, 0, cut.width, cut.height);
  [[0.18, 0], [0.32, 0.55], [0.46, 0], [0.72, 0], [0.8, 0.22], [0.9, 0]]
    .forEach(([at, a]) => sheen.addColorStop(at, `rgba(255,255,240,${a})`));
  g.fillStyle = sheen;
  g.fillRect(0, 0, cut.width, cut.height);
  return cut;
}
const gilded = new WeakMap();                            // per art set, each picture made when first wanted
function goldCakes(art) {
  if (!gilded.has(art)) {
    const made = {};
    gilded.set(art, new Proxy(made, { get: (_, name) => made[name] || (made[name] = gild(art[name])) }));
  }
  return gilded.get(art);
}
function twinkle(x, y, r, alpha) {                       // an eight-pointed glint
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha); ctx.fillStyle = "#fffbe6"; ctx.shadowColor = "#ffd84a"; ctx.shadowBlur = 10;
  ctx.beginPath();
  for (let n = 0; n < 8; n++) {
    const a = n * Math.PI / 4, reach = n % 2 ? r * 0.22 : r;
    ctx.lineTo(x + Math.cos(a) * reach, y + Math.sin(a) * reach);
  }
  ctx.closePath(); ctx.fill(); ctx.restore();
}

// ------------------------------------------------------------- drawing toolkit
let canvas = document.getElementById("game");           // phones swap in a fresh one; see freshCanvas()
let ctx = canvas.getContext("2d");                     // paintOn() swaps it for a moment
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

// image.res: how many of the picture's pixels make one screen unit
const wideOf = image => image.width / (image.res || 1), highOf = image => image.height / (image.res || 1);
function picture(image, x, y, alpha = 255, w = wideOf(image), h = highOf(image)) {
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
// Where a pancake is in the pan, before drawPan moves or enlarges it.
const center = i => {
  const n = App.game.size;
  return [PAN_X + (i % n - (n - 1) / 2) * CELL, PAN_Y + (Math.floor(i / n) - (n - 1) / 2) * CELL];
};
const link = () => location.origin + location.pathname.replace(/index\.html$/, "");

const App = {
  now: () => performance.now() / 1000,
  lastSpot: null, settings: { muted: false, soft_flash: false, dark: false, volume: 100 },
  player: { id: "", name: "", days: {} }, mode: "infinite", day: "", scores: null, scoreDay: "",
  slider: null, sliding: false, pending: null, flash: null, loadingDay: false,
  common: null, fromEnd: false,
  lineScores: null, tab: "daily", scroll: { daily: 0, line: 0 }, scrollers: [], grab: null,
  state: "menu", page: "main", mouse: [-1, -1], buttons: [], wordSpots: [],
  art: null, game: null, defs: {}, opened: 0, view: [0, 0, 1],

  loadSettings() {
    this.settings.soft_flash = matchMedia("(prefers-reduced-motion: reduce)").matches;
    try {
      const saved = JSON.parse(localStorage.getItem("griddle_settings") || "{}");
      for (const k in this.settings)
        if (typeof saved[k] === typeof this.settings[k]) this.settings[k] = saved[k];
    } catch (e) { /* private browsing: keep the defaults */ }
  },

  saveSettings() {
    try { localStorage.setItem("griddle_settings", JSON.stringify(this.settings)); } catch (e) { /* ok */ }
  },
  loadPlayer() {                                       // your name and daily results
    try {
      const saved = JSON.parse(localStorage.getItem("griddle_player") || "null");
      if (saved) Object.assign(this.player, saved);
    } catch (e) { /* private browsing: keep them in memory */ }
    // Testing on your own computer: add ?reset to the address to play today's again.
    if (["localhost", "127.0.0.1"].includes(location.hostname) && location.search === "?reset") {
      this.player = { id: "", name: this.player.name, days: {} };
      history.replaceState(null, "", location.pathname);
    }
    if (!this.player.id) { this.player.id = newId(); this.savePlayer(); }
  },
  savePlayer() {
    try { localStorage.setItem("griddle_player", JSON.stringify(this.player)); } catch (e) { /* ok */ }
  },
  record(day = centralToday()) { return this.player.days[day]; },
  setVolume(percent) {
    this.settings.volume = Math.max(0, Math.min(100, Math.round(percent)));
    Sounds.setVolume(this.settings.volume);
  },
  slideVolume(x) {                                    // `slide` is the Line Cook's moving pan
    const [left, , wide] = this.slider;
    this.setVolume(Math.round((x - left) / wide * 20) * 5);
  },

  resetRound() {
    Object.assign(this, {
      path: [], typed: "", dragging: false, lastXY: [0, 0], note: null, deadline: 0,
      flips: new Map(), swaps: new Map(), timeoutAt: null, bonusAt: null, bonusSeconds: 0, smoke: [],
      lastTick: null, shown: 0, queued: 0, nextDrop: 0, droppedAt: 0, clearAt: null,
      slide: null, peek: false, leaf: {}, sharing: null, golden: false,
    });
  },

  // ---- round control
  rules() { return MODES[this.mode]; },
  startRound(mode, wait = false) {                      // a random board
    this.mode = mode; this.flash = null;
    this.resetRound();
    this.game.setRules(this.rules());
    this.game.restart();
    this.game.newBoard();
    if (wait) this.ticket(); else this.begin();
  },
  ticket() {                                            // the board stays hidden until Begin
    this.state = "ready";
    Sounds.sizzle(false);
    Sounds.play("click");
  },
  leaveTicket() {
    const mode = this.mode;
    this.showMenu();
    if (mode !== "daily") this.openPage("modes");
  },
  // Today's board, once per day: after that this always leads back to the end screen.
  async startDaily() {
    if (this.loadingDay) return;
    this.loadingDay = true;
    const day = centralToday();
    Sounds.play("click");
    try {
      const reply = await fetch(`data/days/${day.slice(0, 7)}.json`);
      if (!reply.ok) throw new Error(reply.status);
      const { board } = (await reply.json())[day];
      if (this.state === "playing" || this.page !== "main" && this.state === "menu") return;
      this.loadPlayer();                                // another tab may have played
      this.mode = "daily"; this.day = day; this.flash = null;
      this.resetRound();
      this.game.setRules(this.rules());
      this.game.restart();
      this.game.setBoard(board);
      const record = this.record(day);
      if (!record) {
        this.ticket();
      } else {
        this.game.found = [...record.words];
        this.game.log = [...record.words];
        this.game.score = total(record.words);
        this.golden = record.words.includes(GOLD_WORD);
        this.state = "over";
        this.refreshScores(day);
        this.loadCommon(day);
      }
    } catch (e) {
      console.warn(e);
      this.flash = ["Today's board is not ready.", this.now() + 3];
    } finally { this.loadingDay = false; }
  },
  startSeconds() { return this.rules().seconds || R.START_SECONDS; },
  begin() {
    if (this.mode === "daily") {                        // today's one try starts here
      this.loadPlayer();
      if (this.day !== centralToday() || this.record(this.day)) {
        this.state = "menu"; this.page = "main";
        this.startDaily();
        return;
      }
      this.player.days[this.day] = { words: [], posted: false };
      this.savePlayer();
    }
    this.deadline = this.now() + this.startSeconds();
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
  openPage(page) {
    this.page = page; this.flash = null;
    loadMore(this.art, this.dark);
    Sounds.play("click");
  },

  // ---- leaderboard and sharing
  // "Top 12%" among everyone on that day's leaderboard so far, or "" if it isn't known.
  topPercent(day) { return this.standing && this.standing.day === day ? `Top ${this.standing.top}%` : ""; },
  noteStanding(day, found) {
    if (found.percent) this.standing = { day, top: found.percent };
    else if (this.standing && this.standing.day === day) this.standing = null;
  },
  // Where to ask about a day. The score lets you see your standing before you post it.
  scoresPath(day) {
    const record = this.record(day);
    return `api/scores?day=${day}&player=${encodeURIComponent(this.player.id)}` +
      (record ? `&score=${total(record.words)}` : "");
  },
  async askServer(day, path, body) {
    this.scores = FETCHING;
    try {
      const reply = await fetch(path, body && {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const found = await reply.json();                 // not JSON when there is no server
      if (!reply.ok) {
        if (reply.status === 422) { this.player.name = ""; this.savePlayer(); }
        this.scores = found.error || "Could not reach the leaderboard.";
        return;
      }
      if (body) { this.player.days[body.day].posted = true; this.savePlayer(); }
      this.noteStanding(day, found);
      this.scores = found;
    } catch (e) { this.scores = "The leaderboard is not available right now."; }
  },
  // Fetch a day's leaderboard. `post`: also send your waiting score (you pressed the button).
  refreshScores(day, post = false) {
    const record = this.record(day);
    if (post && record && !record.posted && this.player.name) this.askServer(day, "api/score",
      { day, player: this.player.id, name: this.player.name, words: record.words });
    else this.askServer(day, this.scoresPath(day));
  },
  // The words people found most that day. Yours are counted once, whether or not you post a score.
  async loadCommon(day) {
    const record = this.record(day), send = record && !record.counted;
    const common = this.common = { day, found: FETCHING };
    try {
      const reply = await fetch(send ? "api/found" : `api/found?day=${day}`, send ? {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day, player: this.player.id, words: record.words }) } : undefined);
      const found = await reply.json();
      if (!reply.ok) { common.found = found.error || "Could not reach the word counts."; return; }
      if (send && this.player.days[day]) { this.player.days[day].counted = true; this.savePlayer(); }
      common.found = found;
    } catch (e) { common.found = "The word counts are not available right now."; }
  },
  // ---- Line Cook's all-time board. Only your latest game waits to be added.
  keepLineRun() {
    const g = this.game;
    if (!g.score) { this.player.line = null; this.savePlayer(); return; }
    this.player.line = { rounds: [...g.rounds, g.round()], posted: false,
      score: g.score, griddles: g.plates, words: g.log.length };
    this.savePlayer();
  },
  async refreshLine(post = false) {
    const run = this.player.line, send = post && run && !run.posted && this.player.name;
    this.lineScores = FETCHING;
    try {
      // your line on this board may be under a different name from today's daily
      const mine = this.player.lineName || this.player.name;
      const reply = await fetch(send ? "api/line" : `api/line?name=${encodeURIComponent(mine)}`,
        send ? { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ player: this.player.id, name: this.player.name, rounds: run.rounds }) } : undefined);
      const found = await reply.json();
      if (!reply.ok) {
        if (reply.status === 422) { this.player.name = ""; this.savePlayer(); }
        this.lineScores = found.error || "Could not reach the leaderboard.";
        return;
      }
      if (send) { run.posted = true; this.player.renamable = true; this.player.lineName = this.player.name; this.savePlayer(); }
      this.lineScores = found;
    } catch (e) { this.lineScores = "The leaderboard is not available right now."; }
  },
  addLine() { if (this.askName()) this.refreshLine(true); },
  // the bulletin board; day and fromEnd are given when coming from an end screen
  showScores(day = centralToday(), fromEnd = false, tab = "daily") {
    if (!fromEnd) this.resetRound();      // from an end screen, the finished game is kept
    this.peek = false;
    this.sharing = null; this.fromEnd = fromEnd; this.tab = tab; this.grab = null;
    this.scroll = { daily: 0, line: 0 };
    this.state = "menu"; this.page = "scores"; this.flash = null;
    Sounds.sizzle(false);
    Sounds.play("click");
    this.scoreDay = day;
    this.refreshScores(this.scoreDay);
    this.refreshLine();
  },
  leaveScores() {                                       // back to where you came from
    if (!this.fromEnd) { this.showMenu(); return; }
    this.state = "over"; this.page = "main"; this.flash = null;
    Sounds.play("click");
  },
  scrollBy(key, by, most) { this.scroll[key] = Math.max(0, Math.min(most, this.scroll[key] + by)); },
  onWheel(x, y, by) {
    this.mouse = [x, y];
    if (this.state !== "menu" || this.page !== "scores") return;
    for (const s of this.scrollers)
      if (this.hover(...s.box)) this.scrollBy(s.key, by, s.most);
  },
  // A name box, filled in with the name you used last. Null if cancelled or too short.
  typeName(question) {
    const typed = window.prompt(`${question} (2 to 12 letters or numbers)`, this.player.name);
    if (typed === null) return null;
    const name = typed.replace(/[^A-Za-z0-9 _-]/g, "").trim().slice(0, 12).trim();
    if (name.length < 2) { this.flash = ["Use at least 2 letters", this.now() + 2.5]; return null; }
    return name;
  },
  // Asked every time a score is sent, so it goes up under the name you want that day.
  askName() {
    const name = this.typeName("Your name for the leaderboard");
    if (name === null) return false;
    if (!this.player.lineName) this.player.lineName = this.player.name;
    this.player.name = name;
    this.savePlayer();
    return true;
  },
  addScore(day) { if (this.askName()) this.refreshScores(day, true); },
  hasPosted() {
    return !!this.player.name && (!!(this.player.line && this.player.line.posted) || !!this.player.renamable ||
      Object.values(this.player.days).some(d => d.posted));
  },
  // Rename the scores already on the boards.
  async changeName() {
    const old = this.player.name, name = this.typeName("Your new leaderboard name");
    const line = this.player.lineName || old;
    if (name === null || name === old && name === line || this.renaming) return;
    this.renaming = true;
    let said = "Could not change the name. Try again later.";
    try {
      const reply = await fetch("api/name", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ player: this.player.id, from: line, name }) });
      const found = await reply.json();
      if (reply.ok) {
        this.player.name = name; this.player.renamable = true;
        this.player.lineName = found.elsewhere ? line : name;
        this.savePlayer();
        said = found.elsewhere ? "Changed. Your Line Cook best is from another device." : "Name changed!";
        this.refreshScores(this.scoreDay);
        this.refreshLine();
      } else if (found.error) said = found.error;
    } catch (e) { /* the message above */ }
    this.renaming = false;
    this.flash = [said, this.now() + 3.5];
  },
  // ---- the share window: a picture of the day's results, and the ways to send it
  openShare() {
    const line = this.mode === "line" && { griddles: this.game.plates, points: this.game.score };
    const words = line ? [...this.game.log] : this.record(this.day).words;
    this.sharing = { day: line ? null : this.day, line, words, at: this.now(), said: null, gif: null, png: null };
    Sounds.play("click");
    this.preparePictures(this.sharing);
  },
  // Gets the newest standing for the card first, but never waits long for it.
  async preparePictures(share) {
    if (share.line) { await this.makePictures(share); return; }
    try {
      const wait = window.AbortSignal && AbortSignal.timeout ? { signal: AbortSignal.timeout(2500) } : {};
      const reply = await fetch(this.scoresPath(share.day), wait);
      if (reply.ok) this.noteStanding(share.day, await reply.json());
    } catch (e) { /* no leaderboard: the card goes without it */ }
    share.top = this.topPercent(share.day);
    if (this.sharing === share) await this.makePictures(share);
  },
  closeShare() { this.sharing = null; Sounds.play("click"); },
  // Everything is made ahead of time, because browsers only let a page share or copy
  // right after a tap.
  async makePictures(share) {
    const page = document.createElement("canvas");
    page.width = SHARE_W * SHARE_SCALE; page.height = SHARE_H * SHARE_SCALE;
    page.getContext("2d", { willReadFrequently: true });
    const paint = t => this.paintOn(page, SHARE_SCALE, () => this.drawShareCard(share, t));
    const rest = () => new Promise(done => setTimeout(done, 0));
    try {
      paint(SHARE_TIME);
      share.png = await new Promise(done => page.toBlob(done, "image/png"));
      const gif = gifMaker(page), frames = 24;
      for (let n = 0; n <= frames; n++) {
        await rest();                                    // keep the preview moving
        if (this.sharing !== share) return;
        paint(SHARE_TIME * n / frames);
        gif.add(page, n < frames ? Math.round(SHARE_TIME * 100 / frames) : 400);
      }
      share.gif = new File([gif.finish()], `griddle-${share.line ? "line-cook" : dayNumber(share.day)}.gif`,
        { type: "image/gif" });
    } catch (e) { console.warn(e); share.failed = true; }
  },
  paintOn(page, scale, draw) {
    const old = [ctx, this.scale];
    [ctx, this.scale] = [page.getContext("2d"), scale];
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    try { draw(); } finally { [ctx, this.scale] = old; }
  },
  canSend() { return !!navigator.share && matchMedia("(pointer: coarse)").matches; },
  async send() {                                        // the phone's own share sheet
    const { gif } = this.sharing, files = gif ? [gif] : [];
    const withPicture = !!gif && !!navigator.canShare && navigator.canShare({ files });
    const text = this.shareWords(!withPicture);
    try { await navigator.share(withPicture ? { files, text } : { text }); }
    catch (e) { if (e.name !== "AbortError") this.copyText(); }
  },
  shareWords(bars) {
    const { day, line, words, top } = this.sharing;
    if (!line) return shareText(day, words, link(), bars, top);
    const { griddles, points } = line;
    return ["Griddle Line Cook",
      `${griddles} griddle${griddles === 1 ? "" : "s"}, ${countWords(words.length)}, ${points} points`,
      ...(bars && griddles ? ["\u{1F95E}".repeat(Math.min(20, griddles))] : []),
      `Beat my stack: ${link()}`].join("\n");
  },
  say(message) { if (this.sharing) this.sharing.said = [message, this.now() + 2.5]; },
  async copyText() {
    const text = this.shareWords(true);
    try {
      await navigator.clipboard.writeText(text);
      this.say("Copied!");
    } catch (e) { window.prompt("Copy your result:", text.replace(/\n/g, " | ")); }
  },
  async copyPicture() {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": this.sharing.png })]);
      this.say("Copied!");
    } catch (e) { console.warn(e); this.say("This browser can't copy pictures."); }
  },
  savePicture() {
    const a = document.createElement("a"), file = this.sharing.gif;
    a.href = URL.createObjectURL(file); a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    this.say("Saved to your downloads.");
  },
  async toggle(name) {
    this.settings[name] = !this.settings[name];
    Sounds.muted = this.settings.muted;
    if (Sounds.muted) Sounds.sizzle(false);
    Sounds.play("click");
    this.saveSettings();
    if (name === "dark") {
      const dark = this.settings.dark;
      try {
        const art = await loadArt(dark);
        await loadMore(art, dark);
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
  secondsLeft() {
    if (this.slide) return this.slide.left;               // the clock waits for the next pan
    return Math.max(0, this.deadline - this.now());
  },
  timedOut() { return this.timeoutAt !== null && this.now() - this.timeoutAt < R.TIMEOUT_SECONDS; },
  canPlay() { return this.state === "playing" && this.secondsLeft() > 0 && !this.slide && !this.timedOut(); },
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
    if (this.mode === "daily") {                        // saved as you go, even if you quit
      this.player.days[this.day].words = [...this.game.found];
      this.savePlayer();
    }
    this.queued += Math.floor(gained / R.PANCAKE_POINTS);
    path.forEach((i, n) => this.flips.set(i, [now + n * 0.06, oldBurn, false]));
    const treat = word === GOLD_WORD ? GOLD_SECONDS : 0;     // the name of the house
    if (treat) {
      this.golden = true;
      this.deadline += treat;
      this.bonusAt = now; this.bonusSeconds = treat;
    }
    if (filled && this.rules().plates) {                // this griddle is done
      this.game.plates++;
      this.game.stack = 0;
      this.queued = this.game.stackSize - this.shown;
      const extra = this.rules().plateBonus;
      this.slide = { from: now + SLIDE_WAIT, left: this.deadline - now + extra, burn: oldBurn, board: null };
      this.bonusAt = now; this.bonusSeconds = extra + treat;
    } else if (filled) {
      const bonus = this.rules().bonus * filled;
      this.deadline += bonus;
      this.bonusAt = now; this.bonusSeconds = bonus + treat;
      if (oldBurn)                                     // saved! everything flips over
        for (let i = 0; i < this.game.size ** 2; i++)
          this.flips.set(i, [now + (Math.floor(i / this.game.size) + i % this.game.size) * 0.05,
            oldBurn, true]);
    }
    if (this.rules().swaps)                            // remember the old letter until mid-flip
      this.swaps.set(path[0], [this.flips.get(path[0])[0], this.game.swapLetter(path[0], path)]);
  },

  update() {
    const now = this.now();
    if (this.state !== "playing") return;
    for (const [i, f] of this.flips) if (now >= f[0] + FLIP_TIME) this.flips.delete(i);
    for (const [i, s] of this.swaps) if (now >= s[0] + FLIP_TIME + SHINE_TIME) this.swaps.delete(i);
    if (this.note && now > this.note[2]) this.note = null;
    if (this.clearAt !== null) {
      if (now > this.clearAt + 0.55) { this.shown = 0; this.clearAt = null; }
    } else if (this.queued && now >= this.nextDrop) {
      this.queued--; this.shown++;
      this.droppedAt = now; this.nextDrop = now + 0.08;
      Sounds.play("plop");
      if (this.shown === this.game.stackSize) { this.clearAt = now + 0.12; Sounds.play("stack"); }
    }
    if (this.slide) {
      const slide = this.slide;
      if (!slide.board && now >= slide.from) {           // out with the old pan, in with the new
        slide.board = this.game.board;
        this.flips.clear(); this.smoke = []; this.note = null;
        this.game.rounds.push(this.game.round());
        this.game.newBoard();
        Sounds.play("flip");
      }
      if (now >= slide.from + SLIDE_TIME) {
        this.slide = null; this.lastTick = null;
        this.deadline = now + slide.left;
      }
      return;
    }
    const left = this.secondsLeft(), burn = this.burn();
    if (burn) {
      if (Math.random() < burn * 0.015) {
        const [x, y] = center(randInt(this.game.size ** 2));
        this.smoke.push([x + randInt(61) - 30, y - 20, now, uniform(-14, 14)]);
      }
      if (Math.floor(left) !== this.lastTick) { this.lastTick = Math.floor(left); Sounds.play("tick"); }
    }
    this.smoke = this.smoke.filter(p => now - p[2] < SMOKE_TIME);
    if (left <= 0) {
      Object.assign(this, { state: "over", path: [], typed: "", dragging: false, timeoutAt: null });
      Sounds.sizzle(false);
      Sounds.play("over");
      if (this.mode === "daily") { this.refreshScores(this.day); this.loadCommon(this.day); }
      if (this.mode === "line") this.keepLineRun();
    }
  },

  // ---- input
  // where the pan's middle is on the screen, and how much its pancakes are enlarged
  panSpot() { return [tall ? W / 2 : PAN_X, tall ? TALL_PAN : PAN_Y, { 3: 1.25, 5: 0.8 }[this.game.size] || 1]; },
  cellAt(x, y) {
    const [px, py, zoom] = this.panSpot();
    x = (x - px) / zoom + PAN_X; y = (y - py) / zoom + PAN_Y;
    for (let i = 0; i < this.game.size ** 2; i++) {
      const [cx, cy] = center(i);
      if ((x - cx) ** 2 + (y - cy) ** 2 <= (CELL * 0.4) ** 2) return i;
    }
    return null;
  },
  extend(i) {
    if (i === null) return;
    const p = this.path;
    if (p.length > 1 && i === p[p.length - 2]) p.pop();
    else if (!p.includes(i) && neighbors(p[p.length - 1], this.game.size).includes(i)) { p.push(i); Sounds.play("pop"); }
  },
  onPress(x, y) {
    this.mouse = [x, y];
    if (this.slider && this.state === "menu" && this.page === "settings") {
      const [sx, sy, sw, sh] = this.slider;
      if (sx - 14 <= x && x <= sx + sw + 14 && sy <= y && y <= sy + sh) {
        this.sliding = true;
        this.slideVolume(x);
        return;
      }
    }
    for (const [rectangle, action, onLift] of this.buttons) {
      const [bx, by, bw, bh] = rectangle;
      if (bx <= x && x < bx + bw && by <= y && y < by + bh) {
        // sharing and typing a name must wait for the finger to lift
        if (onLift) this.pending = [rectangle, action]; else action();
        return;
      }
    }
    if (this.state === "menu" && this.page === "scores") {   // drag a list to scroll it
      const s = this.scrollers.find(s => this.hover(...s.box));
      if (s) this.grab = { ...s, from: y, start: this.scroll[s.key] };
      return;
    }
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
  onRelease(x, y) {
    if (this.sliding) {
      this.sliding = false;
      this.saveSettings();
      Sounds.play("word");                              // hear the new level
    }
    this.grab = null;
    if (this.pending) {
      const [[bx, by, bw, bh], action] = this.pending;
      this.pending = null;
      if (bx <= x && x < bx + bw && by <= y && y < by + bh) action();
    }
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
    if (this.state === "ready") {
      if (enter) this.begin(); else if (escape) this.leaveTicket();
    } else if (this.state === "menu" && this.page === "scores") {
      if (escape) this.leaveScores();
    } else if (this.state === "menu") {
      if (this.page === "settings" && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        this.setVolume(this.settings.volume + (event.key === "ArrowRight" ? 5 : -5));
        this.saveSettings();
        Sounds.play("word");
      } else if (escape && this.page !== "main") this.openPage("main");
      else if (enter && this.page === "main") this.startDaily();
    } else if (this.state === "over") {
      if (escape && this.sharing) this.closeShare();
      else if (escape && this.peek) this.lookAtBoard(false);
      else if (enter && this.mode !== "daily" && !this.peek) Ads.between("play-again", () => this.startRound(this.mode));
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
  // Draw something elsewhere and larger or smaller. Its buttons and hovering follow along.
  at(x, y, scale, draw) {
    const old = this.view;
    this.view = [old[0] + x * old[2], old[1] + y * old[2], old[2] * scale];
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    draw();
    ctx.restore();
    this.view = old;
  },
  place(x, y, w, h) {
    const [ox, oy, scale] = this.view;
    return [ox + x * scale, oy + y * scale, w * scale, h * scale];
  },
  hover(...box) {
    const [mx, my] = this.mouse, [x, y, w, h] = this.place(...box);
    return x <= mx && mx < x + w && y <= my && my < y + h;
  },
  button(x, y, w, h, label, action, color = RED, onLift = false, size = 20) {
    this.buttons.push([this.place(x, y, w, h), action, onLift]);
    let face = this.paper(color);
    if (this.hover(x, y, w, h)) face = mix(face, WHITE, this.dark ? 0.08 : 0.16);
    this.panel(x, y, w, h, face, mix(face, ESPRESSO, 0.45), 11);
    this.text(label, x + w / 2, y + h / 2, size, PAPER, "center", true, null, w - 14);
  },

  // ---- screens
  draw() {
    this.buttons = []; this.wordSpots = []; this.slider = null; this.scrollers = [];
    if (this.state === "ready") { this.drawTicket(); return; }
    if (this.state === "menu") {
      if (this.page === "scores") { this.drawBoard(); return; }
      if (this.page === "modes") { this.drawModes(); return; }
      this.drawScene();
      this.drawCard();
    } else {
      this.drawStove();
      if (this.state === "over" && !this.peek) this.drawReceipt();
      if (!this.sharing && !(this.dragging || this.timedOut())) this.drawDefinition();
      if (!this.dark) {                                // easier on the eyes, same colors
        const v = Math.floor(R.DAY_BRIGHTNESS * 255 / 100);
        ctx.globalCompositeOperation = "multiply";
        rect([v, v, v], 0, 0, W, H);
        ctx.globalCompositeOperation = "source-over";
      }
      if (this.sharing) this.drawShare();              // as bright as the picture itself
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
        picture(art["star" + kind], x * W / 1440 - 8, y * H / 810 - 8, bright * (0.62 + 0.38 * Math.sin(t * speed + phase)));
    if (tall) {                                        // the same hills, seen through a taller window
      const zoom = Math.max(1.15, W / 720);
      this.at(W / 2 - 610 * zoom, H - 810 * zoom, zoom, () => this.drawLand(t, p));
      picture(art.title, W / 2 - 350, 14, 255, 700, 700 * art.title.height / art.title.width);
    } else {
      this.drawLand(t, p);
      picture(art.title, 8, 26);
    }
  },
  drawLand(t, p) {
    const art = this.art;
    picture(art.sun, 120, Math.floor(515 - 118 * p) - 210);
    [[64, 3.2, 130], [300, 2.1, 110], [190, 4.0, 90]].forEach(([y, speed, alpha], n) =>
      picture(art["cloud" + n], (n * 560 + 60 + t * speed) % (1440 + 380) - 370, y, alpha));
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
  },

  // ---- menu: the printed card
  drawCard() {
    const [x, y, w, h] = CARD, top = 700 * this.art.title.height / this.art.title.width + 26;
    const zoom = tall ? Math.min(1.45, (H - top - 22) / h, (W - 60) / w) : 1;
    const page = { main: this.pageMain, rules: this.pageRules, settings: this.pageSettings }[this.page];
    const draw = () => {
      picture(this.art.card, x - 10, y - 10);
      page.call(this, x + 66, y, w - 132, h);
    };
    if (tall) this.at(W / 2 - (x + w / 2) * zoom, top - y * zoom, zoom, draw); else draw();
  },
  ruleLine(x, y, w) {
    const step = w / 8;
    for (let n = 0; n < 8; n++)
      rect(this.ink([206, 178, 146]), Math.floor(x + n * step + 5), Math.floor(y + (n * 7 % 3) - 1),
        Math.floor(step - 11), 3);
  },
  // name may be two lines, split by a line break; a long blurb wraps by itself
  choice(x, y, w, h, name, blurb, action, size = 46) {
    this.buttons.push([this.place(x, y, w, h), action]);
    const lit = this.hover(x, y, w, h), names = name.split("\n");
    if (lit) this.panel(x, y, w, h, [250, 228, 176], [228, 196, 132], 12);
    names.forEach((line, n) => this.text(line, x + w / 2,
      y + h * (names.length > 1 ? 0.21 : 0.38) + n * size * 1.12, size, lit ? DEEP_RED : RED, "center"));
    const rows = this.wrap(blurb, 21, w - 12);
    rows.forEach((row, n) => this.text(row, x + w / 2,
      y + h * (names.length > 1 ? 0.83 : 0.76) + (n - (rows.length - 1) / 2) * 28, 21, DEEP_TEAL, "center", false));
  },
  pageMain(x, y, w, h) {
    const items = [["DAILY", this.record() ? "See today's result" : `${prettyDay(centralToday())} - one try`,
      () => this.startDaily()],
      ["ADDITIONAL\nGAME MODES", "More ways to play", () => this.openPage("modes"), 27],
      ["LEADERBOARD", "See the leaders", () => this.showScores(), 34],
      ["MULTIPLAYER", "Cook with friends", () => this.openMultiplayer(), 34],
      ["SETTINGS", 'The "Kitchen"', () => this.openPage("settings")]];
    items.forEach(([name, blurb, action, size = 36], n) => {
      const top = y + 49 + n * 126;
      this.choice(x + 2, top, w - 4, 100, name, blurb, action, size);
      if (n < items.length - 1) this.ruleLine(x + 8, top + 112, w - 16);
    });
    if (this.flash && this.now() < this.flash[1])
      this.text(this.flash[0], x + w / 2, y + h - 38, 18, DEEP_RED, "center");
  },
  // ---- the Game Modes screen: a menu lying on the counter
  drawModes() {
    const art = this.art, image = tall ? art.modes_tall : art.modes;
    rect(this.dark ? [71, 91, 95] : MINT, 0, 0, W, H);
    if (image) picture(image, tall ? W / 2 - TALL_ART / 2 : 0, 0);
    const items = [["Kitchen Master", "New letters appear with each word made", "kitchen"],
      ["Line Cook", "How many Griddles can you finish?", "line"],
      ["Infinite", "All you can eat", "infinite"]];
    // each game is a heading in script, a red rule and a line of print
    const list = (x, y, w, h, gap, size, small) => items.forEach(([name, blurb, mode], n) => {
      const top = y + n * (h + gap), wide = n < 2 ? w : w * 0.72;      // room for the fork and spoon
      const box = [x, top, wide, h], lit = this.hover(...box);
      this.buttons.push([this.place(...box), () => this.startRound(mode, true)]);
      if (lit) this.panel(...box, [250, 228, 176], [228, 196, 132], 12);
      ctx.font = `${size}px GriddleScript, Poppins, sans-serif`;
      ctx.fillStyle = ctx.strokeStyle = css(this.ink(lit ? DEEP_RED : RED));
      ctx.lineWidth = size / 26; ctx.lineJoin = "round";
      ctx.fillText(name, x + 20, top + h * 0.48);
      ctx.strokeText(name, x + 20, top + h * 0.48);
      rect(this.ink(RED), x + 20, top + h * 0.6, wide - 40, 4);
      this.text(blurb, x + 20, top + h * 0.79, small, ESPRESSO, "left", false, null, wide - 40);
    });
    if (tall)
      this.at(W / 2 - TALL_ART / 2, 0, 1, () => {        // from here on, places in the picture
        list(202, 270, 556, 186, 14, 84, 26);
        this.button(222, 890, 190, 76, "Back", () => this.openPage("main"), TEAL, false, 27);
      });
    else {
      list(462, 244, 516, 132, 8, 66, 23);
      this.button(482, 676, 140, 48, "Back", () => this.openPage("main"), TEAL);
    }
  },
  pageRules(x, y, w, h) {
    this.text("RULES", x + w / 2, y + 78, 46, RED, "center");
    this.ruleLine(x + 8, y + 126, w - 16);
    let top = y + 166;
    ["Make as many 3+ letter words as possible before the timer runs out",
      "Bigger words are worth more pancakes", "A stack of six pancakes adds more time"].forEach((line, n) => {
      if (n) { this.ruleLine(x + 60, top - 6, w - 120); top += 34; }
      for (const row of this.wrap(line, 24, w + 10)) {
        this.text(row, x + w / 2, top, 24, ESPRESSO, "center", false);
        top += 35;
      }
      top += 8;
    });
    this.button(x + w / 2 - 70, y + h - 92, 140, 46, "Back", () => this.openPage("settings"));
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
      const top = y + 146 + n * 82 + (n ? 82 : 0);       // volume goes second
      this.buttons.push([this.place(x, top, w, 64), action]);
      if (this.hover(x, top, w, 64)) this.panel(x, top, w, 64, [250, 228, 176], [228, 196, 132], 12);
      const note = name === "Bright effects" ? "Time outs flash. Soft dims it." : "";
      this.text(name, x + 14, top + (note ? 22 : 32), 22, ESPRESSO);
      if (note) this.text(note, x + 14, top + 49, 15, BROWN, "left", false, null, w - 28);
      this.text(value, x + w - 14, top + (note ? 22 : 32), 22, DEEP_TEAL, "right");
    });
    this.drawSlider(x, y + 228, w);
    this.button(x + w / 2 - 148, y + h - 92, 140, 46, "Rules", () => this.openPage("rules"), TEAL);
    this.button(x + w / 2 + 8, y + h - 92, 140, 46, "Back", () => this.openPage("main"));
  },

  drawSlider(x, y, w) {
    const level = this.settings.volume / 100, left = x + 18, wide = w - 36, mid = y + 54;
    this.text("Volume", x + 14, y + 22, 22, ESPRESSO);
    this.text(`${this.settings.volume}%`, x + w - 14, y + 22, 22, DEEP_TEAL, "right");
    this.slider = this.place(left, y + 34, wide, 40);
    round(this.ink([218, 204, 182]), left, mid - 4, wide, 8, 4);
    if (level) round(this.ink(TEAL), left, mid - 4, Math.max(8, wide * level), 8, 4);
    ctx.fillStyle = css(this.ink(RED));
    ctx.beginPath();
    ctx.arc(left + wide * level, mid, 13, 0, Math.PI * 2);
    ctx.fill();
  },

  // ---- the order ticket, before any game
  drawTicket() {
    const art = this.art, [px, py] = this.panSpot(), daily = this.mode === "daily";
    const { name, plates, stack, bonus, swaps, plateBonus } = this.rules();
    const back = tall ? art.tall : art.bare;
    if (tall) rect(this.dark ? [71, 91, 95] : MINT, 0, 0, W, H);
    if (back && art.pan) {                              // an empty pan: the board stays hidden
      picture(back, tall ? W / 2 - TALL_ART / 2 : 0, 0);
      picture(art.pan, px - 360, py - 360);
    }
    rect(ESPRESSO, 0, 0, W, H, 110);
    const lines = plates ? [`${this.startSeconds()} seconds on the clock`,
      `${stack * R.PANCAKE_POINTS} points finishes a griddle`, `Each griddle adds ${plateBonus} seconds`]
      : [`${this.startSeconds()} seconds on the clock`, `A stack of ${stack} adds ${bonus} seconds`,
        swaps ? "Every word brings a new letter" : daily ? "One try a day" : "Play as often as you like"];
    const w = 500, h = 520;
    const draw = () => {
      const x = px - w / 2, y = py - h / 2 - 16;
      this.paperSlip(x, y, w, h);
      round(this.ink([186, 188, 186]), px - 90, y - 26, 180, 46, 10);
      ctx.fillStyle = css([136, 138, 138]);
      ctx.beginPath(); ctx.arc(px, y - 4, 9, 0, Math.PI * 2); ctx.fill();
      this.text("ORDER UP", px, y + 80, 24, DEEP_TEAL, "center");
      this.text(daily ? `Daily - ${prettyDay(this.day)}` : name, px, y + 136, 54, RED, "center", true, null, w - 40);
      this.ruleLine(x + 40, y + 182, w - 80);
      lines.forEach((line, n) => this.text(line, px, y + 228 + n * 46, 24, ESPRESSO, "center", false, null, w - 40));
      this.button(px - 150, y + 370, 300, 84, "BEGIN", () => this.begin(), RED, false, 40);
      const box = [px - 110, y + 466, 220, 40];
      this.buttons.push([this.place(...box), () => this.leaveTicket()]);
      this.text("Back to menu", px, y + 486, 20, this.hover(...box) ? RED : BROWN, "center", false);
    };
    if (tall) this.at(px * (1 - 1.25), py * (1 - 1.25), 1.25, draw); else draw();
  },

  // ---- the bulletin board
  drawBoard() {
    const dark = this.dark;                             // the board keeps its daytime colors
    this.dark = false;
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const circle = (x, y, r, c, a = 1) => {
      ctx.fillStyle = css(c, a); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    };
    const shadow = on => {
      ctx.shadowColor = on ? "rgba(40,20,10,.4)" : "transparent";
      ctx.shadowBlur = on ? 14 * this.scale : 0; ctx.shadowOffsetY = on ? 8 * this.scale : 0;
    };
    const sheet = (color, x, y, w, h) => { shadow(true); rect(color, x, y, w, h); shadow(false); };
    const pin = (x, y, c = RED) => {
      shadow(true); circle(x, y, 12, mix(c, ESPRESSO, 0.25)); shadow(false);
      circle(x - 1, y - 1, 9, c); circle(x - 4, y - 4, 3, WHITE, 0.6);
    };
    const note = (cx, cy, w, h, turn, color, lines, size) => {
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(turn);
      sheet(color, -w / 2, -h / 2, w, h);
      rect(WHITE, -34, -h / 2 - 10, 68, 22, 120);
      lines.forEach((line, i) => this.text(line, 0, -(lines.length - 1) * size * 0.65 + i * size * 1.3, size,
        ESPRESSO, "center", i === 0, null, w - 16));
      ctx.restore();
    };
    const stripes = (x, y, n) => { for (let k = 0; k < n; k++) rect(k % 2 ? [214, 88, 78] : CREAM, x + k * 20, y, 20, 14); };
    // the cork
    rect([86, 60, 46], 0, 0, W, H);
    const edge = tall ? 26 : 36, cw = W - edge * 2, ch = H - edge * 2;
    round([110, 70, 44], edge - 22, edge - 22, cw + 44, ch + 44, 14);
    round([156, 104, 66], edge - 14, edge - 14, cw + 28, ch + 28, 10);
    if (!this.cork || this.cork.width !== cw || this.cork.height !== ch) {     // speckled once, then reused
      this.cork = document.createElement("canvas");
      this.cork.width = cw; this.cork.height = ch;
      const g = this.cork.getContext("2d");
      g.fillStyle = css([196, 150, 100]); g.fillRect(0, 0, cw, ch);
      for (let i = 0; i < cw * ch / 160; i++) {
        g.fillStyle = css([[170, 122, 76], [218, 176, 126], [146, 100, 62], [206, 164, 112]][i % 4], 0.7);
        g.beginPath(); g.arc(3 + rnd() * (cw - 6), 3 + rnd() * (ch - 6), 1 + rnd() * 2.4, 0, Math.PI * 2); g.fill();
      }
    }
    ctx.drawImage(this.cork, edge, edge);

    const daily = { key: "daily", title: "DAILY", sub: prettyDay(this.scoreDay), color: RED, found: this.scores,
      none: "No scores yet today." };
    const line = { key: "line", title: "LINE COOK", sub: "All time", color: TEAL, found: this.lineScores,
      none: "No scores yet." };
    const kitchen = { key: "kitchen", title: "KITCHEN MASTER", sub: "Coming soon", color: DEEP_TEAL };
    const record = this.record(this.scoreDay), run = this.player.line;
    // under each list: the button for a score that is waiting, or where you stand
    const foot = (list, x, y, w, h, size, idle) => {
      const waiting = list.key === "daily" ? record && !record.posted && record.words.length : list.key === "line" && run && !run.posted;
      if (waiting && list.found !== FETCHING)
        this.button(x, y, w, h, "Add my score",
          () => list.key === "daily" ? this.addScore(this.scoreDay) : this.addLine(), list.color, true, size);
      else {
        const you = typeof list.found === "object" && list.found && list.found.you;
        const top = you && (list.found.percent || Math.ceil(you.rank * 100 / list.found.total));
        this.text(you ? `You: #${you.rank} of ${list.found.total} \u00b7 Top ${top}%` : idle, x + w / 2, y + h / 2,
          you ? size : size - 4, you ? DEEP_TEAL : BROWN, "center", !!you, null, tall ? W - 180 : 300);
      }
    };
    // ten rows showing; the rest of the top 100 scrolls into view
    const rows = (list, x, y, w, step, size) => {
      const tallness = step * 10, found = list.found;
      if (list.key === "kitchen") {
        for (let i = 0; i < 10; i++) rect([224, 208, 186], x + 6, y + (i + 1) * step - 1, w - 12, 2);
        this.panel(x + w / 2 - 100, y + step * 4, 200, 60, BUTTER, null, 10);
        this.text("Coming soon", x + w / 2, y + step * 4 + 30, 24, DEEP_RED, "center");
        return;
      }
      if (!found || typeof found !== "object" || !found.top.length) {
        const said = typeof found === "object" && found ? list.none : found || FETCHING;
        this.wrap(String(said), size, w - 30).forEach((row, n) =>
          this.text(row, x + w / 2, y + 40 + n * 32, size, BROWN, "center", false));
        return;
      }
      const top = found.top.slice(0, 100), most = Math.max(0, top.length * step - tallness);
      const at = this.scroll[list.key] = Math.min(this.scroll[list.key], most);
      this.scrollers.push({ key: list.key, most, box: [x, y, w, tallness] });
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, tallness); ctx.clip();
      top.forEach((row, i) => {
        const mid = y + step * (i + 0.5) - at;
        if (mid < y - step || mid > y + tallness + step) return;
        if (i % 2) rect([241, 230, 208], x + 2, mid - step / 2, w - 18, step);
        if (i < 3) circle(x + 22, mid, 14, [[240, 190, 70], [190, 192, 196], [204, 136, 84]][i]);
        this.text(String(i + 1), x + 22, mid, i > 98 ? 12 : size - 5, ESPRESSO, "center");
        const grid = row.griddles !== undefined;
        this.text(row.name, x + 46, mid, size, row.you ? DEEP_RED : ESPRESSO, "left", row.you,
          null, w - (grid ? w > 400 ? 220 : 192 : 130));
        if (grid) this.text(`${row.griddles} gr.`, x + w - 92, mid, size - 6, BROWN, "right", false);
        this.text(String(row.score), x + w - 24, mid, size, list.color, "right", true, null, 64);
      });
      ctx.restore();
      if (most) {
        const bar = Math.max(30, (tallness - 8) * tallness / (top.length * step));
        round([224, 208, 186], x + w - 10, y + 4, 8, tallness - 8, 4);
        round(mix(list.color, PAPER, 0.15), x + w - 10, y + 4 + (tallness - 8 - bar) * at / most, 8, bar, 4);
      }
    };
    const heading = (list, x, y, w) => {
      this.panel(x, y, w, 60, list.color, mix(list.color, ESPRESSO, 0.4), 9);
      this.text(list.title, x + w / 2, y + 22, 24, PAPER, "center", true, null, w - 20);
      this.text(list.sub, x + w / 2, y + 46, 14, PAPER, "center", false);
    };
    const flash = (x, y) => {
      if (this.flash && this.now() < this.flash[1]) this.text(this.flash[0], x, y, 20, DEEP_RED, "center", true, PAPER);
    };

    if (!tall) {                                        // three guest checks, side by side
      sheet(CREAM, 160, 55, 1120, 700);
      stripes(160, 55, 56); stripes(160, 741, 56);
      this.text("TOP OF THE STACK", 720, 108, 38, RED, "center");
      [daily, line, kitchen].forEach((list, i) => {
        const cx = 360 + i * 360, x = cx - 155;
        sheet([240, 240, 218], cx - 165, 146, 330, 580);
        heading(list, x, 156, 310);
        rows(list, x, 230, 310, 44, 21);
        foot(list, cx - 90, 678, 180, 40, 18, "Guest check");
        pin(cx, 144, [RED, TEAL, [230, 170, 60]][i]);
      });
      note(106, 130, 118, 112, -0.1, BUTTER, ["Top 100", "scroll", "down!"], 19);
      note(1336, 660, 118, 112, 0.09, BLUSH, ["Tip the", "cook"], 20);
      note(1336, 136, 112, 100, 0.07, MINT, ["Pie @", "3pm"], 20);
      flash(720, 770);
      if (this.hasPosted()) this.button(1104, 90, 150, 38, "Change name", () => this.changeName(), BROWN, true, 16);
      this.button(48, 708, 130, 52, "\u2039 Back", () => this.leaveScores(), TEAL, false, 22);
    } else {                                            // a phone: one list at a time, with tabs
      const h = Math.min(H - 270, 1040), top = 150;
      sheet(PAPER, 60, top, W - 120, h);
      for (let n = 0; n < (W - 120) / 20 - 1; n++) rect(n % 2 ? [214, 88, 78] : CREAM, 70 + n * 20, top + 12, 20, 12);
      ctx.font = "78px GriddleScript, Poppins, sans-serif";
      ctx.textAlign = "center"; ctx.fillStyle = css(RED);
      ctx.fillText("Leaderboard", W / 2, top + 106);
      ctx.textAlign = "left";
      const tw = (W - 180) / 3;
      [["daily", "Daily"], ["line", "Line Cook"], ["kitchen", "Kitchen"]].forEach(([key, name], i) =>
        this.button(80 + i * (tw + 10), top + 136, tw, 70, name, () => { this.tab = key; Sounds.play("click"); },
          this.tab === key ? { daily: RED, line: TEAL, kitchen: DEEP_TEAL }[key] : [180, 160, 132], false, 26));
      const list = { daily, line, kitchen }[this.tab], step = Math.min(70, (h - 340) / 10);
      if (this.flash && this.now() < this.flash[1])     // a message takes the subtitle's place
        this.text(this.flash[0], W / 2, top + 230, 24, DEEP_RED, "center", true, null, W - 150);
      else this.text(list.sub, W / 2, top + 230, 22, BROWN, "center", false);
      rows(list, 86, top + 250, W - 172, step, Math.min(30, Math.round(step * 0.55)));
      foot(list, W / 2 - 160, top + h - 82, 320, 68, 28, "");
      pin(76, top - 4); pin(W - 76, top - 4, TEAL);
      note(150, 86, 190, 88, -0.08, BUTTER, ["Order up!", prettyDay(this.scoreDay)], 22);
      note(W - 160, 82, 190, 84, 0.07, MINT, ["Top 100", "scroll down"], 22);
      const posted = this.hasPosted();
      this.button(W / 2 - (posted ? 250 : 120), H - 96, 240, 66, "\u2039 Back", () => this.leaveScores(), TEAL, false, 28);
      if (posted)
        this.button(W / 2 + 10, H - 96, 240, 66, "Change name", () => this.changeName(), BROWN, true, 28);
    }
    this.dark = dark;
  },

  // ---- playing: the pan
  drawStove() {
    const now = this.now(), art = this.art, loose = tall || this.rules().plates;
    if (tall) {
      rect(this.dark ? [71, 91, 95] : MINT, 0, 0, W, H);
      if (art.tall) picture(art.tall, W / 2 - TALL_ART / 2, 0);
    } else picture(loose && art.bare && art.pan ? art.bare : art.stove, 0, 0);
    const slide = this.slide, burn = this.state === "playing" ? this.burn() : this.peek ? 0 : 5;
    if (slide && slide.board) {                        // one pan leaves as the next arrives
      let f = Math.min(1, (now - slide.from) / SLIDE_TIME);
      f = f * f * (3 - 2 * f);
      const far = W / 2 + 520;
      this.drawPan(-far * f, slide.board, slide.burn, loose);
      this.drawPan(far * (1 - f), this.game.board, 0, loose);
    } else this.drawPan(0, this.game.board, slide ? slide.burn : burn, loose);
    if (this.peek) { this.drawPeek(); return; }
    if (tall) { this.drawTall(now); return; }
    this.drawBanner();
    this.drawTimer();
    this.drawStack(now);
    this.drawBonus(now);
    if (this.rules().plates) {
      this.panel(34, 642, 264, 66, PAPER, null, 12);
      this.text("GRIDDLES", 58, 675, 24, DEEP_TEAL);
      this.text(String(this.game.plates), 274, 675, 42, RED, "right");
    }
    this.drawCheck();
  },
  // The pan and everything in it. loose: this pan isn't part of the stove's own picture.
  drawPan(slid, board, burn, loose) {
    const [px, py, zoom] = this.panSpot();
    if (!loose) { this.drawCakes(board, burn); return; }
    this.at(px + slid - PAN_X, py - PAN_Y, 1, () => {
      if (this.art.pan) picture(this.art.pan, PAN_X - 360, PAN_Y - 360);
      this.at(PAN_X * (1 - zoom), PAN_Y * (1 - zoom), zoom, () => this.drawCakes(board, burn, zoom));
    });
  },
  drawCakes(board, burn, zoom = 1) {
    const now = this.now(), art = this.art, wide = PAN_R / zoom, size = this.game.size;
    picture(art.glow, PAN_X - wide, PAN_Y - wide, 70 + burn * 14 + 8 * Math.sin(now * 1.6), wide * 2, wide * 2);
    const path = this.dragging ? this.path : this.peek ? this.traced() : [];
    const cakes = this.golden ? goldCakes(art) : art;
    const airborne = [], half = wideOf(art.cake00) / 2;
    for (let i = 0; i < size * size; i++) {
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
        const lit = cakes[`lit${look}${shownBurn}`];
        picture(lit, x - wideOf(lit) / 2, y - highOf(lit) / 2);
      } else picture(cakes[`cake${look}${shownBurn}`], x - half, y - half);
    }
    for (let n = 1; n < path.length; n++) {            // syrup between the pancakes
      const [ax, ay] = center(path[n - 1]), [bx, by] = center(path[n]);
      picture(art[`link_${Math.round((bx - ax) / CELL)}_${Math.round((by - ay) / CELL)}`], ax - CELL, ay - CELL);
    }
    for (const [i, f, flip] of airborne) {             // tossed: up, over and down
      const [x, y] = center(i);
      const turn = f * 3;
      const size = half * 2 * (1 + 0.12 * Math.sin(Math.PI * f));
      const h = Math.max(10, size * Math.abs(Math.cos(Math.PI * turn)));
      const up = 34 * Math.sin(Math.PI * f);
      const shownBurn = flip[2] ? (f > 0.5 ? 0 : flip[1]) : burn;
      const look = (i * 7 + Math.floor(i / 4) + Math.floor(turn + 0.5) + 1) % 4;
      picture(cakes[`cake${look}${shownBurn}`], x - size / 2, y - up - h / 2, 255, size, h);
    }
    const [dark, bright, halo] = this.dark ? [[46, 30, 26], [116, 34, 32], [184, 156, 112]]
      : [ESPRESSO, DEEP_RED, [252, 228, 172]];
    const square = CAKE + 24;
    for (let i = 0; i < size * size; i++) {            // letters stay put, unless they change
      const [x, y] = center(i), swap = this.swaps.get(i);
      let face = board[i], high = square;
      if (swap) {
        const f = (now - swap[0]) / FLIP_TIME;
        if (f < 0.5) face = swap[1];
        if (f >= 0 && f < 1) high = square * Math.max(0.04, Math.abs(1 - 2 * f));
        if (f >= 1) this.drawShine(x, y, (now - swap[0] - FLIP_TIME) / SHINE_TIME);
      }
      const image = letterImage(face === "QU" ? "Qu" : face, path.includes(i) ? bright : dark, halo);
      picture(image, x - square / 2, y - high / 2, 255, square, high);
    }
    if (this.golden)                                     // now and then one of them catches the light
      for (let i = 0; i < size * size; i++) {
        const [x, y] = center(i), beat = (now * 0.55 + i * 0.618) % 1;
        twinkle(x + 32 * Math.cos(i * 2.1), y + 32 * Math.sin(i * 2.1) - 6, 13, 1 - Math.abs(beat - 0.5) * 7);
      }
    for (const [x, y, born, drift] of this.smoke) {
      const f = (now - born) / SMOKE_TIME;
      if (f < 1) {
        const size = 40 + f * 60;
        picture(art.puff, x + drift * f - size / 2, y - 60 * f - size / 2,
          110 * Math.sin(Math.PI * f), size, size);
      }
    }
  },
  // a new letter: a golden rim that fades, and one glint across the pancake
  drawShine(x, y, t) {
    const fade = Math.max(0, 1 - t) ** 1.2, r = CAKE * 0.46;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = css(FLASH_YELLOW, 0.95 * fade);
    ctx.shadowColor = css(FLASH_YELLOW, fade);
    ctx.shadowBlur = 16 * this.scale;
    ctx.stroke();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = css(FLASH_YELLOW, 0.28 * fade);
    ctx.fill();
    const g = t / 0.4;                                 // the glint is quicker than the rim
    if (g < 1) {
      ctx.clip();
      const at = x - r * 2 + g * r * 4, band = ctx.createLinearGradient(at - 26, y - 10, at + 26, y + 10);
      band.addColorStop(0, css(WHITE, 0));
      band.addColorStop(0.5, css(WHITE, 0.6));
      band.addColorStop(1, css(WHITE, 0));
      ctx.fillStyle = band;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
  },
  drawBanner() {
    let message = "", color = PAPER;
    if (this.peek) message = this.lastSpot || "";
    else if (this.dragging) message = this.game.wordFor(this.path);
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
    const each = this.startSeconds() / R.START_SECONDS;    // seconds to a tick mark
    for (let n = 0; n < R.START_SECONDS; n++) {
      const a = n * Math.PI * 2 / R.START_SECONDS - Math.PI / 2;
      const mark = this.art[left > n * each ? (hot ? "tick_hot" : "tick_on") : "tick_off"];
      picture(mark, Math.round(cx + 78 * Math.cos(a)) - 7, Math.round(cy + 78 * Math.sin(a)) - 7);
    }
    const whole = Math.floor(left + 0.999);
    this.text(`${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`, cx, cy, 54,
      hot ? RED : ESPRESSO, "center");
  },
  drawStack(now) {
    const { stack: size, bonus, plates } = this.rules();
    const [x, y, w] = ORDER, h = ORDER[3] - (R.STACK_SIZE - size) * 29;    // shorter for a small stack
    this.panel(x, y, w, h, PAPER, null, 12);
    this.text(plates ? "NEXT GRIDDLE" : "SHORT STACK", x + w / 2, y + 34, 24, DEEP_TEAL, "center");
    this.text(plates ? `${size * R.PANCAKE_POINTS} points = +${this.rules().plateBonus} sec`
      : `${size} pancakes = +${bonus} sec`, x + w / 2, y + 64, 18, BROWN, "center", false);
    this.drawPlate(now, x + w / 2, y + h - 74, size);
    this.text(`${this.shown} / ${size}`, x + w / 2, y + h - 30, 26, ESPRESSO, "center");
  },
  drawPlate(now, mid, base, size) {
    const art = this.art;
    picture(art.plate, mid - 115, base - 20);
    let lift = 0;
    if (this.clearAt !== null && now > this.clearAt) lift = Math.min(1, (now - this.clearAt) / 0.55);
    const spot = n => [mid - 90 + (n * 7 % 5) * 2 - 4, base - 30 - n * 29];
    for (let n = this.shown; n < size; n++) picture(art["empty" + n % 3], ...spot(n));
    for (let n = 0; n < this.shown; n++) {
      let [px, py] = spot(n);
      if (n === this.shown - 1 && !lift) py -= 34 * Math.max(0, 1 - (now - this.droppedAt) / 0.12);
      picture((this.golden ? goldCakes(art) : art)["side" + n % 3], px, py - 34 * lift, 255 * (1 - lift));
    }
    if (this.shown && now - this.droppedAt > 0.12)
      picture(art.butter, mid - 24, base - 40 - (this.shown - 1) * 29 - 34 * lift, 255 * (1 - lift));
  },
  drawBonus(now) {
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
    this.game.log.slice(-rows).reverse().forEach((word, row) => {
      const line = y + 76 + row * step;
      this.text(word, x + 16, line, 21, ESPRESSO, "left", false, null, w - 92);
      this.text(String(points(word)), x + w - 14, line, 21, DEEP_RED, "right");
      if (this.state === "playing") this.wordSpots.push([[x + 8, line - step / 2, w - 16, step], word]);
    });
    this.panel(x + 8, y + h - 58, w - 16, 50, [250, 226, 164], [222, 190, 120], 8);
    const count = this.game.log.length;
    this.text(`${count} word${count === 1 ? "" : "s"}`, x + 24, y + h - 33, 20, BROWN, "left", false);
    this.text(String(this.game.score), x + w - 22, y + h - 33, 30, DEEP_RED, "right");
    if (this.state === "playing") this.button(x + w - 116, H - 66, 116, 44, "Menu", () => this.showMenu());
  },

  // ---- playing on an upright phone: timer and stack above the pan, the check below it
  drawTall(now) {
    const g = this.game, { stack: size, bonus, plates } = this.rules(), x = (W - TALL_ROW) / 2;
    this.at(W / 2 - PAN_X, 204, 1, () => this.drawBanner());
    this.panel(x + 208, 14, 300, 188, PAPER, null, 12);
    this.text(plates ? "NEXT GRIDDLE" : "SHORT STACK", x + 358, 40, 26, DEEP_TEAL, "center");
    this.text(plates ? `${size * R.PANCAKE_POINTS} points = +${this.rules().plateBonus} sec`
      : `${size} pancakes = +${bonus} sec`, x + 358, 70, 22, BROWN, "center", false, null, 280);
    this.at(x + 314, 178, 0.47, () => this.drawPlate(now, 0, 0, size));
    this.text(`${this.shown} / ${size}`, x + 446, 140, 38, ESPRESSO, "center");
    this.panel(x + 524, 14, 168, 100, PAPER, null, 12);
    this.text(plates ? "GRIDDLES" : "SCORE", x + 608, 38, 22, DEEP_TEAL, "center");
    this.text(String(plates ? g.plates : g.score), x + 608, 80, 44, RED, "center");
    if (this.state === "playing")
      this.button(x + 524, 126, 168, 76, "Menu", () => this.showMenu(), RED, false, 27);
    this.at(x + 100 - DIAL[0] * 0.88, 108 - DIAL[1] * 0.88, 0.88, () => { this.drawTimer(); this.drawBonus(now); });

    const y = TALL_PAN + PAN_R + 14, h = Math.min(H - y - 14, 440), step = 38, wide = (TALL_ROW - 28) / 3;
    this.panel(x, y, TALL_ROW, h, [240, 240, 218], null, 6);
    this.panel(x, y, TALL_ROW, 50, TEAL, DEEP_TEAL, 6);
    this.text("GUEST CHECK", x + 18, y + 26, 25, PAPER);
    this.text(countWords(g.log.length), x + 440, y + 26, 24, PAPER, "center");
    this.text(String(g.score), x + TALL_ROW - 18, y + 26, 32, PAPER, "right");
    const rows = Math.max(1, Math.floor((h - 62) / step));
    for (let row = 1; row <= rows; row++)
      rect(this.ink([200, 216, 194]), x + 12, y + 54 + row * step, TALL_ROW - 24, 1);
    g.log.slice(-rows * 3).reverse().forEach((word, n) => {
      const left = x + 14 + Math.floor(n / rows) * wide, line = y + 36 + step + (n % rows) * step;
      this.text(word, left + 6, line, 25, ESPRESSO, "left", false, null, wide - 76);
      this.text(String(points(word)), left + wide - 14, line, 25, DEEP_RED, "right");
      if (this.state === "playing") this.wordSpots.push([[left, line - step / 2, wide, step], word]);
    });
  },

  // ---- a second look at the last board: point at a word to find it in the pan
  lookAtBoard(on) { this.peek = on; this.mouse = [-1, -1]; Sounds.play("click"); },
  spotted() {
    const spot = this.wordSpots.find(([box]) => this.hover(...box));
    this.lastSpot = spot ? spot[1] : null;
  },
  traced() {                                            // drawn before the lists, so ask last frame's
    return this.lastSpot && this.peek ? this.game.findPath(this.lastSpot) || [] : [];
  },
  // Only words that can be traced on the board being shown. Kitchen Master has changed
  // letters since some were made, and Line Cook has had earlier boards.
  boardWords() {
    const { best } = this.results(), g = this.game;
    const found = new Set(g.found);
    return {
      best: best.filter(w => (this.mode === "line" ? found.has(w) : g.solutions.has(w))),
      missed: [...g.solutions].filter(w => !found.has(w)).sort((a, b) => b.length - a.length || (a < b ? -1 : 1)),
    };
  },
  drawPeek() {
    const { missed, best } = this.boardWords(), x = (W - TALL_ROW) / 2;
    const heading = this.mode === "daily" ? `Daily - ${prettyDay(this.day)}` : this.rules().name;
    if (tall) {
      const y = TALL_PAN + PAN_R + 14, wide = (TALL_ROW - 12) / 2, h = Math.min(H - y - 14, 620);
      this.panel(x, 14, TALL_ROW, 178, PAPER, null, 12);
      this.text(heading, x + 28, 62, 38, RED, "left", true, null, 360);
      this.text("Tap a word to find it.", x + 28, 122, 26, BROWN, "left", false);
      this.button(x + 404, 58, 262, 88, "Back to results", () => this.lookAtBoard(false), RED, false, 28);
      this.drawList("missed", x, y, wide, h, "Missed", missed, RED, 40);
      this.drawList("best", x + wide + 12, y, wide, h, "Found", best, TEAL, 40);
      this.spotted();
      this.at(W / 2 - PAN_X, 204, 1, () => this.drawBanner());
    } else {
      this.drawTimer();
      this.drawList("missed", ORDER[0], ORDER[1], ORDER[2], H - ORDER[1] - 24, "Missed", missed, RED, 32);
      this.drawList("best", ...CHECK, "Found", best, TEAL, 32);
      const [cx, , cw] = CHECK;
      this.button(cx + cw - 190, H - 66, 190, 44, "Back to results", () => this.lookAtBoard(false));
      this.spotted();
      this.drawBanner();
    }
  },
  // one list of words, a page at a time
  drawList(key, x, y, w, h, title, words, color, step) {
    const top = tall ? 56 : 50, rows = Math.max(1, Math.floor((h - top - 10) / step));
    const pages = Math.max(1, Math.ceil(words.length / rows)), leaf = Math.min(this.leaf[key] || 0, pages - 1);
    const size = tall ? 25 : 21, side = tall ? 64 : 44;
    this.panel(x, y, w, h, [240, 240, 218], null, 6);
    this.panel(x, y, w, top, color, mix(color, ESPRESSO, 0.4), 6);
    this.text(`${title} ${words.length}`, x + w / 2, y + top / 2, size, PAPER, "center", true, null, w - side * 2);
    if (pages > 1) [["\u2039", -1, x], ["\u203a", 1, x + w - side]].forEach(([mark, by, left]) => {
      const to = leaf + by;
      if (to < 0 || to >= pages) return;
      this.buttons.push([this.place(left, y, side, top), () => {
        this.leaf[key] = to;
        Sounds.play("click");
      }]);
      this.text(mark, left + side / 2, y + top / 2 - 2, 40, this.hover(left, y, side, top) ? BUTTER : PAPER, "center");
    });
    words.slice(leaf * rows, (leaf + 1) * rows).forEach((word, n) => {
      const line = y + top + 8 + step * (n + 0.5), box = [x + 6, line - step / 2, w - 12, step];
      if (this.hover(...box)) round(this.paper([250, 226, 164]), ...box, 6);
      this.text(word, x + 18, line, size, ESPRESSO, "left", false, null, w - 96);
      this.text(String(points(word)), x + w - 18, line, size, color, "right");
      this.wordSpots.push([box, word]);
    });
    if (!words.length) this.text("None", x + w / 2, y + top + 34, size, BROWN, "center", false);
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
    if (tall && this.peek) return;                      // it would hide the pan
    const spot = this.wordSpots.find(([r]) => this.hover(...r));
    if (spot) this.at(0, 0, tall ? 1.5 : 1, () => this.definitionCard(spot[1], tall ? 1.5 : 1));
  },
  definitionCard(word, zoom) {
    const lines = this.lookup(word), wide = W / zoom, high = H / zoom;
    const w = 380, pad = 16, head = 40, step = 20;
    const rows = this.definitionRows(lines, w - pad * 2);
    const tallness = rows.reduce((sum, r) => sum + (r.gap === null ? 0 : step + r.gap), 0);
    const h = Math.min(head + tallness + 30, high - 16);
    const [mx, my] = this.mouse.map(v => v / zoom);
    let x = Math.max(8, Math.floor(mx + 22 + w <= wide - 8 ? mx + 22 : mx - 22 - w));
    let y = Math.max(8, Math.floor(Math.min(my - 24, high - 8 - h)));
    if (this.peek) { x = mx < wide / 2 ? wide - w - 30 : 34; y = 24; }     // clear of the pan's letters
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
  drawTimeout(plain) {                                 // plain: the flash and nothing else
    const t = this.now() - this.timeoutAt, soft = this.settings.soft_flash, total = R.TIMEOUT_SECONDS;
    rect(INK, 0, 0, W, H, 110 * Math.max(0, 1 - t / total));
    const white = t < 0.2 ? 255 : 255 * Math.max(0, 1 - (t - 0.2) / 1.2);
    rect(WHITE, 0, 0, W, H, white * (soft ? 0.35 : 1));
    if (plain) return;
    const fade = t < 0.2 ? 1 : Math.max(0, 1 - (t - 0.2) / (total - 0.2));
    const draw = () => {
      if (t > 0.08 || soft) {
        ctx.imageSmoothingEnabled = false;
        picture(timeoutFace(), 180 * PIX, 62 * PIX, 255 * fade, 120 * PIX, 120 * PIX);
        ctx.imageSmoothingEnabled = true;
      }
      this.pixelText(`TIME OUT ${Math.ceil(total - t)}`, 240, 194, FLASH_YELLOW, 3, INK, 255 * fade);
    };
    if (tall) this.at(W / 2 - 720, TALL_PAN - 405, 1, draw); else draw();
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
  results() {
    const g = this.game, daily = this.mode === "daily", { name, swaps, plates } = this.rules();
    const possible = swaps ? g.seen : g.solutions;      // every word that was ever on the board
    const longest = words => [...words].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
    const found = new Set(g.found), words = g.log.length;
    return {
      title: daily ? `Daily - ${prettyDay(this.day)}` : swaps || plates ? name : "Order up!",
      tally: plates ? `${countWords(words)} - ${g.plates} griddle${g.plates === 1 ? "" : "s"} finished`
        : countWords(words, swaps ? 0 : possible.size),
      best: longest(g.log), missed: longest([...possible].filter(w => !found.has(w))),
      missedTitle: plates ? "Missed on the last one" : "You missed",
    };
  },
  scoreLine() {
    const top = this.mode === "daily" ? this.topPercent(this.day) : "";
    return `${this.game.score} points${top && " \u00b7 " + top}`;
  },
  endButtons() {                                        // the daily can only be played once
    if (this.mode === "daily") {
      const record = this.record(this.day), waiting = record && !record.posted && record.words.length;
      return [["Share", () => this.openShare(), RED],
        [waiting ? "Add my score" : "Leaderboard", () => this.showScores(this.day, true), DEEP_TEAL],
        ["Menu", () => this.showMenu(), TEAL]];
    }
    const again = [["Play Again", () => Ads.between("play-again", () => this.startRound(this.mode)), RED],
      ["Main Menu", () => Ads.between("main-menu", () => this.showMenu()), TEAL]];
    if (this.mode !== "line") return again;
    const run = this.player.line;
    return [["Share", () => this.openShare(), BROWN],
      [run && !run.posted ? "Add my score" : "Leaderboard",
        () => this.showScores(centralToday(), true, "line"), DEEP_TEAL], ...again];
  },
  // The daily end screen is wider, with the leaderboard beside your words.
  drawReceipt() {
    if (tall) { this.drawTallReceipt(); return; }
    const g = this.game, daily = this.mode === "daily", { title, tally, best, missed, missedTitle } = this.results();
    const w = daily ? 1200 : 820, h = 730, x = (W - w) / 2, y = (H - h) / 2, mid = x + w / 2;
    rect(ESPRESSO, 0, 0, W, H, 120);
    this.paperSlip(x, y, w, h);
    this.text(title, mid, y + 66, 50, RED, "center");
    this.text(this.scoreLine(), mid, y + 122, 34, ESPRESSO, "center");
    this.text(tally, mid, y + 158, 21, BROWN, "center", false);
    const wide = 355, most = 11;
    this.wordColumn(x + 40, y + 186, wide, "Your best", best.slice(0, most), TEAL, 34, 22);
    this.wordColumn(x + (daily ? 422 : 425), y + 186, wide, missedTitle, missed.slice(0, most), RED, 34, 22);
    if (this.flash && this.now() < this.flash[1])
      this.text(this.flash[0], mid, y + h - 101, 21, DEEP_TEAL, "center");
    if (daily) this.drawCommon(x + 805, y + 186, wide, this.record(this.day));
    this.button(x + w - 200, y + 46, 160, 40, "See the board", () => this.lookAtBoard(true), BROWN, false, 17);
    const ends = this.endButtons(), each = ends.length > 3 ? 172 : 222, gap = each + 20;
    ends.forEach(([label, action, color], n) =>
      this.button(mid - (ends.length * gap - 20) / 2 + n * gap, y + h - 78, each, 54, label, action, color,
        label !== "Play Again" && label !== "Main Menu" && label !== "Menu"));
  },
  // the same, stacked for an upright phone
  drawTallReceipt() {
    const g = this.game, daily = this.mode === "daily", { title, tally, best, missed, missedTitle } = this.results();
    const line = this.mode === "line";
    const w = Math.min(W - 28, 760), step = 38, fixed = daily ? 800 : line ? 476 : 376;
    const rows = Math.max(4, Math.min(11, Math.floor((H - 28 - fixed) / step)));
    const h = fixed + rows * step, x = (W - w) / 2, y = Math.max(8, (H - h) / 2), wide = (w - 52) / 2;
    rect(ESPRESSO, 0, 0, W, H, 120);
    this.paperSlip(x, y, w, h);
    this.text(title, x + 28, y + 70, 48, RED, "left", true, null, w - 260);
    this.text(this.scoreLine(), W / 2, y + 128, 38, ESPRESSO, "center");
    this.text(tally, W / 2, y + 168, 25, BROWN, "center", false);
    this.wordColumn(x + 20, y + 198, wide, "Your best", best.slice(0, rows), TEAL, step, 25);
    this.wordColumn(x + 32 + wide, y + 198, wide, missedTitle, missed.slice(0, rows), RED, step, 25);
    if (daily) {
      this.at(x + 20, y + 264 + rows * step, 1.08, () =>
        this.drawCommon(0, 0, (w - 40) / 1.08, this.record(this.day)));
    }
    this.button(x + w - 216, y + 40, 196, 60, "See the board", () => this.lookAtBoard(true), BROWN, false, 23);
    // three in a row; Line Cook's four go two by two
    const ends = this.endButtons(), per = ends.length > 3 ? 2 : ends.length;
    const bw = per > 2 ? Math.floor((w - 80) / 3) : per === 2 && ends.length > 2 ? (w - 100) / 2 : 254;
    const first = y + h - 98 - (Math.ceil(ends.length / per) - 1) * 90;
    ends.forEach(([label, action, color], n) =>
      this.button(W / 2 - (per * (bw + 20) - 20) / 2 + n % per * (bw + 20), first + Math.floor(n / per) * 90, bw, 78,
        label, action, color, label !== "Play Again" && label !== "Main Menu" && label !== "Menu", 28));
    if (this.flash && this.now() < this.flash[1])
      this.text(this.flash[0], W / 2, first - 16, 22, DEEP_TEAL, "center");
  },
  paperSlip(x, y, w, h) {
    this.panel(x, y, w, h, PAPER, null, 14);
    const wide = Math.floor(w / 20) - 1, left = x + (w - wide * 20) / 2;
    for (let n = 0; n < wide; n++)
      rect(this.paper(n % 2 ? [214, 88, 78] : CREAM), left + n * 20, y + 12, 20, 12);
  },
  wordColumn(x, y, w, title, words, color, step, size) {
    this.column(x, y, w, title, color);
    words.forEach((word, n) => {
      const line = y + 49 + step / 2 + n * step;
      this.text(word, x + 14, line, size, ESPRESSO, "left", false, null, w - 80);
      this.text(String(points(word)), x + w - 14, line, size, color, "right");
      this.wordSpots.push([this.place(x, line - step / 2, w, step), word]);
    });
    if (!words.length) this.text("None", x + w / 2, y + 72, 22, BROWN, "center", false);
  },

  // ---- the share window
  drawShare() {
    const share = this.sharing, t = this.now() - share.at, send = this.canSend();
    this.buttons = []; this.wordSpots = [];             // nothing behind it can be pressed
    rect(ESPRESSO, 0, 0, W, H, 150);
    const zoom = tall ? 1.12 : 1, h = SHARE_H + (tall ? 104 : 84);
    this.at((W - SHARE_W * zoom) / 2, (H - h * zoom) / 2, zoom, () => {
      this.panel(-14, -14, SHARE_W + 28, h + 28, CREAM, null, 16);
      this.drawShareCard(share, t);
      this.button(SHARE_W - 50, 34, 40, 40, "\u00d7", () => this.closeShare(), BROWN, false, 28);
      const y = SHARE_H + 16, high = tall ? 74 : 54;
      if (share.said && this.now() < share.said[1]) {
        this.text(share.said[0], SHARE_W / 2, y + high / 2, 22, DEEP_TEAL, "center");
        return;
      }
      const ready = share.gif || share.failed, wait = () => {};
      // a picture can't carry a link, so the link travels in the message beside it
      const options = send
        ? [[ready ? "Send" : "Getting it ready...", ready ? () => this.send() : wait, RED]]
        : [["Copy picture", share.png ? () => this.copyPicture() : wait, RED],
          ["Copy text + link", () => this.copyText(), TEAL],
          [share.gif ? "Save animation" : "Getting it ready...", share.gif ? () => this.savePicture() : wait, TEAL]];
      const gap = 12, wide = send ? 300 : (SHARE_W - gap * (options.length - 1)) / options.length;
      const left = (SHARE_W - wide * options.length - gap * (options.length - 1)) / 2;
      options.forEach(([label, action, color], n) =>
        this.button(left + n * (wide + gap), y, wide, high, label, action, color, true, send ? 26 : 18));
    });
  },
  // The picture friends receive, t seconds into its little animation: a spilled mug for each
  // word size, and coffee running out to the right, further the more words there were.
  drawShareCard({ day, line, words, top: standing }, t) {
    if (line) { this.drawStackCard(line, words.length, t); return; }
    const { counts, longer } = wordSizes(words), title = this.art.title, mid = SHARE_W / 2;
    rect(this.paper(PAPER), 0, 0, SHARE_W, SHARE_H);
    for (let n = 0; n < SHARE_W / 20; n++) rect(this.paper(n % 2 ? [214, 88, 78] : CREAM), n * 20, 0, 20, 12);
    picture(title, mid - 125, 20, 255, 250, 250 * title.height / title.width);
    this.text(`Griddle #${dayNumber(day)} - ${prettyDay(day)}`, mid, 152, 27, ESPRESSO, "center");
    this.text("letters", 26, 178, 15, BROWN, "left", false);
    this.text("words found", SHARE_W - 26, 178, 15, BROWN, "right", false);
    const most = Math.max(4, ...counts), row = 57, longest = 385;
    counts.forEach((count, n) => {
      const y = 218 + n * row, f = Math.max(0, Math.min(1, (t - 0.15 - n * 0.12) / 1.3));
      const run = longest * count / most * (1 - (1 - f) ** 3);
      this.drawSpill(94, y - 3, run, n);
      picture(this.art.mug, 24, y - 27, 255, 80, 80 * 72 / 104);
      this.text(String(n + 3), 56, y - 4, 25, WHITE, "center");
      const shown = Math.round(count * Math.min(1, f * 1.25));
      this.text(String(shown), 98 + run + 12 + 34 * Math.min(1, run / 60), y - 3, 25, ESPRESSO);
    });
    if (longer.length) {
      const f = Math.max(0, Math.min(1, (t - 1.6) / 0.35)), pop = 0.6 + 0.4 * f + 0.12 * Math.sin(Math.PI * f);
      if (f) this.at(mid, 561, pop, () => {
        this.panel(-225, -20, 450, 40, BUTTER, null, 10);
        this.text(specialOrder(longer), 0, 0, 20, DEEP_RED, "center", true, null, 420);
      });
    }
    const top = longer.length ? 597 : 574;
    this.text(`${countWords(words.length)}, ${total(words)} points${standing ? " \u00b7 " + standing : ""}`,
      mid, top, 28, RED, "center", true, null, SHARE_W - 40);
    this.text(`Play today's Griddle: ${link().replace(/^https?:\/\/|\/$/g, "")}`, mid, longer.length ? 625 : 608, 18,
      DEEP_TEAL, "center", true, null, SHARE_W - 40);
  },
  // Line Cook's picture: a pancake falls onto the plate for every griddle, then the flag goes in.
  drawStackCard({ griddles: n, points: score }, words, t) {
    const art = this.art, title = art.title, mid = 205, base = 590, size = 1.4;
    rect(this.paper(MINT), 0, 0, SHARE_W, SHARE_H);
    for (let k = 0; k < SHARE_W / 20; k++) rect(this.paper(k % 2 ? [214, 88, 78] : CREAM), k * 20, 0, 20, 12);
    picture(title, SHARE_W / 2 - 110, 16, 255, 220, 220 * title.height / title.width);
    const wide = 184 * size, high = 38 * size, pitch = Math.min(29 * size, (300 - high) / Math.max(1, n - 1));
    picture(art.plate, mid - 115 * size, base - 20 * size, 255, 230 * size, 50 * size);
    const drop = 0.45, gap = n > 1 ? Math.min(0.2, 1.15 / (n - 1)) : 0;
    let top = base;
    for (let k = 0; k < n; k++) {
      const f = Math.max(0, Math.min(1, (t - 0.1 - k * gap) / drop));
      const x = mid - wide / 2 + ((k * 7 % 5) - 2) * 3 * size, y = base - 30 * size - k * pitch;
      top = y;
      if (!f) continue;
      const up = (1 - f * f) * (y - 110), side = k % 2 ? 1 : -1;
      ctx.save();
      ctx.translate(x + wide / 2 + side * 20 * (1 - f), y - up + high / 2);
      ctx.rotate(side * 0.14 * (1 - f));
      picture(art["side" + k % 3], -wide / 2, -high / 2, 255, wide, high);
      ctx.restore();
    }
    const done = Math.max(0, Math.min(1, (t - 0.1 - Math.max(0, n - 1) * gap - (n ? drop : 0)) / 0.25));
    if (done) {
      const syrup = [150, 70, 22], at = n ? top : base - 10, drip = (1 - done) * 40;
      if (n) {
        ctx.fillStyle = css(syrup);
        ctx.beginPath();
        ctx.ellipse(mid, at + 9, wide * 0.34, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        for (const [dx, long] of [[-0.3, 30], [-0.1, 16], [0.17, 44], [0.29, 20]])
          round(syrup, mid + dx * wide - 6, at + 10, 12, Math.max(12, long * done), 6);
      }
      const flag = at - drip;
      rect([196, 156, 98], mid - 3, flag - 78, 6, 88);
      ctx.fillStyle = css(RED);
      ctx.beginPath();
      [[3, -80], [107, -80], [87, -52], [107, -24], [3, -24]].forEach(([px, py], i) =>
        ctx[i ? "lineTo" : "moveTo"](mid + px, flag + py));
      ctx.fill();
      this.text(String(n), mid + 47, flag - 52, 40, PAPER, "center", true, null, 74);
    }
    this.panel(388, 190, 190, 300, [240, 240, 218], null, 8);
    this.panel(388, 190, 190, 46, TEAL, DEEP_TEAL, 8);
    this.text("LINE COOK", 483, 213, 20, PAPER, "center");
    [[n === 1 ? "griddle" : "griddles", n], [words === 1 ? "word" : "words", words], ["points", score]]
      .forEach(([name, value], i) => {
        this.text(String(value), 483, 277 + i * 78, 40, i ? ESPRESSO : RED, "center");
        this.text(name, 483, 310 + i * 78, 17, BROWN, "center", false);
      });
    this.panel(388, 510, 190, 70, PAPER, null, 10);
    this.text("Beat my stack", 483, 532, 18, DEEP_RED, "center");
    this.text(link().replace(/^https?:\/\/|\/$/g, ""), 483, 560, 18, DEEP_TEAL, "center", true, null, 172);
  },
  // Coffee spilled from x to x + run. It is thin and see-through: strong by the mug, amber
  // further out, with rippling banks, a front that runs in rounded drips, and drops ahead.
  drawSpill(x, y, run, seed) {
    if (run < 2) return;
    const noise = n => { const v = Math.sin(n * 12.9898 + seed * 78.233) * 43758.5; return v - Math.floor(v); };
    const grown = Math.min(1, run / 70), tall = 19, end = x + run, back = end - 16 * grown;
    const ripple = (at, side) => y + side * (tall - 2.6 + 2.6 * Math.sin(at / 11 + seed * 2.1 + side));
    const fingers = [[0, 9], [11.5, 7], [21, 10], [33.5, 4.5]];            // top and width of each drip
    const reach = fingers.map((_, n) => (n === (seed * 2 + 1) % 4 ? 30 : 6 + 17 * noise(n + 3)) * grown);
    const outline = () => {
      ctx.beginPath();
      ctx.moveTo(x - 8, y - tall + 2);
      for (let at = 0; at < run - 16 * grown; at += 3) ctx.lineTo(x + at, ripple(at, -1));
      fingers.forEach(([top, wide], n) => {
        const y0 = y - tall + top, r = wide / 2, tip = back + reach[n], next = fingers[n + 1];
        ctx.lineTo(tip - r, y0);
        ctx.arc(tip - r, y0 + r, r, -Math.PI / 2, Math.PI / 2);
        if (!next) return;
        const gap = (next[0] - top - wide) / 2, notch = back + Math.min(reach[n], reach[n + 1]) * 0.25;
        ctx.lineTo(notch, y0 + wide);
        ctx.arc(notch, y0 + wide + gap, gap, -Math.PI / 2, Math.PI / 2, true);
      });
      for (let at = run - 16 * grown; at > 0; at -= 3) ctx.lineTo(x + at, ripple(at, 1));
      ctx.lineTo(x - 8, y + tall - 2);
      ctx.closePath();
      fingers.forEach(([top, wide], n) => {              // a drop or two ahead of the drips
        if (n === 3) return;
        const r = (1.6 + wide * 0.22 * noise(n + 11)) * grown, at = back + reach[n] + (9 + 8 * noise(n + 21)) * grown;
        ctx.moveTo(at + r * 1.35, y - tall + top + wide / 2);
        ctx.ellipse(at, y - tall + top + wide / 2, r * 1.35, r, 0, 0, Math.PI * 2);
      });
    };
    const [strong, weak, rim] = this.dark ? [[150, 92, 52], [206, 142, 86], [232, 176, 120]]
      : [[120, 62, 26], [196, 124, 58], [104, 52, 22]];
    const brew = ctx.createLinearGradient(x, 0, x + Math.max(run, 90), 0);
    brew.addColorStop(0, css(strong, 0.92));
    brew.addColorStop(0.35, css(mix(strong, weak, 0.45), 0.82));
    brew.addColorStop(1, css(weak, 0.72));
    ctx.save();
    outline();
    ctx.fillStyle = brew;
    ctx.fill();
    ctx.clip();
    ctx.lineWidth = 3;                                  // half of it falls outside and is cut off
    ctx.strokeStyle = css(rim, 0.55);
    ctx.stroke();
    ctx.lineCap = "round";
    ctx.strokeStyle = css(WHITE, this.dark ? 0.4 : 0.7);
    const shine = (at, dy, wide, thick) => {            // curved glints, as on anything wet
      ctx.lineWidth = thick;
      ctx.beginPath();
      ctx.moveTo(at, dy + 1.6);
      ctx.quadraticCurveTo(at + wide / 2, dy - 1.6, at + wide, dy + 0.4);
      ctx.stroke();
    };
    for (let at = 14; at < run - 40; at += 80 + 50 * noise(at)) {
      const wide = Math.min(26, run - 40 - at);
      shine(x + at, y - tall + 8, wide, 2.6);
      shine(x + at + wide + 7, y - tall + 8.4, 1.5, 2.6);
    }
    if (grown === 1) fingers.forEach(([top, wide], n) => {
      if (n < 3) shine(back + reach[n] - 10, y - tall + top + wide * 0.36, 4.5, 1.8);
    });
    ctx.restore();
  },
  column(x, y, w, title, color) {
    this.panel(x, y, w, 42, color, mix(color, ESPRESSO, 0.4), 8);
    this.text(title, x + w / 2, y + 21, 22, PAPER, "center");
  },
  // the day's most found words, as a column of the end screen
  drawCommon(x, y, w, record) {
    this.column(x, y, w, "Most found today", DEEP_TEAL);
    const common = this.common && this.common.day === this.day ? this.common.found : FETCHING;
    const mid = x + w / 2;
    if (typeof common === "object") {
      common.top.forEach(({ word, times }, n) => {
        const line = y + 64 + n * 32;
        this.text(`${n + 1}. ${word}`, x + 14, line, 22, record.words.includes(word) ? DEEP_TEAL : ESPRESSO,
          "left", record.words.includes(word), null, w - 90);
        this.text(`${times}\u00d7`, x + w - 14, line, 22, DEEP_TEAL, "right");
        this.wordSpots.push([this.place(x, line - 16, w, 32), word]);
      });
      if (!common.top.length) this.text("No words counted yet.", mid, y + 72, 22, BROWN, "center", false);
    } else {
      this.wrap(common === FETCHING ? "Counting the words..." : common, 21, w - 40).forEach((row, n) =>
        this.text(row, mid, y + 72 + n * 32, 21, BROWN, "center", false));
    }
  },
};

// ------------------------------------------------------------------- the window
// Held upright, a phone or tablet gets the tall layout. A computer always gets the usual
// scene, unless its window is narrower than any computer needs.
function resize() {
  const ww = window.innerWidth, wh = window.innerHeight, was = tall;
  tall = wh > ww && (matchMedia("(pointer: coarse)").matches || ww <= 700);
  if (tall) {
    const k = Math.min(Math.max(720 / ww, 1130 / wh), 1750 / wh);
    W = Math.max(720, ww * k); H = wh * k;
  } else { W = 1440; H = 810; }
  if (tall !== was) {
    Object.assign(App, { dragging: false, path: [], sliding: false, pending: null, mouse: [-1, -1] });
    if (App.art) loadMore(App.art, App.dark);
  }
  const scale = Math.min(ww / W, wh / H);
  const w = W * scale, h = H * scale, dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.style.width = w + "px";
  canvas.style.height = h + "px";
  canvas.style.left = (ww - w) / 2 + "px";
  canvas.style.top = (wh - h) / 2 + "px";
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  App.scale = canvas.width / W;
}

// iPhone Safari can show the canvas the page loaded with at a low resolution, soft all over.
// One made by script, and sized before it is first drawn on, comes out sharp.
function freshCanvas() {
  const fresh = canvas.cloneNode(false);
  canvas.replaceWith(fresh);
  canvas = fresh;
  resize();
  ctx = canvas.getContext("2d");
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
  canvas.addEventListener("wheel", e => {
    e.preventDefault();
    App.onWheel(...toCanvas(e), e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY);
  }, { passive: false });
  canvas.addEventListener("pointermove", e => {
    if (finger !== null && e.pointerId !== finger) return;
    App.mouse = toCanvas(e);
    if (App.sliding) App.slideVolume(App.mouse[0]);
    if (App.dragging) App.onDrag(...App.mouse);
    if (App.grab) App.scroll[App.grab.key] = Math.max(0, Math.min(App.grab.most,
      App.grab.start + App.grab.from - App.mouse[1]));
  });
  // some browsers only unlock sound when the finger lifts
  canvas.addEventListener("pointerup", e => {
    Sounds.wake();
    if (e.pointerId !== finger) return;
    finger = null;
    App.onRelease(...toCanvas(e));
    if (e.pointerType !== "mouse" && App.state === "menu") App.mouse = [-1, -1];   // nothing stays lit
  });
  canvas.addEventListener("pointercancel", e => {
    if (e.pointerId !== finger) return;
    finger = null;
    App.dragging = false; App.path = [];
    App.sliding = false; App.pending = null; App.grab = null;
  });
  canvas.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") App.mouse = [-1, -1]; });
  canvas.addEventListener("contextmenu", e => e.preventDefault());
  window.addEventListener("keydown", e => { Sounds.wake(); App.onKey(e); });
  window.addEventListener("resize", resize);
}

const links = document.getElementById("links");
function frame() {
  App.update();
  ctx.setTransform(App.scale, 0, 0, App.scale, 0, 0);
  App.draw();
  links.hidden = App.state !== "menu" || App.page === "modes" || App.page === "scores";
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
    App.loadPlayer();
    Sounds.volume = App.settings.volume / 100;
    const fonts = [["Poppins", "Poppins-Bold", 700], ["Poppins", "Poppins-Medium", 500],
      ["GriddleLetters", "Outfit-Bold", 400], ["GriddleScript", "TeXGyreChorus", 400]].map(async ([family, file, weight]) => {
      const face = new FontFace(family, `url(assets/fonts/${file}${file === "TeXGyreChorus" ? ".otf" : ".ttf"})`, { weight: String(weight) });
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
    const more = loadMore(art, App.dark);
    if (tall) await more;                              // a phone needs them right away
    loading.hidden = true;
    if (tall) freshCanvas();                            // before listen(), which holds on to it
    listen();
    Ads.start();
    requestAnimationFrame(frame);
  } catch (error) {
    console.error(error);
    loading.textContent = location.protocol === "file:"
      ? "Browsers block games opened straight from a folder. Run play_locally.bat instead."
      : "The stove would not light. Check your connection and reload the page.";
  }
}
main();
