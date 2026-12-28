/* The three questions the game asks its engines, shared by the page and tools/second-best/match.mjs. Pure apart from the engines passed in. */
import { Chess } from "./vendor/chess-1.4.0.js";
import { bookMoves, choose } from "./champions.js";
import { centipawns } from "./uci.js";

// reply depth is the strength dial: plain Maia is about 2300 on Stockfish's UCI_Elo scale, checked to depth 4 about 2500, to depth 6 about 2800
export const LIMITS = { reply: { depth: 4, ms: 900 }, hint: { depth: 16, ms: 1500 } };

export const lans = g => g.history({ verbose: true }).map(m => m.lan);
export const fens = g => { const h = g.history({ verbose: true }); return h.length ? [h[0].before, ...h.map(m => m.after)] : [g.fen()]; };

/** The champion's move (chess.js verbose), or null if the search was cancelled. */
export async function reply(g, champion, engine, maia, rng = Math.random, limit = LIMITS.reply) {
  const legal = g.moves({ verbose: true });
  if (legal.length === 1) return legal[0];
  if (bookMoves(champion, g.history()).length) return choose(g, champion, {}, [], rng);
  const p = await maia(fens(g), legal.map(m => m.lan)), only = considered(legal, p);
  const scores = await engine.search(lans(g), { lines: only.length, only, ...limit });
  return scores && choose(g, champion, p, scores, rng);
}

/** The moves a strong human would look at, by Maia's guess: at most 16, checks and captures sooner. The rest are never even checked,
 *  so a champion can overlook a move no human would think of. */
export function considered(legal, p) {
  const keen = m => p[m.lan] * (m.captured || /[+#]/.test(m.san) ? 8 : 1);
  const l = [...legal].sort((a, b) => keen(b) - keen(a));
  return l.filter((m, i) => i < 5 || (i < 16 && keen(m) > 0.004)).map(m => m.lan);
}

/** The best two moves for the side to move: { best, second } (second is null when only one move is legal), or null if cancelled. */
export async function look(g, engine, limit = LIMITS.hint) {
  const n = g.moves().length, s = await engine.search(lans(g), { lines: Math.min(2, n), ...limit });
  return s && { best: s[0], second: s[1] || null };
}

/** What became of a move, given look()'s answer from before it: { kind: "forced" | "best" | "second" | "other", cost, score }.
 *  cost = centipawns given up against the best move, capped so that throwing away a mate still counts as something finite. */
export async function judge(g, uci, seen, engine) {
  if (!seen.second) return { kind: "forced", cost: 0, score: seen.best };
  const cost = s => Math.max(0, Math.min(1000, clamp(seen.best) - clamp(s)));
  if (uci === seen.best.uci) return { kind: "best", cost: 0, score: seen.best };
  if (uci === seen.second.uci) return { kind: "second", cost: cost(seen.second), score: seen.second };
  const s = await engine.search(lans(g), { only: [uci], depth: seen.best.depth, ms: 1500 });
  return s && { kind: "other", cost: cost(s[0]), score: s[0] };
}
const clamp = s => Math.max(-1500, Math.min(1500, centipawns(s)));

export const replay = moves => { const g = new Chess(); for (const m of moves) g.move(m); return g; };

/** null while the game goes on, else { winner: "w" | "b" | null, how }. */
export function outcome(g) {
  if (g.isCheckmate()) return { winner: g.turn() === "w" ? "b" : "w", how: "checkmate" };
  if (g.isStalemate()) return { winner: null, how: "stalemate" };
  if (g.isInsufficientMaterial()) return { winner: null, how: "not enough pieces to mate" };
  if (g.isThreefoldRepetition()) return { winner: null, how: "the same position three times" };
  if (g.isDrawByFiftyMoves()) return { winner: null, how: "fifty moves without a capture or a pawn move" };
  return null;
}
