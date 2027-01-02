// Multiplayer rules, with nothing of Cloudflare in them. A Room is plain data plus the moves
// that change it; mp_server.js saves it, sends it out and wakes it when a clock runs down.

export const SIZE = 5;                                   // the griddle is 5 by 5
export const LIVES = 2, START = 15, FLOOR = 3;           // seconds
export const SLIDE = 800, HURT = 1800;                   // ms before a clock starts: passing, and after a lost life
export const HUNT = 45, HUNT_LETTERS = 7;               // a comeback: seconds, and the word it takes
export const TRIES = 2, SAB_WAIT = 3000;                  // sabotage words for each pass; ms the next player gets first
export const SHELF = 15000;                               // ms the butter waits for a word before it goes
export const sting = word => word.length <= 3 ? 1 : { 4: 2, 5: 3, 6: 5 }[word.length] ?? 7;   // seconds a sabotage takes
export const LATE = 350;                                 // ms of grace for a word still on its way
export const GRACE = 20000;                              // ms a dropped connection keeps its seat
export const IDLE = 2 * 3600e3;                          // ms without a move before a lobby closes

// what a word does to the next player's clock: added to a fresh 15 seconds, never carried further
export const change = word => word.length <= 3 ? 3 : { 4: 0, 5: -3, 6: -5 }[word.length] ?? -7;

const DICE = ["AAEEGN", "ABBJOO", "ACHOPS", "AFFKPS", "AOOTTW", "CIMOTU", "DEILRX", "DELRVY",
  "DISTTY", "EEGHNW", "EEINSU", "EHRTVW", "EIOSST", "ELRTTY", "HIMNQU", "HLNNRZ"];

const randInt = n => Math.floor(Math.random() * n);
function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// A sorted list stands in for the game's set of prefixes: far less memory.
export function dictionary(wordsText, removedText) {
  const list = wordsText.split(/\s+/).filter(Boolean).sort();
  const removed = new Set(removedText.split(/\s+/).filter(Boolean));
  const begins = text => {
    let lo = 0, hi = list.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid] < text) lo = mid + 1; else hi = mid; }
    return lo < list.length && list[lo].startsWith(text);
  };
  return { words: new Set(list), removed, begins };
}

export function solve(board, dict) {
  const out = new Set(), used = new Array(board.length).fill(false);
  const walk = (i, text) => {
    text += board[i];
    if (!dict.begins(text)) return;
    if (text.length >= 3 && dict.words.has(text) && !dict.removed.has(text)) out.add(text);
    used[i] = true;
    const r = Math.floor(i / SIZE), c = i % SIZE;
    for (let y = Math.max(r - 1, 0); y <= Math.min(r + 1, SIZE - 1); y++)
      for (let x = Math.max(c - 1, 0); x <= Math.min(c + 1, SIZE - 1); x++) {
        const j = y * SIZE + x;
        if (!used[j]) walk(j, text);
      }
    used[i] = false;
  };
  for (let i = 0; i < board.length; i++) walk(i, "");
  return out;
}

export function newBoard(dict) {
  let best = null;
  for (let tries = 0; tries < 30; tries++) {
    // the sixteen dice of the daily, and nine of them a second time
    const dice = shuffle([...DICE, ...shuffle([...DICE]).slice(0, SIZE * SIZE - DICE.length)]);
    const board = dice.map(d => { const f = d[randInt(6)]; return f === "Q" ? "QU" : f; });
    const count = solve(board, dict).size;
    if (!best || count > best[1]) best = [board, count];
    if (count >= 150) break;
  }
  return best[0];
}

export function cleanName(name, dict) {
  if (typeof name !== "string") return null;
  const tidy = name.replace(/[^A-Za-z0-9 _-]/g, "").trim().slice(0, 10).trim();
  if (tidy.length < 2) return null;
  const swaps = { 0: "O", 1: "I", 3: "E", 4: "A", 5: "S", 7: "T" };
  const plain = tidy.toUpperCase().replace(/[013457]/g, d => swaps[d]);
  const squeezed = plain.replace(/[^A-Z]/g, ""), parts = plain.split(/[^A-Z]+/);
  for (const w of dict.removed)
    if (w.length >= 4 ? squeezed.includes(w) : parts.includes(w)) return null;
  return tidy;
}

const newId = () => crypto.randomUUID();
const hearts = p => p.lives + (p.gold || 0);          // golden ones keep you in the game too

export class Room {
  static create(code, size, isPublic, now) {
    return new Room({ code, size: Math.max(2, Math.min(8, size | 0 || 4)), public: !!isPublic,
      players: [], host: null, phase: "waiting", board: [], turn: null, seconds: START, starts: 0,
      ends: 0, used: [], orders: [], results: null, event: { n: 0 }, touched: now, born: now });
  }

