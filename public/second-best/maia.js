/* Maia-3 input and output, pure (page, worker, Node). The network (vendor/maia3-5m.onnx, converted from the official
 * UofTCSSLab/Maia3-5M checkpoint by tools/second-best/convert.py) predicts the move a human of a given Lichess rating plays.
 *   tokens  [1, 64, 96]  eight positions, oldest first, the current one last; 12 one-hot piece channels each (mover's P N B R Q K,
 *                        then the other side's), every position mirrored to its own side to move; a short game repeats its first position
 *   elo_self, elo_oppo   ratings
 *   logits_move [4352]   64 × 64 from/to squares, then 8 × 8 × 4 promotions (from file, to file, q r b n), seen from the mover's side
 */
const PIECES = "PNBRQKpnbrqk";

/** Channels of one position (FEN), as a list of indices into a 64 × 12 grid. */
export function tokens(fen) {
  const [rows, turn] = fen.split(" "), black = turn === "b", out = [];
  rows.split("/").forEach((row, i) => {
    let file = 0;
    for (const ch of row) {
      if (ch >= "1" && ch <= "8") { file += +ch; continue; }
      const rank = 7 - i, own = black ? (ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase()) : ch;
      out.push((8 * (black ? 7 - rank : rank) + file) * 12 + PIECES.indexOf(own));
      file++;
    }
  });
  return out;
}

/** The [64 × 96] input for a game given as the FENs of all its positions, first to last. */
export function encode(fens) {
  const last = fens.slice(-8), x = new Float32Array(64 * 96);
  while (last.length < 8) last.unshift(last[0]);
  last.forEach((fen, slot) => {
    for (const t of tokens(fen)) x[Math.floor(t / 12) * 96 + slot * 12 + (t % 12)] = 1;
  });
  return x;
}

/** Index of a UCI move in logits_move. */
export function moveIndex(uci, black) {
  const sq = s => 8 * (black ? 8 - +s[1] : +s[1] - 1) + s.charCodeAt(0) - 97;
  const from = sq(uci), to = sq(uci.slice(2));
  return uci.length < 5 ? 64 * from + to : 4096 + 32 * (from % 8) + 4 * (to % 8) + "qrbn".indexOf(uci[4]);
}

/** Probabilities over the legal moves (UCI strings), { uci: p }. */
export function policy(logits, legal, black) {
  const l = legal.map(m => logits[moveIndex(m, black)]), top = Math.max(...l);
  const e = l.map(v => Math.exp(v - top)), sum = e.reduce((a, b) => a + b, 0);
  return Object.fromEntries(legal.map((m, i) => [m, e[i] / sum]));
}

/** A runner around an ONNX Runtime session: (fens, legal, ratings) -> { uci: p }. */
export function makeMaia(ort, session) {
  return async (fens, legal, self = 2600, oppo = 2600) => {
    const one = v => new ort.Tensor("float32", Float32Array.of(v), [1]);
    const out = await session.run({ tokens: new ort.Tensor("float32", encode(fens), [1, 64, 96]), elo_self: one(self), elo_oppo: one(oppo) });
    return policy(out.logits_move.data, legal, fens[fens.length - 1].split(" ")[1] === "b");
  };
}
