/* Ordinal calculator engine (amog.fun/ordinals). Pure: runs in the page and in Node (tools/ordinals/ord.test.mjs).
 *
 * Every ordinal is stored in Buchholz's ψ notation (Buchholz 1986), in standard form, so equal ordinals are equal
 * terms and comparison is lexicographic:
 *   term      = [] (zero) or [[P, c], ...]: principal terms P strictly decreasing, c a positive BigInt (P·c + ...)
 *   principal = interned {nu, arg}: ψ_nu(arg), nu = 0, 1, 2, ... or Infinity (= ω, so Ω_ω = ψ_ω(0))
 *   ψ_0(0) = 1, ψ_nu(0) = Ω_nu. D_u a < D_v b iff u < v, or u = v and a < b.
 * Standard form: ψ_nu(a) needs G_nu(a) < a, i.e. a ∈ C_nu(a) (every ψ_u(x) with u ≥ nu inside a, reached through
 * ψ's of level ≥ nu, has x < a). Any other ψ_nu(a) is normalised: it equals ψ_nu(b) for b the least element of
 * C_nu(a) that is ≥ a (nextGood). Everything else translates into ψ:
 *   ω^a                 exp(): ψ_nu(hi + η), see logP for the inverse
 *   φ(a_n, ..., a_1, a_0) = ψ_0(Ω^(Ω^(n-1)·a_n + ... + Ω·a_2 + a_1) · (1 + a_0))   (positions may be ordinals: a@p)
 *   ε_a = φ(1, a), ζ_a = φ(2, a), η_a = φ(3, a), Γ_a = φ(1, 0, a)
 *   Madore's ψ(a) = ψ_0(Ω·(1 + a)) below ε_(Ω+1), and BHO = ψ_0(Ω_2) from there on.
 * Fundamental sequences are Buchholz's (as on Wikipedia's "Buchholz psi functions"): dom(a) is 0, 1, ω or Ω_k, and
 * a[η] takes a natural η (dom ω) or any η < Ω_k.
 * Expressions: see parse(). Work is counted; budget(n) caps it and a runaway computation throws a friendly error. */