  constructor(data) { this.d = data; }

  player(id) { return this.d.players.find(p => p.id === id); }
  alive() { return this.d.players.filter(p => p.playing && hearts(p) > 0); }

  // Out of hearts, with the game still on: the griddle to yourself for one long look.
  mourn(p, now) {
    if (hearts(p) > 0) return;
    p.skip = false;
    p.huntStarts = now + HURT;
    p.hunt = p.huntStarts + HUNT * 1000;
  }

  // Comeback clocks that have run out. Those players are out for good.
  expire(now) {
    for (const p of this.d.players) if (p.tries && now >= p.until + LATE) p.tries = 0;   // butter left too long
    for (const p of this.d.players) if (p.hunt && now >= p.hunt + LATE) p.hunt = 0;
  }

  // A word from someone hunting their way back. Only a long one does anything at all.
  comeback(p, word, dict, now) {
    const d = this.d;
    if (now < p.huntStarts - 250 || now > p.hunt + LATE) return "late";
    if (word.length < HUNT_LETTERS) return "eight";
    if (d.used.includes(word)) return "used";
    if (!solve(d.board, dict).has(word)) return dict.words.has(word) ? "apart" : "invalid";
    d.used.push(word);
    d.touched = now;
    p.hunt = 0; p.lives = 0; p.gold = 1;                 // one golden heart, and nothing else
    this.butter([p.id], Math.max(now, d.starts) + SAB_WAIT);
    d.orders = [{ id: p.id, name: p.name, word, add: 0, tag: "revive" }, ...d.orders];
    this.happened("revive", { who: p.id, word });
    return "";
  }
  happened(kind, more) { this.d.event = { n: this.d.event.n + 1, kind, ...more }; }

  // A seat for someone new, or their old one back if they show their token.
  join(name, token, now) {
    const d = this.d;
    const back = token && d.players.find(p => p.token === token);
    if (back) { back.gone = 0; return { player: back }; }
    if (d.phase === "playing") return { error: "That game already started." };
    if (d.players.length >= d.size) return { error: "That kitchen is full." };
    if (!name) return { error: "Please choose a different nickname." };
    let unique = name;
    for (let n = 2; d.players.some(p => p.name.toLowerCase() === unique.toLowerCase()); n++)
      unique = name.slice(0, 8) + " " + n;
    const player = { id: newId(), token: newId(), name: unique, lives: LIVES, playing: false, ready: true, gone: 0, skip: false, gold: 0, golden: false };
    d.players.push(player);
    if (!d.host) d.host = player.id;
    d.touched = now;
    this.happened("join", { who: player.id });
    return { player };
  }

  // The connection dropped. The seat is held for a little while.
  drop(id, now) {
    const p = this.player(id);
    if (p) p.gone = now;
  }

  leave(id, now, dict) {
    const d = this.d, at = d.players.findIndex(p => p.id === id);
    if (at < 0) return;
    const p = d.players[at], cooking = d.phase === "playing" && d.turn === id;
    const skipped = [], next = cooking ? this.pass(id, skipped, id) : null;
    d.players.splice(at, 1);
    if (d.host === id) d.host = (d.players.find(q => !q.gone) || d.players[0] || {}).id || null;
    this.happened("leave", { who: id, name: p.name, skipped });
    d.touched = now;
    if (d.phase === "playing") {
      if (this.alive().length < 2) this.finish(now, dict);
      else if (cooking) {
        this.give(next, d.seconds, now, SLIDE);
        this.butter(skipped, d.starts + SAB_WAIT);
      }
    }
  }

  // The next player clockwise who still has a life. Someone owing a turn is passed over
  // and that pays it off, so with two at the table the same player can go again.
  pass(id, skipped, gone = null) {
    const seats = this.d.players, at = seats.findIndex(p => p.id === id);
    for (let n = 1; n <= seats.length * 3; n++) {
      const p = seats[(at + n) % seats.length];
      if (!p.playing || hearts(p) <= 0 || p.id === gone) continue;
      if (p.skip) { p.skip = false; skipped.push(p.id); continue; }
      return p.id;
    }
    return null;
  }

  // someone passed over for a turn still gets their butter, as though they had passed it on
  butter(ids, at) {
    for (const id of ids) Object.assign(this.player(id), { tries: TRIES, sabAt: at, until: at + SHELF });
  }

  give(id, seconds, now, wait) {
    const d = this.d;
    d.turn = id; d.seconds = seconds;
    d.starts = now + wait; d.ends = d.starts + seconds * 1000;
  }

