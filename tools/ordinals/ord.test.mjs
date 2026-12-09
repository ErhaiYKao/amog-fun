// node --test tools/ordinals/ord.test.mjs — the ordinal calculator engine against brute force and known values
import test from "node:test";
import assert from "node:assert/strict";
import "../../public/ordinals/ord.js";
const O = globalThis.Ord;
const big = () => O.budget(Infinity);
const { ZERO, ONE, nat, Om, add, mul, pow, exp, logP, psi, cmp, eq, isStd, text } = O;

const val = src => { const r = O.run([src])[0]; if (r.kind === "error") throw new Error(src + ": " + r.error); return r.kind === "bool" ? r.bool : r.value; };
const same = (a, b) => assert.ok(eq(val(a), val(b)), `${a} should equal ${b}: ${text(val(a))} vs ${text(val(b))}`);
const less = (a, b) => assert.ok(cmp(val(a), val(b)) < 0, `${a} < ${b}`);

// every standard term built from ψ_0, ψ_1, ψ_2, ψ_ω with at most `size` symbols, sorted
function enumerate(size) {
  const LV = [0, 1, 2, Infinity];
  const bySize = [[ZERO]];
  const P = [];
  const all = new Map([[O.tkey(ZERO), ZERO]]);
  for (let s = 1; s <= size; s++) {
    const out = [];
    for (const a of bySize[s - 1] || []) for (const nu of LV) { // ψ_nu(a): one symbol + a
      const p = O.mkP(nu, a), t = [[p, 1n]];
      if (isStd(t)) { out.push(t); P.push({ t, s }); }
    }
    // sums: principal (size k) + term (size s - k), kept in standard order
    for (const { t: p, s: k } of P) if (k < s) for (const b of bySize[s - k] || []) {
      if (!b.length || cmp([[b[0][0], 1n]], p) > 0) continue;
      const t = add(p, b);
      if (isStd(t)) out.push(t);
    }
    const uniq = [];
    for (const t of out) { const key = O.tkey(t); if (!all.has(key)) { all.set(key, t); uniq.push(t); } }
    bySize[s] = uniq;
  }
  return [...all.values()].sort(cmp);
}
big();
const TERMS = enumerate(6);
const good = (b, nu) => { const t = [[O.mkP(nu, b), 1n]]; return isStd(t); };

test("enumeration is a decent sample", () => {
  big();
  assert.ok(TERMS.length > 300, "only " + TERMS.length);
  for (let i = 1; i < TERMS.length; i++) assert.ok(cmp(TERMS[i - 1], TERMS[i]) < 0);
});

test("normalisation: ψ_nu(a) = ψ_nu(least b ≥ a with ψ_nu(b) standard), checked against every enumerated b", () => {
  big();
  let n = 0;
  for (const nu of [0, 1, 2, Infinity]) {
    const ok = TERMS.map(c => good(c, nu));
    let next = TERMS.length; // index of the first good enumerated term at or after i
    const firstGood = new Array(TERMS.length);
    for (let i = TERMS.length - 1; i >= 0; i--) { if (ok[i]) next = i; firstGood[i] = next; }
    TERMS.forEach((a, i) => {
      const b = O.nextGood(nu, a);
      assert.ok(cmp(b, a) >= 0, "≥ a");
      assert.ok(good(b, nu), `ψ_${nu}(${text(b)}) standard`);
      const j = firstGood[i];
      if (j < TERMS.length) assert.ok(cmp(TERMS[j], b) >= 0, `missed ${text(TERMS[j])} for ψ_${nu}(${text(a)}) = ψ_${nu}(${text(b)})`);
      if (!eq(a, b)) n++;
    });
  }
  assert.ok(n > 100, "enough non-standard arguments: " + n);
});

test("ω^x and log are inverse and ω^x is increasing", () => {
  big();
  let prev = null;
  for (const d of TERMS) {
    const e = exp(d);
    assert.ok(isStd(e) && O.isPrincipal(e), "ω^" + text(d));
    assert.ok(eq(logP(e[0][0]), d), "log ω^" + text(d));
    if (prev) assert.ok(cmp(prev, e) < 0, "increasing at " + text(d));
    prev = e;
    if (O.isPrincipal(d) && d.length) assert.ok(eq(exp(logP(d[0][0])), d));
  }
});

