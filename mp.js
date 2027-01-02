"use strict";
// Multiplayer in the browser. It is loaded after game.js and adds to App: the panned home
// scene with its city, the Host, Lobbies and kitchen screens, and the talk with the server.

(() => {
const WARM = [255, 214, 130], COOL = [170, 214, 232], TEAL_SIGN = [44, 112, 108], RED_SIGN = [184, 54, 48];
const PASS = 0.8, HEART = 1.8, BREAK = 0.9, SKIP_BLUE = [70, 160, 255];
const NOPE = { invalid: "Not a word", removed: "Not a word", used: "Already used", short: "3 letters or more", wait: "Not yet",
  apart: "Not connected", late: "Too late", seven: "7 letters or more" };
const signed = n => `${n > 0 ? "+" : n < 0 ? "\u2212" : "\u00b1"}${Math.abs(n)} sec`;
const ease = f => { f = Math.max(0, Math.min(1, f)); return f * f * (3 - 2 * f); };
const store = {
  get name() { try { return localStorage.getItem("griddle_mp_name") || ""; } catch (e) { return ""; } },
  set name(v) { try { localStorage.setItem("griddle_mp_name", v); } catch (e) { /* ok */ } },
};

// ------------------------------------------------------------------ small shapes
const disc = (x, y, r, c, a = 1) => { ctx.fillStyle = css(c, a); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
const glow = (x, y, r, c, a) => {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, css(c, a)); g.addColorStop(1, css(c, 0));
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
};
let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function script(value, x, y, size) {                       // the title's lettering
  ctx.save();
  ctx.font = `${size}px GriddleScript, Poppins, sans-serif`; ctx.textAlign = "center"; ctx.lineJoin = "round";
  ctx.fillStyle = ctx.strokeStyle = "#6f2220"; ctx.lineWidth = size * .14;
  ctx.strokeText(value, x + size * .04, y + size * .07); ctx.fillText(value, x + size * .04, y + size * .07);
  ctx.strokeStyle = "#f6e7cc"; ctx.lineWidth = size * .11; ctx.strokeText(value, x, y);
  const g = ctx.createLinearGradient(0, y - size * .75, 0, y + size * .2);
  g.addColorStop(0, "#e2624a"); g.addColorStop(1, "#b92f2f");
  ctx.fillStyle = g; ctx.fillText(value, x, y);
  ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.strokeText(value, x, y);
  ctx.restore();
}

// the blue ring round a pancake that owes a turn, and the ring coming apart when it pays
function skipRing(x, y, r, t) {
  ctx.save();
  ctx.shadowColor = css(SKIP_BLUE); ctx.shadowBlur = 12 + 5 * Math.sin(t * 4);
  ctx.strokeStyle = css(SKIP_BLUE); ctx.lineWidth = 4;
  for (let n = 0; n < 2; n++) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
}
function skipBreak(x, y, r, f) {                         // f: 0 whole, 1 gone
  ctx.save();
  ctx.globalAlpha = 1 - f * f;
  ctx.shadowColor = css(SKIP_BLUE); ctx.shadowBlur = 12;
  ctx.lineCap = "round"; ctx.lineWidth = 4.5 * (1 - f * .5);
  const out = 1 - (1 - f) * (1 - f);
  for (let n = 0; n < 7; n++) {
    const a = n * Math.PI * 2 / 7 + .3, px = x + Math.cos(a) * out * 24, py = y + Math.sin(a) * out * 24 + f * f * 16;
    ctx.strokeStyle = css(n % 2 ? SKIP_BLUE : [190, 226, 255]);
    ctx.save(); ctx.translate(px, py); ctx.rotate((n % 2 ? 1 : -1) * out * 1.4); ctx.translate(-px, -py);
    ctx.beginPath(); ctx.arc(px, py, r, a - .3, a + .3); ctx.stroke(); ctx.restore();
  }
  ctx.restore();
}
const HEART_ROWS = [".##.##.", "#######", "#######", "#######", ".#####.", "..###..", "...#..."];
const CRACK = [3, 3, 4, 3, 2, 3, 3];
function heart(x, y, s, full = true, broken = false, gold = false) {   // eight bits of heart
  const cell = (c, r, color) => { ctx.fillStyle = color; ctx.fillRect(x + (c - 3.5) * s, y + (r - 3.5) * s, s + .5, s + .5); };
  const has = (c, r) => HEART_ROWS[r] && HEART_ROWS[r][c] === "#";
  HEART_ROWS.forEach((row, r) => [...row].forEach((v, c) => {
    if (v !== "#" || broken && c === CRACK[r]) return;
    ctx.save();
    if (broken) ctx.translate(c < CRACK[r] ? -s * .9 : s * .9, 0);
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (!has(c + ox, r + oy)) cell(c + ox, r + oy, gold ? "#6a4708" : "#3a1418");
    cell(c, r, !full ? "#8d857e" : r === 1 && c === 1 ? (gold ? "#fff6cf" : "#ffd3cc") : gold ? "#f5b82e" : "#e0403c");
    ctx.restore();
  }));
}

// ------------------------------------------------------------------ the city, by day or night
// Multiplayer is the home scene seen further to the left. The city's ground joins the home
// scene's own hills (their left edge is at PAN in city places), so one camera can pan
// between them. City places = home places + PAN.
const PAN = 790, SEAM = 800, FAR_OFF = 270, PAN_TIME = 1.3;
const LOOK = {
  day: {
    ground: [[131, 168, 138], [201, 184, 119], [140, 151, 100]],
    dawn: [[76, 86, 85], [118, 95, 71], [85, 81, 62]],
    back: [167, 180, 196], tower: [128, 143, 170], spire: [112, 126, 156], pane: [196, 220, 228], paneDim: [150, 172, 192],
    water: ["#93bcc0", "#6f9ca8"], iron: [142, 90, 82], tree: [[92, 132, 104], [50, 66, 62]], wood: [[112, 82, 64], [58, 46, 44]],
  },
  night: {
    ground: [[44, 63, 70], [63, 71, 63], [45, 61, 57]],
    dawn: [[25, 32, 44], [35, 35, 37], [26, 30, 33]],
    back: [31, 38, 64], spire: [27, 33, 58], iron: [21, 27, 46],
    water: ["#27365a", "#1a2440"], tree: [[33, 53, 60], [22, 30, 40]], wood: [[38, 34, 38], [28, 26, 32]],
  },
};
const kept = new Map();                                  // layers drawn once: day and night

function layerCanvas(scale, draw) {
  const c = document.createElement("canvas");
  c.width = Math.ceil(1440 * scale); c.height = Math.ceil(810 * scale);
  const old = ctx;
  ctx = c.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  draw();
  ctx = old;
  return c;
}

function tower(x, base, w, h, body, dark, windows, opt = {}) {
  const y = base - h;
  rect(body, x, y, w, h);
  rect(mix(body, WHITE, dark ? .07 : .18), x, y, 4, h);
  if (opt.cap) { ctx.fillStyle = css(body); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w / 2, y - 34); ctx.lineTo(x + w, y); ctx.fill(); }
  if (opt.ant) rect(body, x + w / 2 - 2, y - 60, 4, 60);
  for (let r = y + 8; r < y + h - 6; r += 15)
    for (let c = x + 6; c < x + w - 7; c += 13) {
      const v = rnd(), color = rnd() < .8 ? WARM : COOL, lit = v < .3;
      if (dark) rect(lit ? color : [70, 80, 112], c, r, 5, 7, lit ? 150 + rnd() * 100 : 70);
      else { rnd(); rect(lit ? LOOK.day.pane : LOOK.day.paneDim, c, r, 5, 7, 235); }
      if (rnd() < .05 && r < 545 && dark) windows.push([c, r, color, body, rnd() * 20, 5 + rnd() * 11]);
    }
}

// the skyline, the water and the bridge
function drawCity(dark, windows) {
  const look = dark ? LOOK.night : LOOK.day;
  if (dark) glow(500, 560, 540, [150, 130, 220], .22);
  seed = 23;
  for (let x = 20; x < 1040; x += 40 + rnd() * 18)
    tower(x, 570, 30 + rnd() * 26, 40 + rnd() * (x > 250 && x < 750 ? 190 : 80), dark ? look.back : mix(look.back, look.tower, rnd()), dark, windows);
  tower(470, 570, 46, 262, look.spire, dark, windows, { cap: 1, ant: 1 });
  const g = ctx.createLinearGradient(0, 570, 0, 700);
  g.addColorStop(0, look.water[0]); g.addColorStop(1, look.water[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 570, 1060, 150);
  ctx.strokeStyle = css(look.iron); ctx.lineWidth = 5;
  for (const [a, b] of [[170, 420], [660, 910]]) {
    rect(look.iron, a - 7, 506, 14, 110); rect(look.iron, b - 7, 506, 14, 110);
    ctx.beginPath(); ctx.moveTo(a, 510); ctx.quadraticCurveTo((a + b) / 2, 640, b, 510); ctx.stroke();
    if (dark) for (let k = 1; k < 12; k++) disc(a + (b - a) * k / 12, 510 + 260 * (k / 12) * (1 - k / 12), 2, WARM);
  }
  rect(look.iron, 0, 586, 1060, 9);
}

// painted ground whose right edge meets the left edge of the home scene's hills
function hill(color, rim, path, detail) {
  const last = path[path.length - 1][1];
  const edge = () => {
    ctx.moveTo(0, path[0]);
    for (let i = 1; i < path.length; i += 3) ctx.bezierCurveTo(...path[i], ...path[i + 1], ...path[i + 2]);
    ctx.bezierCurveTo(SEAM + 40, last - 7, SEAM + 80, last - 12, SEAM + 130, last - 14);
  };
  ctx.save();
  ctx.beginPath(); edge(); ctx.lineTo(SEAM + 130, 810); ctx.lineTo(0, 810); ctx.closePath();
  ctx.fillStyle = css(color); ctx.fill(); ctx.clip();
  detail();
  ctx.restore();
  const fade = ctx.createLinearGradient(SEAM - 60, 0, SEAM + 90, 0);
  fade.addColorStop(0, css(rim, .55)); fade.addColorStop(1, css(rim, 0));
  ctx.strokeStyle = fade; ctx.lineWidth = 2.5; ctx.beginPath(); edge(); ctx.stroke();
}
function brush(color, y0, y1, n, lean = 0) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * (SEAM + 40) - 30, y = y0 + rnd() * (y1 - y0), w = 14 + rnd() * 60, up = rnd() < .5;
    ctx.strokeStyle = css(mix(color, up ? WHITE : [0, 0, 0], .06), .5); ctx.lineWidth = 2 + rnd() * 4; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + w / 2, y - 3 - lean * w, x + w, y - lean * w * 2); ctx.stroke();
  }
}
function tree(x, y, s, leaf, trunk) {
  rect(trunk, x - 2 * s, y - 16 * s, 4 * s, 18 * s);
  for (const [dx, dy, r] of [[0, -24, 13], [-9, -18, 9], [9, -19, 10]]) disc(x + dx * s, y + dy * s, r * s, leaf);
}
// a little turned earth and grass round the foot of the signpost
function plant(x, y, dark) {
  const disc2 = (color, rx, ry, dy) => { ctx.fillStyle = css(color); ctx.beginPath(); ctx.ellipse(x, y + dy, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); };
  disc2(dark ? [36, 36, 36] : [112, 92, 66], 58, 15, 1);
  disc2(dark ? [48, 46, 43] : [140, 116, 80], 40, 9, -3);
  const greens = dark ? [[48, 72, 62], [60, 86, 70]] : [[104, 132, 82], [134, 156, 96]];
  ctx.lineCap = "round"; ctx.lineWidth = 3;
  [-62, -47, -33, -19, -9, 7, 18, 31, 46, 60].forEach((dx, n) => {
    ctx.strokeStyle = css(greens[n % 2]);
    const base = y + 8 + (n % 3) * 3, high = 18 + (n * 7) % 15;
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath(); ctx.moveTo(x + dx, base);
      ctx.quadraticCurveTo(x + dx + k * 3, base - high * .6, x + dx + k * 9, base - high * (k ? .75 : 1)); ctx.stroke();
    }
  });
}
// dawn: 0 for the full colours, 1 for the darker ones the home scene starts with
function drawMeadow(dark, dawn) {
  const look = dark ? LOOK.night : LOOK.day, [ridge, field, grass] = dawn ? look.dawn : look.ground;
  const rim = c => mix(c, WHITE, .25), trunk = look.wood[dawn], furrow = mix(field, [0, 0, 0], .16);
  seed = 99;
  hill(ridge, rim(ridge), [642, [90, 622], [190, 634], [300, 650], [420, 668], [520, 648], [610, 612], [690, 575], [750, 556], [SEAM, 544]],
    () => brush(ridge, 560, 760, 260));
  for (const [x, y, s] of [[54, 641, 1], [76, 637, 1.35], [103, 636, .9], [566, 634, .75], [588, 624, 1], [742, 558, .85]])
    tree(x, y, s, look.tree[dawn], trunk);
  hill(field, rim(field), [700, [120, 668], [260, 682], [390, 706], [500, 722], [600, 690], [680, 650], [730, 632], [770, 624], [SEAM, 620]], () => {
    brush(field, 630, 800, 220);
    ctx.strokeStyle = css(furrow, .55); ctx.lineWidth = 2;
    for (let k = 0; k < 9; k++) {
      ctx.beginPath(); ctx.moveTo(-20, 708 + k * 19);
      ctx.bezierCurveTo(220, 668 + k * 20, 480, 745 + k * 14, SEAM + 40, 636 + k * 20); ctx.stroke();
    }
  });
  const post = i => [90 + i * 74, 724 + Math.sin(i * .9) * 9];
  for (let i = 0; i < 9; i++) {
    const [x, y] = post(i);
    rect(trunk, x, y - 22, 5, 26);
    if (i < 8) {
      ctx.strokeStyle = css(trunk); ctx.lineWidth = 3;
      for (const h of [-17, -8]) { const [x2, y2] = post(i + 1); ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x2, y2 + h); ctx.stroke(); }
    }
  }
  hill(grass, rim(grass), [742, [150, 722], [300, 760], [430, 772], [560, 784], [690, 778], [SEAM, 766]],
    () => brush(grass, 740, 810, 130, .05));
}
// loose grass and flowers, over everything at the front
function drawTufts(dark) {
  const blades = (y0, y1, n, high, color) => {
    for (let i = 0; i < n; i++) {
      const x = rnd() * 1440, y = y0 + rnd() * (y1 - y0), c = mix(color, rnd() < .5 ? WHITE : [0, 0, 0], rnd() * .14);
      ctx.strokeStyle = css(c, .9); ctx.lineWidth = 1.6; ctx.lineCap = "round";
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath(); ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + k * 3, y - high * .6, x + k * 7 + rnd() * 4 - 2, y - high * (.6 + rnd() * .6)); ctx.stroke();
      }
    }
  };
  seed = 3;
  blades(668, 800, 130, 9, dark ? [56, 80, 70] : [118, 140, 88]);
  blades(800, 822, 330, 30, dark ? [46, 68, 62] : [128, 142, 92]);
  const petals = dark ? [[150, 150, 128], [128, 104, 116]] : [[250, 244, 214], [226, 128, 126]];
  for (let i = 0; i < 70; i++) disc(rnd() * 900, 745 + rnd() * 55, 1.8, petals[rnd() < .5 ? 0 : 1]);
}