  start(id, dict, now) {
    const d = this.d;
    if (d.phase !== "waiting" || id !== d.host) return;
    const ready = d.players.filter(p => p.ready && !p.gone);
    if (ready.length < 2 || !this.player(id).ready) return;
    for (const p of d.players) { p.playing = ready.includes(p); p.lives = p.playing ? LIVES : 0; p.skip = false; p.gold = 0; p.golden = false; p.hunt = 0; p.tries = 0; p.sabAt = 0; p.until = 0; }
    d.board = newBoard(dict);
    d.used = []; d.orders = []; d.results = null; d.phase = "playing"; d.touched = now;
    const first = ready[randInt(ready.length)].id;
    this.give(first, START, now, SLIDE);
    this.happened("start", { who: first });
  }

  // Passing the griddle on earns two goes at whoever has it. Any number can be at it at once.
  canSabotage(p) {
    const d = this.d;
    return d.phase === "playing" && !!p && p.playing && hearts(p) > 0 && p.tries > 0 && d.turn !== p.id;
  }

  // A word typed blind, on the butter. Found or not, it uses up one of the two.
  sabotage(id, word, dict, now) {
    const d = this.d, p = this.player(id);
    if (!this.canSabotage(p)) return "late";
    if (now < (p.sabAt || 0) - 250) return "wait";
    if (now > p.until + LATE) return "late";
    if (typeof word !== "string" || word.length > 40) return "invalid";
    word = word.toUpperCase();
    if (word.length < 3) return "short";
    p.tries -= 1;
    p.until = now + SHELF;                               // another word, another fifteen seconds
    d.touched = now;
    if (dict.removed.has(word)) return "removed";
    if (d.used.includes(word)) return "used";
    if (!solve(d.board, dict).has(word)) return dict.words.has(word) ? "apart" : "invalid";
    d.used.push(word);
    const cost = sting(word), info = { who: id, word, to: d.turn };
    if (word.length === 6) p.skip = true;                // the same price as on the griddle
    if (word.length >= 7) p.gold += 1;
    d.orders = [{ id, name: p.name, word, add: -cost, tag: "sab" }, ...d.orders];
    d.ends -= cost * 1000;
    if (d.ends <= now) {                                 // that was the last of their time
      d.ends = now - LATE;
      this.burn(dict, now);
      if (d.event.kind === "life") d.event.sab = info;
    } else {
      if (now < d.starts) d.seconds = Math.round((d.ends - d.starts) / 1000);
      this.happened("sab", info);
    }
    return "";
  }

  // Returns why a word was refused, or "" if it counted.
  word(id, word, dict, now) {
    const d = this.d;
    const me = this.player(id), hunting = d.phase === "playing" && me && me.hunt > 0;
    if (!hunting) {
      if (d.phase !== "playing" || d.turn !== id) return "late";
      if (now < d.starts - 250 || now > d.ends + LATE) return "late";
    }
    if (typeof word !== "string" || word.length > 40) return "invalid";
    word = word.toUpperCase();
    if (dict.removed.has(word)) return "removed";
    if (hunting) return this.comeback(me, word, dict, now);
    if (word.length < 3) return "short";
    if (d.used.includes(word)) return "used";
    if (!solve(d.board, dict).has(word)) return dict.words.has(word) ? "apart" : "invalid";
    d.used.push(word);
    d.touched = now;
    if (word.length === 6) this.player(id).skip = true;  // the price of six letters: your next turn
    if (word.length >= 7) this.player(id).gold += 1;      // seven or more: a golden heart, as many as you can earn
    // the name of the house: a golden pancake for whoever made it, and a heart from everyone else
    const boom = word === "GRIDDLE", hit = [];
    if (boom) {
      this.player(id).golden = true;
      for (const p of this.alive()) if (p.id !== id) {
        const gold = p.gold > 0;
        if (gold) p.gold -= 1; else p.lives -= 1;
        this.mourn(p, now);
        hit.push({ id: p.id, gold });
      }
      if (this.alive().length < 2) {                     // that was everyone's last
        d.orders = [{ id, name: this.player(id).name, word, add: change(word) }, ...d.orders];
        this.finish(now, dict);
        Object.assign(d.event, { boom, who: id, word, hit, life: null });
        return "";
      }
    }
    const skipped = [], next = this.pass(id, skipped);
    // one against one, about to pass to yourself: three letters take time away instead of giving it
    const add = word.length === 3 && next === id && this.alive().length === 2 ? -change(word) : change(word);
    const seconds = Math.max(FLOOR, START + add);
    d.orders = [{ id, name: this.player(id).name, word, add }, ...d.orders];   // every word, newest first
    this.happened("word", { who: id, to: next, word, add, skipped, boom, hit });
    // after an explosion the clock waits, as it does after any lost heart
    this.give(next, seconds, now, (boom ? HURT : next === id ? SLIDE : 0) + SLIDE);
    this.butter([id, ...skipped], d.starts + SAB_WAIT);   // once the next cook has had a look
    return "";
  }