test("arithmetic laws on random pairs and triples of enumerated terms", () => {
  big();
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return TERMS[seed % TERMS.length]; };
  for (let k = 0; k < 1500; k++) {
    const a = rnd(), b = rnd(), c = rnd();
    for (const t of [add(a, b), mul(a, b)]) assert.ok(isStd(t));
    assert.ok(eq(add(add(a, b), c), add(a, add(b, c))), "+ assoc");
    assert.ok(eq(mul(mul(a, b), c), mul(a, mul(b, c))), "· assoc");
    assert.ok(eq(mul(a, add(b, c)), add(mul(a, b), mul(a, c))), "left distributive");
    if (cmp(a, b) <= 0) assert.ok(eq(add(a, O.leftSub(a, b)), b), "left subtraction");
    if (a.length && b.length) assert.ok(cmp(add(a, b), a) > 0, "a + b > a");
    if (k < 400) {
      const sa = O.isNat(a) && O.natOf(a) > 50n ? nat(3) : a, sb = O.isNat(b) ? nat(O.natOf(b) % 5n) : b, sc = O.isNat(c) ? nat(O.natOf(c) % 4n) : c;
      assert.ok(eq(pow(sa, add(sb, sc)), mul(pow(sa, sb), pow(sa, sc))), `a^(b+c) for ${text(sa)}, ${text(sb)}, ${text(sc)}`);
      assert.ok(eq(pow(pow(sa, sb), sc), pow(sa, mul(sb, sc))), `(a^b)^c for ${text(sa)}, ${text(sb)}, ${text(sc)}`);
    }
  }
});

test("small arithmetic", () => {
  big();
  same("1 + w", "w"); same("(w+1)*w", "w^2"); same("w*(w+1)", "w^2 + w"); same("2^w", "w"); same("(w+1)^2", "w^2 + w + 1");
  same("(w+2)^3", "w^3 + w^2*2 + w*2 + 2"); same("2^(w+3)", "w*8"); same("w^w^w", "w^(w^w)"); same("3^(w*2)", "w^2");
  same("e_0^2", "w^(e_0*2)"); same("e_0^w", "w^(e_0*w)"); same("w^e_0", "e_0"); same("e_0 + e_0", "e_0*2");
  same("2^3", "8"); same("O + 1 + O", "O*2"); same("w^(O+1)", "O*w"); same("O^O", "w^(O^2)");
  less("e_0", "e_0 + 1"); less("e_0*w", "e_1"); less("O", "O + 1"); less("e_1", "O");
});

test("known values: Veblen, Γ, Buchholz and Madore", () => {
  big();
  same("e_0", "psi_0(O)"); same("e_0", "phi(1, 0)"); same("e_1", "psi_0(O*2)"); same("z_0", "psi_0(O^2)"); same("z_0", "phi(2, 0)");
  same("eta_0", "phi(3, 0)"); same("G_0", "psi_0(O^O)"); same("G_0", "phi(1, 0, 0)"); same("G_1", "phi(1, 0, 1)");
  same("SVO", "psi_0(O^O^w)"); same("SVO", "phi(1@w)"); same("LVO", "psi_0(O^O^O)"); same("LVO", "phi(1@O)");
  same("BHO", "psi_0(O_2)"); same("BHO", "psi_0(psi_1(O_2))"); same("TFBO", "psi_0(O_w)");
  same("psi_0(0)", "1"); same("psi_0(1)", "w"); same("psi_0(w)", "w^w"); same("psi_0(O + 1)", "e_0 * w"); same("psi_0(e_0 + 1)", "e_0");
  same("psi_1(0)", "O"); same("psi_1(1)", "O * w"); same("psi_1(O)", "O^2");
  same("psi(0)", "e_0"); same("psi(1)", "e_1"); same("psi(w)", "e_w"); same("psi(O)", "z_0"); same("psi(O^2)", "eta_0");
  same("psi(O^O)", "G_0"); same("psi(O^O^w)", "SVO"); same("psi(O^O^O)", "LVO"); same("psi(psi_1(O_2))", "BHO"); same("psi(O_2 + 1)", "BHO");
  same("psi(z_0 + 1)", "z_0");
  same("phi(0, e_0 + 1)", "w^(e_0 + 1)"); same("phi_1(w)", "e_w"); same("e_(z_0)", "z_0"); same("e_(z_0 + 1)", "psi_0(O^2 + O)");
  same("e_(z_0*w)", "psi_0(O^2 + O*z_0*w)"); same("z_(G_0 + 2)", "psi_0(O^O + O^2*2)");
});

test("Veblen fixed points", () => {
  big();
  const xs = ["0", "1", "2", "w", "w+1", "e_0", "e_0 + 1", "z_0", "z_0 + 1", "G_0", "G_0 + 1", "phi(1, 1, 0)"];
  for (const a of xs) for (const b of xs) {
    const A = val(a), B = val(b);
    if (!A.length) continue;
    // φ(a, b) is a fixed point of φ(x, ·) for every x < a
    for (const x of xs) if (cmp(val(x), A) < 0) same(`phi(${x}, phi(${a}, ${b}))`, `phi(${a}, ${b})`);
    less(`phi(${a}, ${b})`, `phi(${a}, ${b} + 1)`);
    // Γ's: fixed points of a ↦ φ(a, 0)
    same(`phi(phi(1, 0, ${b}), 0)`, `phi(1, 0, ${b})`);
    same(`phi(1, 0, phi(1, ${a}, ${b}))`, `phi(1, ${a}, ${b})`);
    same(`phi(1, ${a}, phi(2, 0, ${b}))`, `phi(2, 0, ${b})`);
  }
  same("phi(1, 0, 0, 0)", "phi(1@3)"); same("phi(1@w, 0)", "SVO"); less("phi(1, 0, 0, 0, 0, 0, 0)", "SVO");
  same("phi(SVO, 0)", "SVO"); same("phi(G_0 + 1, 0)", "psi_0(O^O + O^(G_0 + 1))"); same("phi(G_0, 1)", "psi_0(O^O + O^G_0)");
  same("phi(G_1, 0)", "G_1"); same("phi(G_0, 0)", "G_0"); same("phi(1, G_0, 0)", "phi(1, G_0, 0)"); less("G_0", "phi(G_0, 1)"); less("phi(1@w, 1)", "phi(1@w, 1@1)");
});

