/* A small UCI client for Stockfish (page: a Web Worker, Node: a child process). Searches queue up and run one at a time.
 *   const e = new Engine(line => worker.postMessage(line)); worker.onmessage = m => e.receive(m.data);
 *   await e.search(["e2e4", "e7e5"], { lines: 2, depth: 16, ms: 1500, only: [uci…] })
 *   -> [{ uci, cp, mate, depth }] best first, scores from the side to move; all lines come from the same finished depth
 */
export class Engine {
  constructor(send) { this.send = send; this.queue = []; this.job = null; send("uci"); }

  search(moves, opts = {}) {
    return new Promise((resolve, reject) => { this.queue.push({ moves, resolve, reject, lines: 1, depth: 0, ms: 0, only: null, ...opts, seen: {} }); this.next(); });
  }

  /** Drop everything queued or running (its promises resolve to null). */
  cancel() {
    for (const j of this.queue.splice(0)) j.resolve(null);
    if (this.job) { this.job.dropped = true; this.send("stop"); }
  }

  next() {
    if (this.job || !this.queue.length) return;
    const j = this.job = this.queue.shift();
    this.send(`setoption name MultiPV value ${j.lines}`);
    this.send(`position startpos${j.moves.length ? " moves " + j.moves.join(" ") : ""}`);
    this.send("go" + (j.depth ? ` depth ${j.depth}` : "") + (j.ms ? ` movetime ${j.ms}` : "") + (j.only ? ` searchmoves ${j.only.join(" ")}` : ""));
  }

  receive(text) {
    for (const line of String(text).split("\n")) this.line(line.trim());
  }

  line(line) {
    const j = this.job;
    if (!j) return;
    if (line.startsWith("bestmove")) {
      this.job = null;
      j.resolve(j.dropped ? null : finished(j.seen));
      this.next();
      return;
    }
    const m = line.match(/^info depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+)( \w+bound)? .*? pv (\S+)/);
    if (!m || m[5]) return;
    (j.seen[m[1]] ??= [])[m[2] - 1] = { uci: m[6], cp: m[3] === "cp" ? +m[4] : null, mate: m[3] === "mate" ? +m[4] : null, depth: +m[1] };
  }
}

/** The deepest depth that has every line. */
function finished(seen) {
  const all = Object.values(seen), most = Math.max(0, ...all.map(l => l.filter(Boolean).length));
  return all.filter(l => l.filter(Boolean).length === most).sort((a, b) => b[0].depth - a[0].depth)[0] || [];
}

/** A score as centipawns, mates beyond every evaluation (a quicker mate is worth more). */
export const centipawns = s => (s.mate === null ? s.cp : Math.sign(s.mate || -1) * (100000 - 100 * Math.min(99, Math.abs(s.mate))));

/** Winning chances 0…1, Lichess's curve. */
export const winning = s => 1 / (1 + Math.exp(-0.00368208 * Math.max(-3000, Math.min(3000, centipawns(s)))));