// the home scene's near hills with a soft left edge, ready to sit over the painted ground
function softEdge(image) {
  const off = document.createElement("canvas");
  off.width = image.width; off.height = image.height;
  const g = off.getContext("2d");
  g.drawImage(image, 0, 0);
  g.globalCompositeOperation = "destination-in";
  const m = g.createLinearGradient(0, 0, off.width * 100 / 1440, 0);
  m.addColorStop(0, "rgba(0,0,0,0)"); m.addColorStop(1, "#000");
  g.fillStyle = m; g.fillRect(0, 0, off.width, off.height);
  return off;
}

function layers(art, dark, scale) {
  const key = dark ? "night" : "day";
  let set = kept.get(key);
  if (!set || set.scale !== scale || set.art !== art) {
    const windows = [];
    set = { art, scale, windows,
      city: layerCanvas(scale, () => drawCity(dark, windows)),
      ground: [0, 1].map(d => layerCanvas(scale, () => drawMeadow(dark, d))),
      tufts: layerCanvas(scale, () => drawTufts(dark)),
      near: [softEdge(art.near), softEdge(art.near_dawn)] };
    kept.set(key, set);
  }
  return set;
}

// everything in the city that moves, quietly
function lights(t, dark, windows) {
  for (const [x, y, color, body, phase, every] of windows) {
    const on = Math.floor((t + phase) / every) % 2;
    rect(body, x, y, 5, 7);
    rect(on ? color : [70, 80, 112], x, y, 5, 7, on ? 210 : 70);
  }
  const beat = .35 + .65 * Math.max(0, Math.sin(t * 2.2));
  if (dark) glow(493, 248, 14, [255, 90, 80], .8 * beat);
  disc(493, 248, 3, dark ? [255, 120, 100] : [196, 74, 66], dark ? beat : 1);
  seed = 41;
  for (let i = 0; i < 380; i++) {
    const x = 30 + rnd() * 1000, y = 574 + rnd() * 110, color = rnd() < .75 ? WARM : COOL;
    const a = 130 * (1 - (y - 574) / 120) * rnd() + 25, w = 2 + rnd() * 14;
    rect(dark ? color : WHITE, x + 3 * Math.sin(t * .8 + i), y, w, 2, a * (.65 + .35 * Math.sin(t * 1.3 + i * 2.1)));
  }
  for (let i = 0; i < 14; i++) {
    const dir = i < 9 ? 1 : -1, x = (((i * 223 + dir * t * (16 + i % 4 * 5)) % 1040) + 1040) % 1040;
    const y = dir > 0 ? 584 : 590;
    if (dark) {
      const color = dir > 0 ? [255, 236, 180] : [255, 104, 88];
      glow(x, y, 11, color, .55); rect(color, x - 3, y - 1, 6, 3);
    } else {                                             // by day, the cars themselves
      const color = [[207, 62, 52], [62, 146, 138], [246, 212, 122], [242, 230, 209]][i % 4];
      round(color, x - 7, y - 5, 14, 7, 3); rect([52, 44, 48], x - 5, y + 2, 3, 2); rect([52, 44, 48], x + 2, y + 2, 3, 2);
    }
  }
}

