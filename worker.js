// Griddle's leaderboard. Cloudflare serves the files in ../site by itself; only
// requests that match no file, the api/ ones, arrive here.
//   GET  /api/scores?day=2026-12-28&player=ID&score=N   today's top ten and your standing
//   POST /api/score  {day, player, name, words}     first score of the day counts
//   GET  /api/found?day=2026-12-28                  the ten words found most that day
//   POST /api/found  {day, player, words}           counts a player's words, once a day
//   GET  /api/line?name=NAME                        Line Cook's all-time top 100
//   POST /api/line   {player, name, rounds}         rounds: [{board, words}], one per griddle
//   POST /api/name   {player, from, name}           rename your own scores on both boards

import { multiplayer } from "./mp_server.js";
export { Lobby, Directory } from "./mp_server.js";

const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// The same scoring as the game. The server never trusts a score sent to it.
function points(word) {
  const n = word.length;
  if (n <= 4) return 10;
  return { 5: 20, 6: 30, 7: 50 }[n] || 100 + 10 * (n - 8);
}

const centralDate = time => new Intl.DateTimeFormat("en-CA",
  { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(time);

// Today, or yesterday during the first hour, for rounds that cross midnight.
const open = day => day === centralDate(Date.now()) || day === centralDate(Date.now() - 3600e3);

async function asset(env, request, path) {
  return env.ASSETS.fetch(new URL(path, request.url));
}

let removed = null;                                     // the time out words, kept between requests
async function rude(env, request, name) {
  if (!removed) {
    const reply = await asset(env, request, "/data/removed.txt");
    if (!reply.ok) throw new Error("removed.txt is missing");
    removed = (await reply.text()).split(/\s+/).filter(Boolean);
  }
  const swaps = { 0: "O", 1: "I", 3: "E", 4: "A", 5: "S", 7: "T" };
  const plain = name.toUpperCase().replace(/[013457]/g, d => swaps[d]);
  const squeezed = plain.replace(/[^A-Z]/g, "");
  const parts = plain.split(/[^A-Z]+/);
  return removed.some(w => w.length >= 4 ? squeezed.includes(w) : parts.includes(w));
}

// "Top N percent": where a score falls among the day's players. Equal scores stand equal.
// Not worth saying until a few people have played.
const ENOUGH = 5;
async function percentile(env, day, score, players) {
  if (players < ENOUGH) return null;
  const { ahead } = await env.DB.prepare("SELECT COUNT(*) AS ahead FROM scores WHERE day = ? AND score > ?")
    .bind(day, score).first();
  return Math.min(100, Math.ceil((ahead + 1) * 100 / players));
}

async function board(env, day, player, unposted) {
  const top = await env.DB.prepare(
    "SELECT player, name, score, words FROM scores WHERE day = ? ORDER BY score DESC, created LIMIT 100")
    .bind(day).all();
  const { total } = await env.DB.prepare("SELECT COUNT(*) AS total FROM scores WHERE day = ?")
    .bind(day).first();
  const mine = player && await env.DB.prepare(
    "SELECT score, created FROM scores WHERE day = ? AND player = ?").bind(day, player).first();
  let you = null;
  if (mine) {
    const { ahead } = await env.DB.prepare(
      "SELECT COUNT(*) AS ahead FROM scores WHERE day = ? AND (score > ? OR (score = ? AND created < ?))")
      .bind(day, mine.score, mine.score, mine.created).first();
    you = { rank: ahead + 1, score: mine.score };
  }
  const percent = mine ? await percentile(env, day, mine.score, total)
    : unposted === null || unposted === undefined ? null : await percentile(env, day, unposted, total + 1);
  return { total, you, percent,                         // player IDs are never sent out
    top: top.results.map(r => ({ name: r.name, score: r.score, words: r.words, you: r.player === player })) };
}

// A scrambled form of the sender's internet address, different every day, so that one
// connection can't flood the board. Room is left for schools and families sharing one.
const PER_CONNECTION = 40;
async function sender(request, day) {
  const address = request.headers.get("CF-Connecting-IP") || "local";
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`griddle ${day} ${address}`));
  return [...new Uint8Array(bytes).slice(0, 12)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function submit(env, request) {
  const text = await request.text();
  if (text.length > 20000) return json({ error: "Too much data." }, 413);
  let body;
  try { body = JSON.parse(text); } catch (e) { return json({ error: "Bad request." }, 400); }
  const { day, player, name, words } = body || {};
  if (typeof day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(day) || !open(day))
    return json({ error: "That day's board is closed." }, 400);
  if (typeof player !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(player) || !Array.isArray(words))
    return json({ error: "Bad request." }, 400);
  if (typeof name !== "string" || !/^[A-Za-z0-9 _-]{2,12}$/.test(name.trim()) || await rude(env, request, name))
    return json({ error: "Please choose a different name." }, 422);

  const reply = await asset(env, request, `/data/days/${day.slice(0, 7)}.json`);
  const today = reply.ok && (await reply.json())[day];
  if (!today) return json({ error: "That board is not ready." }, 404);
  const onBoard = new Set(today.words);
  const good = [...new Set(words)].filter(w => onBoard.has(w));
  const score = good.reduce((sum, w) => sum + points(w), 0);

  const from = await sender(request, day);
  const mine = await env.DB.prepare("SELECT 1 AS yes FROM scores WHERE day = ? AND player = ?")
    .bind(day, player).first();
  if (!mine) {
    const { sent } = await env.DB.prepare("SELECT COUNT(*) AS sent FROM scores WHERE day = ? AND sender = ?")
      .bind(day, from).first();
    if (sent >= PER_CONNECTION) return json({ error: "Too many scores from this connection today." }, 429);
  }
  await env.DB.prepare("UPDATE scores SET sender = NULL WHERE day < ? AND sender IS NOT NULL")
    .bind(centralDate(Date.now() - 2 * 86400e3)).run();           // not kept longer than needed
  await env.DB.prepare(
    "INSERT INTO scores (day, player, name, score, words, created, sender) VALUES (?, ?, ?, ?, ?, ?, ?) " +
    "ON CONFLICT (day, player) DO NOTHING")
    .bind(day, player, name.trim(), score, good.length, Date.now(), from).run();
  return json(await board(env, day, player));
}

// ---- the most found words. No names here: only how many players found each word.
const FOUND_TABLES = [
  "CREATE TABLE IF NOT EXISTS finders (day TEXT NOT NULL, player TEXT NOT NULL, sender TEXT, " +
    "PRIMARY KEY (day, player))",
  "CREATE TABLE IF NOT EXISTS finds (day TEXT NOT NULL, word TEXT NOT NULL, times INTEGER NOT NULL, " +
    "PRIMARY KEY (day, word)) WITHOUT ROWID",
];
let tablesMade = false;                                 // made on first use, so no setup step
async function makeTables(env) {
  if (tablesMade) return;
  for (const sql of FOUND_TABLES) await env.DB.prepare(sql).run();
  tablesMade = true;
}

async function mostFound(env, day) {
  const top = await env.DB.prepare(
    "SELECT word, times FROM finds WHERE day = ? ORDER BY times DESC, LENGTH(word) DESC, word LIMIT 10")
    .bind(day).all();
  const { players } = await env.DB.prepare("SELECT COUNT(*) AS players FROM finders WHERE day = ?")
    .bind(day).first();
  return { players, top: top.results };
}

async function count(env, request) {
  const text = await request.text();
  if (text.length > 20000) return json({ error: "Too much data." }, 413);
  let body;
  try { body = JSON.parse(text); } catch (e) { return json({ error: "Bad request." }, 400); }
  const { day, player, words } = body || {};
  if (typeof day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(day) || !open(day))
    return json({ error: "That day's board is closed." }, 400);
  if (typeof player !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(player) || !Array.isArray(words))
    return json({ error: "Bad request." }, 400);

  const reply = await asset(env, request, `/data/days/${day.slice(0, 7)}.json`);
  const today = reply.ok && (await reply.json())[day];
  if (!today) return json({ error: "That board is not ready." }, 404);
  const onBoard = new Set(today.words);
  const good = [...new Set(words)].filter(w => onBoard.has(w));

  await makeTables(env);
  if (good.length) {
    const from = await sender(request, day);
    const { sent } = await env.DB.prepare("SELECT COUNT(*) AS sent FROM finders WHERE day = ? AND sender = ?")
      .bind(day, from).first();
    const added = sent < PER_CONNECTION && await env.DB.prepare(
      "INSERT INTO finders (day, player, sender) VALUES (?, ?, ?) ON CONFLICT (day, player) DO NOTHING " +
      "RETURNING player").bind(day, player, from).first();
    if (added) {
      await env.DB.prepare("INSERT INTO finds (day, word, times) SELECT ?, value, 1 FROM json_each(?) " +
        "WHERE true ON CONFLICT (day, word) DO UPDATE SET times = times + 1")
        .bind(day, JSON.stringify(good)).run();
      await env.DB.prepare("UPDATE finders SET sender = NULL WHERE day < ? AND sender IS NOT NULL")
        .bind(centralDate(Date.now() - 2 * 86400e3)).run();
    }
  }
  return json(await mostFound(env, day));
}

// ---- Line Cook, all time. One row per name, holding its best game. The boards are made in
// the browser, so the server checks them: real dice, real words, each traceable, and 60
// points on every griddle that was finished.
const DICE = ["AAEEGN", "ABBJOO", "ACHOPS", "AFFKPS", "AOOTTW", "CIMOTU", "DEILRX", "DELRVY", "DISTTY",
  "EEGHNW", "EEINSU", "EHRTVW", "EIOSST", "ELRTTY", "HIMNQU", "HLNNRZ"];
const LINE_TABLE = "CREATE TABLE IF NOT EXISTS line_best (name_key TEXT PRIMARY KEY, name TEXT NOT NULL, " +
  "player TEXT NOT NULL, score INTEGER NOT NULL, griddles INTEGER NOT NULL, words INTEGER NOT NULL, " +
  "created INTEGER NOT NULL, day TEXT, sender TEXT)";
let lineMade = false;
async function makeLine(env) {
  if (lineMade) return;
  await env.DB.prepare(LINE_TABLE).run();
  lineMade = true;
}

// nine faces, each from a die of its own
function diceCan(board) {
  const takes = DICE.map(() => -1);
  const place = (i, seen) => DICE.some((die, d) => {
    const face = board[i] === "QU" ? "Q" : board[i];
    if (seen.has(d) || face.length !== 1 || !die.includes(face)) return false;
    seen.add(d);
    if (takes[d] >= 0 && !place(takes[d], seen)) return false;
    takes[d] = i;
    return true;
  });
  return board.every((_, i) => place(i, new Set()));
}

function traces(board, word) {
  const walk = (i, at, used) => {
    if (!word.startsWith(board[i], at)) return false;
    at += board[i].length;
    if (at === word.length) return true;
    used.add(i);
    const r = Math.floor(i / 3), c = i % 3;
    for (let j = 0; j < 9; j++)
      if (!used.has(j) && Math.abs(Math.floor(j / 3) - r) < 2 && Math.abs(j % 3 - c) < 2 && walk(j, at, used))
        return true;
    used.delete(i);
    return false;
  };
  return board.some((_, i) => walk(i, 0, new Set()));
}

let wordList = null;                                    // one sorted word to a line
async function isWord(env, request) {
  if (!wordList) {
    const reply = await asset(env, request, "/data/words.txt");
    if (!reply.ok) throw new Error("words.txt is missing");
    wordList = (await reply.text()).split("\n");
  }
  return word => {                                      // halving search
    let low = 0, high = wordList.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1, here = wordList[mid].trim();
      if (here === word) return true;
      if (here < word) low = mid + 1; else high = mid - 1;
    }
    return false;
  };
}

const nameKey = name => String(name || "").trim().toLowerCase();

async function lineBoard(env, name) {
  const key = nameKey(name);
  const top = await env.DB.prepare(
    "SELECT name_key, name, score, griddles FROM line_best ORDER BY score DESC, created LIMIT 100").all();
  const { total } = await env.DB.prepare("SELECT COUNT(*) AS total FROM line_best").first();
  const mine = key && await env.DB.prepare("SELECT score, created FROM line_best WHERE name_key = ?")
    .bind(key).first();
  let you = null;
  if (mine) {
    const { ahead } = await env.DB.prepare(
      "SELECT COUNT(*) AS ahead FROM line_best WHERE score > ? OR (score = ? AND created < ?)")
      .bind(mine.score, mine.score, mine.created).first();
    you = { rank: ahead + 1, score: mine.score };
  }
  return { total, you, top: top.results.map(r =>
    ({ name: r.name, score: r.score, griddles: r.griddles, you: r.name_key === key })) };
}

async function submitLine(env, request) {
  const text = await request.text();
  if (text.length > 60000) return json({ error: "Too much data." }, 413);
  let body;
  try { body = JSON.parse(text); } catch (e) { return json({ error: "Bad request." }, 400); }
  const { player, name, rounds } = body || {};
  if (typeof player !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(player) ||
      !Array.isArray(rounds) || !rounds.length || rounds.length > 150)
    return json({ error: "Bad request." }, 400);
  if (typeof name !== "string" || !/^[A-Za-z0-9 _-]{2,12}$/.test(name.trim()) || await rude(env, request, name))
    return json({ error: "Please choose a different name." }, 422);

  const known = await isWord(env, request);
  let score = 0, count = 0;
  for (const [n, round] of rounds.entries()) {
    const { board, words } = round || {};
    if (!Array.isArray(board) || board.length !== 9 || !board.every(f => typeof f === "string") ||
        !diceCan(board) || !Array.isArray(words) || words.length > 300)
      return json({ error: "That game could not be checked." }, 400);
    const good = [...new Set(words)].filter(w => typeof w === "string" && w.length >= 3 && w.length <= 10 &&
      traces(board, w) && known(w));
    const sum = good.reduce((total, w) => total + points(w), 0);
    if (n < rounds.length - 1 && sum < 60) return json({ error: "That game could not be checked." }, 400);
    score += sum;
    count += good.length;
  }

  await makeLine(env);
  if (score) {
    const day = centralDate(Date.now()), from = await sender(request, day);
    const { sent } = await env.DB.prepare("SELECT COUNT(*) AS sent FROM line_best WHERE day = ? AND sender = ?")
      .bind(day, from).first();
    const there = await env.DB.prepare("SELECT 1 AS yes FROM line_best WHERE name_key = ?")
      .bind(nameKey(name)).first();
    if (!there && sent >= PER_CONNECTION)
      return json({ error: "Too many scores from this connection today." }, 429);
    await env.DB.prepare(
      "INSERT INTO line_best (name_key, name, player, score, griddles, words, created, day, sender) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (name_key) DO UPDATE SET name = excluded.name, " +
      "player = excluded.player, score = excluded.score, griddles = excluded.griddles, words = excluded.words, " +
      "created = excluded.created, day = excluded.day, sender = excluded.sender " +
      "WHERE excluded.score > line_best.score")
      .bind(nameKey(name), name.trim(), player, score, rounds.length - 1, count, Date.now(), day, from).run();
    await env.DB.prepare("UPDATE line_best SET sender = NULL WHERE day < ? AND sender IS NOT NULL")
      .bind(centralDate(Date.now() - 2 * 86400e3)).run();
  }
  return json(await lineBoard(env, name));
}

// ---- a new name for scores already posted. The random ID is never sent out, so only the
// browser that posted a score can rename it.
async function rename(env, request) {
  const text = await request.text();
  if (text.length > 1000) return json({ error: "Too much data." }, 413);
  let body;
  try { body = JSON.parse(text); } catch (e) { return json({ error: "Bad request." }, 400); }
  const { player, from, name } = body || {};
  if (typeof player !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(player) || typeof from !== "string")
    return json({ error: "Bad request." }, 400);
  if (typeof name !== "string" || !/^[A-Za-z0-9 _-]{2,12}$/.test(name.trim()) || await rude(env, request, name))
    return json({ error: "Please choose a different name." }, 422);

  await makeLine(env);
  const oldKey = nameKey(from), newKey = nameKey(name);
  const find = key => env.DB.prepare("SELECT player, score FROM line_best WHERE name_key = ?").bind(key).first();
  const old = await find(oldKey), taken = newKey === oldKey ? null : await find(newKey);
  if (taken && taken.player !== player) return json({ error: "That name is taken on Line Cook." }, 409);

  await env.DB.prepare("UPDATE scores SET name = ? WHERE player = ?").bind(name.trim(), player).run();
  if (old && old.player === player) {
    // one row to a name: if you already hold the new one, the better game stays
    if (taken) await env.DB.prepare("DELETE FROM line_best WHERE name_key = ?")
      .bind(old.score > taken.score ? newKey : oldKey).run();
    await env.DB.prepare("UPDATE line_best SET name_key = ?, name = ? WHERE name_key = ? AND player = ?")
      .bind(newKey, name.trim(), taken && old.score <= taken.score ? newKey : oldKey, player).run();
  }
  return json({ ok: true, elsewhere: !!old && old.player !== player });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/api/mp/")) return await multiplayer(request, env, url);
      if (url.pathname === "/api/score" && request.method === "POST") return await submit(env, request);
      if (url.pathname === "/api/scores" && request.method === "GET") {
        const day = url.searchParams.get("day") || centralDate(Date.now());
        const score = url.searchParams.get("score");
        return json(await board(env, day, url.searchParams.get("player"),
          /^\d{1,6}$/.test(score || "") ? Number(score) : null));
      }
      if (url.pathname === "/api/found" && request.method === "POST") return await count(env, request);
      if (url.pathname === "/api/found" && request.method === "GET") {
        await makeTables(env);
        return json(await mostFound(env, url.searchParams.get("day") || centralDate(Date.now())));
      }
      if (url.pathname === "/api/line" && request.method === "POST") return await submitLine(env, request);
      if (url.pathname === "/api/name" && request.method === "POST") return await rename(env, request);
      if (url.pathname === "/api/line" && request.method === "GET") {
        await makeLine(env);
        return json(await lineBoard(env, url.searchParams.get("name")));
      }
      return new Response("Not found", { status: 404 });
    } catch (error) {
      console.error(error);
      return json({ error: "The leaderboard is not available right now." }, 500);
    }
  },
};