(function (root) {
  "use strict";
  const err = m => { throw new Error(m); };
  let steps = 0, limit = 4e6;
  const tick = () => { if (++steps > limit) err("That needs more work than I'm willing to do in a browser tab."); };
  const budget = (n = 4e6) => { steps = 0; limit = n; };

  // memo tables are dropped when they grow too big (they are only caches)
  const memo = () => { const m = new Map(), set = m.set.bind(m); m.set = (k, v) => { if (m.size > 1e6) m.clear(); return set(k, v); }; return m; };

  // ---------- principals (interned) ----------
  const table = new Map();
  let nextId = 0;
  const tkey = t => t.map(([p, c]) => c === 1n ? p.id : p.id + "*" + c).join("+");
  function mkP(nu, arg) {
    const key = nu + ":" + tkey(arg);
    let p = table.get(key);
    if (!p) { p = { id: nextId++, nu, arg }; table.set(key, p); }
    return p;
  }
  const cmpMemo = memo();
  function cmpP(a, b) {
    if (a === b) return 0;
    if (a.nu !== b.nu) return a.nu < b.nu ? -1 : 1;
    const [x, y, s] = a.id < b.id ? [a, b, 1] : [b, a, -1], k = x.id + "," + y.id;
    let r = cmpMemo.get(k);
    if (r === undefined) { tick(); r = cmpT(x.arg, y.arg); cmpMemo.set(k, r); }
    return r * s;
  }
  function cmpT(a, b) {
    for (let i = 0; ; i++) {
      if (i >= a.length) return i >= b.length ? 0 : -1;
      if (i >= b.length) return 1;
      const s = cmpP(a[i][0], b[i][0]);
      if (s) return s;
      if (a[i][1] !== b[i][1]) return a[i][1] < b[i][1] ? -1 : 1;
    }
  }
  const eqT = (a, b) => a.length === b.length && a.every(([p, c], i) => p === b[i][0] && c === b[i][1]);

  const ONE_P = mkP(0, []), ZERO = [], ONE = [[ONE_P, 1n]];
  const nat = n => (n = BigInt(n)) === 0n ? ZERO : [[ONE_P, n]];
  const Om = nu => nu === 0 ? ONE : [[mkP(nu, ZERO), 1n]];
  const isNat = t => !t.length || (t.length === 1 && t[0][0] === ONE_P);
  const natOf = t => t.length ? t[0][1] : 0n;
  const OMEGA_P = mkP(0, ONE), OMEGA = [[OMEGA_P, 1n]];

  // ordinal addition: drop the components of a below b's leading term
  function add(a, b) {
    if (!b.length) return a;
    if (!a.length) return b;
    const q = b[0][0], out = [];
    for (const [p, c] of a) {
      const s = cmpP(p, q);
      if (s > 0) { out.push([p, c]); continue; }
      if (s === 0) { out.push([p, c + b[0][1]]); return out.concat(b.slice(1)); }
      break;
    }
    return out.concat(b);
  }
  // left subtraction: the g with a + g = b (needs a ≤ b)
  function leftSub(a, b) {
    let i = 0;
    for (; i < a.length && i < b.length; i++) {
      const s = cmpP(a[i][0], b[i][0]);
      if (s > 0) err("internal: leftSub of a bigger ordinal");
      if (s < 0) return b.slice(i);
      const ca = a[i][1], cb = b[i][1];
      if (ca > cb) err("internal: leftSub of a bigger ordinal");
      if (ca < cb) return [[b[i][0], cb - ca]].concat(b.slice(i + 1));
    }
    if (i < a.length) err("internal: leftSub of a bigger ordinal");
    return b.slice(i);
  }

  // ---------- standard form: C_nu(T) membership and normalisation ----------
  const memMemo = memo();
  function memP(p, nu, T) { // is p ∈ C_nu(T)?
    if (p.nu < nu) return true;
    const k = p.id + "|" + nu + "|" + tkey(T);
    let r = memMemo.get(k);
    if (r === undefined) { tick(); r = cmpT(p.arg, T) < 0 && p.arg.every(([q]) => memP(q, nu, T)); memMemo.set(k, r); }
    return r;
  }
  const inC = (x, nu, T) => x.every(([q]) => memP(q, nu, T));
  const isStdP = p => isStd(p.arg) && inC(p.arg, p.nu, p.arg);
  const isStd = t => t.every(([p, c], i) => c > 0n && (i === 0 || cmpP(t[i - 1][0], p) > 0) && isStdP(p));

  // least x ∈ C_nu(T) with x ≥ L (null: none below ε_{Ω_ω+1}, the end of the notation)
  function leastMem(T, nu, L) {
    tick();
    if (!L.length) return L;
    const [p, c] = L[0];
    if (memP(p, nu, T)) { const r = leastMem(T, nu, L.slice(1)); return r && add([[p, c]], r); }
    const q = leastAbove(T, nu, p);
    return q && [[q, 1n]];
  }
  // least principal member of C_nu(T) above the principal p
  function leastAbove(T, nu, p) {
    const u = p.nu, lo = add(p.arg, ONE);
    if (u < nu) { const b = leastMem(lo, u, lo); return b && mkP(u, b); }
    let d = lo;
    for (let i = 0; ; i++) {
      if (i > 500) err("internal: normalisation did not settle");
      tick();
      const d1 = leastMem(T, nu, d);
      if (!d1 || cmpT(d1, T) >= 0) break;
      const d2 = leastMem(d1, u, d1);
      if (!d2) break;
      if (eqT(d1, d2)) return mkP(u, d1);
      d = d2;
    }
    return u === Infinity ? null : mkP(u + 1, ZERO); // Ω_{u+1}
  }
  const ngMemo = memo();
  function nextGood(nu, a) { // least b ≥ a with b ∈ C_nu(b): then ψ_nu(a) = ψ_nu(b) in standard form
    const k = nu + "|" + tkey(a);
    let r = ngMemo.get(k);
    if (!r) {
      r = leastMem(a, nu, a);
      if (!r) err("That goes past Buchholz's notation (everything here is below ψ₀(ε_{Ω_ω+1})).");
      ngMemo.set(k, r);
    }
    return r;
  }
  const psiP = (nu, a) => mkP(nu, nextGood(nu, a));
  const psi = (nu, a) => [[psiP(nu, a), 1n]];

  // ---------- ω^x ----------
  // split a ψ_nu argument into the part ≥ Ω_{nu+1} and the rest
  function split(b, nu) { let i = 0; while (i < b.length && b[i][0].nu > nu) i++; return [b.slice(0, i), b.slice(i)]; }
  // the x with ω^x = p
  function logP(p) {
    const [hi, lo] = split(p.arg, p.nu);
    if (!hi.length) return p.nu === 0 ? lo : add(Om(p.nu), lo);
    return add([[mkP(p.nu, hi), 1n]], lo);
  }
  function exp(d) {
    if (!d.length) return ONE;
    const p = d[0][0], nu = p.nu, [hi] = split(p.arg, nu);
    if (nu === 0 && !hi.length) return psi(0, d);
    const E = mkP(nu, hi);
    const eta = p === E ? (d[0][1] > 1n ? [[p, d[0][1] - 1n]].concat(d.slice(1)) : d.slice(1)) : d;
    return psi(nu, hi.concat(eta));
  }
  const isPrincipal = t => t.length === 1 && t[0][1] === 1n;

  // ---------- arithmetic ----------
  function mul(a, b) {
    if (!a.length || !b.length) return ZERO;
    const La = logP(a[0][0]);
    let out = ZERO;
    for (const [q, c] of b) {
      if (q === ONE_P) out = add(out, [[a[0][0], a[0][1] * c]].concat(a.slice(1)));
      else out = add(out, [[exp(add(La, logP(q)))[0][0], c]]);
    }
    return out;
  }
  // divide by ω^L on the left (every component of x must be ≥ ω^L)
  const leftDivPow = (x, L) => x.map(([q, c]) => [exp(leftSub(L, logP(q)))[0][0], c]);
  const MAXNAT = 1n << 4096n;
  function pow(a, b) {
    if (!b.length) return ONE;
    if (!a.length) return ZERO;
    if (isNat(a) && natOf(a) === 1n) return ONE;
    const last = b[b.length - 1], n = last[0] === ONE_P ? last[1] : 0n, lim = n ? b.slice(0, -1) : b;
    if (isNat(a)) {
      const k = natOf(a);
      const head = lim.length ? exp(leftDivPow(lim, ONE)) : ONE;
      if (n > 0n && BigInt(n.toString(2).length) * BigInt(k.toString(2).length) > 4096n) err("That finite number has more than 4096 bits.");
      return mul(head, nat(k ** n));
    }
    const head = lim.length ? exp(mul(logP(a[0][0]), lim)) : ONE;
    let r = ONE, base = a, e = n;
    while (e > 0n) { tick(); if (e & 1n) r = mul(r, base); e >>= 1n; if (e) base = mul(base, base); }
    return mul(head, r);
  }
  // countable: below Ω
  const countable = t => !t.length || t[0][0].nu === 0;

  // ---------- Veblen, epsilon & co, Madore's ψ ----------
  // φ(args, a0) with the positional arguments encoded as X = Σ Ω^q·a (a at position 1 + q) is the s-th value of φ(X, ·)
  // above F = ψ_0(γ'), written ψ_0(γ' + Ω^X·s), where every component of γ' is ≥ Ω^(X+1). F is the largest such epsilon
  // below the arguments (so that they are all visible to ψ), and a0 = nBelow + s' with 1 + s' = s.
  function epsBelow(t) { // the largest epsilon number ≤ t, a principal, or null
    if (!t.length || t[0][0] === ONE_P) return null;
    const P = t[0][0], L = logP(P);
    return eqT(L, [[P, 1n]]) ? P : epsBelow(L);
  }
  const posQ = pos => isNat(pos) ? nat(natOf(pos) - 1n) : pos; // the q with 1 + q = pos
  const encode = rest => rest.reduce((X, { pos, val }) => add(X, mul(pow(Om(1), posQ(pos)), val)), ZERO);
  // how many values of φ(X, ·) are ≤ F, for F = ψ_0(γ_F) whose components are all ≥ Ω^(X+1); rest = X's nonzero
  // arguments, highest position first. Below F, F is a fixed point; an argument above F puts every value above it; and
  // φ(F@q) = F exactly when F is a fixed point of α ↦ φ(α@q), i.e. γ_F ends at or above Ω^(Ω^(q'+1)), 1 + q' = q.
  function nBelow(rest, F) {
    const F1 = [[F, 1n]];
    let mx = ZERO;
    for (const { val } of rest) if (cmpT(val, mx) > 0) mx = val;
    const s = cmpT(mx, F1);
    if (s < 0) return add(F1, ONE);
    if (s > 0 || rest.length !== 1) return ZERO;
    const g = F.arg, th = pow(Om(1), pow(Om(1), add(posQ(rest[0].pos), ONE)))[0][0];
    return cmpP(g[g.length - 1][0], th) >= 0 ? ONE : ZERO;
  }
  function phi(entries) {
    const seen = new Set();
    let a0 = ZERO;
    const rest = [];
    for (const { pos, val } of entries) {
      const k = tkey(pos);
      if (seen.has(k)) err("φ: two arguments in the same position.");
      seen.add(k);
      if (!countable(val)) err("φ only takes countable arguments (below Ω). For bigger things use ψ.");
      if (!pos.length) a0 = val; else if (val.length) rest.push({ pos, val });
    }
    if (!rest.length) return exp(a0);
    rest.sort((x, y) => cmpT(y.pos, x.pos));
    const X = encode(rest), OX = pow(Om(1), X);
    let M = a0;
    for (const { val } of rest) if (cmpT(val, M) > 0) M = val;
    const F0 = epsBelow(M);
    let gp = ZERO;
    if (F0) {
      const th = pow(Om(1), add(X, ONE))[0][0], g = F0.arg;
      let i = 0;
      while (i < g.length && cmpP(g[i][0], th) >= 0) i++;
      gp = g.slice(0, i);
    }
    if (!gp.length) return psi(0, mul(OX, add(ONE, a0)));
    const F = psiP(0, gp), n = nBelow(rest, F);
    if (cmpT(a0, n) < 0) return [[F, 1n]];
    return psi(0, add(gp, mul(OX, add(ONE, leftSub(n, a0)))));
  }
  const phiList = vals => phi(vals.map((val, i) => ({ pos: nat(vals.length - 1 - i), val })));
  const EPS_BOUND = () => psi(1, Om(2)); // ε_{Ω+1}
  function madore(a) {
    if (cmpT(a, EPS_BOUND()) >= 0) return psi(0, Om(2));
    return psi(0, mul(Om(1), add(ONE, a)));
  }

  // ---------- fundamental sequences ----------
  function domP(p) {
    if (!p.arg.length) return p.nu === 0 ? { kind: "succ" } : p.nu === Infinity ? { kind: "omega" } : { kind: "big", k: p.nu };
    const d = dom(p.arg);
    if (d.kind === "succ") return { kind: "omega" };
    if (d.kind === "omega") return d;
    return d.k <= p.nu ? d : { kind: "omega" };
  }
  function dom(t) { return t.length ? domP(t[t.length - 1][0]) : { kind: "zero" }; }
  const domTerm = d => d.kind === "zero" ? ZERO : d.kind === "succ" ? ONE : d.kind === "omega" ? OMEGA : Om(d.k);
  function smallN(eta, what) {
    if (!isNat(eta)) err(`${what} needs a natural number in the brackets.`);
    const n = natOf(eta);
    if (n > 1000n) err("Let's keep the index at most 1000.");
    return Number(n);
  }
  function checkIndex(t, eta) {
    const d = dom(t);
    if (d.kind === "omega") smallN(eta, "This fundamental sequence has length ω, so it");
    if (d.kind === "big" && cmpT(eta, Om(d.k)) >= 0) err(`This fundamental sequence has length ${d.k === 1 ? "Ω" : "Ω_" + d.k}: the index must be smaller.`);
  }
  function fs(t, eta) {
    if (!t.length) return t;
    checkIndex(t, eta);
    const [p, c] = t[t.length - 1], pre = t.slice(0, -1).concat(c > 1n ? [[p, c - 1n]] : []);
    return add(pre, fsP(p, eta));
  }
  function fsP(p, eta) {
    tick();
    if (!p.arg.length) {
      if (p.nu === 0) return ZERO;
      if (p.nu === Infinity) return Om(smallN(eta, "Ω_ω[n]"));
      return eta;
    }
    const b = p.arg, d = dom(b);
    if (d.kind === "succ") {
      const n = smallN(eta, "This");
      const pred = fs(b, ZERO);
      return mul(psi(p.nu, pred), nat(n));
    }
    if (d.kind === "omega" || d.k <= p.nu) return psi(p.nu, fs(b, eta));
    const n = smallN(eta, "This");
    let g = Om(d.k - 1);
    for (let i = 0; i < n; i++) g = psi(d.k - 1, fs(b, g));
    return psi(p.nu, fs(b, g));
  }

  // ---------- printing ----------
  // styles: tex (KaTeX) and text (parses back)
  const PREC = { sum: 1, prod: 2, pow: 3, atom: 4 };
  const lvl = (nu, S) => nu === Infinity ? S.w : String(nu);
  const TEX = {
    w: "\\omega", O: nu => nu === 1 ? "\\Omega" : `\\Omega_{${lvl(nu, TEX)}}`,
    pow: (b, e) => `${b}^{${e.s}}`, times: (a, c) => `${a}\\cdot ${c}`, plus: " + ",
    sub: (n, x) => `${n}_{${x.s}}`, names: ["", "\\varepsilon", "\\zeta", "\\eta"], G: "\\Gamma",
    phi: args => `\\varphi(${args.join(", ")})`, at: (a, p) => `${a}\\mathbin{@}${p}`,
    psi: (nu, a) => `\\psi_{${lvl(nu, TEX)}}(${a})`,
  };
  const simpleText = s => /^[A-Za-z0-9Ω]+$/.test(s);
  const TXT = {
    w: "w", O: nu => nu === 1 ? "Ω" : `Ω_${lvl(nu, TXT)}`,               // Ω, not O, which looks like 0 (airetho, #37); O still types it
    pow: (b, e) => `${b}^${e.prec >= PREC.pow ? e.s : "(" + e.s + ")"}`, times: (a, c) => `${a}*${c}`, plus: " + ",
    sub: (n, x) => `${n}_${simpleText(x.s) ? x.s : "{" + x.s + "}"}`, names: ["", "e", "z", "eta"], G: "G",
    phi: args => `phi(${args.join(", ")})`, at: (a, p) => `${a}@${p}`,
    psi: (nu, a) => `ψ_${lvl(nu, TXT)}(${a})`,
  };
  const atom = s => ({ s, prec: PREC.atom });
  function show(t, S) {
    if (!t.length) return atom("0");
    const parts = t.map(([p, c]) => {
      if (p === ONE_P) return atom(String(c));
      const r = showP(p, S);
      if (c === 1n) return r;
      return { s: S.times(r.prec >= PREC.prod ? r.s : "(" + r.s + ")", String(c)), prec: PREC.prod };
    });
    if (parts.length === 1) return parts[0];
    return { s: parts.map(x => x.s).join(S.plus), prec: PREC.sum };
  }
  const isEps = p => eqT(logP(p), [[p, 1n]]);
  function showP(p, S) {
    tick();
    if (p === ONE_P) return atom("1");
    if (!p.arg.length) return atom(S.O(p.nu));
    if (p.nu === 0) {
      if (!isEps(p)) {
        const L = logP(p);
        return eqT(L, ONE) ? atom(S.w) : { s: S.pow(S.w, show(L, S)), prec: PREC.pow };
      }
      return veblen(p, S) || atom(S.psi(0, show(p.arg, S).s));
    }
    if (isEps(p)) return atom(S.psi(p.nu, show(p.arg, S).s));
    // Ω_nu^Y · ω^b
    const L = logP(p);
    let i = 0;
    while (i < L.length && L[i][0].nu >= p.nu) i++;
    const Y = leftDivPow(L.slice(0, i), Om(p.nu)), b = L.slice(i);
    const base = eqT(Y, ONE) ? atom(S.O(p.nu)) : { s: S.pow(S.O(p.nu), show(Y, S)), prec: PREC.pow };
    if (!b.length) return base;
    const tail = showP(exp(b)[0][0], S);
    return { s: S.times(base.s, tail.prec >= PREC.pow ? tail.s : "(" + tail.s + ")"), prec: PREC.prod };
  }
  // an epsilon number ψ_0(γ) as φ(...), or null
  function veblen(p, S) {
    const g = p.arg;
    if (g.some(([q]) => q.nu !== 1)) return null;
    // each component of γ is Ω^X · ω^b · c
    const parts = g.map(([q, c]) => {
      const L = logP(q);
      let i = 0;
      while (i < L.length && L[i][0].nu >= 1) i++;
      return { X: leftDivPow(L.slice(0, i), Om(1)), s: [[exp(L.slice(i))[0][0], c]] };
    });
    const X = parts[parts.length - 1].X;
    let j = parts.length - 1, s = ZERO;
    while (j > 0 && eqT(parts[j - 1].X, X)) j--;
    for (let k = j; k < parts.length; k++) s = add(s, parts[k].s);
    // X = Σ Ω^q · v: argument v at position 1 + q
    const entries = [];
    for (const [q, c] of X) {
      let pos, v;
      if (q.nu === 0) { pos = ONE; v = [[q, c]]; }
      else if (q.nu === 1) {
        const L = logP(q);
        let i = 0;
        while (i < L.length && L[i][0].nu >= 1) i++;
        pos = add(ONE, leftDivPow(L.slice(0, i), Om(1)));
        v = [[exp(L.slice(i))[0][0], c]];
      } else return null;
      const last = entries[entries.length - 1];
      if (last && eqT(last.pos, pos)) last.val = add(last.val, v);
      else entries.push({ pos, val: v });
    }
    const s1 = leftSub(ONE, s), a0 = j === 0 ? s1 : add(nBelow(entries, psiP(0, g.slice(0, j))), s1);
    const A = show(a0, S);
    if (entries.length === 1) {
      const { pos, val } = entries[0];
      if (eqT(pos, ONE) && isNat(val) && natOf(val) <= 3n) return atom(S.sub(S.names[Number(natOf(val))], A));
      if (eqT(pos, nat(2)) && eqT(val, ONE)) return atom(S.sub(S.G, A));
    }
    const top = entries[0].pos;
    if (isNat(top) && natOf(top) <= 6n) {
      const args = [];
      for (let k = Number(natOf(top)); k >= 1; k--) {
        const e = entries.find(x => isNat(x.pos) && Number(natOf(x.pos)) === k);
        args.push(e ? show(e.val, S).s : "0");
      }
      args.push(A.s);
      return atom(S.phi(args));
    }
    const args = entries.map(({ pos, val }) => S.at(show(val, S).s, show(pos, S).s));
    if (a0.length) args.push(A.s);
    return atom(S.phi(args));
  }
  // Buchholz's form, nothing but ψ's (1 and the Ω's spelled out)
  function showPsi(t, S) {
    if (!t.length) return "0";
    return t.map(([p, c]) => {
      const s = p === ONE_P ? "1" : !p.arg.length ? S.O(p.nu) : S.psi(p.nu, showPsi(p.arg, S));
      return c === 1n ? s : p === ONE_P ? String(c) : S.times(s, String(c));
    }).join(S.plus);
  }
  const tex = t => show(t, TEX).s, text = t => show(t, TXT).s;
  const psiTex = t => showPsi(t, TEX), psiText = t => showPsi(t, TXT);

  // ---------- parsing ----------
  const UNI = { "ω": "w", "Ω": "O", "ε": "e", "ϵ": "e", "ζ": "z", "η": "eta", "Γ": "G", "φ": "phi", "ϕ": "phi", "ψ": "psi" };
  function lex(src) {
    const toks = [];
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (/\s/.test(ch)) { i++; continue; }
      let m;
      if ((m = /^\d+/.exec(src.slice(i)))) { toks.push({ t: "num", v: BigInt(m[0]), at: i }); i += m[0].length; continue; }
      if ((m = /^[A-Za-z][A-Za-z0-9]*/.exec(src.slice(i)))) { toks.push({ t: "id", v: m[0], at: i }); i += m[0].length; continue; }
      if (UNI[ch]) { toks.push({ t: "id", v: UNI[ch], at: i }); i++; continue; }
      const two = src.slice(i, i + 2);
      if (["<=", ">=", "==", "!="].includes(two)) { toks.push({ t: two, at: i }); i += 2; continue; }
      const map = { "·": "*", "×": "*", "≤": "<=", "≥": ">=", "≠": "!=", "\\": null };
      if (ch in map && map[ch]) { toks.push({ t: map[ch], at: i }); i++; continue; }
      if ("+*^()[]{},@_=<>".includes(ch)) { toks.push({ t: ch, at: i }); i++; continue; }
      if (ch === "-" || ch === "−") err("Ordinals don't subtract (there's no ω − 1). Try fs(x, n) or x[n] to step down.");
      err(`I don't know the symbol “${ch}”.`);
    }
    return toks;
  }
  const RESERVED = new Set(["w", "omega", "O", "Omega", "e", "eps", "epsilon", "z", "zeta", "eta", "G", "Gamma", "phi", "varphi",
    "psi", "fs", "dom", "max", "min", "SVO", "LVO", "BHO", "TFBO"]);
  const CONSTS = {
    SVO: "the small Veblen ordinal φ(1@ω)", LVO: "the large Veblen ordinal φ(1@Ω)",
    BHO: "the Bachmann–Howard ordinal ψ₀(Ω₂)", TFBO: "the Takeuti–Feferman–Buchholz ordinal ψ₀(Ω_ω)",
  };
  function Parser(src) {
    const toks = lex(src);
    let i = 0;
    const peek = (k = 0) => toks[i + k], at = t => peek() && peek().t === t;
    const eat = t => { if (!at(t)) err(peek() ? `Expected “${t}” here: …${src.slice(peek().at, peek().at + 12)}` : `Expected “${t}” at the end.`); return toks[i++]; };
    const more = () => i < toks.length;
    function expr() {
      let a = term();
      while (at("+")) { i++; a = { op: "+", a, b: term() }; }
      return a;
    }
    function term() {
      let a = indexed();
      while (at("*")) { i++; a = { op: "*", a, b: indexed() }; }
      return a;
    }
    // x[n] takes everything back to the nearest + or *: w^2[3] is (w^2)[3]
    function indexed() {
      let a = power();
      while (at("[")) { i++; const n = expr(); eat("]"); a = { op: "[]", a, n }; }
      return a;
    }
    function power() {
      const a = primary();
      if (at("^")) { i++; return { op: "^", a, b: power() }; }
      return a;
    }
    function sub() { // after "_": a number, a name, or a bracketed expression
      if (at("{")) { i++; const e = expr(); eat("}"); return e; }
      return primary();
    }
    function args() {
      eat("(");
      const out = [];
      if (!at(")")) do { const v = expr(); out.push(at("@") ? (i++, { v, pos: expr() }) : { v }); } while (at(",") && ++i);
      eat(")");
      return out;
    }
    function one() { const a = args(); if (a.length !== 1 || a[0].pos) err("Expected one argument."); return a[0].v; }
    function primary() {
      const tk = peek();
      if (!tk) err("Something's missing at the end.");
      if (tk.t === "num") { i++; return { op: "num", v: tk.v }; }
      if (tk.t === "(") { i++; const e = expr(); eat(")"); return e; }
      if (tk.t === "{") { i++; const e = expr(); eat("}"); return e; }
      if (tk.t !== "id") err(`Unexpected “${tk.t}”.`);
      i++;
      const n = tk.v;
      switch (n) {
        case "w": case "omega": return { op: "w" };
        case "O": case "Omega": return at("_") ? (i++, { op: "O", nu: sub() }) : { op: "O", nu: { op: "num", v: 1n } };
        case "e": case "eps": case "epsilon": case "z": case "zeta": case "eta": case "G": case "Gamma": {
          const kind = { e: "e", eps: "e", epsilon: "e", z: "z", zeta: "z", eta: "eta", G: "G", Gamma: "G" }[n];
          if (at("_")) { i++; return { op: "fix", kind, a: sub() }; }
          if (at("(")) return { op: "fix", kind, a: one() };
          err(`Write ${n}_0, ${n}_{w+1} or ${n}(x).`);
        }
        case "phi": case "varphi": {
          if (at("_")) { i++; const s = sub(); return { op: "phi", list: [{ v: s }, { v: one() }] }; }
          const list = args();
          if (!list.length) err("φ needs at least one argument.");
          return { op: "phi", list };
        }
        case "psi": {
          if (at("_")) { i++; const nu = sub(); return { op: "psiB", nu, a: one() }; }
          return { op: "psiM", a: one() };
        }
        case "fs": { const a = args(); if (a.length !== 2) err("fs(x, n) takes two arguments."); return { op: "[]", a: a[0].v, n: a[1].v }; }
        case "dom": return { op: "dom", a: one() };
        case "max": case "min": { const a = args(); if (!a.length) err(`${n} needs arguments.`); return { op: n, list: a.map(x => x.v) }; }
        default:
          if (n in CONSTS) return { op: "const", name: n };
          let name = n;
          if (at("_") && peek(1) && (peek(1).t === "num" || peek(1).t === "id")) { name += "_" + String(peek(1).v); i += 2; }
          if (at("(")) return { op: "call", name, args: args().map(x => x.v) };
          return { op: "var", name };
      }
    }
    return { expr, more, peek, at, eat, toks, get i() { return i; }, set i(v) { i = v; } };
  }
  const CMP = ["<", ">", "<=", ">=", "==", "!=", "="];
  // a cell: {kind: "def", name, params?, body} | {kind: "expr", body} | {kind: "cmp", op, a, b} | {kind: "empty"}
  function parse(src) {
    if (!src.trim()) return { kind: "empty" };
    const P = Parser(src), T = P.toks;
    // definitions: name = ..., name_1 = ..., f(x, y) = ...
    const eqAt = T.findIndex(t => t.t === "=");
    if (eqAt > 0 && T[0].t === "id" && !RESERVED.has(T[0].v)) {
      let k = 1, name = T[0].v, params = null;
      if (T[k] && T[k].t === "_" && T[k + 1] && (T[k + 1].t === "num" || T[k + 1].t === "id")) { name += "_" + String(T[k + 1].v); k += 2; }
      if (T[k] && T[k].t === "(") {
        params = [];
        k++;
        while (T[k] && T[k].t === "id") { params.push(T[k].v); k++; if (T[k] && T[k].t === ",") k++; else break; }
        if (!T[k] || T[k].t !== ")") params = undefined; else k++;
      }
      if (params !== undefined && k === eqAt) {
        P.i = eqAt + 1;
        const body = P.expr();
        if (P.more()) err(`I didn't expect “${P.peek().t === "id" ? P.peek().v : P.peek().t}” there.`);
        if (params) for (const x of params) if (RESERVED.has(x)) err(`“${x}” is taken by a built-in, pick another letter.`);
        return params ? { kind: "def", name, params, body } : { kind: "def", name, body };
      }
    }
    const a = P.expr();
    if (!P.more()) return { kind: "expr", body: a };
    const op = P.peek().t;
    if (!CMP.includes(op)) err(`I didn't expect “${P.peek().t === "id" ? P.peek().v : op}” there.`);
    P.i = P.i + 1;
    const b = P.expr();
    if (P.more()) err("One comparison per cell, please.");
    return { kind: "cmp", op: op === "=" ? "==" : op, a, b };
  }

  // ---------- evaluation ----------
  function levelOf(t) {
    if (eqT(t, OMEGA)) return Infinity;
    if (!isNat(t)) err("Ω and ψ take a level that's a natural number or ω.");
    const n = natOf(t);
    if (n > 10000n) err("That level is a bit high.");
    return Number(n);
  }
  const FIX = { e: 1n, z: 2n, eta: 3n };
  // ctx: {lookup(name) -> term, call(name, [terms]) -> term}
  function evaluate(node, ctx, locals = {}) {
    tick();
    const ev = n => evaluate(n, ctx, locals);
    switch (node.op) {
      case "num": return nat(node.v);
      case "w": return OMEGA;
      case "O": return Om(levelOf(ev(node.nu)));
      case "+": return add(ev(node.a), ev(node.b));
      case "*": return mul(ev(node.a), ev(node.b));
      case "^": return pow(ev(node.a), ev(node.b));
      case "fix": {
        const a = ev(node.a);
        return node.kind === "G" ? phiList([ONE, ZERO, a]) : phiList([nat(FIX[node.kind]), a]);
      }
      case "phi": {
        const list = node.list.map(x => ({ v: ev(x.v), pos: x.pos ? ev(x.pos) : null }));
        if (!list.some(x => x.pos)) return phiList(list.map(x => x.v));
        const plain = list.filter(x => !x.pos);
        if (plain.length > 1) err("With @ positions, only one argument (the last, position 0) can go without one.");
        return phi(list.map(x => ({ val: x.v, pos: x.pos || ZERO })));
      }
      case "psiB": return psi(levelOf(ev(node.nu)), ev(node.a));
      case "psiM": return madore(ev(node.a));
      case "[]": return fs(ev(node.a), ev(node.n));
      case "dom": return domTerm(dom(ev(node.a)));
      case "max": case "min": {
        const xs = node.list.map(ev);
        return xs.reduce((m, x) => (cmpT(x, m) > 0) === (node.op === "max") ? x : m);
      }
      case "const": return CONST_VAL[node.name]();
      case "var": return node.name in locals ? locals[node.name] : ctx.lookup(node.name);
      case "call": return ctx.call(node.name, node.args.map(ev));
    }
    err("internal: unknown node " + node.op);
  }
  const CONST_VAL = {
    SVO: () => phi([{ pos: OMEGA, val: ONE }]),
    LVO: () => psi(0, pow(Om(1), pow(Om(1), Om(1)))),
    BHO: () => psi(0, Om(2)),
    TFBO: () => psi(0, Om(Infinity)),
  };

  // run a list of cell sources; definitions may come in any order.
  // result per cell: {kind, value?, bool?, name?, error?, ast?}
  function run(sources, opts = {}) {
    const n = opts.budget || 4e6;
    const cells = sources.map(src => { try { return { ast: parse(src) }; } catch (e) { return { error: e.message }; } });
    const defs = new Map();
    cells.forEach((c, k) => {
      if (c.ast && c.ast.kind === "def") {
        if (defs.has(c.ast.name)) c.error = `“${c.ast.name}” is already defined in another cell.`;
        else defs.set(c.ast.name, { cell: k, ast: c.ast });
      }
    });
    const cache = new Map(), busy = new Set();
    const ctx = {
      lookup(name) {
        const d = defs.get(name);
        if (!d) err(`“${name}” isn't defined.`);
        if (d.ast.params) err(`“${name}” is a function: write ${name}(…).`);
        if (cache.has(name)) { const v = cache.get(name); if (v instanceof Error) err(`“${name}” has an error.`); return v; }
        if (busy.has(name)) err(`“${name}” is defined in terms of itself.`);
        busy.add(name);
        try { const v = evaluate(d.ast.body, ctx); cache.set(name, v); return v; }
        catch (e) { if (!busy.has(name)) throw e; cache.set(name, e); throw e; }
        finally { busy.delete(name); }
      },
      call(name, vals) {
        const d = defs.get(name);
        if (!d) err(`There's no function “${name}”.`);
        if (!d.ast.params) err(`“${name}” is a value, not a function.`);
        if (d.ast.params.length !== vals.length) err(`${name} takes ${d.ast.params.length} argument${d.ast.params.length === 1 ? "" : "s"}.`);
        if (busy.size > 200) err("Too much recursion.");
        const locals = {};
        d.ast.params.forEach((p, k) => { locals[p] = vals[k]; });
        const key = "\u0000" + name + "(" + vals.map(tkey).join(",") + ")";
        if (busy.has(key)) err(`${name} calls itself forever.`);
        busy.add(key);
        try { return evaluate(d.ast.body, ctx, locals); } finally { busy.delete(key); }
      },
    };
    return cells.map(c => {
      if (c.error) return { kind: "error", error: c.error, ast: c.ast };
      const a = c.ast;
      budget(n);
      try {
        if (a.kind === "empty") return { kind: "empty", ast: a };
        if (a.kind === "def") {
          if (a.params) return { kind: "fn", name: a.name, ast: a };
          return { kind: "value", name: a.name, value: ctx.lookup(a.name), ast: a };
        }
        if (a.kind === "expr") return { kind: "value", value: evaluate(a.body, ctx), ast: a };
        const x = evaluate(a.a, ctx), y = evaluate(a.b, ctx), s = cmpT(x, y);
        const bool = { "<": s < 0, ">": s > 0, "<=": s <= 0, ">=": s >= 0, "==": s === 0, "!=": s !== 0 }[a.op];
        return { kind: "bool", bool, left: x, right: y, ast: a };
      } catch (e) { return { kind: "error", error: e.message, ast: a }; }
      finally { budget(); }
    });
  }

  // the input as TeX (for the pretty echo)
  function astTex(n) {
    const wrap = (s, need) => need ? `\\left(${s}\\right)` : s;
    const prec = n => ({ "+": 1, "*": 2, "^": 3 })[n.op] || 4;
    const L = n => n === Infinity ? "\\omega" : n;
    switch (n.op) {
      case "num": return String(n.v);
      case "w": return "\\omega";
      case "O": return n.nu.op === "num" && n.nu.v === 1n ? "\\Omega" : `\\Omega_{${astTex(n.nu)}}`;
      case "+": return `${astTex(n.a)} + ${wrap(astTex(n.b), prec(n.b) < 1)}`;
      case "*": return `${wrap(astTex(n.a), prec(n.a) < 2)} \\cdot ${wrap(astTex(n.b), prec(n.b) <= 2)}`;
      case "^": return `${wrap(astTex(n.a), prec(n.a) < 4)}^{${astTex(n.b)}}`;
      case "fix": return `${{ e: "\\varepsilon", z: "\\zeta", eta: "\\eta", G: "\\Gamma" }[n.kind]}_{${astTex(n.a)}}`;
      case "phi": return `\\varphi(${n.list.map(x => x.pos ? `${astTex(x.v)}\\mathbin{@}${astTex(x.pos)}` : astTex(x.v)).join(", ")})`;
      case "psiB": return `\\psi_{${astTex(n.nu)}}(${astTex(n.a)})`;
      case "psiM": return `\\psi(${astTex(n.a)})`;
      case "[]": return `${wrap(astTex(n.a), prec(n.a) < 3)}[${astTex(n.n)}]`;
      case "dom": return `\\operatorname{dom}(${astTex(n.a)})`;
      case "max": case "min": return `\\${n.op}(${n.list.map(astTex).join(", ")})`;
      case "const": return `\\mathrm{${n.name}}`;
      case "var": return texName(n.name);
      case "call": return `${texName(n.name)}(${n.args.map(astTex).join(", ")})`;
    }
    void L;
    return "?";
  }
  const texName = s => { const [a, b] = s.split("_"); const base = a.length > 1 ? `\\mathit{${a}}` : a; return b ? `${base}_{${b}}` : base; };
  const CMP_TEX = { "<": "<", ">": ">", "<=": "\\le", ">=": "\\ge", "==": "=", "!=": "\\ne" };
  function cellTex(ast) {
    if (!ast || ast.kind === "empty") return "";
    if (ast.kind === "def") return `${texName(ast.name)}${ast.params ? `(${ast.params.map(texName).join(", ")})` : ""} = ${astTex(ast.body)}`;
    if (ast.kind === "expr") return astTex(ast.body);
    return `${astTex(ast.a)} ${CMP_TEX[ast.op]} ${astTex(ast.b)}`;
  }
  const domInfo = t => dom(t);

  root.Ord = {
    ZERO, ONE, OMEGA, nat, Om, add, mul, pow, exp, logP, psi, phi, phiList, madore, fs, dom: domInfo, domTerm, cmp: cmpT, eq: eqT,
    isStd, isNat, natOf, countable, nextGood, mkP, tex, text, psiTex, psiText, parse, run, evaluate, cellTex, budget, CONSTS,
    leftSub, isPrincipal, tkey,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
