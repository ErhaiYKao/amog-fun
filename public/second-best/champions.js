/* The opponents: World Champions, imitated. Pure (page and Node). Nobody here is trained on the champion's games. A move is chosen from
 *   Maia-3's guess at what a 2600-rated human would play  +  a small Stockfish search that rules blunders out  +  the champion's taste.
 * Taste is a weight on each feature of a move (features() below), plus a few openings. After changing weights run
 *   node tools/second-best/match.mjs style     how often each champion does what it is meant to, against plain Maia
 *   node tools/second-best/match.mjs strength  results against Stockfish at a set rating, and against a player who always takes the hint
 *
 *   taste   feature -> weight (in nats: +0.7 makes a move about twice as likely)
 *   slack   how much winning chance (0…1) it will give up for a move it likes
 *   care    how much each point of winning chance matters (higher = stronger)
 *   book    opening lines it follows while the game does, White and Black mixed; one move is drawn from the lines that still fit
 */
import { Chess } from "./vendor/chess-1.4.0.js";
import { centipawns, winning } from "./uci.js";

export const CHAMPIONS = [
  { id: "steinitz", name: "Wilhelm Steinitz", short: "Steinitz", years: "1886–1894", line: "Takes your pawn, walks his king into the open and dares you to do something about it.",
    taste: { grab: 1.5, walk: 1.8, castle: -2, king: 0.2 }, slack: 0.2, care: 10,
    book: ["e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4", "e4 e5 Nc3 Nc6 f4 exf4 d4 Qh4+ Ke2", "e4 e5 Nf3 Nc6 Bb5 d6 d4 Bd7", "e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5", "e4 e6 e5", "d4 d5 c4 e6 Nc3 Nf6", "e4 c5 Nf3 Nc6 d4 cxd4 Nxd4"] },
  { id: "capablanca", name: "José Raúl Capablanca", short: "Capablanca", years: "1921–1927", line: "Trades pieces until only the endgame is left. Then wins it.",
    taste: { trade: 1.8, swap: 1.4, queens: 1.5, offer: -0.5, storm: -0.4 }, slack: 0.16, care: 13,
    book: ["d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1 c6", "d4 Nf6 c4 e6 Nc3 Bb4 Qc2", "e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6", "e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4", "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5", "d4 d5 Nf3 Nf6 e3", "c4 e5 Nc3 Nf6"] },
  { id: "tal", name: "Mikhail Tal", short: "Tal", years: "1960–1961", line: "Gives away pieces to get at your king. Checking whether it works is your job.",
    taste: { offer: 0.95, king: 0.6, check: 0.5, storm: 0.4, trade: -0.9, swap: -0.7, queens: -1.5 }, slack: 0.25, care: 9,
    book: ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4", "e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3", "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6", "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7", "d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6", "e4 e6 d4 d5 Nc3 Bb4 e5 c5", "c4 Nf6 Nc3 e6 e4"] },
  { id: "petrosian", name: "Tigran Petrosian", short: "Petrosian", years: "1963–1969", line: "Stops your plan before you have one.",
    taste: { squeeze: 0.7, safe: 0.7, quiet: 0.5, king: -0.35, storm: -0.5, check: -0.3 }, slack: 0.18, care: 12,
    book: ["d4 Nf6 c4 e6 Nf3 b6 a3 Bb7 Nc3 d5", "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 d5", "c4 e5 Nc3 Nf6 g3", "Nf3 d5 g3 Nf6 Bg2", "e4 e6 d4 d5 Nc3 Bb4 e5 b6", "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7", "d4 d5 c4 e6 Nc3 Be7"] },
  { id: "fischer", name: "Bobby Fischer", short: "Fischer", years: "1972–1975", line: "1. e4, best by test. Plays the good move, then the next one.",
    taste: { active: 2, grab: 0.4, offer: -0.1 }, slack: 0.14, care: 17,
    book: ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bc4 e6 Bb3", "e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6 d4", "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3", "e4 e6 d4 d5 Nc3", "e4 c6 Nc3 d5 Nf3 Bg4 h3", "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6", "c4 g6 Nc3 Bg7", "Nf3 Nf6 c4 g6"] },
  { id: "karpov", name: "Anatoly Karpov", short: "Karpov", years: "1975–1985", line: "Takes your squares away one by one, until you are out of moves.",
    taste: { squeeze: 3.2, offer: -0.4, storm: -0.2, check: -0.2 }, slack: 0.16, care: 14,
    book: ["e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7", "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3", "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2", "e4 e6 d4 d5 Nd2", "d4 Nf6 c4 e6 Nf3 b6 g3 Ba6", "d4 Nf6 c4 e6 Nc3 Bb4 e3", "c4 Nf6 Nc3 e5"] },
  { id: "kasparov", name: "Garry Kasparov", short: "Kasparov", years: "1985–2000", line: "Grabs the initiative and never hands it back.",
    taste: { king: 0.45, active: 1, offer: 0.35, check: 0.2, quiet: -0.35, trade: -0.4, swap: -0.3 }, slack: 0.16, care: 16,
    book: ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e6 f3", "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5", "d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7", "e4 e5 Nf3 Nc6 d4 exd4 Nxd4", "e4 e6 d4 d5 Nc3 Nf6", "e4 c6 d4 d5 Nc3 dxe4 Nxe4", "d4 d5 c4 c6 Nf3 Nf6 Nc3", "c4 g6 Nc3 Bg7", "Nf3 Nf6 c4 g6"] },
  { id: "carlsen", name: "Magnus Carlsen", short: "Carlsen", years: "2013–2023", line: "Plays anything in the opening, then squeezes an equal endgame for fifty moves.",
    taste: { queens: 2.5, squeeze: 2, trade: -0.3 }, slack: 0.14, care: 18,
    book: ["e4 e5 Nf3 Nc6 Bb5 Nf6 d3", "e4 e5 Nf3 Nc6 Bc4 Nf6 d3", "d4 Nf6 c4 e6 Nf3 d5 Nc3 Be7", "d4 d5 Bf4", "d4 Nf6 Bg5", "c4 e5 g3", "Nf3 d5 g3", "e4 c5 Nf3 Nc6 Bb5 g6", "e4 c5 Nc3 Nc6 g3", "b3 e5 Bb2 Nc6 e3", "e4 Nf6 e5 Nd5", "d4 Nf6 c4 e6 Nc3 Bb4", "e4 c6 d4 d5 e5"] },
];

export const FEATURES = {
  offer: "material offered (pawns, up to 5)", grab: "wins a pawn or more", trade: "trades equal pieces", swap: "offers an equal trade", queens: "trades queens, or offers to",
  king: "more pieces aimed at your king", check: "gives check", storm: "pawn pushed at your king", squeeze: "fewer moves for you (per 8)",
  active: "more moves for itself (per 8)", quiet: "neither capture nor check", safe: "fewer of your pieces near its king",
  walk: "king leaves home with queens on", castle: "castles",
};

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const FILES = "abcdefgh";
const flip = c => (c === "w" ? "b" : "w");

function around(sq) {
  const f = FILES.indexOf(sq[0]), r = +sq[1], out = [];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (FILES[f + i] && r + j >= 1 && r + j <= 8) out.push(FILES[f + i] + (r + j));
  return out;
}
/** Attacks by `color` on the squares around the other king. */
const pressure = (g, color) => {
  const king = g.findPiece({ type: "k", color: flip(color) })[0];
  return around(king).reduce((n, s) => n + g.attackers(s, color).length, 0);
};
/** How many moves `color` would have if it were its turn. */
const mobility = (g, color) => {
  if (g.turn() === color) return g.moves().length;
  const p = g.fen().split(" ");
  p[1] = color; p[3] = "-";
  return new Chess(p.join(" "), { skipValidation: true }).moves().length;
};
/** For the side to move: the most material (pawns) it can win by one capture and one recapture, and whether it could trade evenly instead. */
function hanging(g) {
  let best = 0, swap = 0, queens = 0;
  for (const m of g.moves({ verbose: true })) {
    if (!m.captured) continue;
    const kept = g.attackers(m.to, flip(m.color)).length ? VALUE[m.piece] : 0;
    best = Math.max(best, VALUE[m.captured] - kept);
    if (kept >= 3 && Math.abs(VALUE[m.captured] - kept) < 1) { swap = 1; if (kept === 9) queens = 1; }
  }
  return { best, swap, queens };
}

/** What is known about the position before the move, shared by all of its moves. */
export function before(g) {
  const us = g.turn(), them = flip(us);
  return { us, them, aim: pressure(g, us), danger: pressure(g, them), mine: mobility(g, us), yours: mobility(g, them), king: g.findPiece({ type: "k", color: them })[0], inCheck: g.inCheck(), queens: g.findPiece({ type: "q", color: them }).length > 0 };
}

/** The features of one move (chess.js verbose) in game g; g is left as it was. */
export function features(g, m, b = before(g)) {
  g.move(m);
  const check = g.inCheck(), took = m.captured ? VALUE[m.captured] : 0;
  const h = g.isGameOver() ? { best: 0, swap: 0, queens: 0 } : hanging(g), lost = h.best, cost = lost - took;
  const castling = m.san.startsWith("O-O");
  const f = {
    offer: check && lost === 0 ? 0 : Math.max(0, Math.min(5, cost >= 2 ? cost : 0)),
    grab: took && lost < took ? 1 : 0,
    trade: took >= 3 && Math.abs(cost) <= 1 && lost ? 1 : 0,
    swap: !took && lost < 2 ? h.swap : 0,
    queens: (m.captured === "q" && lost >= 8) || (!took && lost < 2 && h.queens) ? 1 : 0,
    king: Math.max(-3, Math.min(3, pressure(g, b.us) - b.aim)),
    check: check ? 1 : 0,
    storm: m.piece === "p" && !m.captured && Math.abs(FILES.indexOf(m.to[0]) - FILES.indexOf(b.king[0])) <= 1 && (b.us === "w" ? +m.to[1] >= 4 : +m.to[1] <= 5) ? 1 : 0,
    squeeze: check || b.inCheck ? 0 : Math.max(-1.5, Math.min(1.5, (b.yours - mobility(g, b.them)) / 8)),
    active: check || b.inCheck ? 0 : Math.max(-1.5, Math.min(1.5, (mobility(g, b.us) - b.mine) / 8)),
    quiet: m.captured || check ? 0 : 1,
    safe: Math.max(-2, Math.min(2, b.danger - pressure(g, b.them))),
    walk: m.piece === "k" && !b.inCheck && !castling && b.queens ? 1 : 0,
    castle: castling ? 1 : 0,
  };
  g.undo();
  return f;
}

/** The book moves (SAN) that fit the game so far. */
export function bookMoves(champion, sans) {
  return champion.book.map(l => l.split(" ")).filter(l => l.length > sans.length && sans.every((s, i) => l[i] === s)).map(l => l[sans.length]);
}

/** Worth of a searched move, 0…1 and a bit: winning chances, plus something that still tells +8 from +12 and mate in 2 from mate in 9. */
const worth = s => winning(s) + 0.12 * Math.max(-1, Math.min(1, centipawns(s) / 2500)) + (s.mate > 0 ? 0.3 / (s.mate + 1) : 0);

/** Every sane move with its weight. p = Maia's { uci: probability }, scores = Stockfish's list for (nearly) all legal moves. */
export function weigh(g, champion, p, scores) {
  const b = before(g), best = Math.max(...scores.map(worth)), byUci = new Map(scores.map(s => [s.uci, s]));
  const out = [];
  for (const m of g.moves({ verbose: true })) {
    const s = byUci.get(m.lan);
    if (!s) continue;
    const loss = best - worth(s);
    if (loss > champion.slack) continue;
    const f = features(g, m, b);
    let taste = 0;
    for (const k in champion.taste) taste += champion.taste[k] * f[k];
    out.push({ m, loss, f, p: p[m.lan], score: Math.log(p[m.lan] + 0.004) - champion.care * loss + taste });
  }
  return out.sort((x, y) => y.score - x.score);
}

/** The champion's move, as chess.js's verbose move. */
export function choose(g, champion, p, scores, rng = Math.random) {
  const book = bookMoves(champion, g.history());
  if (book.length) {
    const san = book[Math.floor(rng() * book.length)], m = g.moves({ verbose: true }).find(x => x.san === san);
    if (m) return m;
  }
  const w = weigh(g, champion, p, scores), sharp = 1.6;
  const e = w.map(x => Math.exp(sharp * (x.score - w[0].score)));
  let r = rng() * e.reduce((a, c) => a + c, 0);
  for (let i = 0; i < w.length; i++) if ((r -= e[i]) <= 0) return w[i].m;
  return w[0].m;
}