// ------------------------------------------------------------------------ App
const base = { draw: App.draw, update: App.update, onKey: App.onKey, onWheel: App.onWheel, onDrag: App.onDrag,
  onRelease: App.onRelease, onPress: App.onPress, canPlay: App.canPlay, enterWord: App.enterWord,
  showMenu: App.showMenu };
const inputs = {};

Object.assign(App, {
  mp: null,

  // ---- getting in and out
  openMultiplayer() {
    this.state = "mp";
    this.mp = { page: "signs", since: this.now(), lobbies: null, scroll: 0, most: 0, read: 0, count: 0, list: null, size: 4, open: true,
      join: null, flash: null, busy: false };
    this.flash = null;
    loadMore(this.art, this.dark);
    Sounds.play("click");
  },
  mpPage(page) {
    Object.assign(this.mp, { page, flash: null, join: null, scroll: 0 });
    if (page === "lobbies") { this.mp.lobbies = null; this.mp.asked = 0; this.setInput("code", ""); }
    Sounds.play("click");
  },
  mpSay(text) { this.mp.flash = [text, this.now() + 4]; },
  showMenu() {
    if (this.state === "mp") { this.hangUp(true); this.mp = null; this.game.size = 4; this.hideInputs(); }
    base.showMenu.call(this);
  },

  // Back from the road signs: the same pan, the other way, and then it is the menu.
  signPan() {                                            // 0 at the diner, 1 at the signs
    const m = this.mp;
    if (m.page !== "signs") return 1;
    if (m.back) return m.back.from * (1 - ease((this.now() - m.back.at) / PAN_TIME));
    return ease((this.now() - m.since) / PAN_TIME);
  },
  panHome() {
    const m = this.mp;
    if (m.back) return;
    m.back = { at: this.now(), from: this.signPan() };
    Sounds.play("click");
  },

  // ---- the line to the server
  async createGame() {
    const m = this.mp, name = this.inputValue("name").trim();
    if (name.length < 2) { this.mpSay("Enter a nickname of 2 to 10 letters."); return; }
    if (m.busy) return;
    m.busy = true;
    Sounds.play("click");
    try {
      const reply = await fetch("/api/mp/create", { method: "POST", body: JSON.stringify({ name, size: m.size, public: m.open }) });
      const body = await reply.json();
      if (this.mp !== m || m.page !== "host") return;
      if (!reply.ok) throw new Error(body.error);
      store.name = name;
      this.sit(body.code, name);
    } catch (e) {
      console.warn(e);
      if (this.mp === m) this.mpSay(e.message && e.message.length < 60 ? e.message : "Could not reach the kitchen.");
    } finally { m.busy = false; }
  },
  joinGame() {
    const name = this.inputValue("name").trim();
    if (name.length < 2) { this.mpSay("Enter a nickname of 2 to 10 letters."); return; }
    store.name = name;
    this.sit(this.mp.join.code, name);
  },
  sit(code, name) {
    this.hideInputs();
    this.resetRound();
    this.game.size = 5; this.game.board = []; this.game.found = [];
    Object.assign(this.mp, { page: "table", code, name, token: null, room: null, you: null, tries: 0, seen: 0,
      leaving: null, arrive: null, blind: null, blindDue: null, breaks: {}, hurt: null, gain: null, over: null, flash: null, join: null, sent: false, sab: null, sabOut: null, spent: false, card: false });
    this.setInput("sab", "");
    this.dial();
    Sounds.play("click");
  },
  dial() {
    const m = this.mp, code = m.code;
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/mp/ws?code=${code}`);
    m.ws = ws;
    const live = () => this.mp === m && m.ws === ws;
    ws.onopen = () => { if (live()) ws.send(JSON.stringify({ t: "hello", name: m.name, token: m.token })); };
    ws.onmessage = e => { if (live()) this.hear(JSON.parse(e.data)); };
    ws.onclose = () => {
      if (!live()) return;
      m.ws = null;
      if (++m.tries > 6) { this.bounce("The connection was lost."); return; }
      setTimeout(() => { if (this.mp === m && !m.ws && m.page === "table" && m.code === code) this.dial(); }, 1500);
    };
    clearInterval(m.pings);
    m.pings = setInterval(() => this.tell({ t: "ping" }), 30000);
  },
  tell(message) {
    const ws = this.mp && this.mp.ws;
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(message));
  },
  hangUp(leaving) {
    const m = this.mp;
    if (!m) return;
    clearInterval(m.pings);
    const ws = m.ws;
    if (leaving) this.tell({ t: "leave" });
    m.ws = null;
    if (ws) ws.close();
    Sounds.sizzle(false);
  },
  bounce(reason) {                                     // out of the kitchen, back to the list
    this.hangUp(false);
    this.resetRound();
    this.mpPage("lobbies");
    if (reason) this.mpSay(reason);
  },
  hear(msg) {
    const m = this.mp;
    if (msg.t === "seat") { m.token = msg.token; m.tries = 0; }
    else if (msg.t === "gone") this.bounce(msg.reason);
    else if (msg.t === "no" && msg.sab) {              // a sabotage that did not land
      if (msg.why === "late" || msg.why === "wait") m.spent = false;
      if (msg.why !== "removed") { this.note = [NOPE[msg.why] || "Not a word", BLUSH, this.now() + 1.8, true]; Sounds.play("bad"); }
    } else if (msg.t === "no") {
      m.sent = false;
      this.note = [NOPE[msg.why] || "Not a word", BLUSH, this.now() + 1.4];
      Sounds.play("bad");
    } else if (msg.t === "state") this.newState(msg.state, msg.you);
  },
  newState(s, you) {
    const m = this.mp, now = this.now(), was = m.room, e = s.event;
    const held = was && was.board, mine = s.board;
    m.room = s; m.you = you;
    m.starts = now + s.wait / 1000; m.ends = now + s.left / 1000;
    if (mine) this.game.board = mine;
    const me = s.players.find(p => p.id === you);
    m.huntsAt = now;                                     // the other comeback clocks count from here
    const fresh = was && e.n > m.seen;
    m.seen = e.n;
    // hunting a way back, the pan stays put however often the others pass theirs
    const moved = !was || was.hunting !== s.hunting ||
      !s.hunting && (was.turn !== s.turn || fresh && (e.kind === "word" || e.kind === "life" || e.kind === "start"));
    if (moved) {
      // what the butter just told you stays up, even as the griddle moves on
      Object.assign(this, { dragging: false, path: [], typed: "", note: this.note && this.note[3] ? this.note : null });
      m.sent = false; m.lastTick = null; m.blindDue = null;
    }
    let lost = fresh && (e.kind === "life" ? e.who : e.kind === "over" ? e.life : null);
    if (lost === you) { m.hurt = now; m.hurtGold = !!e.gold; Sounds.play("over"); }
    if (fresh && e.kind === "word") {
      Sounds.play("word");
      if (e.who === you) this.note = [e.word, BUTTER, now + 0.7];
      if (e.who === you && e.word.length >= 7) m.gain = now;      // a golden heart, shown big
      // five letters: the flash of the removed-word flashbang for whoever is next, to look at only
      if (e.word.length === 5 && e.to === you) m.blindDue = m.starts;
    }
    const sab = fresh && (e.kind === "sab" ? e : e.sab);   // a sabotage, perhaps the one that ran the clock out
    if (sab) {
      Sounds.play("plop");
      if (sab.who === you && sab.word.length >= 7) m.gain = now;
      if (sab.who === you) this.note = ["Sabotage!", MINT, now + 1.8, true];
      if (sab.to === you && e.kind === "sab") {
        this.note = ["Sabotaged!", BLUSH, now + 1.2];
        if (sab.word.length === 5) m.blindDue = Math.max(now, m.starts);
      }
    }
    // the butter: s.sab says whether there is one for you, how soon, and how many goes are left
    if (!s.sab) m.spent = false;
    if (s.sab && !m.spent) {                             // spent: the server has not heard the last one yet
      const at = now + s.sab.wait / 1000;
      if (!m.sab) m.sab = { at };
      else m.sab.at = s.sab.wait > 0 ? at : Math.min(m.sab.at, now);
      m.sab.left = s.sab.left;
      m.sab.until = now + s.sab.time / 1000;
    } else if (m.sab) this.dropButter(this.inputValue("sab"));
    if (fresh && e.kind === "revive") {                  // back from the dead
      Sounds.play("stack");
      if (e.who === you) { m.gain = now; this.note = [e.word, BUTTER, now + 1.2]; }
    }
    if (was && was.hunting && !s.hunting && me && me.lives + me.gold <= 0 && s.phase === "playing") Sounds.play("over");
    if (fresh && e.boom) {                               // GRIDDLE: heard by everyone
      Sounds.play("explosion");
      const mine = (e.hit || []).find(h => h.id === you);
      if (mine) { m.hurt = now; m.hurtGold = mine.gold; }
      if (e.who === you) m.gain = now;
    }
    if (fresh) for (const id of e.skipped || []) m.breaks[id] = now + 0.15;
    if (held && (!mine || moved)) {                     // the griddle leaves
      const wait = lost === you ? 1.0 : 0;
      m.leaving = { board: held, from: now + wait };
    }
    if (mine && moved) {                                // and arrives
      m.arrive = Math.max(now, m.starts - PASS);
      setTimeout(() => { if (this.mp === m && m.room.board) Sounds.play("flip"); }, Math.max(0, m.arrive - now) * 1000);
    }
    if (fresh && e.kind === "over") m.over = now + (e.life === you || e.boom ? HEART : 0.6);
    if (!s.results) m.over = null;
    else if (m.over === null) m.over = now;
    if (!s.results) this.peek = false;                   // a new game: back to the kitchen
    else m.blind = m.blindDue = null;
    Sounds.sizzle(!!mine);
  },

  // ---- playing
  mpLeft() {
    const m = this.mp, s = m.room;
    if (!s || s.phase !== "playing") return 15;
    return this.now() < m.starts ? s.seconds : Math.max(0, m.ends - this.now());
  },
  canPlay() {
    if (this.state !== "mp") return base.canPlay.call(this);
    const m = this.mp;
    return m.page === "table" && !!m.room && !!m.room.board && !m.sent && !this.timedOut() && this.now() >= m.starts - 0.1 && this.mpLeft() > 0;
  },
  enterWord(word, path) {
    if (this.state !== "mp") return base.enterWord.call(this, word, path);
    if (this.game.removed.has(word)) {
      Object.assign(this, { timeoutAt: this.now(), path: [], typed: "", dragging: false, note: null });
      Sounds.play("bang");
      return;
    }
    const hunting = this.mp.room && this.mp.room.hunting;
    if (word.length < (hunting ? 7 : 3)) { this.note = [hunting ? NOPE.seven : NOPE.short, BLUSH, this.now() + 1.2]; return; }
    this.mp.sent = true;
    this.tell({ t: "word", word });
  },
  // ---- sabotage
  butterReady() {
    const m = this.mp;
    return m.page === "table" && !!m.sab && this.now() >= m.sab.at - 0.05 && !this.timedOut();
  },
  dropButter(word) {                                   // the pan slides away
    const m = this.mp;
    if (this.now() >= m.sab.at - PASS) m.sabOut = { from: this.now(), word };
    m.sab = null;
    this.setInput("sab", "");
  },
  sendSab() {
    const m = this.mp, word = this.inputValue("sab").trim().toUpperCase();
    if (!this.butterReady()) return;
    if (word.length < 3) { this.note = [NOPE.short, BLUSH, this.now() + 1.8, true]; Sounds.play("bad"); return; }
    if (!m.ws || m.ws.readyState !== 1) { this.note = ["Connecting...", BLUSH, this.now() + 1.8]; return; }
    if (this.game.removed.has(word)) {                  // the usual answer to those, and the go is spent
      Object.assign(this, { timeoutAt: this.now(), note: null });
      Sounds.play("bang");
    }
    this.tell({ t: "sab", word });
    this.setInput("sab", "");
    m.sab.until = this.now() + 15;                     // a fresh wait for the other one
    if (--m.sab.left <= 0) { m.spent = true; this.dropButter(word); }
  },
  secondsToBurn() {
    const left = this.mpLeft();
    return this.mp.room && this.mp.room.phase === "playing" && left < 5 ? Math.min(5, Math.floor(5 - left) + 1) : 0;
  },

  update() {
    if (this.state !== "mp") return base.update.call(this);
    const m = this.mp, now = this.now();
    if (this.note && now > this.note[2]) this.note = null;
    if (m.back && now - m.back.at >= PAN_TIME) {         // arrived: this is the menu now
      this.mp = null; this.game.size = 4;
      this.resetRound(); this.state = "menu"; this.page = "main";
      Sounds.sizzle(false);
      return;
    }
    if (m.page === "lobbies" && !m.join && now - m.asked > 3) this.askLobbies();
    if (m.page === "table" && m.room && m.room.board) {
      const left = this.mpLeft();
      if (left < 5 && left > 0 && now >= m.starts && Math.ceil(left) !== m.lastTick) { m.lastTick = Math.ceil(left); Sounds.play("tick"); }
    }
  },
  async askLobbies() {
    const m = this.mp, code = this.inputValue("code");
    m.asked = this.now();
    try {
      const reply = await fetch("/api/mp/list?code=" + encodeURIComponent(code));
      if (!reply.ok) throw new Error(reply.status);
      const { lobbies } = await reply.json();
      if (this.mp === m && code === this.inputValue("code")) { m.lobbies = lobbies; m.listed = code; }
    } catch (e) { console.warn(e); if (this.mp === m) this.mpSay("Could not reach the kitchen."); }
  },
  searchNow() { this.mp.scroll = 0; this.mp.asked = 0; Sounds.play("click"); },

  // ---- input
  overOrders(x, y) {                                     // is this on a word list that can scroll?
    const l = this.mp.list;
    if (!l || !l.most) return false;
    const [bx, by, w, h] = l.box;
    return bx <= x && x < bx + w && by <= y && y < by + h;
  },
  onPress(x, y) {
    base.onPress.call(this, x, y);
    if (this.state !== "mp" || this.pending) return;
    const m = this.mp;
    if (m.page === "lobbies") m.drag = [y, m.scroll];
    else if (m.page === "table" && !this.dragging && this.overOrders(x, y)) m.pull = [y, m.read];
  },
  onDrag(x, y) { if (this.state !== "mp" || this.mp.page === "table") base.onDrag.call(this, x, y); },
  onRelease(x, y) { if (this.mp) this.mp.drag = this.mp.pull = null; base.onRelease.call(this, x, y); },
  onWheel(x, y, by) {
    if (this.state !== "mp") return base.onWheel.call(this, x, y, by);
    const m = this.mp;
    if (m.page === "lobbies") m.scroll = Math.max(0, Math.min(m.most, m.scroll + by));
    else if (m.page === "table" && this.overOrders(x, y)) m.read = Math.max(0, Math.min(m.list.most, m.read + by / m.list.z));
  },
  onKey(event) {
    if (this.state !== "mp") return base.onKey.call(this, event);
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const m = this.mp;
    if (event.key === "Escape") {
      if (m.join) m.join = null;
      else if (m.page === "table") this.typed = "";
      else if (m.page === "signs") this.panHome();
      else this.mpPage("signs");
      return;
    }
    if (m.page === "table" && this.butterReady()) {      // keys go to the butter, clicked on or not
      if (event.key === "Enter") { event.preventDefault(); this.sendSab(); }
      else if (event.key === "Backspace") { event.preventDefault(); this.setInput("sab", this.inputValue("sab").slice(0, -1)); }
      else if (/^[a-z]$/i.test(event.key)) this.setInput("sab", (this.inputValue("sab") + event.key.toUpperCase()).slice(0, 20));
      return;
    }
    if (m.page !== "table" || !this.canPlay() || this.dragging) return;
    if (event.key === "Enter") {
      event.preventDefault();
      const word = this.typed;
      this.typed = "";
      if (word) this.enterWord(word, []);
    } else if (event.key === "Backspace") {
      event.preventDefault();
      this.typed = this.typed.slice(0, -1);
    } else if (/^[a-z]$/i.test(event.key)) {
      this.typed = (this.typed + event.key.toUpperCase()).slice(0, 20);
      this.note = null;
    }
  },

  // ---- text boxes: real ones, laid over the picture, so phones bring up a keyboard
  input(key, x, y, w, h, hint, max, enter) {
    let el = inputs[key];
    if (!el) {
      el = inputs[key] = document.createElement("input");
      el.autocomplete = "off"; el.spellcheck = false; el.setAttribute("aria-label", hint);
      el.style.cssText = "position:fixed;box-sizing:border-box;border:2px solid #ceb292;border-radius:12px;" +
        "background:#faf2e0;color:#3e241c;font-family:Poppins,sans-serif;font-weight:700;outline:none;z-index:2;margin:0";
      el.addEventListener("keydown", e => {
        e.stopPropagation();
        if (e.key === "Enter") { e.preventDefault(); el.onenter(); }
        if (e.key === "Escape") { el.blur(); this.onKey(e); }
      });
      el.addEventListener("input", () => {
        if (key === "sab") el.value = el.value.toUpperCase().replace(/[^A-Z]/g, "");
        if (key === "code") { el.value = el.value.toUpperCase().replace(/[^A-Z]/g, ""); this.mp.scroll = 0; this.mp.asked = this.now() - 2.6; }
      });
      if (key === "name") el.value = store.name || this.player.name.slice(0, 10);
      if (key === "sab") {                               // a phone keyboard's Send sends the form
        const form = document.createElement("form");
        el.enterKeyHint = "send";
        form.addEventListener("submit", e => { e.preventDefault(); el.onenter(); });
        form.appendChild(el);
        document.body.appendChild(form);
      } else document.body.appendChild(el);
    }
    el.onenter = enter;
    el.placeholder = hint; el.maxLength = max;
    const [cx, cy, cw, ch] = this.place(x, y, w, h), k = parseFloat(canvas.style.width) / W;
    Object.assign(el.style, { display: "block", left: parseFloat(canvas.style.left) + cx * k + "px",
      top: parseFloat(canvas.style.top) + cy * k + "px", width: cw * k + "px", height: ch * k + "px",
      fontSize: Math.max(16, ch * k * 0.4) + "px", padding: "0 " + ch * k * 0.3 + "px" });
    el.used = true;
  },
  inputValue(key) { return inputs[key] ? inputs[key].value : key === "name" ? store.name : ""; },
  setInput(key, value) { if (inputs[key]) inputs[key].value = value; },
  hideInputs() { for (const el of Object.values(inputs)) { el.style.display = "none"; el.blur(); } },

  // ------------------------------------------------------------------ drawing
  draw() {
    if (this.state !== "mp") { base.draw.call(this); return; }
    this.buttons = []; this.wordSpots = []; this.slider = null; this.scrollers = [];
    for (const el of Object.values(inputs)) el.used = false;
    const m = this.mp;
    if (m.page === "table") this.drawKitchen();
    else this.drawOutside();
    for (const el of Object.values(inputs)) if (!el.used && el.style.display !== "none") { el.style.display = "none"; el.blur(); }
  },

  // The home scene and the city are one view. pan 0: home. pan 1: the city.
  drawPanorama(pan) {
    const t = this.now() - this.opened, art = this.art, dark = this.dark;
    let p = Math.min(1, t / SUNRISE);
    p = p * p * (3 - 2 * p);
    const sky = dark ? NIGHT_SKY : SKY, city = dark ? NIGHT_SKY[0] : SKY[1];
    const [top, middle, low] = [0, 1, 2].map(n => mix(mix(sky[0][n], sky[1][n], p), city[n], pan));
    const fade = ctx.createLinearGradient(0, 0, 0, H);
    [top, middle, low, low].forEach((color, n) => fade.addColorStop([0, .31, .62, 1][n], css(color)));
    ctx.fillStyle = fade; ctx.fillRect(0, 0, W, H);
    if (dark)
      for (const [kind, x, y, bright, speed, phase] of GRIDDLE.stars)
        picture(art["star" + kind], (x * W / 1440 + pan * 600) % W - 8, y * H / 810 - 8, bright * (0.62 + 0.38 * Math.sin(t * speed + phase)));

    // the camera: which home place is in the middle, and how large things are
    const z0 = tall ? Math.max(1.15, W / 720) : 1, z = z0 + ((tall ? 1.25 : 1) - z0) * pan;
    const from = tall ? 610 : 720, to = tall ? 520 - PAN : 720 - PAN;
    const left = W / 2 - (from + (to - from) * pan) * z, down = H - 810 * z;

    // one sun or moon, travelling from the left of the sky to the right of it
    const home = [left + 120 * z, down + (515 - 118 * p - 210) * z, z0];
    const away = tall ? [W - 320, 30, .75] : [1060, 70, 1];
    const [sx, sy, ss] = home.map((v, n) => pan < 1 ? v + (away[n] - v) * pan : away[n]);
    picture(art.sun, sx, sy, 255, wideOf(art.sun) * ss, highOf(art.sun) * ss);

    const scale = this.scale * (tall ? 1.25 : 1), set = layers(art, dark, scale);
    const early = (1 - p) * (1 - pan);                  // the home scene's darker first colours
    const over = (image, x, y, alpha, w, h) => { if (alpha > 0) picture(image, x, y, 255 * alpha, w, h); };
    this.at(left, down, z, () => {
      [[64, 3.2, 130], [300, 2.1, 110], [190, 4.0, 90]].forEach(([y, speed, alpha], n) => {
        const x = (n * 560 + 60 + t * speed) % (1440 + 380) - 370;
        picture(art["cloud" + n], x, y, alpha); picture(art["cloud" + n], x - 1820, y, alpha);
      });
      for (const [image, alpha] of [[art.far, 1], [art.far_dawn, early]]) {
        over(image, 0, FAR_Y, alpha);
        ctx.save(); ctx.scale(-1, 1); over(image, 0, FAR_Y, alpha); ctx.restore();     // and on, to the left
      }
      const cityAt = -PAN - FAR_OFF * (1 - pan);        // further off, so it slides in a little faster
      over(set.city, cityAt, 0, 1, 1440, 810);
      ctx.save(); ctx.translate(cityAt, 0); lights(t, dark, set.windows); ctx.restore();
      for (const x of [-PAN - 60, -PAN + 330, -PAN + 640]) picture(art.mist, x, 600, 110 * pan);
      over(set.ground[0], -PAN, 0, 1, 1440, 810);
      over(set.ground[1], -PAN, 0, early, 1440, 810);
      [[458, 5.0], [486, -3.5]].forEach(([y, speed], n) =>
        picture(art.mist, 380 * Math.sin(t * speed / 380 + n * 2.4) + 40 + n * 420 - 200, y, (210 - 90 * p) * (1 - pan)));
      over(set.near[0], 0, NEAR_Y, 1, 1440, 340);
      over(set.near[1], 0, NEAR_Y, early, 1440, 340);
      for (let n = 0; n < SMOKE_PUFFS; n++) {
        const f = (t * 0.045 + n / SMOKE_PUFFS) % 1, size = 12 + f * 40;
        const sway = f * (46 * f + 9 * Math.sin(f * 7 - t * 0.35));
        picture(art.wisp, 766 + sway - size / 2, 543 - 150 * f - size / 2,
          SMOKE_ALPHA * Math.min(1, f * 25) * (1 - f) ** 1.3, size, size);
      }
      over(set.tufts, -PAN, 0, pan, 1440, 810);
    });
  },

  drawOutside() {
    const m = this.mp, pan = this.signPan();
    this.drawPanorama(pan);
    if (pan < 1) {                                     // the title and menu card leave to the right
      const art = this.art, gone = pan * 1440;
      if (tall) picture(art.title, W / 2 - 350 + gone, 14, 255, 700, 700 * art.title.height / art.title.width);
      else picture(art.title, 8 + gone, 26);
      this.at(gone, 0, 1, () => this.drawCard());
      this.buttons = [];
    }
    if (m.page !== "signs") rect([10, 12, 24], 0, 0, W, H, this.dark ? 70 : 40);
    // one layout for every screen; a phone gets it smaller, in the middle
    const z = tall ? Math.min(W / (m.page === "signs" ? 660 : 760), 1.1) : 1;
    const inner = () => {
      if (m.page === "signs") this.drawSigns(tall ? 720 : 1140, tall ? (H - 80 - (H - 810 * z) / 2) / z : 810);
      else if (m.page === "host") this.drawHost();
      else this.drawLobbies();
      if (m.flash && this.now() < m.flash[1] && !m.join) this.mpFlash(720, 780);
    };
    const slide = -(1 - pan) * (tall ? W : 1440);       // the signs arrive from the left
    if (tall) this.at(W / 2 - 720 * z + slide, (H - 810 * z) / 2, z, inner); else this.at(slide, 0, 1, inner);
    // a phone keeps Back in the bottom corner of the screen itself, where the layout above can't push it off
    if (tall && !m.join) this.at(slide, 0, 1, () => this.button(24, H - 96, 160, 66, "Back",
      () => m.page === "signs" ? this.panHome() : this.mpPage("signs"), BROWN, false, 26));
    if (m.back) this.buttons = [];                      // on the way out, nothing to press
  },
  mpFlash(x, y) {
    const text = this.mp.flash[0], w = width(text, 20) + 44;
    this.panel(x - w / 2, y - 21, w, 42, BUTTER, null, 12);
    this.text(text, x, y, 20, DEEP_RED, "center");
  },
  sign(cx, y, dir, name, blurb, color, action) {
    const w = 430, x = cx - w / 2 + dir * 70, tip = 52;
    this.buttons.push([this.place(x, y, w, 130), action]);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 14; ctx.shadowOffsetY = 7;
    ctx.fillStyle = css(this.hover(x, y, w, 130) ? mix(color, WHITE, .14) : color);
    ctx.beginPath();
    const pts = dir < 0 ? [[x, y + 65], [x + tip, y], [x + w, y], [x + w, y + 130], [x + tip, y + 130]]
      : [[x, y], [x + w - tip, y], [x + w, y + 65], [x + w - tip, y + 130], [x, y + 130]];
    pts.forEach((p, n) => n ? ctx.lineTo(...p) : ctx.moveTo(...p));
    ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.strokeStyle = css(CREAM, .8); ctx.lineWidth = 3; ctx.strokeRect(x + (dir < 0 ? tip : 12), y + 12, w - tip - 12, 106);
    this.text(name, x + w / 2, y + 48, 40, PAPER, "center");
    this.text(blurb, x + w / 2, y + 92, 21, PAPER, "center", false);
  },
  drawSigns(cx, foot = 810) {                            // foot: where the post meets the ground
    script("Multiplayer", tall ? 720 : 520, 150, 110);
    rect([74, 52, 44], cx - 12, foot - 450, 24, 450);
    this.sign(cx, foot - 420, -1, "HOST A GAME", "Start your own table", RED_SIGN, () => this.mpPage("host"));
    this.sign(cx, foot - 260, 1, "JOIN A GAME", "Find a lobby", TEAL_SIGN, () => this.mpPage("lobbies"));
    if (tall) plant(cx, foot, this.dark);                // a phone has room under the post, so bed it in
    else this.button(40, 730, 140, 50, "Back", () => this.panHome(), BROWN, false, 20);
  },

  drawHost() {
    const m = this.mp;
    this.panel(450, 40, 540, 690, PAPER, null, 18);
    script("Host a Game", 720, 132, 82);
    this.text("Players", 500, 190, 24, DEEP_TEAL);
    const step = (by, x, mark) => this.button(x, 212, 70, 60, mark, () => { m.size = Math.max(2, Math.min(8, m.size + by)); Sounds.play("pop"); }, TEAL, false, 34);
    step(-1, 500, "\u2212"); step(1, 870, "+");
    this.text(String(m.size), 720, 242, 56, DEEP_RED, "center");
    for (let i = 0; i < m.size; i++) this.seat(720 + (i - (m.size - 1) / 2) * 52, 312, 21, i ? null : { i: 0 }, BROWN);
    this.text("Lobby", 500, 370, 24, DEEP_TEAL);
    [[true, "Public", 500], [false, "Private", 724]].forEach(([open, name, x]) =>
      this.button(x, 390, 216, 58, name, () => { m.open = open; Sounds.play("click"); }, m.open === open ? RED : [180, 160, 132], false, 24));
    this.text(m.open ? "Anyone can find it in the lobby list." : "Only people with the code can find it.", 720, 476, 18, BROWN, "center", false);
    this.text("Your nickname", 500, 522, 24, DEEP_TEAL);
    this.input("name", 500, 544, 440, 60, "2 to 10 letters", 10, () => this.createGame());
    this.button(570, 634, 300, 70, m.busy ? "Opening..." : "Create game", () => this.createGame(), RED, false, 30);
    if (!tall) this.button(40, 730, 140, 50, "Back", () => this.mpPage("signs"), BROWN, false, 20);
  },

  drawLobbies() {
    const m = this.mp;
    script("Lobbies", 720, 118, 118);
    if (!m.join) {
      this.input("code", 420, 158, 452, 62, "enter lobby code", 6, () => this.searchNow());
      this.button(884, 158, 136, 62, "Search", () => this.searchNow(), RED, false, 24);
    }
    const top = 296, tallness = 440, row = 72, list = m.lobbies || [];
    this.panel(360, 244, 720, 500, [240, 240, 218], null, 10);
    this.panel(360, 244, 720, 50, TEAL, DEEP_TEAL, 10);
    [["CODE", 392], ["TABLE", 590], ["PLAYERS", 850]].forEach(([label, x]) => this.text(label, x, 270, 20, PAPER));
    m.most = Math.max(0, list.length * row - tallness);
    if (m.drag && this.mouse[1] >= 0) {                  // dragging the list
      const z = this.view[2], moved = (m.drag[0] - this.mouse[1]) / z;
      if (Math.abs(moved) > 4) m.scroll = m.drag[1] + moved;
    }
    m.scroll = Math.max(0, Math.min(m.most, m.scroll));
    ctx.save();
    ctx.beginPath(); ctx.rect(362, top, 716, tallness); ctx.clip();
    list.forEach((l, k) => {
      const y = top + k * row + row / 2 - m.scroll;
      if (y < top - row || y > top + tallness + row) return;
      if (k % 2) rect(this.paper([241, 230, 208]), 364, y - row / 2, 706, row);
      this.text(l.code, 392, y, 32, DEEP_RED);
      for (let i = 0; i < l.size; i++) this.seat(604 + i * 27, y, 11, i < l.have ? { i } : null);
      this.text(`${l.have} / ${l.size}`, 850, y, 26);
      const full = l.have >= l.size, shut = full || l.cooking, label = l.cooking ? "Cooking" : full ? "Full" : "Join";
      if (y - 25 >= top - 8 && y + 25 <= top + tallness + 8)
        this.button(946, y - 25, 104, 50, label, () => { if (!shut) { m.join = l; m.flash = null; Sounds.play("click"); } },
          shut ? [180, 160, 132] : RED, true, shut ? 17 : 21);
    });
    ctx.restore();
    if (!list.length) this.text(!m.lobbies ? "Looking for kitchens..." : m.listed ? "No lobby with that code." : "No public lobbies yet. Host one!",
      720, 360, 24, BROWN, "center", false);
    if (m.most) {
      const bar = Math.max(30, (tallness - 8) * tallness / (list.length * row));
      round([224, 208, 186], 1064, top + 4, 8, tallness - 8, 4);
      round([92, 160, 150], 1064, top + 4 + (tallness - 8 - bar) * m.scroll / m.most, 8, bar, 4);
    }
    if (!tall) this.button(40, 730, 140, 50, "Back", () => this.mpPage("signs"), BROWN, false, 20);
    if (!m.join) return;
    this.buttons = [];                                  // only the card answers now
    rect([12, 10, 20], -2000, -2000, 5500, 5000, 150);
    this.panel(470, 236, 500, 330, PAPER, null, 16);
    script("Pick up the spatula", 720, 316, 58);
    this.text(`Joining ${m.join.code}  \u00b7  ${m.join.have} / ${m.join.size} players`, 720, 358, 20, BROWN, "center", false);
    this.text("Your nickname", 520, 402, 18, DEEP_TEAL);
    this.input("name", 520, 418, 400, 60, "2 to 10 letters", 10, () => this.joinGame());
    this.button(520, 494, 190, 54, "Cancel", () => { m.join = null; Sounds.play("click"); }, BROWN, false, 21);
    this.button(730, 494, 190, 54, "Join", () => this.joinGame(), RED, true, 22);
    if (m.flash && this.now() < m.flash[1]) this.mpFlash(720, 600);
  },

  // ---- inside the kitchen
  seat(x, y, r, p, dash = r < 15 ? BROWN : CREAM) {      // one place at the table
    if (!p) {
      ctx.save(); ctx.setLineDash([r / 3, r / 4]); ctx.lineWidth = Math.max(1.5, r / 9);
      ctx.strokeStyle = css(dash, .8);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      return;
    }
    if (p.turn) glow(x, y, r * 2.1, FLASH_YELLOW, .9);
    const cake = (p.gold ? goldCakes(this.art) : this.art)["cake" + p.i % 4 + "0"], k = r * 2.15;
    ctx.save();
    if (p.out) { ctx.filter = "grayscale(1) brightness(.75)"; ctx.globalAlpha = .6; }
    ctx.drawImage(cake, x - k / 2, y - k / 2, k, k);
    ctx.restore();
    if (p.gold && !p.out) {
      const beat = (this.now() * 0.8) % 1;
      twinkle(x + r * 0.75, y - r * 0.75, r * 0.55, 1 - Math.abs(beat - 0.5) * 3);
      twinkle(x - r * 0.85, y + r * 0.3, r * 0.4, 1 - Math.abs((beat + 0.5) % 1 - 0.5) * 3);
    }
  },
  drawTable() {                                          // the mini griddle: who is in, and their lives
    const m = this.mp, s = m.room;
    this.panel(20, 262, 292, 378, PAPER, null, 12);
    this.text("IN THE KITCHEN", 166, 290, 22, DEEP_TEAL, "center");
    const x = 166, y = 474;
    ctx.save(); ctx.translate(x, y); ctx.rotate(.72); round([74, 60, 58], 118, -13, 54, 26, 12); ctx.restore();
    disc(x, y, 143, [74, 60, 58]); disc(x, y, 137, [98, 84, 80]);
    if (!s) return;
    for (let i = 0; i < s.size; i++) {
      const a = -Math.PI / 2 + i * 2 * Math.PI / s.size, p = s.players[i];
      const px = x + 92 * Math.cos(a), py = y + 92 * Math.sin(a);
      if (!p) { this.seat(px, py - 13, 20, null); continue; }
      const playing = s.phase === "playing", out = playing && p.lives + p.gold <= 0, away = p.gone || !playing && !p.ready;
      const turn = s.turn === p.id;
      this.seat(px, py - 13, 20, { i, turn, out: out || away, gold: playing && p.golden });
      if (playing && !out && p.skip) skipRing(px, py - 13, 24, this.now());
      const broke = m.breaks[p.id], since = broke === undefined ? -1 : this.now() - broke;
      if (since >= 0 && since < BREAK) skipBreak(px, py - 13, 24, since / BREAK);
      else if (since >= BREAK) delete m.breaks[p.id];
      else if (broke !== undefined) skipRing(px, py - 13, 24, this.now());
      const w = Math.min(64, width(p.name, 12) + 12);
      round(turn ? [246, 212, 122] : PAPER, px - w / 2, py + 5, w, 17, 5);
      this.text(p.name, px, py + 13.5, 12, out || away ? [140, 130, 120] : p.id === m.you ? DEEP_RED : ESPRESSO, "center", true, null, w - 6);
      const lives = playing ? p.lives : 2;
      // two red places, then any golden ones; past two of those, one and a count
      const gold = playing ? p.gold : 0, shown = gold > 2 ? 1 : gold, count = gold > 2 ? `\u00d7${gold}` : "";
      const extra = count ? width(count, 12) + 3 : 0, step = shown ? 16 : 18;
      const first = px - ((1 + shown) * step + extra) / 2;
      const hunt = out && p.hunt ? Math.ceil(p.hunt / 1000 - (this.now() - m.huntsAt)) : 0;
      if (hunt > 0) {                                    // still hunting a way back: their clock
        round([246, 212, 122], px - 20, py + 23, 40, 16, 5);
        this.text(`0:${String(Math.min(45, hunt)).padStart(2, "0")}`, px, py + 31.5, 12, DEEP_RED, "center");
      } else for (let k = 0; k < 2 + shown; k++) heart(first + k * step, py + 31, 2, k >= 2 || lives > k, false, k >= 2);
      if (count) {
        const tx = first + (1 + shown) * step + 10, tw = width(count, 12) + 6;
        round(PAPER, tx - 2, py + 23, tw, 16, 5);
        this.text(count, tx + 1, py + 31.5, 12, ESPRESSO);
      }
    }
  },
  drawOrders(h) {                                        // every word played, newest on top
    const m = this.mp, s = m.room;
    this.panel(1138, 24, 272, h, [240, 240, 218], null, 6);
    this.panel(1138, 24, 272, 50, TEAL, DEEP_TEAL, 6);
    this.text("ORDER UP", 1274, 50, 25, PAPER, "center");
    const orders = s ? s.orders : [];
    const top = 80, tallness = 24 + h - 6 - top, step = 84, slip = 74;
    const most = Math.max(0, orders.length * step - (step - slip) + 8 - tallness);
    // someone reading further down stays on the same slips when a new one lands
    if (orders.length > m.count && m.read > 0) m.read += (orders.length - m.count) * step;
    m.count = orders.length;
    const z = this.view[2];
    if (m.pull && this.mouse[1] >= 0) {                  // dragging the list
      const moved = (m.pull[0] - this.mouse[1]) / z;
      if (Math.abs(moved) > 4) m.read = m.pull[1] + moved;
    }
    m.read = Math.max(0, Math.min(most, m.read));
    m.list = { box: this.place(1138, top, 272, tallness), most, z };
    const wide = most ? 240 : 252;
    const dragged = m.pull && Math.abs(m.pull[0] - this.mouse[1]) / z > 4;
    ctx.save();
    ctx.beginPath(); ctx.rect(1140, top, 268, tallness); ctx.clip();
    orders.forEach(({ name, word, add, tag }, k) => {
      const y = top + 4 + k * step - m.read;
      if (y + slip < top || y > top + tallness) return;
      this.panel(1148, y, wide, slip, k ? PAPER : [250, 226, 164], [214, 190, 150], 10);
      // point at a slip (tap, on a phone) for what the word means
      const from = Math.max(y, top), to = Math.min(y + slip, top + tallness);
      if (to > from && !dragged) this.wordSpots.push([this.place(1148, from, wide, to - from), word]);
      if (tag === "sab") {                               // red outline, and the name picked out in red
        ctx.save(); ctx.lineWidth = 4; ctx.strokeStyle = css(this.ink(DEEP_RED));
        ctx.beginPath(); ctx.roundRect(1149, y + 1, wide - 2, slip - 2, 10); ctx.stroke(); ctx.restore();
        round(this.ink(DEEP_RED), 1158, y + 8, Math.min(wide - 120, width(name, 16) + 18), 25, 7);
        this.text(name, 1167, y + slip * .28, 16, PAPER, "left", true, null, wide - 138);
      } else this.text(name, 1164, y + slip * .28, 16, BROWN, "left", false);
      this.text(word, 1164, y + slip * .69, 27, ESPRESSO, "left", true, null, wide - 112);
      const chip = 30, mid = y + slip / 2, x = 1148 + wide - 88;
      const back = tag === "revive";                     // not a passed word: a way back in
      const color = back ? [176, 124, 20] : add < 0 ? DEEP_RED : add > 0 ? DEEP_TEAL : BROWN;
      round(this.ink(color), x, mid - chip / 2, 78, chip, chip / 2);
      this.text(back ? "BACK!" : signed(add), x + 39, mid, 14, PAPER, "center");
    });
    ctx.restore();
    if (most) {
      const bar = Math.max(30, (tallness - 8) * tallness / (tallness + most));
      round([224, 208, 186], 1394, top + 4, 8, tallness - 8, 4);
      round([92, 160, 150], 1394, top + 4 + (tallness - 8 - bar) * m.read / most, 8, bar, 4);
    }
    if (!orders.length)
      this.text(s && s.phase === "playing" ? "No words yet" : "Waiting to start", 1274, 130, 19, BROWN, "center", false);
  },
  drawClock() {
    const s = this.mp.room, left = this.mpLeft(), [cx, cy] = DIAL;
    const total = s && s.phase === "playing" ? s.seconds : 15;
    const hot = !!s && s.phase === "playing" && left < 5;
    picture(this.art.dial, cx - 120, cy - 120);
    for (let n = 0; n < 45; n++) {
      const a = n * Math.PI * 2 / 45 - Math.PI / 2;
      const mark = this.art[left > n * total / 45 ? (hot ? "tick_hot" : "tick_on") : "tick_off"];
      picture(mark, Math.round(cx + 78 * Math.cos(a)) - 7, Math.round(cy + 78 * Math.sin(a)) - 7);
    }
    const whole = Math.ceil(left - 0.001);
    this.text(`${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`, cx, cy, 54, hot ? RED : ESPRESSO, "center");
  },
  codePanel() {
    this.panel(34, 652, 264, 62, PAPER, null, 12);
    this.text("LOBBY CODE", 46, 683, 13, DEEP_TEAL);
    this.text(this.mp.code, 286, 683, 27, DEEP_RED, "right");
  },
  statusPanel() {                                        // the Start button, or what is going on
    const m = this.mp, s = m.room;
    const say = text => { this.panel(34, 728, 264, 60, BUTTER, null, 12); this.text(text, 166, 758, 21, ESPRESSO, "center", true, null, 240); };
    if (!s || !m.ws) return say("Connecting...");
    if (s.phase === "playing") {
      if (s.hunting) return say("Find 7+ letters!");
      const who = s.players.find(p => p.id === s.turn);
      return say(s.turn === m.you ? "Your griddle!" : who ? `${who.name} is cooking...` : "Cooking...");
    }
    const ready = s.players.filter(p => p.ready && !p.gone).length;
    if (s.host !== m.you) return say("Waiting for the host...");
    if (ready < 2) return say(s.players.length < 2 ? "Waiting for players..." : "Waiting for Play Again");
    this.button(34, 728, 264, 60, "Start game", () => this.tell({ t: "start" }), RED, false, 26);
  },

  drawPans() {                                           // the griddle, here only when it is yours
    const m = this.mp, s = m.room, now = this.now(), far = W / 2 + 520;
    const pan = (slid, board, burn) => { if (this.art.pan) this.drawPan(slid, board, burn, true); };
    if (m.leaving) {
      const f = (now - m.leaving.from) / PASS;
      if (f >= 1) m.leaving = null;
      else if (!(s && s.board && now >= m.arrive)) pan(-far * ease(f), m.leaving.board, 0);
    }
    if (s && s.board && now >= m.arrive) {
      const f = (now - m.arrive) / PASS;
      pan(far * (1 - ease(f)), s.board, this.secondsToBurn());
    }
    this.drawSabotage(far);
  },

  drawSabotage(far) {
    const m = this.mp, now = this.now();
    if (!this.art.pan) return;
    if (m.sabOut) {
      const f = (now - m.sabOut.from) / PASS;
      if (f >= 1) m.sabOut = null;
      else this.drawButter(-far * ease(f), m.sabOut.word, false);
    }
    if (!m.sab) return;
    const f = (now - (m.sab.at - PASS)) / PASS;
    if (f >= 0) this.drawButter(far * (1 - ease(f)), this.inputValue("sab"), f >= 1);
  },

  // an empty pan, and a stick of butter to write on
  drawButter(slid, word, live) {
    const [px, py] = this.panSpot(), m = this.mp;
    this.at(px + slid - PAN_X, py - PAN_Y, 1, () => {
      picture(this.art.pan, PAN_X - 360, PAN_Y - 360);
      const x = PAN_X, y = PAN_Y, red = [192, 57, 47], wrap = [247, 237, 210];
      const face = (color, points) => {
        ctx.beginPath(); points.forEach(([a, b]) => ctx.lineTo(x + a, y + b));
        ctx.fillStyle = css(color); ctx.fill();
      };
      ctx.fillStyle = css([0, 0, 0], .35);
      ctx.beginPath(); ctx.ellipse(x + 12, y + 83, 269, 26, 0, 0, Math.PI * 2); ctx.fill();
      face(wrap, [[-235, -69], [-205, -99], [265, -99], [235, -69]]);
      face([205, 189, 146], [[235, -69], [265, -99], [265, 39], [235, 69]]);
      round([242, 231, 200], x - 235, y - 69, 470, 138, 6);
      for (const side of [-235, 171])                    // checked ends, like a diner wrapper
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 9; j++) {
            ctx.fillStyle = css((i + j) % 2 ? red : [251, 243, 218]);
            ctx.fillRect(x + side + i * 16, y - 69 + j * 138 / 9, 16, 138 / 9);
          }
      this.text("GRIDDLE CREAMERY", x, y - 48, 17, red, "center");
      ctx.save();
      ctx.font = "38px GriddleScript"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = css([156, 42, 34]); ctx.fillText("Sabotage Butter", x, y - 20);
      ctx.restore();
      if (m.sab) {                                      // goes left, and how long before the butter goes
        const wait = Math.max(0, Math.min(15, Math.ceil(m.sab.until - Math.max(this.now(), m.sab.at))));
        this.text(`${m.sab.left === 1 ? "1 try" : m.sab.left + " tries"} left  \u2022  0:${String(wait).padStart(2, "0")}`,
          x, y - 140, 26, wait <= 5 ? [240, 150, 130] : [246, 210, 122], "center");
      }
      if (live) this.button(x - 110, y + 106, 220, 66, "Submit", () => this.sendSab(), RED, false, 28);
      const typing = live && !this.timedOut() && m.blind === null && !m.card;
      if (typing) {
        this.input("sab", x - 150, y + 8, 300, 50, "Type a word", 20, () => this.sendSab());
        const el = inputs.sab;
        Object.assign(el.style, { fontSize: Math.max(16, parseFloat(el.style.height) * .54) + "px", opacity: "1", textAlign: "center", borderRadius: "999px", borderColor: "#9c2a22", padding: "0 12px" });
        if (!m.sab.focused && matchMedia("(pointer: fine)").matches) { el.focus(); m.sab.focused = true; }
      } else {
        round([255, 253, 245], x - 150, y + 8, 300, 50, 25);
        this.text(word || "Type a word", x, y + 34, word ? 30 : 22, word ? [62, 36, 28] : [169, 138, 74], "center", true, null, 270);
      }
    });
  },

  drawKitchen() {
    const m = this.mp, art = this.art, now = this.now();
    const results = m.room && m.room.results && m.over !== null && now >= m.over;
    if (this.peek && results) { this.drawLastBoard(); return; }
    if (tall) {
      rect(this.dark ? [71, 91, 95] : MINT, 0, 0, W, H);
      if (art.tall) picture(art.tall, W / 2 - TALL_ART / 2, 0);
    } else picture(art.bare || art.stove, 0, 0);
    this.drawPans();
    const leave = () => this.showMenu();
    if (tall) {
      this.at(130 - DIAL[0] * .8, 96 - DIAL[1] * .8, .8, () => this.drawClock());
      this.at(264 - 34, 26 - 652, 1, () => this.codePanel());
      this.at(264 - 34, 104 - 728, 1, () => this.statusPanel());
      this.button(W - 174, 26, 154, 62, "Menu", leave, BROWN, false, 24);
      this.at(W / 2 - PAN_X, 198, 1, () => this.drawBanner());
      const y = TALL_PAN + PAN_R + 10, room = Math.max(160, H - y - 12), z = Math.min(1.12, room / 378, (W - 30) / 580);
      this.at(W / 2 - 292 * z - 5 - 20 * z, y - 262 * z, z, () => this.drawTable());
      this.at(W / 2 + 5 - 1138 * z, y - 24 * z, z, () => this.drawOrders(378));
    } else {
      this.drawBanner();
      this.drawClock();
      this.drawTable();
      this.codePanel();
      this.statusPanel();
      this.drawOrders(578);
      this.button(1138, 622, 272, 56, "Back to Menu", leave, BROWN, false, 22);
    }
    if (results) { this.buttons = []; this.wordSpots = []; this.drawWinner(); }
    if (!this.dragging && !this.timedOut()) this.drawDefinition();
    m.card = this.wordSpots.some(([r]) => this.hover(...r));   // the butter's box would sit on top of the card
    if (!this.dark) {
      const v = Math.floor(R.DAY_BRIGHTNESS * 255 / 100);
      ctx.globalCompositeOperation = "multiply";
      rect([v, v, v], 0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
    }
    if (m.blindDue !== null && now >= m.blindDue) {      // starts when it is drawn, so a hidden tab doesn't miss it
      m.blind = now; m.blindDue = null;
      Sounds.play("bang");
    }
    if (m.blind !== null) {            // not dimmed, and it stops nothing
      if (now - m.blind >= R.TIMEOUT_SECONDS) m.blind = null;
      else {
        const kept = this.timeoutAt;
        this.timeoutAt = m.blind;
        this.drawTimeout(true);
        this.timeoutAt = kept;
      }
    }
    if (m.gain !== null && m.gain !== undefined) {       // a golden heart pops up, and fades
      const t = now - m.gain;
      if (t > HEART) m.gain = null;
      else {
        const s = 30 * Math.min(1, .5 + t * 4) * (1 + .12 * Math.max(0, 1 - Math.abs(t - .18) * 8));
        ctx.globalAlpha = Math.max(0, Math.min(1, (HEART - t) / 0.7));
        heart(tall ? W / 2 : PAN_X, tall ? TALL_PAN : PAN_Y, s, true, false, true);
        ctx.globalAlpha = 1;
      }
    }
    if (this.timedOut()) this.drawTimeout();             // a removed word: face, countdown and all
    if (m.hurt !== null && m.hurt !== undefined) {       // a heart breaks, and fades
      const t = now - m.hurt;
      if (t > HEART) m.hurt = null;
      else {
        const s = 30 * Math.min(1, .5 + t * 4) * (1 + .12 * Math.max(0, 1 - Math.abs(t - .18) * 8));
        ctx.globalAlpha = Math.max(0, Math.min(1, (HEART - t) / 0.7));
        heart(tall ? W / 2 : PAN_X, tall ? TALL_PAN : PAN_Y, s, true, t > 0.15, m.hurtGold);
        ctx.globalAlpha = 1;
      }
    }
  },

  // The finished board, laid out like the daily's "See board": what was missed on the
  // left, what the table found on the right, and any of them traced in the pan.
  drawLastBoard() {
    const r = this.mp.room.results, art = this.art, x = (W - TALL_ROW) / 2;
    if (tall) {
      rect(this.dark ? [71, 91, 95] : MINT, 0, 0, W, H);
      if (art.tall) picture(art.tall, W / 2 - TALL_ART / 2, 0);
    } else picture(art.bare || art.stove, 0, 0);
    this.game.board = r.board;
    this.drawPan(0, r.board, 0, true);
    const longest = (a, b) => b.length - a.length || (a < b ? -1 : 1), found = new Set(r.found);
    if (this.mp.solved !== r)                            // work it out once
      Object.assign(this.mp, { solved: r, found: [...r.found].sort(longest),
        missed: [...this.game.solve()].filter(w => w.length >= 3 && !found.has(w) && !this.game.removed.has(w)).sort(longest) });
    const { missed } = this.mp, best = this.mp.found;
    if (tall) {
      const y = TALL_PAN + PAN_R + 14, wide = (TALL_ROW - 12) / 2, h = Math.min(H - y - 14, 620);
      this.panel(x, 14, TALL_ROW, 178, PAPER, null, 12);
      this.text("Multiplayer", x + 28, 62, 38, RED, "left", true, null, 360);
      this.text("Tap a word to find it.", x + 28, 122, 26, BROWN, "left", false);
      this.button(x + 404, 58, 262, 88, "Back to results", () => this.lookAtBoard(false), RED, false, 28);
      this.drawList("missed", x, y, wide, h, "Missed", missed, RED, 40);
      this.drawList("best", x + wide + 12, y, wide, h, "Found", best, TEAL, 40);
      this.spotted();
      this.at(W / 2 - PAN_X, 204, 1, () => this.drawBanner());
    } else {
      const [cx, , cw] = CHECK, [dx, dy] = DIAL;
      picture(art.dial, dx - 120, dy - 120);             // time is up
      for (let n = 0; n < 45; n++) {
        const a = n * Math.PI * 2 / 45 - Math.PI / 2;
        picture(art.tick_off, Math.round(dx + 78 * Math.cos(a)) - 7, Math.round(dy + 78 * Math.sin(a)) - 7);
      }
      this.text("0:00", dx, dy, 54, RED, "center");
      this.drawList("missed", ORDER[0], ORDER[1], ORDER[2], H - ORDER[1] - 24, "Missed", missed, RED, 32);
      this.drawList("best", ...CHECK, "Found", best, TEAL, 32);
      this.button(cx + cw - 190, H - 66, 190, 44, "Back to results", () => this.lookAtBoard(false));
      this.spotted();
      this.drawBanner();
    }
    this.drawDefinition();
    if (!this.dark) {
      const v = Math.floor(R.DAY_BRIGHTNESS * 255 / 100);
      ctx.globalCompositeOperation = "multiply";
      rect([v, v, v], 0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
    }
  },

  drawWinner() {
    const m = this.mp, r = m.room.results, w = tall ? Math.min(W - 28, 680) : 820;
    const step = 34, rows = tall ? 12 : 11, h = tall ? 370 + rows * step : 730;
    const x = (W - w) / 2, y = Math.max(8, (H - h) / 2), mid = x + w / 2, wide = (w - 70) / 2;
    rect(ESPRESSO, 0, 0, W, H, 140);
    this.paperSlip(x, y, w, h);
    this.text(r.winnerId === m.you ? "You win!" : r.winner ? `${r.winner} wins!` : "Order up!", mid, y + 74, 50, RED, "center", true, null, w - 40);
    this.text(countWords(r.count) + " found at this table", mid, y + 132, 24, BROWN, "center", false);
    this.wordColumn(x + 25, y + 172, wide, "Top words", r.best.slice(0, rows), TEAL, step, 22);
    this.wordColumn(x + w - 25 - wide, y + 172, wide, "Missed words", r.missed.slice(0, rows), RED, step, 22);
    const bw = tall ? (w - 80) / 3 : 220, left = mid - bw * 1.5 - 20;
    this.button(left + bw + 20, y + h - 86, bw, 60, "See board", () => {
      this.leaf = {}; this.lastSpot = null; this.game.board = r.board; this.lookAtBoard(true);
    }, BROWN, false, 24);
    this.button(left, y + h - 86, bw, 60, "Play Again", () => { this.tell({ t: "again" }); m.over = null; m.room.results = null; Sounds.play("click"); }, RED, false, 24);
    this.button(left + 2 * bw + 40, y + h - 86, bw, 60, "Back to Menu", () => this.showMenu(), TEAL, false, 24);
  },
});
})();