  // the clock ran out on whoever has the griddle
  burn(dict, now) {
    const d = this.d;
    if (d.phase !== "playing" || now < d.ends + LATE) return;
    const p = this.player(d.turn);
    const gold = p.gold > 0;                              // golden hearts go first
    if (gold) p.gold -= 1; else p.lives -= 1;
    this.mourn(p, now);
    const over = this.alive().length < 2, skipped = [], next = over ? null : this.pass(p.id, skipped);
    this.happened("life", { who: p.id, to: next, lives: p.lives, gold, skipped });
    if (over) this.finish(now, dict);
    else {
      this.give(next, START, now, next === p.id ? HURT + SLIDE : HURT);
      this.butter([p.id, ...skipped], d.starts + SAB_WAIT);
    }
  }

  finish(now, dict) {
    const d = this.d, winner = this.alive()[0];
    const longest = words => [...words].sort((a, b) => b.length - a.length || (a < b ? -1 : 1)).slice(0, 12);
    const all = dict ? solve(d.board, dict) : new Set();
    const found = new Set(d.used);
    d.results = { winner: winner ? winner.name : "", winnerId: winner ? winner.id : null,
      count: found.size, board: d.board, found: d.used, best: longest(found), missed: longest([...all].filter(w => !found.has(w))) };
    d.phase = "waiting"; d.turn = null; d.seconds = START; d.touched = now;
    for (const p of d.players) {
      p.hunt = 0;
      p.ready = false;                                   // until they choose Play Again
      if (p.gone) p.gone = now;                          // an absent seat gets its grace from here
    }
    this.happened("over", { life: this.d.event.kind === "life" ? this.d.event.who : null });
  }

  again(id, now) {
    const p = this.player(id);
    if (p) { p.ready = true; this.d.touched = now; }
  }

  // Seats whose connection has been gone too long are emptied.
  sweep(now) {
    // in a game the clock deals with an absent player; their seat goes afterwards
    if (this.d.phase === "playing") return;
    for (const p of [...this.d.players]) if (p.gone && now - p.gone >= GRACE) this.leave(p.id, now);
  }

  // Nobody here, or nothing for hours: time to close.
  dead(now) {
    const d = this.d;
    if (now - d.touched >= IDLE) return true;
    if (!d.players.length) return d.event.n > 0 || now - d.born >= GRACE;
    return d.players.every(p => p.gone && now - p.gone >= GRACE);
  }

  // when the server next has to look at this room
  wake(now) {
    const d = this.d, times = [d.touched + IDLE];
    if (d.phase === "playing") times.push(d.ends + LATE);
    for (const p of d.players) if (p.hunt) times.push(p.hunt + LATE);
    if (d.phase === "playing") for (const p of d.players) if (p.tries) times.push(p.until + LATE);
    for (const p of d.players) if (p.gone && p.gone + GRACE > now) times.push(p.gone + GRACE);
    if (!d.players.length) times.push(d.born + GRACE);
    return Math.max(now + 20, Math.min(...times));
  }

  listing() {
    const d = this.d;
    return { code: d.code, size: d.size, have: d.players.length, public: d.public, cooking: d.phase === "playing" };
  }

  // What one player is allowed to see. The board goes only to whoever has the griddle.
  view(id, now) {
    const d = this.d, me = this.player(id);
    // someone hunting their way back sees the board, and their own clock in place of the turn's
    const hunting = d.phase === "playing" && !!me && me.hunt > now;
    return {
      hunting, sab: this.canSabotage(me) ? { wait: Math.max(0, (me.sabAt || 0) - now), left: me.tries, time: Math.max(0, me.until - now) } : null,
      code: d.code, size: d.size, public: d.public, phase: d.phase, host: d.host, turn: d.turn,
      seconds: hunting ? HUNT : d.seconds, wait: Math.max(0, (hunting ? me.huntStarts : d.starts) - now),
      left: Math.max(0, (hunting ? me.hunt : d.ends) - now),
      board: d.phase === "playing" && (hunting || d.turn === id) ? d.board : null,
      players: d.players.map(p => ({ id: p.id, name: p.name, lives: p.lives, playing: p.playing,
        ready: p.ready, gone: !!p.gone, skip: !!p.skip, gold: p.gold || 0, golden: !!p.golden,
        hunt: p.hunt ? Math.max(0, p.hunt - now) : 0 })),
      orders: d.orders, event: d.event, results: me && !me.ready ? d.results : null,
    };
  }
}
