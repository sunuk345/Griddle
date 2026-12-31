// Griddle's leaderboard. Cloudflare serves the files in ../site by itself; only
// requests that match no file, the api/ ones, arrive here.
//   GET  /api/scores?day=2026-12-28&player=ID&score=N   today's top ten and your standing
//   POST /api/score  {day, player, name, words}     first score of the day counts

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
    "SELECT player, name, score, words FROM scores WHERE day = ? ORDER BY score DESC, created LIMIT 10")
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/score" && request.method === "POST") return await submit(env, request);
      if (url.pathname === "/api/scores" && request.method === "GET") {
        const day = url.searchParams.get("day") || centralDate(Date.now());
        const score = url.searchParams.get("score");
        return json(await board(env, day, url.searchParams.get("player"),
          /^\d{1,6}$/.test(score || "") ? Number(score) : null));
      }
      return new Response("Not found", { status: 404 });
    } catch (error) {
      console.error(error);
      return json({ error: "The leaderboard is not available right now." }, 500);
    }
  },
};
