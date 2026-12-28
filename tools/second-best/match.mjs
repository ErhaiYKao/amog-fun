// Measures the champions of public/second-best. Needs ONNX Runtime once: npm install --ignore-scripts --prefix tools/second-best
//   node tools/second-best/match.mjs strength [games=12] [elo=2500] [ids]   each champion against Stockfish limited to that UCI_Elo
//   node tools/second-best/match.mjs hint     [games=12] [ids]              each champion against a player who always plays the hint
//   node tools/second-best/match.mjs style    [games=6]  [ids]              what they do in self-play positions, next to the same bot without taste
import { fork, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { Engine } from "../../public/second-best/uci.js";
import { CHAMPIONS, FEATURES, weigh } from "../../public/second-best/champions.js";
import { makeMaia } from "../../public/second-best/maia.js";
import { reply, look, considered, outcome, replay, lans, fens } from "../../public/second-best/play.js";

const HERE = fileURLToPath(import.meta.url), VENDOR = new URL("../../public/second-best/vendor/", import.meta.url);
const PLAIN = { id: "plain", short: "(no taste)", taste: {}, slack: 0.2, care: 12, book: [] };
// "plain", or "plain:care:slack:depth" (or "tal:14:0.2:6") to try other settings
const who = id => { const [name, care, slack, depth] = id.split(":"), c = name === "plain" ? PLAIN : CHAMPIONS.find(c => c.id === name);
  return care ? { ...c, short: id, care: +care, slack: +slack, depth: +depth || undefined } : c; };

function stockfish(elo) {
  const p = spawn(process.execPath, [fileURLToPath(new URL("stockfish-19-lite-single.js", VENDOR))], { stdio: ["pipe", "pipe", "ignore"] });
  const e = new Engine(l => p.stdin.write(l + "\n"));
  p.stdout.on("data", d => { e.buf = (e.buf || "") + d; const i = e.buf.lastIndexOf("\n"); if (i >= 0) { e.receive(e.buf.slice(0, i)); e.buf = e.buf.slice(i + 1); } });
  if (elo) { e.send("setoption name UCI_LimitStrength value true"); e.send(`setoption name UCI_Elo value ${elo}`); }
  return e;
}

if (process.send) {
  const ort = await import("onnxruntime-web/wasm");
  ort.env.wasm.numThreads = 1;
  const maia = makeMaia(ort, await ort.InferenceSession.create(readFileSync(new URL("maia3-5m.onnx", VENDOR)), { executionProviders: ["wasm"] }));
  const mine = stockfish(), other = {};
  const bestmove = (e, moves, depth) => new Promise(done => { // Skill-limited Stockfish picks its own bestmove, not line 1
    const old = e.receive; e.receive = t => { const m = String(t).match(/bestmove (\S+)/); if (m) { e.receive = old; done(m[1]); } };
    e.send("setoption name MultiPV value 1"); e.send("position startpos moves " + moves.join(" ")); e.send("go depth " + depth);
  });
  process.on("message", async ({ mode, id, elo, white }) => {
    const c = who(id), g = replay([]), r = { id, ply: 0, f: {}, n: 0 };
    while (!outcome(g) && g.history().length < 240) {
      const turn = (g.turn() === "w") === white;
      if (mode === "style") {
        if (g.history().length >= 10 && turn) {
          const legal = g.moves({ verbose: true });
          if (legal.length > 1) {
            const p = await maia(fens(g), legal.map(m => m.lan)), only = considered(legal, p), s = await mine.search(lans(g), { lines: only.length, only, depth: 4, ms: 900 });
            for (const [k, who_] of [["me", c], ["plain", { ...c, taste: {} }]]) {
              const w = weigh(g, who_, p, s), e = w.map(x => Math.exp(1.6 * (x.score - w[0].score))), sum = e.reduce((a, b) => a + b, 0);
              w.forEach((x, i) => { for (const q in FEATURES) (r.f[q] ??= { me: 0, plain: 0 })[k] += e[i] / sum * x.f[q]; });
            }
            r.n++;
          }
        }
        g.move(await reply(g, turn ? c : PLAIN, mine, maia, Math.random));
      } else if (turn) g.move(await reply(g, c, mine, maia, Math.random, c.depth ? { depth: c.depth, ms: 900 } : undefined));
      else if (mode === "hint") { const l = await look(g, mine, { depth: 12, ms: 700 }); g.move((l.second || l.best).uci); }
      else g.move(await bestmove(other[elo] ??= stockfish(elo), lans(g), 9));
    }
    const o = outcome(g);
    r.score = o?.winner ? ((o.winner === "w") === white ? 1 : 0) : 0.5; r.ply = g.history().length; r.how = o?.how || "too long";
    process.send(r);
  });
  process.send("ready");
} else {
  const [mode = "strength", games = mode === "style" ? 6 : 12, ...rest] = process.argv.slice(2);
  const elo = mode === "strength" ? +(rest.shift() || 2500) : 0, ids = rest.length ? rest : CHAMPIONS.map(c => c.id);
  const jobs = []; for (let i = 0; i < +games; i++) for (const id of ids) jobs.push({ mode, id, elo, white: i % 2 === 0 });
  if (!["strength", "hint", "style"].includes(mode) || !ids.every(who)) { console.log("usage: see the top of this file"); process.exit(1); }
  const total = jobs.length, done = [], t = Date.now();
  await new Promise(end => {
    for (let i = 0; i < Math.min(total, Math.max(1, availableParallelism() - 2)); i++) {
      const w = fork(HERE); w.on("message", r => { if (r !== "ready") done.push(r); if (jobs.length) w.send(jobs.shift()); else { w.kill(); if (done.length === total) end(); } });
    }
  });
  for (const id of ids) {
    const r = done.filter(x => x.id === id), n = r.length, s = r.reduce((a, x) => a + x.score, 0) / n;
    if (mode === "style") {
      const k = r.reduce((a, x) => a + x.n, 0);
      console.log(who(id).short.padEnd(11), Object.keys(FEATURES).map(q => { const a = k => r.reduce((z, x) => z + (x.f[q]?.[k] || 0), 0); return `${q} ${(a("me") / k).toFixed(2)}/${(a("plain") / k).toFixed(2)}`; }).join("  "));
    } else {
      const d = x => 400 * Math.log10(x / (1 - x)), c = Math.min(0.99, Math.max(0.01, s)), se = Math.sqrt(r.reduce((a, x) => a + (x.score - s) ** 2, 0) / n / n);
      console.log(who(id).short.padEnd(17), `${r.filter(x => x.score === 1).length}–${r.filter(x => x.score === 0).length}–${r.filter(x => x.score === .5).length} (won–lost–drawn)`, `score ${(100 * s).toFixed(0)}% ±${(100 * se).toFixed(0)}`, elo ? `≈ ${Math.round(elo + d(c))}` : "", `${Math.round(r.reduce((a, x) => a + x.ply, 0) / n)} plies`);
    }
  }
  console.log(`${total} games, ${((Date.now() - t) / 1000).toFixed(0)} s`); process.exit(0);
}
