// node --test tools/second-best/second-best.test.mjs   (the Maia test needs: npm install --ignore-scripts --prefix tools/second-best)
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Chess } from "../../public/second-best/vendor/chess-1.4.0.js";
import { CHAMPIONS, FEATURES, before, features, weigh, choose, bookMoves } from "../../public/second-best/champions.js";
import { Engine, centipawns, winning } from "../../public/second-best/uci.js";
import { tokens, encode, moveIndex, makeMaia } from "../../public/second-best/maia.js";
import { look, judge, reply, replay, outcome, considered, fens } from "../../public/second-best/play.js";

const at = f => new URL("../../public/second-best/" + f, import.meta.url);
const engine = t => {
  const p = spawn(process.execPath, [fileURLToPath(at("vendor/stockfish-19-lite-single.js"))], { stdio: ["pipe", "pipe", "ignore"] });
  const e = new Engine(l => p.stdin.write(l + "\n")); let buf = "";
  p.stdout.on("data", d => { buf += d; const i = buf.lastIndexOf("\n"); e.receive(buf.slice(0, i + 1)); buf = buf.slice(i + 1); });
  t.after(() => p.kill());
  return e;
};
const feat = (fen, san) => { const g = new Chess(fen), m = g.moves({ verbose: true }).find(x => x.san === san); return features(g, m); };

test("champions: every opening is legal in exact SAN, every taste is a known feature", () => {
  assert.equal(new Set(CHAMPIONS.map(c => c.id)).size, 8);
  for (const c of CHAMPIONS) {
    for (const k in c.taste) assert.ok(FEATURES[k], c.id + " " + k);
    for (const l of c.book) { const g = new Chess(); for (const s of l.split(" ")) assert.equal(g.move(s).san, s, `${c.id}: ${l}`); }
  }
  assert.deepEqual(bookMoves({ book: ["e4 e5 Nf3", "e4 c5", "d4"] }, ["e4"]), ["e5", "c5"]);
});

test("features read the board and leave the game alone", () => {
  const fen = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4", g = new Chess(fen);
  assert.equal(feat(fen, "Qxe5+").offer, 5); // queen for a pawn, capped
  assert.equal(feat(fen, "Qxf7#").offer, 0);
  assert.equal(feat(fen, "Ke2").walk, 1);
  for (const m of g.moves({ verbose: true })) features(g, m, before(g));
  assert.equal(g.fen(), fen);
  const castle = feat("r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4", "O-O");
  assert.deepEqual([castle.castle, castle.walk], [1, 0]);
  const swap = feat("4k3/8/8/3r4/8/8/5R2/3RK3 w - - 0 1", "Rxd5"); // wins a loose rook, no trade
  assert.deepEqual([swap.grab, swap.trade], [1, 0]);
  assert.equal(feat("3rk3/8/8/3r4/8/8/3R4/4K3 w - - 0 1", "Rxd5").trade, 1); // taken back
  assert.equal(feat("3rk3/8/8/3r4/8/8/3R4/3RK3 w - - 0 1", "Rxd5").trade, 0); // the second rook backs it up: that wins one
});

test("Maia input: mirrored for Black, eight positions, own pieces first", () => {
  const start = new Chess().fen();
  assert.deepEqual([...tokens(start)].sort(), [...tokens(start.replace(" w ", " b "))].sort()); // the start position is symmetric
  const x = encode([start]);
  assert.equal(x.reduce((a, b) => a + b, 0), 32 * 8);
  assert.equal(x[4 * 96 + 7 * 12 + 5], 1); // e1, newest slot, own king
  assert.equal(moveIndex("e2e4", false), moveIndex("e7e5", true));
  assert.equal(moveIndex("a7b8n", false), 4096 + 4 + 3);
});

test("Maia: the shipped network and encoder reproduce the official model", { skip: !existsSync(new URL("node_modules/onnxruntime-web", import.meta.url)) }, async () => {
  const ort = await import("onnxruntime-web/wasm"); ort.env.wasm.numThreads = 1;
  const maia = makeMaia(ort, await ort.InferenceSession.create(readFileSync(at("vendor/maia3-5m.onnx")), { executionProviders: ["wasm"] }));
  for (const r of JSON.parse(readFileSync(new URL("maia-refs.json", import.meta.url)))) {
    const g = replay(r.moves), p = await maia(fens(g), g.moves({ verbose: true }).map(m => m.lan), 2600, 2000);
    assert.equal(Object.keys(p).length, Object.keys(r.probs).length);
    for (const m in p) assert.ok(Math.abs(p[m] - r.probs[m]) < 0.002, `${g.fen()} ${m}`);
  }
});