test("fundamental sequences: below α, increasing, and the usual ones", () => {
  big();
  same("e_0[0]", "w"); same("e_0[1]", "w^w"); same("e_0[2]", "w^w^w"); same("w^2[3]", "w*3"); same("w^2*w[2]", "w^2*2"); same("(w+5)[2]", "w+4"); same("w[7]", "7");
  same("O[e_0]", "e_0"); same("O_w[2]", "O_2"); same("psi_0(O_2)[0]", "e_0"); same("psi_0(O_2)[1]", "z_0"); same("psi_0(O_2)[2]", "G_0");
  for (const t of TERMS.slice(0, 900)) {
    const d = O.dom(t);
    if (d.kind === "omega") {
      let prev = null;
      for (let n = 0; n < 4; n++) {
        const x = O.fs(t, nat(n));
        assert.ok(isStd(x) && cmp(x, t) < 0, `${text(t)}[${n}] < ${text(t)}`);
        if (prev && n > 1) assert.ok(cmp(prev, x) < 0, `${text(t)}[${n}] increasing`);
        prev = x;
      }
    } else if (d.kind === "big") {
      for (const eta of [ZERO, ONE, val("w"), val("e_0")]) if (cmp(eta, Om(d.k)) < 0) assert.ok(cmp(O.fs(t, eta), t) < 0, `${text(t)}[${text(eta)}]`);
    }
  }
});

test("printing parses back to the same ordinal", () => {
  big();
  for (const t of TERMS) {
    for (const s of [text(t), O.psiText(t)]) {
      const r = O.run([s])[0];
      assert.equal(r.kind, "value", s + " " + (r.error || ""));
      assert.ok(eq(r.value, t), `${s} read back as ${text(r.value)}`);
    }
  }
  for (const s of ["phi(1,0,0,0)", "phi(2@w, 1@3)", "phi(1@w, 5)", "e_(z_0+1)", "z_(G_0+2)", "phi(e_0, 1, w)", "O^2*w + O*3 + e_0", "psi_1(O_2) + 1", "SVO*2", "LVO^2"]) {
    const t = val(s), back = val(text(t));
    assert.ok(eq(t, back), `${s} → ${text(t)} → ${text(back)}`);
  }
});

test("cells: definitions in any order, functions, comparisons and errors", () => {
  big();
  const r = O.run(["b = a + 1", "a = w^2", "f(x) = phi(x, 0)", "f(f(1)) == phi(e_0, 0)", "a < b", "c", "d = d + 1", "w - 1", "e_0[w]", "phi(O, 0)", "f(1, 2)", "a = 3"]);
  assert.equal(text(r[0].value), "w^2 + 1");
  assert.equal(r[2].kind, "fn");
  assert.equal(r[3].bool, true);
  assert.equal(r[4].bool, true);
  for (const k of [5, 6, 7, 8, 9, 10, 11]) assert.equal(r[k].kind, "error", "cell " + k);
  assert.equal(O.run(["x = 2", "x^w = w"])[1].bool, true);
});

test("two-argument Veblen obeys the classical comparison rule, big arguments included", () => {
  big();
  const pool = ["0", "1", "w", "e_0", "e_0 + 1", "z_0", "e_(z_0 + 1)", "G_0", "G_0 + 1", "phi(G_0, 1)", "phi(G_0 + 1, 0)", "G_1", "phi(1, 1, 0)", "SVO", "SVO + 1", "LVO", "BHO", "BHO * 2"].map(val);
  const phi2 = (a, b) => O.phiList([a, b]);
  let n = 0;
  for (const a of pool) for (const b of pool) {
    const x = phi2(a, b);
    assert.ok(cmp(x, a) >= 0 && cmp(x, b) >= 0, "φ(a, b) ≥ a, b");
    for (const c of pool) for (const d of pool) {
      if (++n % 3) continue; // a third of the 100k quadruples is plenty
      const y = phi2(c, d), ca = cmp(a, c);
      // φ(a,b) vs φ(c,d): compare b with φ(c,d) if a < c, b with d if a = c, φ(a,b) with d if a > c
      const want = ca < 0 ? cmp(b, y) : ca === 0 ? cmp(b, d) : cmp(x, d);
      assert.equal(cmp(x, y), want, `φ(${text(a)}, ${text(b)}) vs φ(${text(c)}, ${text(d)})`);
    }
  }
});
