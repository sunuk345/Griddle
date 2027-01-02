// Multiplayer on Cloudflare: one Durable Object for each lobby, and one more that keeps the
// list of lobbies. The rules are in mp_rules.js.
import { Room, dictionary, cleanName } from "./mp_rules.js";

const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const LETTERS = "BCDFGHJKLMNPRSTVWXYZ";                   // no vowels, so codes spell nothing
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => LETTERS[b % LETTERS.length]).join("");

let dict = null;                                          // kept while the object stays awake
async function words(env) {
  if (!dict) dict = (async () => {
    const text = async path => {
      const reply = await env.ASSETS.fetch(new URL(path, "https://griddle.local"));
      if (!reply.ok) throw new Error("Missing " + path);
      return reply.text();
    };
    return dictionary(await text("/data/words.txt"), await text("/data/removed.txt"));
  })().catch(error => { dict = null; throw error; });
  return dict;
}

const stub = (space, name) => space.get(space.idFromName(name));
const directory = env => stub(env.DIRECTORY, "all");
const ask = (object, path, body) => object.fetch(new Request("https://griddle.local" + path,
  body ? { method: "POST", body: JSON.stringify(body) } : undefined));

// ---- /api/mp/..., called from worker.js
export async function multiplayer(request, env, url) {
  if (url.pathname === "/api/mp/list" && request.method === "GET")
    return ask(directory(env), "/list?code=" + encodeURIComponent(url.searchParams.get("code") || ""));
  if (url.pathname === "/api/mp/create" && request.method === "POST") {
    let body;
    try { body = JSON.parse((await request.text()).slice(0, 500)); } catch (e) { return json({ error: "Bad request." }, 400); }
    if (!cleanName(body.name, await words(env))) return json({ error: "Please choose a different nickname." }, 422);
    for (let tries = 0; tries < 5; tries++) {
      const code = newCode();
      const reply = await ask(stub(env.LOBBY, code), "/create", { code, size: body.size, public: body.public });
      if (reply.ok) return json({ code });
    }
    return json({ error: "Could not open a kitchen. Try again." }, 503);
  }
  if (url.pathname === "/api/mp/ws") {
    const code = (url.searchParams.get("code") || "").toUpperCase();
    if (!/^[A-Z]{6}$/.test(code)) return json({ error: "Bad code." }, 400);
    if (request.headers.get("Upgrade") !== "websocket") return json({ error: "Expected a WebSocket." }, 426);
    const origin = request.headers.get("Origin");
    if (origin && new URL(origin).host !== url.host) return json({ error: "Not from here." }, 403);
    return stub(env.LOBBY, code).fetch(request);
  }
  return json({ error: "Not found" }, 404);
}