test("scores: quicker mates are worth more, winning chances are monotone", () => {
  const mate = n => ({ cp: null, mate: n }), cp = n => ({ cp: n, mate: null });
  const up = [mate(-1), mate(-5), cp(-900), cp(0), cp(30), cp(900), mate(5), mate(1)];
  for (let i = 1; i < up.length; i++) assert.ok(centipawns(up[i]) > centipawns(up[i - 1]));
  assert.equal(winning(cp(0)), 0.5);
});

test("the engine client keeps the last depth that has every line, and drops cancelled searches", async () => {
  const sent = [], e = new Engine(l => sent.push(l));
  const a = e.search([], { lines: 2, depth: 9 }), b = e.search(["e2e4"]);
  e.receive("info depth 8 seldepth 9 multipv 1 score cp 30 nodes 1 pv e2e4 e7e5\ninfo depth 8 seldepth 9 multipv 2 score cp 20 nodes 1 pv d2d4\ninfo depth 9 seldepth 9 multipv 1 score cp 40 lowerbound nodes 1 pv c2c4\ninfo depth 9 seldepth 9 multipv 1 score cp 35 nodes 1 pv g1f3\nbestmove g1f3");
  assert.deepEqual((await a).map(s => s.uci), ["e2e4", "d2d4"]);
  assert.ok(sent.includes("position startpos moves e2e4"));
  e.cancel(); e.receive("bestmove e7e5");
  assert.equal(await b, null);
});

test("hint and verdict", async t => {
  const e = engine(t), fast = { depth: 10, ms: 0 };
  const g = replay(["e2e4", "e7e5", "d1h5", "b8c6", "f1c4", "g8f6"]), s = await look(g, e, fast); // Qxf7# is best
  assert.equal(s.best.uci, "h5f7");
  assert.notEqual(s.second.uci, "h5f7");
  assert.equal((await judge(g, "h5f7", s, e)).kind, "best");
  assert.equal((await judge(g, s.second.uci, s, e)).kind, "second");
  const bad = await judge(g, "h5h7", s, e);
  assert.equal(bad.kind, "other"); assert.equal(bad.cost, 1000);
  const one = replay(["f2f3", "e7e5", "g2g3", "d8h4"].slice(0, 3)); // not forced
  assert.ok((await look(one, e, fast)).second);
  const forced = replay(["e2e4", "f7f5", "d1h5"]), f = await look(forced, e, fast); // only ...g6
  assert.equal(f.second, null); assert.equal((await judge(forced, "g7g6", f, e)).kind, "forced");
});

test("champions answer legally, never outside their slack, and take a mate in one", async t => {
  const e = engine(t), flat = async (_, legal) => Object.fromEntries(legal.map(m => [m, 1 / legal.length]));
  const g = replay(["e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6"]);
  for (const c of CHAMPIONS) assert.equal((await reply(g, { ...c, book: [] }, e, flat, () => 0.5)).san, "Qxf7#", c.id);
  const start = new Chess(), legal = start.moves({ verbose: true }), p = await flat(0, legal.map(m => m.lan)), only = considered(legal, p);
  assert.ok(only.length <= 16);
  const scores = await e.search([], { lines: only.length, only, depth: 6 });
  for (const c of CHAMPIONS) for (const w of weigh(start, c, p, scores)) assert.ok(w.loss <= c.slack);
  assert.equal(choose(new Chess(), CHAMPIONS.find(c => c.id === "fischer"), {}, [], () => 0).san, "e4");
});

test("endings", () => {
  assert.deepEqual(outcome(replay(["f2f3", "e7e5", "g2g4", "d8h4"])), { winner: "b", how: "checkmate" });
  assert.equal(outcome(replay(["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"])).winner, null);
  assert.equal(outcome(new Chess()), null);
});