export class Lobby {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.line = Promise.resolve(); }

  // one thing at a time, even across the waits inside
  queue(job) {
    const done = this.line.then(job);
    this.line = done.catch(error => console.error(error));
    return done;
  }

  async load() {
    const data = await this.ctx.storage.get("room");
    return data ? new Room(data) : null;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/create") {
      const { code, size, public: open } = await request.json();
      return this.queue(async () => {
        if (await this.load()) return json({ error: "Taken." }, 409);
        const room = Room.create(code, size, open, Date.now());
        await this.save(room);
        return json({ ok: true });
      });
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  send(ws, message) {
    try { ws.send(JSON.stringify(message)); } catch (e) { /* gone; its close will follow */ }
  }

  shut(ws, reason) {
    this.send(ws, { t: "gone", reason });
    ws.serializeAttachment(null);
    try { ws.close(1000, "bye"); } catch (e) { /* already closed */ }
  }

  // save, set the alarm, tell the list and everyone in the room
  async save(room) {
    const now = Date.now();
    if (room.dead(now)) {
      for (const ws of this.ctx.getWebSockets()) this.shut(ws, "This kitchen has closed.");
      await ask(directory(this.env), "/remove", { code: room.d.code });
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.ctx.storage.put("room", room.d);
    await this.ctx.storage.setAlarm(room.wake(now));
    await ask(directory(this.env), "/put", room.listing());
    for (const ws of this.ctx.getWebSockets()) {
      const who = ws.deserializeAttachment();
      if (who) this.send(ws, { t: "state", you: who.id, state: room.view(who.id, now) });
    }
  }

  webSocketMessage(ws, data) {
    return this.queue(async () => {
      if (typeof data !== "string" || data.length > 500) return;
      let m;
      try { m = JSON.parse(data); } catch (e) { return; }
      if (m.t === "ping") return;
      const room = await this.load(), now = Date.now(), who = ws.deserializeAttachment();
      if (!room) { this.shut(ws, "That kitchen has closed."); return; }
      if (m.t === "hello" && !who) {
        const dictNow = await words(this.env);
        const seat = room.join(cleanName(m.name, dictNow), m.token, now);
        if (seat.error) { this.shut(ws, seat.error); return; }
        for (const other of this.ctx.getWebSockets()) {          // one connection to a seat
          const a = other !== ws && other.deserializeAttachment();
          if (a && a.id === seat.player.id) this.shut(other, "Opened somewhere else.");
        }
        ws.serializeAttachment({ id: seat.player.id });
        this.send(ws, { t: "seat", token: seat.player.token });
        await this.save(room);
        return;
      }
      if (!who) return;
      if (m.t === "start") {
        room.start(who.id, await words(this.env), now);
      } else if (m.t === "word") {
        const dictNow = await words(this.env);
        room.burn(dictNow, now);
        room.expire(now);
        const why = room.word(who.id, m.word, dictNow, now);
        if (why) { this.send(ws, { t: "no", why, word: String(m.word).slice(0, 40) }); }
      } else if (m.t === "sab") {
        const dictNow = await words(this.env);
        room.burn(dictNow, now);
        room.expire(now);
        const why = room.sabotage(who.id, m.word, dictNow, now);
        if (why) this.send(ws, { t: "no", why, sab: true, word: String(m.word).slice(0, 40) });
      } else if (m.t === "again") {
        room.again(who.id, now);
      } else if (m.t === "leave") {
        room.leave(who.id, now, await words(this.env));
        this.shut(ws, "");
        if (!room.d.players.length) room.d.born = 0;
      } else return;
      await this.save(room);
    });
  }

  webSocketClose(ws) {
    return this.queue(async () => {
      const who = ws.deserializeAttachment(), room = who && await this.load();
      if (!room) return;
      ws.serializeAttachment(null);
      room.drop(who.id, Date.now());
      await this.save(room);
    });
  }

  webSocketError(ws) { return this.webSocketClose(ws); }

  alarm() {
    return this.queue(async () => {
      const room = await this.load();
      if (!room) return;
      const now = Date.now();
      if (room.d.phase === "playing") room.burn(await words(this.env), now);
      room.expire(now);
      room.sweep(now);
      await this.save(room);
    });
  }
}

export class Directory {
  constructor(ctx) { this.ctx = ctx; }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/put") {
      const entry = await request.json();
      await this.ctx.storage.put("l:" + entry.code, { ...entry, at: Date.now() });
      return json({ ok: true });
    }
    if (url.pathname === "/remove") {
      await this.ctx.storage.delete("l:" + (await request.json()).code);
      return json({ ok: true });
    }
    // Public lobbies, newest first. Typing narrows them; a private one needs all six letters.
    const code = (url.searchParams.get("code") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 6);
    const all = [...(await this.ctx.storage.list({ prefix: "l:" })).values()];
    const old = Date.now() - 3 * 3600e3;
    const found = all.filter(l => l.at > old && l.have > 0 && (code
      ? l.code === code || l.public && l.code.startsWith(code) : l.public && !l.cooking))
      .sort((a, b) => a.cooking - b.cooking || b.at - a.at).slice(0, 60);
    return json({ lobbies: found });
  }
}
