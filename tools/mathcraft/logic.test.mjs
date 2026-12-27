// node --test tools/mathcraft/logic.test.mjs — reference proofs replay, the engine refuses unsound moves, every
// block reachable by random play is true whenever its workshop's hypotheses are, and the shop has no dead ends
import test from "node:test";
import assert from "node:assert/strict";
import "../../public/mathcraft/logic.js";
import "../../public/mathcraft/quests.js";
const L = globalThis.MathcraftLogic, Q = globalThis.MathcraftQuests;

const allDone = i => new Set(Q.QUESTS.slice(0, i).map(q => q.id));
const fresh = i => L.start(Q.QUESTS[i], Q.machinesFor(i, allDone(i)));
const idx = id => Q.QUESTS.findIndex(q => q.id === id);
const rw = (g, path, m, dir = "lr", at = "", b = 0) => L.step(g, { op: "rw", at, b, path, m, dir });
const everything = () => Q.playMachines(allDone(Q.QUESTS.length));
const bench = (g, at = "") => L.ctxAt(g, at).bench.map(b => L.show(b.s));
// the quests that must be finished before q opens, all the way back
const prev = q => q.after || (() => { const ch = Q.QUESTS.filter(x => x.world === q.world), k = ch.indexOf(q); return k > 0 ? [ch[k - 1].id] : []; })();
const before = (q, out = new Set()) => { for (const id of prev(q)) if (!out.has(id)) { out.add(id); before(Q.QUESTS[idx(id)], out); } return out; };

test("parse and show round-trip", () => {
  for (const s of ["0", "S(0)", "a+b", "(a+b)+c", "a+(b+c)", "S(a+S(b))+0", "(a+b)+c = a+(b+c)", "a·b+c", "a·(b+c)", "(a·b)·c", "a·(b·c)", "(a+b)·c = a·c+b·c",
    "P", "P → Q", "P → (Q → P)", "(P → Q) → R", "a = b → b = a", "¬P", "¬¬P → P", "¬P → Q", "¬(P → ¬Q)", "¬(a = b)", "¬P ∧ Q", "¬⊥",
    "P ↔ Q", "P ∧ Q ↔ Q ∧ P", "(P → Q) ↔ (¬Q → ¬P)", "P → (Q ↔ R)", "¬(P ↔ Q)", "(P ↔ Q) ∧ R", "a = b ↔ b = a",
    "a^b", "a^b·c", "(a·b)^c", "a^(b+c) = a^b·a^c", "(a^b)^c", "a^(b^c)", "S(a)^S(b)"]) assert.equal(L.show(L.parse(s)), s);
  assert.equal(L.show(L.parse("P<->Q")), "P ↔ Q");
  // sets (#33): capitals where a set is wanted are sets, not statements
  for (const t of ["x ∈ A", "A ⊆ B", "A ∪ B = B ∪ A", "x ∈ (A ∩ B) ∪ C", "x ∈ A ∖ (B ∪ C)", "x ∈ ∅", "¬(x ∈ A)", "x ∉ A ∪ B", "¬(x ∉ A)", "x ∈ A ∧ x ∉ B", "(∀x. x ∈ A ↔ x ∈ B) → A = B", "¬(A ⊆ B)"]) assert.equal(L.show(L.parse(t)), t);
  assert.equal(L.show(L.parse("x in A cup B and A subset B \\ C")), "x ∈ A ∪ B ∧ A ⊆ B ∖ C");
  assert.equal(L.show(L.parse("x notin empty")), "x ∉ ∅");
  assert.deepEqual(L.parse("P=Q"), ["=", ["s", "P"], ["s", "Q"]], "= between capitals is between sets");
  for (const bad of ["A ∈ B", "S(A)+0 = 0", "x ∈ (P→Q)"]) assert.throws(() => L.parse(bad), bad);
  assert.equal(L.show(L.parse("P -> Q iff not Q -> not P")), "(P → Q) ↔ (¬Q → ¬P)", "↔ binds loosest");
  assert.equal(L.show(L.parse("a^b^c")), "a^(b^c)", "^ groups to the right");
  assert.equal(L.show(L.parse("2^2")), "2^2");
  assert.equal(L.show(L.parse("a+b+c")), "(a+b)+c");
  assert.equal(L.show(L.parse("a*b*c")), "(a·b)·c");
  assert.equal(L.show(L.parse("a+b*c")), "a+b·c");
  assert.equal(L.show(L.parse("2+1")), "2+1", "a numeral stays a numeral");
  assert.equal(L.show(L.parse("S(1)+0")), "S(1)+0");
  assert.equal(L.show(L.parse("P->Q->R")), "P → (Q → R)", "→ groups to the right");
  for (const bad of ["", "a+", "S a", "(a", "a)", "a=b=c", "21", "P+a", "S(P)", "a=Q", "a->b", "P->a", "a*P", "?", "P<->Q<->R", "a<->b", "P^a", "a^"]) assert.throws(() => L.parse(bad), bad);
});

test("every quest's reference proof replays to done, using only earlier quests and the machines it says it needs", () => {
  Q.QUESTS.forEach((q, i) => {
    const g = L.replay(q, Q.machinesFor(i, allDone(i)), q.proof, Q.PIN);
    assert.ok(L.closeAll(g).root.done, q.id);
    assert.ok(Q.par(q) >= 1 && Q.par(q) <= 17, q.id + " par");
    for (let k = 0; k < q.proof.length; k++) assert.ok(!L.replay(q, Q.machinesFor(i, allDone(i)), q.proof.slice(0, k), Q.PIN).root.done, q.id + " done early");
    // `needs` is exactly the shop machines the proof uses that no quest on the way here asked for
    const pre = [...before(q)].map(id => Q.QUESTS[idx(id)]), owned = new Set([...pre, q].flatMap(x => x.needs || []));
    const used = new Set(q.proof.flatMap(s => [Q.TACTICS.includes(s.op) ? s.op : null, s.m]).filter(m => m && Q.gate(m)));
    for (const m of used) assert.ok(owned.has(m), `${q.id} uses ${m}, which no quest on the way to it lists in needs`);
    for (const id of q.needs || []) assert.ok(used.has(id), `${q.id} lists ${id} but doesn't use it`);
    // it only uses theorems that are finished by the time it opens, unless it says so (Amog's shortcuts in logic)
    for (const m of new Set(q.proof.map(s => s.m).filter(m => m && idx(m) >= 0))) assert.ok(idx(m) < i, `${q.id} uses ${m}, listed after it`);
    // and whatever it needs is on sale by the time it opens
    const done = Object.fromEntries(pre.map(x => [x.id, 1]));
    assert.ok(Q.isOpen(q, done), q.id + " opens once what comes before it is done");
    for (const id of q.needs || []) assert.ok(Q.onSale(id, done), `${id} not on sale when ${q.id} opens`);
  });
});

test("a quest cannot use itself or later quests, or quests not yet finished", () => {
  const i = idx("comm"), own = fresh(i);
  L.step(own, { op: "refl", at: "", t: "a+b" });
  for (const m of ["comm", "assoc"]) assert.throws(() => rw(own, [1], m), /don't have/);
  const g = L.start(Q.QUESTS[i], Q.machinesFor(i, new Set()));
  L.step(g, { op: "refl", at: "", t: "a" });
  assert.throws(() => rw(g, [1], "zadd", "rl"), /don't have/);
});

test("the induction hypothesis is a fact about one number, not a machine", () => {
  const g = fresh(idx("zadd"));
  L.step(g, { op: "induct", at: "", v: "a" });
  L.step(g, { op: "refl", at: "s", t: "0+S(a)" });
  // 0+S(a) is not literally 0+a, so the hypothesis must not fit (a slot would match)
  assert.throws(() => rw(g, [1], "h0", "lr", "s"), /doesn't fit/);
  // and the base workshop has no hypothesis at all
  L.step(g, { op: "refl", at: "b", t: "0+0" });
  assert.throws(() => rw(g, [1], "h0", "lr", "b"), /no such hypothesis/);
  assert.throws(() => L.step(g, { op: "hyp", at: "b", i: 0 }));
  // a block made from the hypothesis is tagged with it
  L.step(g, { op: "hyp", at: "s", i: 0 });
  assert.deepEqual(L.ctxAt(g, "s").bench[1].deps, [0]);
  assert.ok(!g.root.done);
});

test("induction is refused where it would be unsound, and takes what is held about its letter back into the goal", () => {
  // holding a = b, a is not arbitrary: inducting on a proves a = b → b = a instead (airetho)
  const h = L.start({ goal: "b=a", given: ["a=b"] }, everything());
  L.step(h, { op: "hyp", at: "", i: 0 });
  L.step(h, { op: "refl", at: "", t: "b" });
  L.step(h, { op: "induct", at: "", v: "a" });
  assert.equal(L.show(L.ctxAt(h, "b").goal), "0 = b → b = 0");
  assert.deepEqual(L.ctxAt(h, "b").hyps, []);
  assert.deepEqual(bench(h, "b"), ["b = b"], "the block made from a = b is put away, the general one stays");
  assert.equal(L.show(L.ctxAt(h, "s").hyps[0]), "a = b → b = a");
  assert.throws(() => L.step(L.start(Q.QUESTS[idx("zadd")], Q.machinesFor(idx("zadd"), allDone(4), new Set(["add0", "addS"]))), { op: "induct", at: "", v: "a" }), { message: "You don’t have the Induction machine yet." });
  const g = fresh(idx("comm"));
  assert.throws(() => L.step(g, { op: "induct", at: "", v: "z" }), /isn't in the goal/);
  assert.throws(() => L.step(g, { op: "induct", at: "", v: "" }), /small letter/);
  L.step(g, { op: "induct", at: "", v: "b" });
  assert.throws(() => L.step(g, { op: "induct", at: "", v: "a" }), /already split/);
  // inside the step, the hypothesis mentions a: inducting on a takes it back into the goal
  L.step(g, { op: "induct", at: "s", v: "a" });
  assert.equal(L.show(L.ctxAt(g, "ss").goal), "S(a)+b = b+S(a) → S(a)+S(b) = S(b)+S(a)");
  assert.equal(L.ctxAt(g, "ss").hyps.length, 1);
  // the base case has no hypothesis: a nested induction on a is fine there
  L.step(g, { op: "induct", at: "b", v: "a" });
  assert.equal(L.show(L.ctxAt(g, "bs").goal), "S(a)+0 = 0+S(a)");
  assert.equal(L.show(L.ctxAt(g, "bs").hyps[0]), "a+0 = 0+a");
  assert.throws(() => L.step(L.start({ goal: "P->P" }, everything()), { op: "induct", at: "", v: "P" }), /small letter/);
});

test("other refusals", () => {
  const g = fresh(idx("zz"));
  assert.throws(() => L.step(g, { op: "refl", at: "", t: "a" }), /no number called a/);
  assert.throws(() => L.step(g, { op: "refl", at: "", t: "0=0" }), /not an equation/);
  assert.throws(() => L.step(fresh(idx("pid")), { op: "refl", at: "", t: "P" }), /not an equation/);
  L.step(g, { op: "refl", at: "", t: "0+0" });
  assert.throws(() => rw(g, [], "add0"), /pick a part/);
  assert.throws(() => rw(g, [1, 0], "add0"), /doesn't fit/);
  assert.throws(() => L.step(g, { op: "rw", at: "", b: 3, path: [1], m: "add0", dir: "lr" }), /no such block/);
  assert.throws(() => L.step(g, { op: "stamp", at: "", m: "add0" }), /needs inputs/);
  assert.equal(g.steps.length, 1, "refused steps are not recorded");
});

test("symmetry and transitivity work as rules once crafted", () => {
  const i = idx("zadd"), g = fresh(i);
  L.step(g, { op: "refl", at: "", t: "0+0" });
  rw(g, [1], "add0");                                                            // 0+0 = 0
  L.step(g, { op: "dup", at: "", b: 0 });
  L.step(g, { op: "rule", at: "", b: 1, m: "sym" });                             // 0 = 0+0
  assert.equal(L.show(g.root.bench[1].s), "0 = 0+0");
  L.step(g, { op: "rule", at: "", b: 0, m: "trans", others: [1] });              // 0+0 = 0+0, and both inputs are used up
  assert.deepEqual(bench(g), ["0+0 = 0+0"]);
  assert.throws(() => L.step(g, { op: "rule", at: "", b: 0, m: "trans", others: [0] }));
  assert.equal(L.count(g.steps), 5, "dup counts: rules use blocks up, so a copy is worth a step");
  assert.ok(L.options(g, "", 0, []).every(o => o.rule.id !== "sym"), "sym on t = t changes nothing, so it isn't offered");
  rw(g, [1], "add0");
  assert.ok(L.options(g, "", 0, []).some(o => o.rule.id === "sym"), "rules are offered on the whole block");
  assert.ok(L.options(g, "", 0, [1]).every(o => !o.rule), "and not on a part");
  assert.deepEqual(L.fits(g, "", "sym"), [{ b: 0, path: [] }]);
});

test("make puts a machine's statement on the bench with its slots filled", () => {
  const i = idx("comm"), g = fresh(i);
  L.step(g, { op: "make", at: "", m: "zadd", fill: { a: "S(b)+a" } });
  assert.equal(L.show(g.root.bench[0].s), "0+(S(b)+a) = S(b)+a");
  L.step(g, { op: "make", at: "", m: "addS", fill: { a: "b", b: "a" } });       // simultaneous, not one after the other
  assert.equal(L.show(g.root.bench[1].s), "b+S(a) = S(b+a)");
  assert.throws(() => L.step(g, { op: "make", at: "", m: "addS", fill: { a: "b" } }), /give a term for b/);
  assert.throws(() => L.step(g, { op: "make", at: "", m: "zadd", fill: { a: "z" } }), /nothing called z/);
  assert.throws(() => L.step(g, { op: "make", at: "", m: "sym", fill: {} }), /give a term for a/);
  assert.throws(() => L.step(L.start({ goal: "b=a", given: ["a=b"] }, [L.questMachine({ id: "r", name: "r", given: ["a=b"], goal: "b=a" })]), { op: "make", at: "", m: "r", fill: {} }), /rule/);
  assert.throws(() => L.step(g, { op: "make", at: "", m: "comm", fill: { a: "a", b: "b" } }), /don't have/);
  L.step(g, { op: "induct", at: "", v: "b" });
  assert.throws(() => L.step(g, { op: "make", at: "s", m: "h0", fill: {} }), /as it is/);
  assert.equal(L.count(g.steps), 3);
});

test("fits finds where a machine does something, leaving out fits-anywhere moves", () => {
  const g = fresh(idx("zz"));
  L.step(g, { op: "refl", at: "", t: "0+0" });
  assert.deepEqual(L.fits(g, "", "add0"), [{ b: 0, path: [0] }, { b: 0, path: [1] }]);
  assert.deepEqual(L.fits(g, "", "addS"), []);
  const o = L.options(g, "", 0, [1]).filter(x => x.step.m === "add0");
  assert.deepEqual(o.map(x => !!x.loose), [false, true]);
});

test("a direction that leaves a slot open asks for the term", () => {
  const g = fresh(idx("mcomm"));
  L.step(g, { op: "refl", at: "", t: "a*0" });
  rw(g, [1], "mul0");                                                            // a·0 = 0
  assert.throws(() => rw(g, [1], "mz", "rl"), /needs a term for a/);
  assert.throws(() => L.step(g, { op: "rw", at: "", b: 0, path: [1], m: "mz", dir: "rl", fill: { a: "P" } }), /nothing called P|number for a/);
  assert.throws(() => L.step(g, { op: "rw", at: "", b: 0, path: [1], m: "mz", dir: "rl", fill: { a: "z" } }), /nothing called z/);
  L.step(g, { op: "rw", at: "", b: 0, path: [1], m: "mz", dir: "rl", fill: { a: "b+a" } });
  assert.equal(L.show(g.root.bench[0].s), "a·0 = 0·(b+a)");
  // the scanner offers it, with a guess for the open slot that the page lets the player change
  const zeros = L.options(g, "", 0, [0, 1]).filter(o => o.open);
  assert.ok(zeros.some(o => o.step.m === "mz" && o.step.fill.a === "a"), "0 → 0·a is offered on a 0, with a guessed a");
  assert.ok(zeros.some(o => o.step.m === "mul0"), "and 0 → a·0");
  const mz = zeros.find(o => o.step.m === "mz").step;                            // the 0 in a·0, left side
  assert.equal(L.show(L.preview(g, { ...mz, fill: { a: "b" } })), "a·(0·b) = 0·(b+a)");
  assert.throws(() => L.preview(g, { ...mz, fill: { a: "z" } }), /nothing called z/);
});

test("propositions: Assume, Modus ponens and their limits", () => {
  const all = allDone(Q.QUESTS.length);
  const g = L.start({ goal: "(P->Q)->(P->Q)" }, Q.playMachines(all));
  assert.throws(() => L.step(L.start({ goal: "P->P" }, Q.playMachines(all, new Set(["add0"]))), { op: "assume", at: "" }), /don't have/);
  assert.throws(() => L.step(L.start({ goal: "a+b=b+a" }, everything()), { op: "assume", at: "" }), /A → B/);
  assert.throws(() => L.step(fresh(idx("comm")), { op: "assume", at: "" }), /don't have/, "addition doesn't see Assume");
  L.step(g, { op: "assume", at: "" });
  assert.throws(() => L.step(g, { op: "assume", at: "" }), /already split/);
  assert.equal(L.show(L.ctxAt(g, "a").goal), "P → Q");
  assert.deepEqual(bench(g, "a"), ["P → Q"], "the assumption is already on the bench");
  L.step(g, { op: "assume", at: "a" });
  assert.deepEqual(L.ctxAt(g, "aa").hyps.map(L.show), ["P → Q", "P"]);
  assert.deepEqual(bench(g, "aa"), ["P → Q", "P"], "and the bench comes along into a nested workshop");
  assert.deepEqual(L.ctxAt(g, "aa").bench.map(b => b.deps), [[0], [1]]);
  // the order matters: the implication first
  assert.throws(() => L.step(g, { op: "rule", at: "aa", b: 1, m: "mp", others: [0] }), /don't fit/);
  // a hypothesis that isn't an equation can't rewrite, and equalities don't rewrite statements
  assert.throws(() => L.step(g, { op: "rw", at: "aa", b: 0, path: [0], m: "h1", dir: "lr" }), /isn't an equality/);
  assert.throws(() => L.step(g, { op: "rw", at: "aa", b: 0, path: [0], m: "add0", dir: "rl" }), /rewrite numbers/);
  assert.ok(L.options(g, "aa", 0, [0]).every(o => o.free || g.machines.find(m => m.id === o.step.m).stmt[0] === "↔"), "only translations and ↔ rewrites on a statement part");
  L.step(g, { op: "rule", at: "aa", b: 0, m: "mp", others: [1] });
  assert.deepEqual(bench(g, "aa"), ["Q"], "modus ponens uses up both inputs");
  assert.deepEqual(L.ctxAt(g, "aa").bench[0].deps, [0, 1]);
  assert.ok(L.closeAll(g).root.done);
  // a block from inside a workshop never reaches the outer bench
  assert.deepEqual(g.root.bench, []);
  // a proved statement is a machine whose capital slots take statements and whose small ones take numbers
  const h = L.start({ goal: "a+b=b+a" }, [...Q.playMachines(all)]);
  L.step(h, { op: "make", at: "", m: "pk", fill: { P: "a+b=b+a", Q: "a=a" } });
  assert.equal(L.show(h.root.bench[0].s), "a+b = b+a → (a = a → a+b = b+a)");
  assert.throws(() => L.step(h, { op: "make", at: "", m: "pk", fill: { P: "a", Q: "a=a" } }), /stands for a statement/);
  assert.throws(() => L.step(h, { op: "make", at: "", m: "comm", fill: { a: "a=a", b: "b" } }), /number for a/);
  // equalities still rewrite numbers inside a statement
  L.step(h, { op: "rw", at: "", b: 0, path: [0, 0], m: "comm", dir: "lr" });
  assert.equal(L.show(h.root.bench[0].s), "b+a = b+a → (a = a → a+b = b+a)");
});

test("the bench comes along when a workshop splits, with 0 for the variable in a base case", () => {
  const g = fresh(idx("comm"));
  L.step(g, { op: "refl", at: "", t: "a+b" });
  L.step(g, { op: "rw", at: "", b: 0, path: [1], m: "zadd", dir: "rl" });             // a+b = 0+(a+b)
  L.step(g, { op: "induct", at: "", v: "b" });
  assert.deepEqual(bench(g, "b"), ["a+0 = 0+(a+0)"]);
  assert.deepEqual(bench(g, "s"), ["a+b = 0+(a+b)"]);
});

test("a proved implication is a rule: hypotheses in, consequent out", () => {
  const show = m => (m.premises ? m.premises.map(L.show).join(", ") + " gives " + L.show(m.concl) : L.show(m.stmt));
  const by = id => Q.playMachines(allDone(Q.QUESTS.length)).find(m => m.id === id);
  assert.equal(show(by("pchain")), "P → Q, Q → R gives P → R", "takes: the hypotheses as the theorem states them");
  assert.equal(show(by("pk")), "P gives Q → P");
  assert.equal(show(by("pswap")), "P → (Q → R) gives Q → (P → R)", "not a disguised double modus ponens");
  assert.equal(show(by("landi")), "P, Q gives P ∧ Q", "without takes, every arrow is a hypothesis");
  assert.equal(show(by("le")), "P gives P ∨ Q", "a definition is not an arrow to split at");
  assert.equal(show(by("sym")), "a = b gives b = a");
  assert.equal(show(by("comm")), "a+b = b+a", "equations stay equality machines");
  assert.equal(L.show(by("pchain").stmt), "(P → Q) → ((Q → R) → (P → R))", "and the implication can still be stamped whole");
  assert.equal(show(by("trans")), "a = b, b = c gives a = c");
  assert.equal(L.show(by("sym").stmt), "a = b → b = a", "Symmetry is an implication between equations (airetho)");
  // three-block rules are offered by the scanner
  const h = L.start({ goal: "(P->R)->((Q->R)->(P|Q->R))" }, everything());
  for (const at of ["", "a", "aa"]) L.step(h, { op: "assume", at });
  assert.ok(L.options(h, "aaa", 0, []).some(o => o.rule.id === "lore" && o.others.length === 2));
});

test("definitions: ∨, ∧ and ⊤ unfold, fold back, and are seen through one way", () => {
  const t = L.parse, sh = x => L.show(x);
  assert.equal(sh(L.unfold(t("P|Q"))), "¬P → Q");
  assert.equal(sh(L.unfold(t("P&Q"))), "¬(P → ¬Q)");
  assert.equal(sh(L.unfold(t("true"))), "¬⊥");
  assert.deepEqual(L.folds(t("(P->(Q->false))->false")).map(sh), ["P ∧ Q"]);
  assert.deepEqual(L.folds(t("~~P")).map(sh), ["P ∨ ⊥"], "¬¬P is also P ∨ ⊥");
  assert.deepEqual(L.folds(t("false->false")).map(sh), ["⊤"]);
  assert.ok(L.sameDef(t("P|~P"), t("~P->~P")) && !L.sameDef(t("P|Q"), t("Q|P")));
  const all = everything();
  // modus ponens takes P ∨ Q as ¬P → Q ...
  const g = L.start({ goal: "(P|Q)->((P->false)->Q)" }, all);
  L.step(g, { op: "assume", at: "" }); L.step(g, { op: "assume", at: "a" });
  L.step(g, { op: "rule", at: "aa", b: 0, m: "mp", others: [1] });
  assert.ok(L.closeAll(g).root.done);
  // ... but a machine about ∨ doesn't take ¬P → Q until it is folded (free)
  const h = L.start({ goal: "((P->false)->Q)->(P->R)->(Q->R)->R" }, all);
  for (const at of ["", "a", "aa"]) L.step(h, { op: "assume", at });
  assert.throws(() => L.step(h, { op: "rule", at: "aaa", b: 1, m: "lore", others: [2, 0] }), /don't fit/);
  L.step(h, { op: "unfold", at: "aaa", b: 0, path: [], as: "∨" });
  assert.equal(bench(h, "aaa")[0], "P ∨ Q");
  assert.throws(() => L.step(h, { op: "unfold", at: "aaa", b: 1, path: [], as: "∧" }), /isn't the definition/);
  L.step(h, { op: "rule", at: "aaa", b: 1, m: "lore", others: [2, 0] });
  assert.ok(L.closeAll(h).root.done);
  assert.equal(L.count(h.steps), 4, "folding is free");
  // Assume sees through a goal, and a goal is reached up to definitions
  const k = L.start({ goal: "P|(P->false)" }, all);
  L.step(k, { op: "assume", at: "" });
  assert.ok(L.closeAll(k).root.done, "excluded middle by unfolding");
  // ⊥ gives anything you name, but only from an actual ⊥
  const e = L.start({ goal: "P->Q" }, all);
  L.step(e, { op: "assume", at: "" });
  assert.throws(() => L.step(e, { op: "rule", at: "a", b: 0, m: "lefq", fill: { P: "Q" } }), /don't fit/);
  assert.ok(!L.holds(L.parse("P->Q"), { P: true, Q: false }) && L.holds(L.parse("(P|Q)&~false"), { P: false, Q: true }));
});

test("Apply works backwards; Lemma crafts a statement mid-proof; the Goal lever rewrites the goal", () => {
  const all = everything();
  const g = L.start({ goal: "P&Q->P" }, all);
  L.step(g, { op: "assume", at: "" });
  assert.throws(() => L.step(g, { op: "apply", at: "a", b: 0 }), /not in the goal/);
  const ways = L.applies(g, "a");
  assert.ok(ways.some(w => w.step.m === "dne" && L.show(w.goals[0]) === "¬¬P"));
  assert.ok(ways.some(w => w.step.m === "mp" && w.open), "modus ponens backwards needs its P");
  L.step(g, { op: "apply", at: "a", m: "dne" });
  assert.equal(L.show(L.ctxAt(g, "a1").goal), "¬¬P");
  assert.throws(() => L.step(g, { op: "apply", at: "a", m: "dne" }), /already split/);
  L.step(g, { op: "assume", at: "a1" });
  L.step(g, { op: "apply", at: "a1a", b: 0 });                                    // P ∧ Q read as ¬(P → ¬Q)
  assert.equal(L.show(L.ctxAt(g, "a1a1").goal), "P → ¬Q");
  assert.deepEqual(bench(g, "a1a1"), ["¬P"], "the applied block is used up");
  L.step(g, { op: "assume", at: "a1a1" }); L.step(g, { op: "assume", at: "a1a1a" });
  L.step(g, { op: "rule", at: "a1a1aa", b: 0, m: "mp", others: [1] });
  assert.ok(L.closeAll(g).root.done);
  // a rule with several premises leaves a goal for each
  const h = L.start({ goal: "P->(Q->P&Q)" }, all);
  L.step(h, { op: "assume", at: "" }); L.step(h, { op: "assume", at: "a" });
  L.step(h, { op: "apply", at: "aa", m: "landi" });
  assert.deepEqual(L.subs(L.ctxAt(h, "aa")).map(x => x[0] + ": " + L.show(x[1].goal)), ["1: P", "2: Q"]);
  assert.ok(L.closeAll(h).root.done, "both already on the carried bench");
  // a lemma: its own workshop, then the old goal holding it
  const k = L.start(Q.QUESTS[idx("comm")], Q.machinesFor(idx("comm"), allDone(idx("comm")), new Set(["add0", "addS", "induct"])));
  assert.throws(() => L.step(k, { op: "have", at: "", s: "a+0=a" }), /don't have/);
  const m = L.start(Q.QUESTS[idx("comm")], all);
  assert.throws(() => L.step(m, { op: "have", at: "", s: "z=z" }), /nothing called z/);
  L.step(m, { op: "refl", at: "", t: "b" });
  L.step(m, { op: "have", at: "", s: "0+a=a" });
  assert.deepEqual(bench(m, "l"), ["b = b"]);
  assert.deepEqual(bench(m, "c"), ["b = b", "0+a = a"]);
  assert.deepEqual(L.ctxAt(m, "c").bench[1].deps, [0]);
  L.step(m, { op: "make", at: "l", m: "zadd", fill: { a: "a" } });
  L.closeAll(m);
  assert.ok(!m.root.done && L.ctxAt(m, "l").done);
  // the goal lever
  const r = L.start(Q.QUESTS[idx("comm")], all);
  L.step(r, { op: "rwg", at: "", path: [1], m: "comm", dir: "lr" });
  assert.equal(L.show(r.root.goal), "a+b = a+b");
  L.step(r, { op: "refl", at: "", t: "a+b" });
  assert.ok(L.closeAll(r).root.done);
  assert.throws(() => L.step(L.start({ goal: "P->P" }, all), { op: "rwg", at: "", path: [0], m: "comm", dir: "lr" }), /rewrite numbers|no such part/);
});

test("nothing finishes by itself: a free qed step uses a block that is the goal", () => {
  const g = fresh(idx("zz"));
  L.step(g, { op: "refl", at: "", t: "0+0" });
  L.step(g, { op: "rw", at: "", b: 0, path: [1], m: "add0", dir: "lr" });
  assert.ok(!g.root.done, "the goal is on the bench, but the player hasn't said so");
  L.step(g, { op: "refl", at: "", t: "0" });
  assert.throws(() => L.step(g, { op: "qed", at: "", b: 1 }), /isn't the goal/);
  L.step(g, { op: "qed", at: "", b: 0 });
  assert.ok(g.root.done);
  assert.equal(L.count(g.steps), 3, "qed is free");
  assert.throws(() => L.step(g, { op: "qed", at: "", b: 0 }), /already done/);
  // up to definitions, and not on a split workshop
  const h = L.start({ goal: "P->P|Q" }, everything());
  L.step(h, { op: "assume", at: "" });
  assert.throws(() => L.step(h, { op: "qed", at: "", b: 0 }), /split/);
  L.step(h, { op: "assume", at: "a" });
  L.step(h, { op: "rule", at: "aa", b: 1, m: "mp", others: [0] });
  L.step(h, { op: "rule", at: "aa", b: 0, m: "lefq", fill: { P: "Q" } });
  L.step(h, { op: "qed", at: "aa", b: 0 });
  assert.ok(h.root.done, "a split workshop is done when its parts are");
  // old step lists get their qed steps back
  const q = Q.QUESTS[idx("oz")], bare = q.proof.filter(s => s.op !== "qed");
  assert.ok(bare.length < q.proof.length && !L.replay(q, everything(), bare, Q.PIN).root.done);
  assert.deepEqual(L.withQed(q, everything(), bare, Q.PIN), q.proof);
  assert.deepEqual(L.withQed(q, everything(), q.proof, Q.PIN), q.proof, "and keeps the ones it has");
});

test("the goal can be scanned, translated and rewritten", () => {
  const g = L.start({ goal: "P|Q->Q|P" }, everything());
  const o = L.options(g, "", "g", [0]);
  assert.deepEqual(o.filter(x => !x.loose).map(x => x.step.op + " " + L.show(x.result)), ["rwg Q ∨ P → Q ∨ P", "unfoldg (¬P → Q) → Q ∨ P"], "rewrites with a ↔, then translations (by definition, last: airetho)");
  L.step(g, o.find(x => x.step.op === "unfoldg").step);
  L.step(g, { op: "unfoldg", at: "", path: [1] });
  assert.equal(L.show(g.root.goal), "(¬P → Q) → (¬Q → P)");
  L.step(g, { op: "unfoldg", at: "", path: [0], as: "∨" });
  assert.equal(L.show(g.root.goal), "P ∨ Q → (¬Q → P)");
  assert.throws(() => L.step(g, { op: "unfoldg", at: "", path: [0, 0] }), /only ∧, ∨, ↔, ⊤, ∃, ≤, <, ∣, ⊆, .* and numerals unfold/);
  assert.equal(L.count(g.steps), 0);
  const r = L.start(Q.QUESTS[idx("comm")], everything());
  assert.ok(L.options(r, "", "g", [1]).some(x => x.step.op === "rwg" && x.step.m === "comm"), "rewrites on a part of the goal");
  assert.ok(L.options(r, "", "g", []).every(x => !x.rule), "and no rules");
  L.step(r, { op: "induct", at: "", v: "b" });
  assert.deepEqual(L.options(r, "", "g", [1]), [], "a split workshop's goal is fixed");
});

test("Contradiction: assume the opposite, reach ⊥, in one step", () => {
  const g = L.start({ goal: "P&Q->P" }, everything());
  L.step(g, { op: "assume", at: "" });
  L.step(g, { op: "byc", at: "a" });
  assert.equal(L.show(L.ctxAt(g, "ax").goal), "⊥");
  assert.deepEqual(bench(g, "ax"), ["P ∧ Q", "¬P"]);
  L.step(g, { op: "apply", at: "ax", b: 0 });
  L.step(g, { op: "assume", at: "ax1" }); L.step(g, { op: "assume", at: "ax1a" });
  L.step(g, { op: "rule", at: "ax1aa", b: 0, m: "mp", others: [1] });
  assert.ok(L.closeAll(g).root.done);
  assert.equal(L.count(g.steps), Q.par(Q.QUESTS[idx("landl")]) - 1, "one step, where Apply Double negation + Assume is two (airetho)");
  const p = L.start({ goal: "((P->false)->false)->(P->false)" }, Q.playMachines(allDone(Q.QUESTS.length), undefined, ["prop", "any"]));
  assert.throws(() => L.step(p, { op: "byc", at: "" }), /don't have/);
  const noDne = L.start({ goal: "P" }, [{ id: "byc", name: "Contradiction" }]);
  assert.throws(() => L.step(noDne, { op: "byc", at: "" }), /needs Double negation/);
});

test("follow: the next step of Amog's proof from where the player stands, one workshop at a time", () => {
  const all = allDone(Q.QUESTS.length);
  // taking the advice, in whatever order the workshops are visited, finishes everything in par
  for (const [q, ms] of [...Q.QUESTS.map((q, i) => [q, Q.machinesFor(i, all)]), ...Q.BOUNTIES.map(b => [b, Q.playMachines(all, undefined, b.worlds)])]) {
    for (const pick of [ws => ws[0], ws => ws[ws.length - 1]]) {
      const g = L.start(q, ms, Q.PIN);
      for (let n = 0; !g.root.done; n++) {
        assert.ok(n < 60, q.id);
        const at = pick(L.shops(g).filter(x => !x.c.kids && !x.c.done)).at, st = L.follow(g, at, q.proof, ms);
        assert.ok(st, `${q.id}: no advice in "${at}"`);
        L.step(g, st);
      }
      assert.equal(L.count(g.steps), Q.par(q), q.id);
    }
  }
  // the first induction: Amog rewrites the goal now, and a block made on the side doesn't lose the thread
  const i = idx("zadd"), q = Q.QUESTS[i], ms = Q.machinesFor(i, all), g = L.start(q, ms, Q.PIN);
  assert.equal(L.follow(g, "", q.proof, ms).op, "induct");
  L.step(g, { op: "induct", at: "", v: "a" });
  assert.equal(L.follow(g, "", q.proof, ms), null, "a split workshop has no step of its own");
  assert.deepEqual(bench(g, "s"), ["0+a = a"], "the induction hypothesis starts on the bench, pinned");
  assert.deepEqual(L.follow(g, "s", q.proof, ms), { op: "rwg", at: "s", path: [0], m: "addS", dir: "lr" });
  L.step(g, { op: "refl", at: "s", t: "0" });
  assert.equal(L.follow(g, "s", q.proof, ms).op, "rwg", "an extra block changes nothing");
  L.step(g, { op: "rwg", at: "s", path: [0], m: "addS", dir: "lr" });
  assert.deepEqual(L.follow(g, "s", q.proof, ms), { op: "rwg", at: "s", path: [0, 0], m: "h0", dir: "lr" });
  L.step(g, { op: "rwg", at: "s", path: [0, 0], m: "b0", dir: "lr" });       // the pinned block does what the held fact does
  assert.equal(L.show(L.ctxAt(g, "s").goal), "S(a) = S(a)");
  assert.deepEqual(L.follow(g, "s", q.proof, ms), { op: "reflg", at: "s" });
  L.step(g, { op: "reflg", at: "s" });
  assert.equal(L.follow(g, "s", q.proof, ms), null, "nothing left to do there");
  assert.equal(L.follow(g, "b", q.proof, ms).op, "rwg");
  // another route (induction on the other letter) is not Amog's: no advice rather than wrong advice
  const j = idx("comm"), h = L.start(Q.QUESTS[j], Q.machinesFor(j, all), Q.PIN);
  L.step(h, { op: "induct", at: "", v: "a" });
  assert.equal(L.follow(h, "s", Q.QUESTS[j].proof, Q.machinesFor(j, all)), null);
  assert.equal(L.follow(h, "zz", Q.QUESTS[j].proof, Q.machinesFor(j, all)), null);
});

test("↔ is a definition the and-machines see through, and a proved ↔ rewrites statements", () => {
  const show = t => L.show(t), g = L.start({ goal: "(P<->Q)->(Q<->P)" }, everything());
  assert.equal(show(L.unfold(L.parse("P<->Q"))), "(P → Q) ∧ (Q → P)");
  assert.deepEqual(L.folds(L.parse("(P->Q)&(Q->P)")).map(show), ["P ↔ Q"]);
  assert.deepEqual(L.folds(L.parse("(P->Q)&(Q->R)")), []);
  assert.ok(L.sameDef(L.parse("P<->Q"), L.parse("(P->Q)&(Q->P)")) && !L.sameDef(L.parse("P<->Q"), L.parse("Q<->P")));
  for (const env of [{ P: true, Q: true }, { P: true, Q: false }, { P: false, Q: false }]) assert.equal(L.holds(L.parse("P<->Q"), env), env.P === env.Q);
  L.step(g, { op: "assume", at: "" });
  // And: left / right take a ↔ apart, And: make puts one together; Assume still works on it (airetho)
  L.step(g, { op: "dup", at: "a", b: 0 });
  L.step(g, { op: "rule", at: "a", b: 0, m: "landr" });
  L.step(g, { op: "rule", at: "a", b: 1, m: "landl" });
  assert.deepEqual(bench(g, "a"), ["Q → P", "P → Q"]);
  L.step(g, { op: "rule", at: "a", b: 0, m: "landi", others: [1] });
  assert.deepEqual(bench(g, "a"), ["(Q → P) ∧ (P → Q)"]);
  L.step(g, { op: "qed", at: "a", b: 0 });
  assert.ok(g.root.done, "a ↔ goal is reached up to its definition");
  const h = L.start({ goal: "P<->P" }, everything());
  L.step(h, { op: "assume", at: "" });
  assert.equal(show(L.ctxAt(h, "a").goal), "⊥", "Assume reads P ↔ P all the way down to an implication");
  // rewriting: a part, the whole block, backwards, with slots to fill, and only statements
  const r = L.start({ goal: "P&Q->R" }, everything());
  L.step(r, { op: "make", at: "", m: "pid", fill: { P: "P&Q" } });                       // P ∧ Q → P ∧ Q
  L.step(r, { op: "rw", at: "", b: 0, path: [0], m: "iac", dir: "lr" });
  assert.deepEqual(bench(r), ["Q ∧ P → P ∧ Q"]);
  L.step(r, { op: "rw", at: "", b: 0, path: [], m: "icur", dir: "lr" });
  assert.deepEqual(bench(r), ["Q → (P → P ∧ Q)"], "the whole block is a statement too");
  L.step(r, { op: "rw", at: "", b: 0, path: [1, 0], m: "idn", dir: "rl" });
  assert.deepEqual(bench(r), ["Q → (¬¬P → P ∧ Q)"]);
  assert.throws(() => L.step(r, { op: "rw", at: "", b: 0, path: [0], m: "iac", dir: "lr" }), /doesn't fit/);
  assert.throws(() => L.step(r, { op: "rw", at: "", b: 0, path: [0], m: "iat", dir: "lr" }), /doesn't fit/);
  assert.throws(() => L.step(r, { op: "rw", at: "", b: 0, path: [], m: "add0", dir: "lr" }), /pick a part/);
  const n = L.start({ goal: "a+0=a->P" }, everything());
  L.step(n, { op: "make", at: "", m: "pid", fill: { P: "a+0=a" } });
  assert.throws(() => L.step(n, { op: "rw", at: "", b: 0, path: [0, 0], m: "idn", dir: "rl" }), /statements, not numbers/);
  L.step(n, { op: "rw", at: "", b: 0, path: [0], m: "idn", dir: "rl" });                 // an equation is a statement
  assert.deepEqual(bench(n), ["¬¬(a+0 = a) → a+0 = a"]);
  // the scanner offers them on statement parts, and a ↔ you hold only fits what it literally says
  assert.ok(L.options(r, "", 0, [1, 1]).some(o => o.step.m === "iac" && show(o.result) === "Q → (¬¬P → Q ∧ P)"));
  assert.ok(L.options(r, "", 0, []).some(o => o.step.op === "rw" && o.step.m === "icur") && L.options(r, "", 0, []).some(o => o.rule), "whole block: rewrites and rules");
  const k = L.start({ goal: "(P<->Q)->(P&R->Q&R)" }, everything());
  L.step(k, { op: "assume", at: "" }); L.step(k, { op: "assume", at: "a" });
  L.step(k, { op: "rw", at: "aa", b: 1, path: [0], m: "h0", dir: "lr" });
  assert.deepEqual(L.ctxAt(k, "aa").bench.map(b => [show(b.s), b.deps.join()]), [["P ↔ Q", "0"], ["Q ∧ R", "0,1"]]);
  assert.throws(() => L.step(k, { op: "rw", at: "aa", b: 1, path: [1], m: "h0", dir: "lr" }), /doesn't fit/);
  // a ↔ theorem is a machine with a lever, not a rule, and it can be stamped
  assert.deepEqual(Object.keys(L.questMachine(Q.QUESTS[idx("idn")])).sort(), ["id", "name", "stmt"]);
});

test("Cases takes a block apart: ∧ and ↔ into two blocks, ∨ into two workshops", () => {
  const g = L.start({ goal: "P&(Q|R)->(P&Q)|(P&R)" }, everything());
  L.step(g, { op: "assume", at: "" });
  assert.throws(() => L.step(L.start({ goal: "P&Q->P" }, everything().filter(m => m.id !== "cases")), { op: "cases", at: "", b: 0 }), /no such block|don't have/);
  L.step(g, { op: "cases", at: "a", b: 0 });
  assert.deepEqual(L.ctxAt(g, "a").bench.map(b => [L.show(b.s), b.deps.join()]), [["P", "0"], ["Q ∨ R", "0"]]);
  assert.throws(() => L.step(g, { op: "cases", at: "a", b: 0 }), /takes apart/);
  L.step(g, { op: "cases", at: "a", b: 1 });
  assert.deepEqual(L.shops(g).filter(x => !x.c.kids).map(x => [x.at, L.show(x.c.goal), x.c.hyps.map(L.show).join(", "), bench(g, x.at).join(", ")]),
    [["ap", "(P ∧ Q) ∨ (P ∧ R)", "P ∧ (Q ∨ R), Q", "P, Q"], ["aq", "(P ∧ Q) ∨ (P ∧ R)", "P ∧ (Q ∨ R), R", "P, R"]]);
  assert.throws(() => L.step(g, { op: "cases", at: "a", b: 1 }), /already split/);
  assert.equal(L.count(g.steps), 3);
  const h = L.start({ goal: "(P<->Q)->(Q->P)" }, everything());
  L.step(h, { op: "assume", at: "" }); L.step(h, { op: "cases", at: "a", b: 0 });
  assert.deepEqual(bench(h, "a"), ["P → Q", "Q → P"]);
  // an implication that happens to be the definition of an ∨ has to be folded first
  const k = L.start({ goal: "(not P->Q)->Q|P" }, everything());
  L.step(k, { op: "assume", at: "" });
  assert.throws(() => L.step(k, { op: "cases", at: "a", b: 0 }), /takes apart/);
});

test("powers", () => {
  assert.equal(L.value(L.parse("2^(1+2)*3"), {}), 24n);
  assert.equal(L.value(L.parse("0^0"), {}), 1n, "the empty product, as Power zero says");
  assert.ok(L.holds(L.parse("(a^b)^c=a^(b*c)"), { a: 3, b: 2, c: 4 }) && !L.holds(L.parse("a^b=b^a"), { a: 2, b: 3 }));
  assert.throws(() => L.value(L.parse("a^(a^a)"), { a: 9 }), /too big/);
  const g = L.start({ goal: "a^2=a*a" }, everything());
  L.step(g, { op: "refl", at: "", t: "a^2" });
  rw(g, [1], "powS"); rw(g, [1, 0], "powS"); rw(g, [1, 0, 0], "pow0");
  assert.deepEqual(bench(g), ["a^2 = (1·a)·a"]);
});

test("numerals are definitions: 2 is S(1), seen through by S(…) patterns, folded and unfolded for free", () => {
  const show = L.show;
  assert.equal(show(L.unfold(L.parse("2"))), "S(1)");
  assert.equal(show(L.unfold(L.parse("1"))), "S(0)");
  assert.deepEqual(L.folds(L.parse("S(0)")).map(show), ["1"]);
  assert.deepEqual(L.folds(L.parse("S(3)")).map(show), ["4"]);
  assert.deepEqual(L.folds(L.parse("S(a)")), []);
  assert.ok(L.sameDef(L.parse("2+2=4"), L.parse("S(S(0))+S(1)=S(S(S(S(0))))")) && !L.same(L.parse("1"), L.parse("S(0)")));
  assert.equal(L.value(L.parse("3*2+1"), {}), 7n);
  // a machine about S(b) takes a numeral; a machine about 1 doesn't take S(0) until it is folded
  const g = L.start({ goal: "a*2=a+a" }, everything());
  L.step(g, { op: "refl", at: "", t: "a*2" });
  rw(g, [1], "mulS");
  assert.deepEqual(bench(g), ["a·2 = a·1+a"]);
  rw(g, [1, 0], "t1");
  assert.deepEqual(bench(g), ["a·2 = a+a"], "Times one is about the numeral 1");
  const h = L.start({ goal: "a*S(0)=a" }, everything());
  L.step(h, { op: "refl", at: "", t: "a*S(0)" });
  assert.throws(() => rw(h, [1], "t1"), /doesn't fit/);
  assert.ok(L.options(h, "", 0, [1, 1]).some(o => o.free && o.step.as === "#" && show(o.result) === "a·S(0) = a·1"), "the scanner offers the fold");
  L.step(h, { op: "unfold", at: "", b: 0, path: [1, 1], as: "#" });
  rw(h, [1], "t1");
  L.step(h, { op: "unfold", at: "", b: 0, path: [0, 1], as: "#" });
  L.step(h, { op: "unfold", at: "", b: 0, path: [0, 1] });
  assert.deepEqual(bench(h), ["a·S(0) = a"]);
  assert.equal(L.count(h.steps), 2, "translating is free");
  assert.ok(L.closeAll(h).root.done);
  assert.throws(() => L.step(h, { op: "unfold", at: "", b: 0, path: [1] }), /numerals unfold/);
});

test("Amog's proof is the natural one; where a trick is shorter it is kept as the best known", () => {
  const all = allDone(Q.QUESTS.length);
  const shorts = Q.QUESTS.filter(q => q.short);
  const stamps = {
    zz: ["add0"], oneone: ["addS"], zadd: ["add0", "addS"], sadd: ["add0", "addS"],
    comm: ["add0", "addS"], assoc: ["add0", "addS"], qa: ["add0"], qex: ["add0"],
    ole: ["add0"], ozero: ["zadd"], mz: ["mul0", "mulS"], ms: ["mul0", "mulS"],
    mcomm: ["mul0", "mulS"], massoc: ["mul0", "mulS"], p1: ["pow0", "powS"],
    ppow: ["pow0", "powS"], dself: ["t1"], dzero: ["mul0"],
  };
  assert.deepEqual(shorts.filter(q => !Object.hasOwn(stamps, q.id)).map(q => q.id), ["lnn", "lcp", "lre", "lk", "lpeirce", "iaa", "ioid", "iaid", "sn10", "sn01", "snself", "oadd", "onil", "oltt", "mdist", "done", "dzr", "dsum"]);
  // stamping saves a step wherever refl is followed by one rewrite (airetho): those are best known, never the par
  for (const [id, machines] of Object.entries(stamps)) {
    const made = Q.QUESTS[idx(id)].short.proof.filter(s => s.op === "make");
    assert.deepEqual(made.map(s => s.m), machines, id);
    if (machines.length === 2) assert.deepEqual(made.map(s => s.at), ["b", "s"], id);
  }
  assert.equal(L.count(Q.QUESTS[idx("p1")].short.proof), 5, "airetho's 1^a = 1 in five");
  assert.equal(Q.par(Q.QUESTS[idx("lcp")]), 3, "Contrapositive: two Assumes and Chain (airetho)");
  for (const q of shorts) {
    const g = L.replay(q, Q.machinesFor(idx(q.id), all), q.short.proof, Q.PIN);
    assert.ok(g.root.done && L.count(q.short.proof) < Q.par(q), q.id);
    assert.ok(q.short.hint && !/[.]$/.test(q.short.hint), "the hint completes Amog's sentence");
  }
  for (const q of Q.QUESTS) assert.ok(q.hint && q.intro, q.id);
  // the natural proofs use the one-step tactics, bought where they are introduced
  assert.deepEqual(Q.QUESTS.find(q => q.id === "lore").needs, ["byc"]);
  assert.deepEqual(Q.QUESTS.find(q => q.id === "la").needs, ["cases"]);
  assert.ok(Q.onSale("cases", { lore: 1 }) && !Q.onSale("cases", { landr: 1 }) && Q.onSale("byc", { landr: 1 }));
  // the shop look-ahead goes by the quests actually finished, not by how many (Contrapositive arrived mid-world)
  const d = Object.fromEntries(Q.QUESTS.filter(q => q.id !== "lcp").map(q => [q.id, 99]));
  const owned = new Set(Q.GATES.map(m => m.id).filter(id => id !== "have"));
  assert.equal(Q.canBuy("have", d, owned), "", "one quest left and plenty of ∎");
});

test("quantifiers: bound letters, substitution without capture, predicates as slots", () => {
  const show = L.show, P = L.parse;
  assert.ok(L.same(P("forall a. R(a,c)"), P("forall b. R(b,c)")) && !L.same(P("forall a. R(a,c)"), P("forall c. R(c,c)")), "the same up to bound names");
  assert.deepEqual([...L.vars(P("forall a. R(a,b) & exists b. Q(b)"))].sort(), ["Q", "R", "b"], "only the free ones");
  assert.deepEqual(L.preds(P("forall a. R(a,b) & Q(b)")), { R: 2, Q: 1 });
  assert.equal(show(L.subst(P("exists b. R(a,b)"), { a: P("b") })), "∃c. R(b, c)", "the bound b steps aside");
  assert.equal(show(L.subst(P("forall a. R(a,b)"), { a: P("0"), b: P("S(c)") })), "∀a. R(a, S(c))", "a bound letter is not replaced");
  assert.equal(show(L.unfold(P("exists a. P(a)"))), "¬(∀a. ¬P(a))");
  assert.deepEqual(L.folds(P("not forall a. not P(a)")).map(show), ["∃a. P(a)"]);
  assert.ok(L.sameDef(P("exists a. not P(a)"), P("not forall b. not not P(b)")));
  assert.deepEqual(L.paths(P("forall a. R(a,S(b))")), [[0], [0, 0], [0, 1], [0, 1, 0]], "paths count the body and the arguments, not the bound letter or the predicate's name");
  assert.deepEqual(L.boundAt(P("P -> forall a. exists b. R(a,b)"), [1, 0, 0, 1]), ["a", "b"]);
  // a predicate under its quantifier takes any statement about the bound number
  const m = L.match(P("forall a. P(a) & Q(a)"), P("forall x. x+0=x & c=c"), {}, true);
  assert.equal(show(L.subst(P("(forall a. P(a)) & (forall c. Q(c))"), m)), "(∀a. a+0 = a) ∧ (∀a. c = c)", "and putting it back never captures: the bound c stepped aside for the free one");
  assert.equal(L.match(P("forall a. P(a) & P(0)"), P("forall x. x+0=x & 0+0=0"), {}, true) && "fits", "fits", "P(0) is checked against what P was found to be");
  assert.equal(L.match(P("forall a. P(a) & P(0)"), P("forall x. x+0=x & 0+0=1"), {}, true), null);
  assert.equal(L.match(P("forall a. forall b. R(a,b)"), P("forall x. forall y. y=x"), {}, true).R.lam.join(), "x,y");
  assert.equal(L.match(P("forall a. R(a,a)"), P("forall x. x=x"), {}, true), null, "R(a, a) doesn't say which x is which");
  assert.equal(L.match(P("forall a. forall b. Q(a)"), P("forall x. forall y. x=y"), {}, true), null, "Q(a) can't take y along: it would leave its quantifier");
  assert.equal(L.match(P("forall a. forall b. Q(a)"), P("forall x. forall y. x=c"), {}, true).Q.lam.join(), "x");
  // a slot may not take something bound out of its quantifier
  const leak = L.machine({ id: "leak", name: "leak", premises: ["forall a. P(a)->Q"], concl: "(exists a. P(a))->Q" });
  const g = L.start({ goal: "(forall x. x=0->x=x)->P" }, [...everything(), leak]);
  L.step(g, { op: "assume", at: "" });
  assert.throws(() => L.step(g, { op: "rule", at: "a", b: 0, m: "leak" }), /don't fit/);
  const ok = L.start({ goal: "(forall x. x=0->c=c)->P" }, [...everything(), leak]);
  L.step(ok, { op: "assume", at: "" }); L.step(ok, { op: "rule", at: "a", b: 0, m: "leak" });
  assert.deepEqual(bench(ok, "a"), ["(∃a. a = 0) → c = c"]);
  // a fact held about one a says nothing about the a of a ∀
  const h = L.start({ goal: "a=0->((forall a. R(a,a))->forall a. R(a,0))" }, everything());
  L.step(h, { op: "assume", at: "" }); L.step(h, { op: "assume", at: "a" });
  assert.throws(() => L.step(h, { op: "rw", at: "aa", b: 1, path: [0, 1], m: "h0", dir: "lr" }), /bound by a quantifier/);
  // but a machine with slots rewrites under a quantifier, and may be told a term that mentions the bound letter
  const r = L.start({ goal: "(forall a. a+0=0+a)->P" }, everything());
  L.step(r, { op: "assume", at: "" });
  L.step(r, { op: "rw", at: "a", b: 0, path: [0, 0], m: "add0", dir: "lr" });
  assert.deepEqual(bench(r, "a"), ["∀a. a = 0+a"]);
  L.step(r, { op: "rw", at: "a", b: 0, path: [0, 1, 0], m: "mul0", dir: "rl", fill: { a: "a" } });
  assert.deepEqual(bench(r, "a"), ["∀a. a = a·0+a"]);
  assert.throws(() => L.step(r, { op: "rw", at: "a", b: 0, path: [0, 1, 0, 1], m: "mul0", dir: "rl", fill: { a: "z" } }), /nothing called z/);
});

test("the four quantifier tactics, and what they refuse", () => {
  const all = everything();
  // Fix: the number must be arbitrary
  const f = L.start({ goal: "R(a,b)->forall a. R(a,b)" }, all);
  L.step(f, { op: "assume", at: "" });
  assert.throws(() => L.step(f, { op: "fix", at: "a", v: "a" }), /already speaks about a/);
  assert.throws(() => L.step(f, { op: "fix", at: "a", v: "b" }), /already speaks about b/);
  L.step(f, { op: "fix", at: "a" });
  assert.equal(L.show(L.ctxAt(f, "af").goal), "R(c, b)", "a fresh letter when the bound one is taken");
  assert.ok(!L.closeAll(f).root.done, "and the false statement stays unproved");
  assert.throws(() => L.step(L.start({ goal: "P->Q" }, all), { op: "fix", at: "" }), /form ∀a/);
  assert.throws(() => L.step(L.start({ goal: "forall a. P(a)" }, all.filter(m => m.id !== "fix")), { op: "fix", at: "" }), /don't have/);
  // two workshops may each fix their own a
  const two = L.start({ goal: "(forall a. P(a)&Q(a))->(forall a. P(a))&(forall a. Q(a))" }, all);
  for (const st of [{ op: "assume", at: "" }, { op: "apply", at: "a", m: "landi" }, { op: "fix", at: "a1" }, { op: "fix", at: "a2" }]) L.step(two, st);
  assert.deepEqual(["a1f", "a2f"].map(w => L.show(L.ctxAt(two, w).goal)), ["P(a)", "Q(a)"]);
  // Specialise: any number in play, and nothing gets captured
  const s = L.start({ goal: "(forall a. exists b. R(a,b))->(Q(b)->exists b. R(b,b))" }, all);
  L.step(s, { op: "assume", at: "" }); L.step(s, { op: "assume", at: "a" });
  assert.throws(() => L.step(s, { op: "spec", at: "aa", b: 1, t: "0" }), /form ∀a/);
  assert.throws(() => L.step(s, { op: "spec", at: "aa", b: 0, t: "z" }), /nothing called z/);
  assert.throws(() => L.step(s, { op: "spec", at: "aa", b: 0, t: "P" }), /number/);
  L.step(s, { op: "spec", at: "aa", b: 0, t: "b" });
  assert.deepEqual(bench(s, "aa"), ["∃c. R(b, c)", "Q(b)"]);
  assert.ok(!L.closeAll(s).root.done);
  // Witness and Take a witness
  const w = L.start({ goal: "(exists a. R(a,b))->R(b,b)" }, all);
  L.step(w, { op: "assume", at: "" });
  assert.throws(() => L.step(w, { op: "obtain", at: "a", b: 0, v: "b" }), /new here/);
  assert.throws(() => L.step(w, { op: "witness", at: "a", t: "b" }), /form ∃a/);
  L.step(w, { op: "obtain", at: "a", b: 0 });
  assert.deepEqual([L.show(L.ctxAt(w, "ao").goal), L.ctxAt(w, "ao").hyps.map(L.show).join("; "), bench(w, "ao").join()], ["R(b, b)", "∃a. R(a, b); R(a, b)", "R(a, b)"]);
  assert.deepEqual(L.ctxAt(w, "ao").bench[0].deps, [1], "what the witness satisfies is held, not proved");
  assert.ok(!L.closeAll(w).root.done);
  const e = L.start({ goal: "exists a. a+a=a" }, all);
  L.step(e, { op: "witness", at: "", t: "0" });
  assert.equal(L.show(L.ctxAt(e, "w").goal), "0+0 = 0");
  // the definition still works by hand: Assume reads ∃ as ¬∀¬
  const d = L.start({ goal: "exists a. a+a=a" }, all);
  L.step(d, { op: "assume", at: "" });
  assert.deepEqual([L.show(L.ctxAt(d, "a").goal), bench(d, "a").join()], ["⊥", "∀a. ¬(a+a = a)"]);
  // induction inside a Fix, and substituting 0 under a quantifier
  const z = L.start({ goal: "forall a. a=0|exists b. a=S(b)" }, all);
  L.step(z, { op: "fix", at: "" }); L.step(z, { op: "induct", at: "f", v: "a" });
  assert.deepEqual(["fb", "fs"].map(x => L.show(L.ctxAt(z, x).goal)), ["0 = 0 ∨ (∃b. 0 = S(b))", "S(a) = 0 ∨ (∃b. S(a) = S(b))"]);
  // a theorem ∀a. … is a machine about any a (airetho): stamped for a number, or whole as before
  const zm = L.questMachine({ id: "zz9", goal: "forall a. a=0|exists b. a=S(b)" });
  assert.equal(L.show(zm.stmt), "a = 0 ∨ (∃b. a = S(b))");
  const u = L.start({ goal: "c=0|exists b. c=S(b)" }, [...all, zm]);
  L.step(u, { op: "make", at: "", m: "zz9", fill: { a: "c" } });
  L.step(u, { op: "make", at: "", m: "zz9", fill: {} });
  assert.deepEqual(bench(u, ""), ["c = 0 ∨ (∃b. c = S(b))", "∀a. a = 0 ∨ (∃b. a = S(b))"]);
  // a machine this quest frees is off in it, so a replay is the same quest (airetho: Witness in There is one)
  assert.ok(!Q.machinesFor(idx("qex"), allDone(Q.QUESTS.length), new Set(["witness", "fix", "spec", "assume"])).some(m => m.id === "witness"));
  assert.ok(Q.machinesFor(idx("qw"), allDone(Q.QUESTS.length), new Set(["witness", "fix", "spec", "assume"])).some(m => m.id === "witness"));
  // truth in the integers mod 5, where quantifiers can be checked
  assert.ok(L.holds(L.parse("forall a. exists b. a+b=0"), {}, 5) && !L.holds(L.parse("exists a. forall b. a*b=1"), {}, 5));
  assert.ok(L.holds(L.parse("(forall a. P(a))->P(3)"), { P: x => x !== 2 }, 5) && !L.holds(L.parse("forall a. P(a)"), { P: x => x !== 2 }, 5));
  assert.throws(() => L.holds(L.parse("forall a. a=a"), {}), /finite model/);
});

test("divisibility: a ∣ b is ∃c. a·c = b, read by Witness and Take a witness, true to ℕ and to the integers mod 5", () => {
  const P = L.parse, show = L.show;
  assert.equal(show(P("a divides b*c")), "a ∣ b·c");
  assert.equal(show(L.unfold(P("a divides b"))), "∃c. a·c = b");
  assert.equal(show(L.unfold(P("c divides a"))), "∃d. c·d = a", "the bound letter is one neither side uses");
  for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) assert.equal(L.holds(L.unfold(P("a divides b")), { a, b }, 5), L.holds(P("a divides b"), { a, b }, 5), "the definition is true to the model");
  assert.deepEqual(L.folds(P("exists d. a*d=b")).map(show), ["a ∣ b"]);
  assert.deepEqual(L.folds(P("exists d. a*d=d")), [], "not when the letter is on both sides");
  for (let a = 0; a < 7; a++) for (let b = 0; b < 13; b++) {
    let some = false;
    for (let c = 0; c <= b; c++) if (a * c === b) some = true;
    assert.equal(L.holds(P("a divides b"), { a, b }), some, a + " ∣ " + b);
    let m5 = false;
    for (let c = 0; c < 5; c++) if ((a * c) % 5 === b % 5) m5 = true;
    assert.equal(L.holds(P("a divides b"), { a, b }, 5), m5);
  }
  const all = everything(), g = L.start({ goal: "a divides b -> a divides b*b" }, all, Q.PIN);
  L.step(g, { op: "assume", at: "" });
  L.step(g, { op: "obtain", at: "a", b: 0 });
  assert.deepEqual(bench(g, "ao").slice(-1), ["a·c = b"]);
  L.step(g, { op: "witness", at: "ao", t: "c*b" });
  assert.equal(show(L.ctxAt(g, "aow").goal), "a·(c·b) = b·b");
  assert.throws(() => L.step(L.start({ goal: "a divides b" }, all, Q.PIN), { op: "witness", at: "", t: "z" }), /nothing called z/);
});

test("set-builder: {x | P} is a binder, y ∈ {x | P} is P about y, and ∅ is {x | ⊥}", () => {
  const P = L.parse, show = L.show;
  for (const t of ["{x | x ∈ A}", "y ∈ {x | x ∈ A ∧ P(x)}", "{x | x ∈ A ∨ x ∈ B} = A ∪ B", "y ∈ {x | ∀z. R(x, z)}"]) assert.equal(show(P(t)), t);
  assert.equal(show(P("{x | x in A | x in B}")), "{x | x ∈ A ∨ x ∈ B}", "the first bar is the set's, the next is or");
  assert.throws(() => P("{x | 0}"), /statement/);
  assert.throws(() => P("{A | x in A}"), /small letter/);
  assert.equal(L.sortOf(P("{x | x in A}")), "s");
  assert.ok(L.same(P("{x | x in A}"), P("{y | y in A}")));
  assert.equal(show(L.unfold(P("y in {x | x in A & R(x, y)}"))), "y ∈ A ∧ R(y, y)");
  assert.equal(show(L.subst(P("{x | R(x, y)}"), { y: P("x") })), "{a | R(a, x)}", "never captures");
  assert.deepEqual([...L.vars(P("y in {x | x in A}"))].sort(), ["A", "y"]);
  // the definition is true to the model: every membership of a set-builder agrees with its unfolding, mod 3
  const goals = ["y in {x | x in A & x in B}", "y in {x | x notin A}", "y in {x | false}", "y in {x | x in A -> x in B}", "y in empty"];
  for (const t of goals) for (let A = 0; A < 8; A++) for (let B = 0; B < 8; B++) for (let y = 0; y < 3; y++) {
    const env = { A, B, y };
    assert.equal(L.holds(P(t), env, 3), L.holds(L.unfold(P(t)), env, 3), t);
  }
  assert.ok(L.holds(P("{x | x in A} = A"), { A: 5 }, 3) && L.holds(P("{x | false} = empty"), {}, 3));
});

test("every bounty lives in a world (airetho), and a world it can use", () => {
  const ids = Q.WORLDS.map(w => w[0]);
  for (const b of Q.BOUNTIES) assert.ok(ids.includes(b.home), b.id + " has a home");
  // what a bounty needs is in its world or in a world that one builds on, so it shows where it can be solved
  for (const b of Q.BOUNTIES) for (const id of b.tools) {
    const q = Q.QUESTS.find(x => x.id === id), w = q ? q.world : Q.gate(id).w;
    assert.ok(w === "any" || Q.sees(b.home, w), `${b.id} (in ${b.home}) uses ${id} from ${w}`);
  }
  assert.ok(!Q.GATES.some(g => g.id === "enone"), "nothing in ∅ is a theorem now, not an axiom");
  assert.equal(Q.par(Q.QUESTS[idx("enone")]), 1);
});

test("a world only sees the machines of the worlds it builds on", () => {
  const all = allDone(Q.QUESTS.length), ids = id => Q.machinesFor(idx(id), all).map(m => m.id);
  assert.ok(ids("massoc").includes("comm") && ids("massoc").includes("mul0") && !ids("massoc").includes("assume") && !ids("massoc").includes("pid"));
  assert.ok(ids("pdist").includes("mp") && !ids("pdist").includes("add0") && !ids("pdist").includes("dne"));
  assert.ok(ids("la").includes("mp") && ids("la").includes("pchain") && ids("la").includes("landi") && !ids("la").includes("comm"));
  assert.ok(ids("comm").includes("have") && ids("la").includes("have"), "Lemma works in every world");
  assert.deepEqual(Q.playMachines(all, undefined, ["prop"]).map(m => m.id).filter(id => /^(dne|apply|landi|comm|mp|pk)$/.test(id)).sort(), ["mp", "pk"], "a bounty can be limited to some worlds");
  assert.ok(!ids("assoc").includes("mul0") && !ids("assoc").includes("mp"));
  assert.ok(ids("zadd").includes("sym") && ids("massoc").includes("trans") && !ids("pdist").includes("sym"), "the number worlds get the equality rules");
  assert.ok(ids("trans").includes("assume") && ids("trans").includes("sym") && !ids("trans").includes("add0") && !ids("trans").includes("pid"), "equality: Assume and nothing about addition");
  assert.ok(Q.numeric("eq") && Q.numeric("add") && Q.numeric("mul") && !Q.numeric("prop") && !Q.numeric("logic"));
  assert.equal(everything().length, Q.GATES.length + Q.QUESTS.length + Q.MERGED.length);
  for (const q of Q.QUESTS) for (const id of q.needs || []) assert.ok(Q.sees(q.world, Q.gate(id).w), `${q.id} needs ${id} from a world it can't see`);
});

test("bounties are provable from the finished quests", () => {
  const done = allDone(Q.QUESTS.length);
  for (const b of Q.BOUNTIES) {
    const g = L.replay(b, Q.playMachines(done), b.proof, Q.PIN);
    assert.ok(L.closeAll(g).root.done, b.id);
    for (const blk of g.root.bench) assert.ok(L.holds(blk.s, { a: 3, b: 5, c: 2, d: 7 }), b.id);
  }
  // a bounty is closed until the machines Amog's proof of it uses are there (airetho)
  const by = id => Q.BOUNTIES.find(b => b.id === id), d = ids => Object.fromEntries(ids.map(id => [id, 1]));
  assert.deepEqual(by("b22").tools.sort(), ["add0", "addS"]);
  assert.deepEqual(by("ln").tools.sort(), ["assume", "mp", "pswap"]);
  assert.ok(Q.BOUNTIES.every(b => !Q.bountyOpen(b, {}, new Set())), "none at the start");
  const two = { oneone: 3 };
  assert.ok(!Q.bountyOpen(by("b22"), two, new Set(["add0"])) && Q.bountyOpen(by("b22"), two, new Set(["add0", "addS"])));
  assert.ok(Q.BOUNTIES.every(b => !Q.bountyOpen(b, { refl0: 1, zz: 2, isone: 1 }, new Set(Q.GATES.map(m => m.id)))), "none before 1 + 1 = 2 (airetho)");
  assert.ok(!Q.bountyOpen(by("bswap"), d(["oneone", "comm"]), new Set(["add0", "addS"])) && Q.bountyOpen(by("bswap"), d(["oneone", "comm", "assoc"]), new Set()));
  assert.ok(Q.BOUNTIES.every(b => Q.bountyOpen(b, d(Q.QUESTS.map(q => q.id)), new Set(Q.GATES.map(m => m.id)))));
});

test("owned shop machines gate what a quest can use", () => {
  const ids = (i, owned) => Q.machinesFor(i, allDone(i), new Set(owned)).map(m => m.id);
  assert.deepEqual(ids(1, []), ["refl0"]);
  assert.deepEqual(ids(1, ["add0"]), ["add0", "refl0"]);
  assert.ok(!ids(idx("zadd"), ["add0", "addS"]).includes("induct"));
  assert.ok(ids(idx("zadd"), ["add0", "addS", "induct"]).includes("induct"));
  assert.throws(() => L.replay(Q.QUESTS[1], Q.machinesFor(1, allDone(1), new Set()), Q.QUESTS[1].proof, Q.PIN), /don't have/);
  assert.deepEqual(Q.playMachines(new Set(["refl0", "zz"]), new Set(["add0", "assume"])).map(m => m.id), ["add0", "assume", "refl0", "zz"]);
});

test("quests open in branches and machines go on sale when a quest needs them", () => {
  const done = ids => Object.fromEntries(ids.map(id => [id, 99]));
  const open = d => Q.QUESTS.filter(q => !(q.id in d) && Q.isOpen(q, d)).map(q => q.id);
  assert.deepEqual(open({}), ["refl0"]);
  assert.deepEqual(open(done(["refl0"])), ["zz"]);
  assert.deepEqual(open(done(["refl0", "zz"])), ["isone", "pid"], "the fork: numbers or propositions");
  assert.deepEqual(open(done(["refl0", "zz", "isone"])), ["oneone", "pid"]);
  assert.deepEqual(open(done(["refl0", "zz", "isone", "oneone"])), ["zadd", "pid"], "induction comes after 1 + 1 = 2 (airetho)");
  assert.deepEqual(open(done(["refl0", "zz", "pid"])), ["isone", "sym", "pk"], "equality opens once Assume is known");
  assert.deepEqual(open(done(["refl0", "zz", "pid", "sym"])), ["isone", "trans", "pk"]);
  assert.deepEqual(open(done(Q.QUESTS.filter(q => q.world === "add").map(q => q.id))), ["pid", "mz"]);
  assert.deepEqual(open(done(["refl0", "zz", "pid", "pk"])), ["isone", "sym", "mp"], "Modus ponens is a quest now, between Weakening and Chain");
  assert.deepEqual(open(done(["refl0", "zz", "pid", "pk", "mp", "pchain"])), ["isone", "sym", "pswap", "lnn"], "four ways on");
  const sale = d => Q.SHOP.filter(x => x.gate && Q.onSale(x.id, d)).map(x => x.id);
  assert.deepEqual(sale({}), []);
  assert.deepEqual(sale(done(["refl0"])), ["add0"]);
  assert.deepEqual(sale(done(["refl0", "zz"])), ["add0", "assume"]);
  assert.deepEqual(sale(done(["refl0", "zz", "isone"])), ["add0", "addS", "assume"]);
  assert.deepEqual(sale(done(["refl0", "zz", "isone", "oneone"])), ["add0", "addS", "induct", "assume"]);
  assert.match(Q.canBuy("mul0", done(["refl0", "zz"]), new Set(["add0"])), /not on sale/);
  assert.deepEqual(Q.SHOP.filter(x => x.gate && !x.extra).map(x => x.id).sort(), Q.QUESTS.flatMap(q => (q.needs || []).filter(id => !Q.SHOP.some(x => x.id === id && x.extra))).sort(), "every machine sold is needed by exactly one quest's `needs`");
  assert.deepEqual(Q.SHOP.filter(x => x.gate).map(x => x.id), Q.GATES.map(m => m.id));
  assert.deepEqual([...new Set(Q.QUESTS.map(q => q.world))].sort(), Q.WORLDS.map(w => w[0]).sort());
});

test("payouts", () => {
  assert.equal(Q.earned({ refl0: 1 }), 2 + Q.PAR_BONUS);
  assert.equal(Q.earned({ refl0: 9, b11: 3, nonsense: 1 }), 2 + 1);
  assert.match(Q.canBuy("addS", {}, new Set()), /not on sale/);
  assert.match(Q.canBuy("add0", {}, new Set()), /not on sale/);
  assert.match(Q.canBuy("scanner", { refl0: 9 }, new Set()), /need ∎4 more/);
  // machines are free (airetho): none costs anything, so ∎ only ever goes on upgrades and can't strand a quest
  for (const x of Q.SHOP) assert.equal(x.price > 0, !x.gate, x.id);
  assert.equal(Q.canBuy("add0", { refl0: 9 }, new Set()), "");
  assert.equal(Q.canBuy("autofill", { refl0: 1 }, new Set()), "", "an upgrade is safe to buy at once");
  const d = { refl0: 9, zz: 9 }, own = new Set(["add0"]);
  assert.equal(Q.balance(d, own), 5);
  assert.equal(Q.balance(d, new Set(["add0", "addS", "induct", "assume"])), 5, "owning machines costs nothing");
  assert.match(Q.canBuy("scanner", d, own), /need ∎1 more/);
  // Block press and the Goal lever are everyone's now (airetho): not for sale, and a save that bought them is refunded
  assert.match(Q.canBuy("goalrw", d, own), /no such thing/);
  assert.equal(Q.balance(d, new Set(["add0", "press", "goalrw"])), 5);
  // retired quests and bounties keep paying what they paid
  assert.equal(Q.earned({ pmp: 3 }), 3 + Q.PAR_BONUS);
  assert.equal(Q.earned({ beq: 1 }), 2);
  assert.ok(!Q.BOUNTIES.some(b => b.id === "beq") && !Q.QUESTS.some(q => q.id === "pmp"));
});

test("Modus ponens is Identity with P → Q in its slot", () => {
  const i = idx("mp"), q = Q.QUESTS[i];
  assert.equal(Q.par(q), 1);
  assert.deepEqual(q.proof.filter(s => s.op !== "qed"), [{ op: "make", at: "", m: "pid", fill: { P: "P->Q" } }]);
  assert.ok(!Q.gate("mp") && !Q.SHOP.some(x => x.id === "mp"), "no longer sold");
  const m = Q.machinesFor(idx("pchain"), allDone(idx("pchain"))).find(x => x.id === "mp");
  assert.deepEqual([m.premises.map(L.show), L.show(m.concl), L.show(m.stmt)], [["P → Q", "P"], "Q", "(P → Q) → (P → Q)"], "the theorem is the same machine the shop sold");
  assert.ok(!Q.machinesFor(idx("pchain"), new Set(["refl0", "zz", "pid", "pk"])).some(x => x.id === "mp"), "and has to be crafted first");
});

test("an upgraded machine carries the plain name", () => {
  for (const [id, olds] of Object.entries(Q.SUPERSEDES)) {
    const q = Q.QUESTS.find(x => x.id === id);
    assert.ok(q && !/both ways/.test(q.name), id);
    for (const o of olds) assert.ok(Q.gate(o) || Q.QUESTS.some(x => x.id === o), o);
  }
  assert.ok(![...Q.QUESTS, ...Q.BOUNTIES].some(q => /both ways|Equations turn round/.test(q.name + (q.intro || "") + (q.hint || "") + (q.amog || ""))));
  assert.equal(Q.QUESTS.find(q => q.id === "isym").name, "Symmetry");
  assert.equal(Q.QUESTS.find(q => q.id === "idn").name, "Double negation");
});

test("the shop has no dead ends: whatever is bought, in any order, every quest can still be finished", () => {
  // worst case for the player: no par bonus, no bounties. Random walks over everything that is allowed (doing an open
  // quest, buying anything canBuy lets through), some of them buying as early as they can: none may get stuck.
  const worlds = Q.WORLDS.map(w => Q.QUESTS.filter(q => q.world === w[0])), items = Q.SHOP.map(x => x.id);
  let seed = 2024;
  const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const states = new Set();
  for (let walk = 0; walk < 400; walk++) {
    const prog = worlds.map(() => 0), owned = new Set(), done = {}, greedy = walk % 4;
    for (;;) {
      assert.ok(Q.balance(done, owned) >= 0);
      states.add(prog.join(",") + "|" + [...owned].sort().join(","));
      const quests = worlds.map((qs, w) => [w, qs[prog[w]]]).filter(([, q]) => q && Q.isOpen(q, done) && !Q.missing(q, owned));
      const buys = items.filter(id => !Q.canBuy(id, done, owned));
      if (!quests.length && !buys.length) break;
      // greedy 0: anything; 1: buy whenever possible; 2: upgrades first; 3: quests first
      const pool = greedy === 1 && buys.length ? buys : greedy === 2 && buys.some(id => !Q.gate(id)) ? buys.filter(id => !Q.gate(id)) : greedy === 3 && quests.length ? quests : [...quests, ...buys];
      const pick = pool[rnd(pool.length)];
      if (typeof pick === "string") owned.add(pick); else { done[pick[1].id] = 999; prog[pick[0]]++; }
    }
    assert.ok(worlds.every((qs, w) => prog[w] === qs.length), "stuck at " + prog + " owning " + [...owned].join(","));
    assert.equal(owned.size, items.length, "and everything in the shop is affordable from quests alone");
  }
  assert.ok(states.size > 3000, `${states.size} states`);
});

test("random play only ever makes true statements", () => {
  let seed = 12345;
  const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const sides = t => (t[0] === "=" || t[0] === "≤" || t[0] === "<" ? [t[1], t[2]] : "→∧∨↔".includes(t[0]) ? [...sides(t[1]), ...sides(t[2])] : "∀∃".includes(t[0]) ? sides(t[2]) : []);
  let checked = 0, conditional = 0, quantified = 0;
  // quantifiers and predicates are checked in the integers mod 5: every axiom and induction hold there, and ∀ can
  // try all five numbers (no powers: they mean nothing modulo 5; no successor axioms: S(4) = 0 there)
  const setM = Q.playMachines(allDone(Q.QUESTS.length), undefined, ["add", "mul", "eq", "prop", "logic", "iff", "quant", "set", "any"]);
  const noPow = Q.playMachines(allDone(Q.QUESTS.length), undefined, ["add", "mul", "eq", "prop", "logic", "iff", "quant", "any"]);
  const items = [...Q.QUESTS.map((q, i) => [q, Q.machinesFor(i, allDone(i))]), [{ id: "mix", goal: "(a+b=b+a)->((P->Q)->(a*b=b*a))" }, everything()], [{ id: "mix2", goal: "(P&Q->R)->((P|Q)->((Q->P)->(R|false)))" }, everything()],
    [{ id: "mix3", goal: "(P<->Q|R)->((a^b=b)->((P&Q<->R)|(a*b=a^S(b))))" }, everything()],
    [{ id: "qmix", world: "quant", goal: "(forall a. P(a)->Q(a))->((exists a. P(a))->exists b. Q(b)|R(b,b))" }, noPow],
    [{ id: "qmix2", world: "quant", goal: "(forall a. exists b. a=b+c)->forall a. exists b. S(a)=S(b)+c" }, noPow],
    [{ id: "qmix3", world: "quant", goal: "(forall a. a+b=a)->((exists c. R(c,b))->(forall a. R(a,a)|a*b=0))" }, noPow],
    // traps: each of these is false, and one careless rule away from "proved" (a fixed number that isn't arbitrary, a
    // witness that isn't new, a substitution that captures, a held fact rewriting a bound letter)
    // order is checked in the natural numbers (a ≤ b mod 5 is always true): a mix, and two false goals
    [{ id: "omix", world: "ord", goal: "a<=b->(b<=c->(S(a)<=S(c)|c+a<=b))" }, everything()],
    [{ id: "otrap1", world: "ord", trap: true, goal: "a<=b->b<=a" }, everything()],
    [{ id: "otrap2", world: "ord", trap: true, goal: "a<=b->S(a)<=b" }, everything()],
    [{ id: "otrap3", world: "ord", trap: true, goal: "a<=b->a<b" }, everything()],
    [{ id: "omix2", world: "ord", goal: "a<b->(b<c->(a<c|c<=a))" }, everything()],
    [{ id: "trap1", world: "quant", trap: true, goal: "R(a,b)->forall a. R(a,b)" }, noPow],
    [{ id: "trap2", world: "quant", trap: true, goal: "(exists a. R(a,b))->R(b,b)" }, noPow],
    [{ id: "trap3", world: "quant", trap: true, goal: "(forall a. exists b. R(a,b))->(Q(b)->exists b. R(b,b))" }, noPow],
    [{ id: "trap4", world: "quant", trap: true, goal: "a=0->((forall a. R(a,a))->forall a. R(a,0))" }, noPow],
    // sets (#33) are checked with three elements (mod 3), each set one of the eight subsets
    [{ id: "smix", world: "set", goal: "A subset B -> (x in A -> x in B cup C)" }, setM],
    [{ id: "smix2", world: "set", goal: "(A cap B = A) -> ((x in A minus C) -> (x in B | x in empty))" }, setM],
    [{ id: "smix3", world: "set", goal: "(forall x. x in A <-> x in B) -> (B subset C -> A cup B subset C)" }, setM],
    [{ id: "strap1", world: "set", trap: true, goal: "A subset B -> B subset A" }, setM],
    [{ id: "strap2", world: "set", trap: true, goal: "x in A cup B -> x in A" }, setM],
    [{ id: "strap3", world: "set", trap: true, goal: "x in A -> A subset B cup A minus B" }, setM],
    [{ id: "strap4", world: "set", trap: true, goal: "x in A -> forall x. x in A" }, setM],
    [{ id: "strap5", world: "set", trap: true, goal: "A subset B -> A = B" }, setM],
    [{ id: "smix4", world: "set", goal: "(y in {x | x in A & x notin B}) -> ({x | x in A} subset C -> y in C cup empty)" }, setM],
    [{ id: "strap6", world: "set", trap: true, goal: "y in {x | x in A | x in B} -> y in A" }, setM],
    [{ id: "dmix", world: "ord", goal: "a divides b -> (b divides c -> (a divides c*d | a*b divides 0))" }, everything()],
    [{ id: "dtrap1", world: "ord", trap: true, goal: "a divides b -> b divides a" }, everything()],
    [{ id: "dtrap2", world: "ord", trap: true, goal: "a divides b+c -> a divides b" }, everything()]];
  for (const [q, machines] of items) {
    const mod = q.world === "quant" ? 5 : q.world === "set" ? 3 : undefined, pr = L.preds(L.term(q.goal));
    const letters = [...L.vars(L.term(q.goal))].filter(n => !L.upper(n)).concat(["a", "b", "x"]);
    for (let run = 0; run < (q.trap ? 120 : 30); run++) {
      const g = L.start(q, machines, run % 2 ? Q.PIN : undefined);          // half the runs with pins (round 2)
      for (let move = 0; move < 30; move++) {
        const ws = L.shops(g).filter(x => !x.c.kids), at = ws[rnd(ws.length)].at, c = L.ctxAt(g, at), r = rnd(mod || q.world === "ord" ? 17 : 13);
        const nums = [...g.names].filter(n => !L.upper(n)), num = () => { const k = rnd(nums.length + 2); return k < nums.length ? nums[k] : k === nums.length ? "0" : nums.length ? "S(" + nums[rnd(nums.length)] + ")" : "1"; };
        try { if (rnd(8) === 0 && c.bench.length) L.step(g, { op: "pin", at, b: rnd(c.bench.length) }); } catch (e) {}
        try { if (rnd(8) === 0) L.step(g, { op: "reflg", at }); } catch (e) {}
        try {
          if (r === 0 && nums.length) L.step(g, { op: "induct", at, v: nums[rnd(nums.length)] });
          else if (r === 12) { const o = L.options(g, at, "g", rnd(2) ? [] : [rnd(2)]); L.step(g, o.length && rnd(3) ? o[rnd(o.length)].step : rnd(2) && c.bench.length ? { op: "cases", at, b: rnd(c.bench.length) } : { op: "byc", at }); }
          else if (r === 13 || r === 14) L.step(g, rnd(2) ? { op: "fix", at, ...(rnd(2) ? {} : { v: letters[rnd(letters.length)] }) } : { op: "witness", at, t: num() });
          else if (r >= 15 && c.bench.length) L.step(g, rnd(2) ? { op: "spec", at, b: rnd(c.bench.length), t: num() } : { op: "obtain", at, b: rnd(c.bench.length), ...(rnd(2) ? {} : { v: letters[rnd(letters.length)] }) });
          else if (r === 1) L.step(g, rnd(3) ? { op: "assume", at } : rnd(2) ? { op: "have", at, s: L.show(c.bench.length ? c.bench[rnd(c.bench.length)].s : c.goal) } : (() => { const a = L.applies(g, at); return a.length ? a[rnd(a.length)].step : { op: "assume", at }; })());
          else if (r <= 3 && c.hyps.length) L.step(g, { op: "hyp", at, i: rnd(c.hyps.length) });
          else if (r <= 5 || !c.bench.length) { const ts = sides(c.goal); if (ts.length) L.step(g, { op: "refl", at, t: rnd(3) || !mod ? ts[rnd(ts.length)] : num() }); }
          else {
            const b = rnd(c.bench.length);
            if (L.show(c.bench[b].s).length > 90) { L.step(g, { op: "del", at, b }); continue; }
            const ps = [[], ...L.paths(c.bench[b].s)], o = L.options(g, at, b, ps[rnd(ps.length)]);
            if (o.length) L.step(g, o[rnd(o.length)].step);
          }
        } catch (e) { /* refused moves are fine; unsound ones are what we're hunting */ }
        if (rnd(4) === 0 || q.trap) L.closeAll(g);                            // qed whatever is ready
        const names = [...g.names];
        for (const w of L.shops(g)) for (const blk of [...w.c.bench, ...(w.c.done ? [{ s: w.c.goal, goal: true }] : [])]) for (let k = 0; k < (mod ? 3 : 6); k++) {
          const env = {}, x = rnd(5);
          for (const v of names) {
            if (g.sorts[v] === "s") env[v] = rnd(8);
            else if (!L.upper(v)) env[v] = k < 2 ? x : rnd(5);
            else if (v in pr) { const tbl = Array.from({ length: 25 }, () => rnd(2) === 1); env[v] = (...a) => tbl[a.reduce((h, y) => (h * 5 + y) % 25, 0)]; }
            else env[v] = rnd(2) === 1;
          }
          let ok;
          try { if (!w.c.hyps.every(h => L.holds(h, env, mod))) continue; ok = L.holds(blk.s, env, mod); } catch (e) { continue; }   // a power: too big, or not there modulo 5
          if (w.c.hyps.length) conditional++;
          if (mod) quantified++;
          assert.ok(ok, `${q.id}: false ${blk.goal ? "goal of a finished workshop" : "block"} ${L.show(blk.s)} in workshop "${w.at}" holding ${w.c.hyps.map(L.show).join("; ")} at ${JSON.stringify(env, (key, val) => (typeof val === "function" ? "pred" : val))}`);
          checked++;
        }
      }
    }
  }
  assert.ok(checked > 20000 && conditional > 2000 && quantified > 5000, `${checked} checks, ${conditional} under hypotheses, ${quantified} with quantifiers`);
});

test("successors: the other Peano axioms, seen only where they are true", () => {
  const ids = Q.QUESTS.filter(q => q.world === "peano").map(q => q.id);
  assert.deepEqual(ids, ["sn10", "sn01", "sn21", "snself", "scancel", "szsum"]);
  // true of the natural numbers, false mod 5 (S(4) = 0): so no world checked mod 5 may see them
  for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) for (const s of ["S(a)=0->false", "S(a)=S(b)->a=b"]) assert.ok(L.holds(L.parse(s), { a, b }));
  assert.ok(!L.holds(L.parse("S(a)=0->false"), { a: 4 }, 5));
  const quant = Q.machinesFor(idx("qen"), allDone(Q.QUESTS.length)).map(m => m.id);
  assert.ok(!quant.includes("szero") && !quant.includes("sinj"), "the quantifier world doesn't see them");
  assert.ok(Q.machinesFor(idx("scancel"), allDone(idx("scancel"))).some(m => m.id === "sinj"));
});

test("own lemmas are machines like a quest's theorem: an implication is a rule with slots, and still stamps", () => {
  const lemma = L.questMachine({ id: "u1", name: "Half of And associates", goal: "(P&Q)&R->P&(Q&R)" });
  const g = L.start({ id: "u2", goal: "((A|B)&C)&D->(A|B)&(C&D)" }, [...everything(), lemma]);
  L.step(g, { op: "assume", at: "" });
  L.step(g, { op: "rule", at: "a", b: 0, m: "u1", others: [] });
  assert.equal(bench(g, "a")[0], "(A ∨ B) ∧ (C ∧ D)", "P is filled with A ∨ B by matching");
  const h = L.start({ id: "u3", goal: "P" }, [...everything(), lemma]);
  L.step(h, { op: "make", at: "", m: "u1", fill: { P: "P", Q: "P", R: "P" } });
  assert.equal(bench(h)[0], "(P ∧ P) ∧ P → P ∧ (P ∧ P)", "saves that stamped it still replay");
});

test("airetho's round: held implications are rules, a ↔ stamps one way, mp stamps, retired quests keep paying", () => {
  // a held A → B takes a block A (the Scanner offers it) and what comes out depends on the hypothesis
  const g = L.start({ id: "t", goal: "(a+c=b+c->a=b)->(a+c=b+c->a=b)" }, everything());
  L.step(g, { op: "assume", at: "" }); L.step(g, { op: "assume", at: "a" });
  const o = L.options(g, "aa", 1, []);
  assert.ok(o.some(x => x.step.m === "h0" && L.show(x.result) === "a = b"), "modus ponens with what is held");
  L.step(g, { op: "rule", at: "aa", b: 1, m: "h0", others: [] });
  assert.deepEqual(L.ctxAt(g, "aa").bench[1].deps, [0, 1]);
  assert.throws(() => L.step(g, { op: "rule", at: "aa", b: 0, m: "h0", others: [] }), /don't fit/, "no slots: only this a, b and c");
  // a ↔ stamps either direction; anything else refuses `one`
  const h = L.start({ id: "t2", goal: "P" }, everything());
  L.step(h, { op: "make", at: "", m: "idn", fill: { P: "P" }, one: "rl" });
  assert.equal(bench(h)[0], "P → ¬¬P");
  assert.throws(() => L.step(h, { op: "make", at: "", m: "pk", fill: { P: "P", Q: "P" }, one: "lr" }), /only a ↔/);
  L.step(h, { op: "make", at: "", m: "mp", fill: { P: "P", Q: "P" } });
  assert.equal(bench(h)[1], "(P → P) → (P → P)", "modus ponens stamps as itself, curried");
  // Using an implication is gone, and a save that finished it keeps its ∎
  assert.ok(!Q.QUESTS.some(q => q.id === "pmp"));
  assert.equal(Q.earned({ pmp: 3 }) - Q.earned({}), 3 + Q.PAR_BONUS);
  for (const [up, olds] of Object.entries(Q.SUPERSEDES)) assert.ok(idx(up) > Math.max(...olds.filter(id => idx(id) >= 0).map(idx)), up + " comes after what it folds away");
});

test("order: a ≤ b is a definition, ∃c. a + c = b, read as its ∃ by Witness and Take a witness", () => {
  const ids = Q.QUESTS.filter(q => q.world === "ord").map(q => q.id);
  assert.deepEqual(ids, ["ole", "ozero", "osucc", "otrans", "oadd", "oz", "onil", "oanti", "ostep", "ototal", "olt1", "oltle", "oirr", "oltt", "otri"]);
  // text
  for (const t of ["a ≤ b", "a+b ≤ S(c)", "¬(a ≤ b)", "a ≤ b ∨ b ≤ a", "a ≤ b → a+c ≤ b+c"]) assert.equal(L.show(L.parse(t)), t);
  assert.equal(L.show(L.parse("a<=b")), "a ≤ b");
  assert.equal(L.show(L.parse("P<=>Q")), "P ↔ Q");
  assert.throws(() => L.parse("P<=Q"), /takes numbers/);
  // the definition: the bound letter is the first from c on that neither side uses, and it folds back
  assert.equal(L.show(L.unfold(L.parse("a<=b"))), "∃c. a+c = b");
  assert.equal(L.show(L.unfold(L.parse("c<=d"))), "∃e. c+e = d");
  assert.deepEqual(L.folds(L.parse("exists x. a+x=b")).map(L.show), ["a ≤ b"]);
  assert.deepEqual(L.folds(L.parse("exists x. x+x=b")).map(L.show), [], "the gap may not appear in what it is added to");
  assert.deepEqual(L.folds(L.parse("exists x. a+x=x")).map(L.show), []);
  assert.ok(L.sameDef(L.parse("a<=b"), L.parse("exists z. a+z=b")));
  // truth: the real order in the natural numbers; modulo 5 some number always closes the gap
  assert.ok(L.holds(L.parse("a<=b"), { a: 2, b: 3 }) && L.holds(L.parse("a<=b"), { a: 3, b: 3 }) && !L.holds(L.parse("a<=b"), { a: 4, b: 3 }));
  assert.ok(L.holds(L.parse("a<=b"), { a: 4, b: 3 }, 5));
  for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) for (const q of Q.QUESTS.filter(x => x.world === "ord")) {
    let ok; try { ok = L.holds(L.term(q.goal), { a, b, c: (a + 2 * b) % 5 }); } catch (e) { continue; }
    assert.ok(ok, q.id + " is true of the natural numbers");
  }
  // Witness on a goal a ≤ b, Take a witness on a block a ≤ b; other machines for ∃ want it unfolded first
  const i = idx("otrans"), g = L.start(Q.QUESTS[i], Q.machinesFor(i, allDone(i)));
  L.step(g, { op: "assume", at: "" }); L.step(g, { op: "assume", at: "a" });
  L.step(g, { op: "obtain", at: "aa", b: 0 });
  assert.deepEqual(bench(g, "aao"), ["b ≤ c", "a+d = b"]);
  assert.throws(() => L.step(g, { op: "obtain", at: "aao", b: 0, v: "d" }), /new here/);
  L.step(g, { op: "witness", at: "aao", t: "c" });
  assert.equal(L.show(L.ctxAt(g, "aaow").goal), "a+c = c");
  assert.throws(() => L.step(g, { op: "spec", at: "aao", b: 0, t: "0" }), /∀/);
  L.step(g, { op: "unfold", at: "aao", b: 0, path: [] });
  assert.equal(bench(g, "aao")[0], "∃e. b+e = c", "the bound letter is not one the workshop already uses (d is the first witness)");
  L.step(g, { op: "unfold", at: "aao", b: 0, path: [], as: "≤" });
  assert.equal(bench(g, "aao")[0], "b ≤ c");
  // an equality rewrites inside a ≤
  L.step(g, { op: "rw", at: "aao", b: 0, path: [0], m: "h2", dir: "rl" });
  assert.equal(bench(g, "aao")[0], "a+d ≤ c");
  // the quantifier world (checked mod 5) doesn't see the order theorems, which are false there
  assert.ok(!L.holds(L.parse("a<=0->a=0"), { a: 2 }, 5));
  const quant = Q.machinesFor(idx("qen"), allDone(Q.QUESTS.length)).map(m => m.id);
  assert.ok(!ids.some(id => quant.includes(id)));
});

test("first hints are nudges, and airetho's Order records are the best knowns", () => {
  for (const q of Q.QUESTS) if (q.nudge) assert.notEqual(q.nudge, q.hint, q.id);
  assert.ok(Q.QUESTS.filter(q => q.nudge).length > 60);
  assert.equal(L.count(Q.QUESTS[idx("onil")].short.proof), 4);
  assert.equal(L.count(Q.QUESTS[idx("oadd")].short.proof), 7);
  assert.equal(L.count(Q.QUESTS[idx("oltt")].short.proof), 1, "airetho: Chains with < is one transitivity stamp");
});

test("round 2 (airetho): pins, blocks as machines, refl closes a goal", () => {
  const ms = everything();
  // refl closes a goal t = t in one step, and only that
  let g = L.start({ goal: "a+0=a" }, ms, Q.PIN);
  assert.throws(() => L.step(g, { op: "reflg", at: "" }), /two sides/);
  L.step(g, { op: "rwg", at: "", path: [0], m: "add0", dir: "lr" });
  L.step(g, { op: "reflg", at: "" });
  assert.ok(g.root.done && L.count(g.steps) === 2);
  assert.throws(() => L.step(L.start({ goal: "P->P" }, ms), { op: "reflg", at: "" }), /two sides/);
  // only the induction hypothesis starts pinned (airetho: pinning everything held was clutter). The first week of
  // pins pinned all of it (PIN_ALL, for proofs saved then), and without the option nothing is pinned (older saves)
  g = L.start({ goal: "a=b->(b=c->a=c)" }, ms, Q.PIN);
  L.step(g, { op: "assume", at: "" }); L.step(g, { op: "assume", at: "a" });
  assert.deepEqual(L.ctxAt(g, "aa").bench.map(b => !!b.pin), [false, false]);
  g = L.start({ goal: "a=b->(b=c->a=c)" }, ms, Q.PIN_ALL);
  L.step(g, { op: "assume", at: "" }); L.step(g, { op: "assume", at: "a" });
  assert.deepEqual(L.ctxAt(g, "aa").bench.map(b => !!b.pin), [true, true]);
  const old = L.start({ goal: "a=b->(b=c->a=c)" }, ms);
  L.step(old, { op: "assume", at: "" });
  assert.ok(!L.ctxAt(old, "a").bench[0].pin);
  // a block rewrites another block; a pinned block stays and the result goes next to it
  L.step(g, { op: "rw", at: "aa", b: 0, path: [1], m: "b1", dir: "lr" });
  assert.deepEqual(bench(g, "aa"), ["a = b", "a = c", "b = c"]);
  assert.deepEqual(L.ctxAt(g, "aa").bench.map(b => !!b.pin), [true, false, true]);
  assert.deepEqual(L.ctxAt(g, "aa").bench[1].deps, [0, 1], "and it depends on what both blocks depend on");
  assert.throws(() => L.step(g, { op: "rw", at: "aa", b: 1, path: [0], m: "b1", dir: "lr" }), /itself/);
  assert.throws(() => L.step(g, { op: "rw", at: "aa", b: 1, path: [0], m: "b9", dir: "lr" }), /no such block/);
  // a block is about these numbers: no slots
  assert.throws(() => L.step(g, { op: "refl", at: "aa", t: "c" }) && L.step(g, { op: "rw", at: "aa", b: 3, path: [0], m: "b0", dir: "lr" }), /doesn't fit/);
  // pinned blocks can't be thrown away, and a rule doesn't use them up; unpinned, they go
  assert.throws(() => L.step(g, { op: "del", at: "aa", b: 0 }), /pinned/);
  L.step(g, { op: "rule", at: "aa", b: 0, m: "sym", others: [] });
  assert.deepEqual(bench(g, "aa").slice(0, 2), ["a = b", "b = a"]);
  L.step(g, { op: "pin", at: "aa", b: 0 });
  assert.equal(L.count(g.steps.filter(s => s.op === "pin")), 0, "pinning is free");
  L.step(g, { op: "rule", at: "aa", b: 0, m: "sym", others: [] });
  assert.deepEqual(bench(g, "aa").slice(0, 2), ["b = a", "b = a"]);
  L.step(g, { op: "del", at: "aa", b: 0 });
  // a block A → B is a rule about these statements, and it is not used up
  const h = L.start({ goal: "(P->Q)->(P->Q)" }, ms, Q.PIN);
  L.step(h, { op: "assume", at: "" }); L.step(h, { op: "assume", at: "a" });
  L.step(h, { op: "rule", at: "aa", b: 1, m: "b0", others: [] });
  assert.deepEqual(bench(h, "aa"), ["P → Q", "Q"]);
  assert.throws(() => L.step(h, { op: "rule", at: "aa", b: 0, m: "b0", others: [] }), /itself/);
  // the induction hypothesis is on the bench of the step, pinned
  const k = L.start({ goal: "0+a=a" }, ms, Q.PIN);
  L.step(k, { op: "induct", at: "", v: "a" });
  assert.deepEqual(bench(k, "s"), ["0+a = a"]);
  assert.deepEqual(bench(k, "b"), []);
  assert.ok(L.ctxAt(k, "s").bench[0].pin);
  // in the base case the letter being inducted on is not in play (airetho): the case is about 0
  assert.throws(() => L.step(k, { op: "refl", at: "b", t: "a+0" }), /isn't in play/);
  assert.throws(() => L.step(k, { op: "make", at: "b", m: "add0", fill: { a: "S(a)" } }), /isn't in play/);
  L.step(k, { op: "refl", at: "s", t: "a+0" });
  L.step(k, { op: "make", at: "b", m: "add0", fill: { a: "0" } });
  assert.deepEqual([...L.outOfPlay(k, "b")], ["a"]);
  assert.deepEqual([...L.outOfPlay(k, "s")], []);
  // a proof that needs a block twice pins it first, for free: Amog's does, where it used to fetch or copy
  const pd = Q.QUESTS[idx("pdist")].proof;
  assert.ok(pd.some(s => s.op === "pin") && Q.par(Q.QUESTS[idx("pdist")]) === 6);
  // Squeezed no longer needs Lemma, and Amog proves equations goal-first
  assert.ok(!Q.QUESTS[idx("oanti")].proof.some(s => s.op === "have") && Q.par(Q.QUESTS[idx("oanti")]) === 11);
  assert.deepEqual(Q.QUESTS[idx("zz")].proof, [{ op: "rwg", at: "", path: [0], m: "add0", dir: "lr" }, { op: "reflg", at: "" }]);
  assert.ok(Q.QUESTS.filter(q => q.proof.some(s => s.op === "reflg")).length >= 25);
  assert.ok(!Q.QUESTS.some(q => q.proof.some(s => s.op === "hyp" || s.op === "dup")), "with pins nothing is fetched or copied");
});

test("strict order: a < b is S(a) ≤ b", () => {
  for (const t of ["a < b", "a+b < S(c)", "¬(a < b)", "a < b ∨ (a = b ∨ b < a)"]) assert.equal(L.show(L.parse(t)), t);
  assert.equal(L.show(L.parse("a<=b->a<b")), "a ≤ b → a < b");
  assert.equal(L.show(L.parse("P<->Q")), "P ↔ Q");
  assert.equal(L.show(L.unfold(L.parse("a<b"))), "S(a) ≤ b");
  assert.deepEqual(L.folds(L.parse("S(a)<=b")).map(L.show), ["a < b"]);
  assert.deepEqual(L.folds(L.parse("2<=b")).map(L.show), ["1 < b"], "a numeral is a successor");
  assert.deepEqual(L.folds(L.parse("a<=b")).map(L.show), []);
  assert.ok(L.sameDef(L.parse("a<b"), L.parse("exists z. S(a)+z=b")));
  assert.ok(L.holds(L.parse("a<b"), { a: 2, b: 3 }) && !L.holds(L.parse("a<b"), { a: 3, b: 3 }) && L.holds(L.parse("a<b"), { a: 3, b: 3 }, 5));
  // Take a witness and Witness read it all the way down; machines about ≤ want it unfolded first
  const g = L.start({ goal: "a<b->(b<=c->a<c)" }, everything(), Q.PIN);
  L.step(g, { op: "assume", at: "" }); L.step(g, { op: "assume", at: "a" });
  assert.throws(() => L.step(g, { op: "rule", at: "aa", b: 0, m: "otrans", others: [1] }), /don't fit/);
  L.step(g, { op: "unfold", at: "aa", b: 0, path: [] });
  L.step(g, { op: "rule", at: "aa", b: 0, m: "otrans", others: [1] });
  assert.deepEqual(bench(g, "aa"), ["S(a) ≤ c"]);
  L.step(g, { op: "qed", at: "aa", b: 0 });
  assert.ok(g.root.done, "S(a) ≤ c is a < c written out");
  const h = L.start({ goal: "a<b->a<=b" }, everything(), Q.PIN);
  L.step(h, { op: "assume", at: "" }); L.step(h, { op: "obtain", at: "a", b: 0 });
  assert.deepEqual(bench(h, "ao"), ["S(a)+c = b"]);
  // unfolding keeps a pin
  const u = L.start({ goal: "a<b->a<=b" }, everything(), Q.PIN);
  L.step(u, { op: "assume", at: "" }); L.step(u, { op: "pin", at: "a", b: 0 }); L.step(u, { op: "unfold", at: "a", b: 0, path: [] });
  assert.ok(L.ctxAt(u, "a").bench[0].pin);
});

test("sets (#33): elements and sets are sorts, ⊆ ∪ ∩ ∖ ∅ are definitions true to the model, Extensionality is the axiom", () => {
  // every unfolding and folding of a set statement says the same thing, in every model with three elements
  const envs = [];
  for (let A = 0; A < 8; A++) for (let B = 0; B < 8; B++) for (let C = 0; C < 8; C += 3) for (let x = 0; x < 3; x++) envs.push({ A, B, C, x });
  const forms = ["x in A cup B", "x in A cap B", "x in A minus B", "x in empty", "x notin A", "x notin A cup B", "not (x in A cap B)", "x in A & x notin B", "A subset B", "x in A | x in B", "x in A & x in B", "x in A & not (x in B)", "forall y. y in A -> y in B",
    "x in (A cup B) minus C", "x in A & x in B | x in C", "x in A & (x in B & not (x in C))", "not (x in A) & not (x in B)", "forall y. y in A -> y in A cap B"];
  let n = 0;
  for (const f of forms) {
    const t = L.parse(f), alts = [L.unfold(t), ...L.folds(t)].filter(Boolean);
    for (const u of alts) for (const env of envs) { assert.equal(L.holds(u, env, 3), L.holds(t, env, 3), `${f} vs ${L.show(u)} at ${JSON.stringify(env)}`); n++; }
  }
  assert.ok(n > 5000);
  assert.deepEqual(L.folds(L.parse("x in A & x in B")).map(L.show), ["x ∈ A ∩ B"], "x ∈ A ∧ x ∈ B is not A ∖ B");
  assert.deepEqual(L.folds(L.parse("forall y. y in A -> y in B")).map(L.show), ["A ⊆ B"]);
  assert.deepEqual(L.folds(L.parse("forall y. y in A -> x in B")), [], "a different element: not a ⊆");
  // Extensionality is true with three elements (every quantifier checked)
  for (let A = 0; A < 8; A++) for (let B = 0; B < 8; B++) assert.ok(L.holds(L.parse("(forall x. x in A <-> x in B) -> A = B"), { A, B }, 3));
  // sorts: a set slot takes a set, an element slot an element, and capitals stay statements outside sets
  const q = { id: "t", goal: "A subset B -> (B subset C -> A subset C)" }, M = Q.playMachines(allDone(Q.QUESTS.length));
  const g = L.start(q, M, Q.PIN);
  assert.deepEqual(g.sorts, { A: "s", B: "s", C: "s" });
  L.step(g, { op: "assume", at: "" }); L.step(g, { op: "assume", at: "a" });
  assert.throws(() => L.step(g, { op: "spec", at: "aa", b: 0, t: "A" }), /number/, "an element, not a set");
  assert.throws(() => L.step(g, { op: "make", at: "aa", m: "ext", fill: { A: "x", B: "A" } }), /set|nothing called x/);
  assert.throws(() => L.step(g, { op: "make", at: "aa", m: "ext", fill: { A: "P", B: "A" } }), /there is nothing called P/);
  L.step(g, { op: "make", at: "aa", m: "ext", fill: { A: "A cup B", B: "C" } });
  assert.equal(bench(g, "aa")[2], "(∀x. x ∈ A ∪ B ↔ x ∈ C) → A ∪ B = C");
  // Fix and Specialise read a ⊆ as its ∀; the letter Fix picks is new
  L.step(g, { op: "fix", at: "aa" });
  assert.equal(L.show(L.ctxAt(g, "aaf").goal), "x ∈ A → x ∈ C");
  L.step(g, { op: "spec", at: "aaf", b: 0, t: "x" });
  assert.equal(bench(g, "aaf")[0], "x ∈ A → x ∈ B");
  // x ∈ A ∪ B is read as an ∨ by machines and Cases, x ∈ ∅ as ⊥ (∅ is {y | ⊥}, airetho); a plain x ∈ A is no definition
  const h = L.start({ id: "u", goal: "x in A cup empty -> x in A" }, M, Q.PIN);
  L.step(h, { op: "assume", at: "" }); L.step(h, { op: "cases", at: "a", b: 0 });
  L.step(h, { op: "rule", at: "aq", b: 0, m: "lefq", others: [], fill: { P: "x in A" } });
  assert.equal(L.show(L.unfold(L.parse("x in empty"))), "⊥");
  L.closeAll(h);
  assert.ok(h.root.done);
  assert.throws(() => L.step(L.start({ id: "v", goal: "x in A -> x in A" }, M), { op: "unfoldg", at: "", path: [0] }), /unfold/);
  // x ∉ A is ¬(x ∈ A), and unfolds again from there (airetho); a block x ∉ A is a rule, and Assume takes a goal x ∉ A
  const nn = L.start({ id: "n", goal: "x notin A cup B -> (x in A -> false)" }, M, Q.PIN);
  L.step(nn, { op: "assume", at: "" });
  L.step(nn, { op: "unfold", at: "a", b: 0, path: [] });
  assert.equal(bench(nn, "a")[0], "¬(x ∈ A ∪ B)");
  L.step(nn, { op: "unfold", at: "a", b: 0, path: [0] });
  assert.equal(bench(nn, "a")[0], "¬(x ∈ A ∨ x ∈ B)");
  L.step(nn, { op: "unfold", at: "a", b: 0, path: [0], as: "∈" }); L.step(nn, { op: "unfold", at: "a", b: 0, path: [], as: "∉" });
  assert.equal(bench(nn, "a")[0], "x ∉ A ∪ B");
  const r = L.start({ id: "r", goal: "x notin A -> x notin A cap B" }, M, Q.PIN);
  L.step(r, { op: "assume", at: "" }); L.step(r, { op: "assume", at: "a" }); L.step(r, { op: "cases", at: "aa", b: 1 });
  L.step(r, { op: "rule", at: "aa", b: 1, m: "b0" });
  assert.equal(bench(r, "aa").at(-2), "⊥");
  // an equation between sets rewrites sets, never numbers or statements
  const k = L.start({ id: "w", goal: "A = B -> (x in A -> x in B)" }, M, Q.PIN);
  L.step(k, { op: "assume", at: "" }); L.step(k, { op: "assume", at: "a" });
  L.step(k, { op: "rw", at: "aa", b: 1, path: [1], m: "b0", dir: "lr" });
  assert.equal(bench(k, "aa")[1], "x ∈ B");
  assert.throws(() => L.step(k, { op: "rw", at: "aa", b: 1, path: [0], m: "b0", dir: "lr" }), /doesn't fit/);
  // the world: opens after ∀ and ∧, sees logic and quantifiers but not numbers
  assert.deepEqual(Q.QUESTS[idx("sref")].after, ["qand"]);
  const seen = Q.machinesFor(idx("santi"), allDone(idx("santi"))).map(m => m.id);
  assert.ok(seen.includes("ext") && seen.includes("idist") && seen.includes("fix") && !seen.includes("add0") && !seen.includes("induct"));
});

test("a machine never writes one letter bound twice, one inside the other (airetho)", () => {
  assert.equal(L.show(L.tidy(L.parse("forall x. x in {x | x in A} <-> x in A"))), "∀y. y ∈ {x | x ∈ A} ↔ y ∈ A");
  assert.equal(L.show(L.tidy(L.parse("forall x. x in A"))), "∀x. x ∈ A");
  assert.equal(L.show(L.tidy(L.parse("(forall a. P(a)) -> forall a. Q(a)"))), "(∀a. P(a)) → (∀a. Q(a))", "side by side is fine");
  for (const t of ["forall x. x in {x | x in A} <-> x in A", "forall a. P(a) -> forall a. exists a. Q(a)", "forall y. y in {y | z in {y | y in A}}"]) assert.ok(L.same(L.tidy(L.parse(t)), L.parse(t)), t);
  const i = idx("sbuild"), g = L.start(Q.QUESTS[i], Q.machinesFor(i, allDone(i)), Q.PIN);
  L.step(g, { op: "apply", at: "", m: "ext" });
  assert.equal(L.show(L.ctxAt(g, "1").goal), "∀y. y ∈ {x | x ∈ A} ↔ y ∈ A");
});

test("Divisibility 2 is true of the natural numbers, and comes after Order and Divisibility", () => {
  const qs = Q.QUESTS.filter(q => q.world === "div2");
  assert.equal(qs.length, 7);
  for (const q of qs) for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) for (let c = 0; c < 8; c++) assert.ok(L.holds(L.term(q.goal), { a, b, c }), `${q.id} at ${a}, ${b}, ${c}`);
  assert.ok(["dtrans", "otri", "comm", "idn"].every(id => before(qs[0]).has(id)));
  assert.equal(Q.par(Q.QUESTS[idx("d2anti")]), 13, "airetho's Dividing each other");
});

test("Scanner order (airetho, #33): exact fits first, the more specific first; by definition after; fits-anything last", () => {
  const g = L.start({ id: "t", goal: "a divides S(c) -> a<=S(c)" }, Q.playMachines(allDone(Q.QUESTS.length)), Q.PIN);
  L.step(g, { op: "assume", at: "" });
  const o = L.options(g, "a", 0, []), tier = x => (x.loose ? 2 : x.bydef ? 1 : 0), names = o.map(x => x.name);
  assert.ok(o.every((x, i) => !i || tier(o[i - 1]) <= tier(x)), "tiers in order");
  assert.ok(names.indexOf("Divisors are no bigger") < names.indexOf("Zero or no bigger"), "the stronger, narrower theorem first");
  for (const n of ["unfold the definition", "Contrapositive", "Not all"]) assert.equal(tier(o.find(x => x.name === n)), 1, n + " is by definition");
  for (const n of ["Weakening", "Or: from the left"]) assert.equal(tier(o.find(x => x.name === n)), 2, n + " fits anything");
  assert.ok(o.some(x => x.name === "Take a witness" && x.tac), "an ∃ block offers Take a witness");
  // a ∀ block offers Specialise, an ∨ block Cases, an ∃ goal Witness
  const h = L.start({ id: "u", goal: "(forall a. P(a)) -> (P(b) | Q(b) -> exists a. P(a))" }, Q.playMachines(allDone(Q.QUESTS.length)), Q.PIN);
  L.step(h, { op: "assume", at: "" }); L.step(h, { op: "assume", at: "a" });
  const sp = L.options(h, "aa", 0, []).find(x => x.name === "Specialize");
  assert.equal(L.show(sp.result), "P(b)");
  L.step(h, { ...sp.step, fill: { a: "b" } });
  assert.ok(L.options(h, "aa", 1, []).some(x => x.name === "Cases" && L.show(x.result) === "P(b) ∨ Q(b)"));
  assert.equal(L.show(L.options(h, "aa", "g", []).find(x => x.name === "Use").result), "P(b)");
});

/* ---------- types (#39) ---------- */
const tys = (g, set = true) => Object.fromEntries(Object.entries(g.types).map(([k, t]) => [k, L.showT(t, set)]));
test("types (#39): every letter has one, inferred from how it is used", () => {
  const T = s => tys(L.start({ id: "t", goal: s }, []));
  assert.deepEqual(T("a+0=a"), { a: "ℕ" });
  assert.deepEqual(T("A subset B -> x in A"), { A: "Set X", B: "Set X", x: "X" }, "elements of an arbitrary type X");
  assert.deepEqual(T("(forall x. x in A) -> 0 in A"), { A: "Set ℕ" }, "a set of numbers");
  assert.deepEqual(tys(L.start({ id: "t", goal: "(forall a. R(a,b)) -> P" }, []), false), { R: "ℕ → ℕ → Prop", b: "ℕ", P: "Prop" });
  assert.deepEqual(T("y in {x | P(x)} <-> P(y)"), { y: "X", P: "Set X" });
  assert.deepEqual(T("a=b->b=a"), { a: "ℕ", b: "ℕ" }, "what nothing pins down is a number, as it always was");
  // a statement that mixes them up says so, in words
  assert.throws(() => L.typesOf([L.parse("P & x in P")]), /P is a statement here, not a set/);
  assert.throws(() => L.typesOf([L.parse("P(a) & P(a,b)")]), /P is/);
  const bad = L.start({ id: "t", goal: "P -> x in P" }, []);
  assert.equal(bad.types, null, "an old lemma that mixes types still opens, untyped");
  assert.ok(bad.typeError);
});

test("types (#39): a machine only takes terms of its slots' types", () => {
  const M = everything(), all = [...M, ...Q.QUESTS.map(L.questMachine)];
  const g = L.start({ id: "t", goal: "(forall x. x in A) -> x in A" }, all, Q.PIN);
  assert.throws(() => L.step(g, { op: "induct", at: "", v: "x" }), /induction runs over a number, and x is an element of X/);
  assert.throws(() => L.step(g, { op: "refl", at: "", t: "x+0" }), /x is an element of X, but \+ needs a number/);
  assert.throws(() => L.step(g, { op: "make", at: "", m: "add0", fill: { a: "x" } }), /a stands for a number/);
  assert.throws(() => L.step(g, { op: "have", at: "", s: "x+0=x" }), /element of X/);
  L.step(g, { op: "make", at: "", m: "sym", fill: { a: "x", b: "x" } });   // Symmetry is about any type (any: true)
  assert.equal(L.show(g.root.bench.at(-1).s), "x = x → x = x");
  L.step(g, { op: "assume", at: "" });
  assert.throws(() => L.step(g, { op: "spec", at: "a", b: 1, t: "0" }), /0 is a number, but x stands for an element of X/);
  // a theorem about numbers, with a predicate over a bound number, doesn't take a ∀ over elements: ∀ → ∃ is true in ℕ
  // and false for an empty X, so this is where types keep the engine sound
  const nat = { id: "fk", name: "ℕ is not empty", premises: [L.parse("forall a. P(a)")], concl: L.parse("exists a. P(a)") };
  const h = L.start({ id: "t", goal: "(forall x. x in A) -> exists x. x in A" }, [...all, nat], Q.PIN);
  L.step(h, { op: "assume", at: "" });
  assert.throws(() => L.step(h, { op: "rule", at: "a", b: 0, m: "fk" }), /don't fit/);
  assert.throws(() => L.step(h, { op: "witness", at: "a", t: "0" }), /0 is a number/);
  // ... but it does take a ∀ over numbers
  const k = L.start({ id: "t", goal: "(forall x. x in A) -> exists x. x in A" }, [...all, nat], Q.PIN);
  k.types.A = L.SETOF(L.NAT);
  L.step(k, { op: "assume", at: "" }); L.step(k, { op: "rule", at: "a", b: 0, m: "fk" });
  // a fixed letter and a witness get the type the quantifier gives them
  const f = L.start({ id: "t", goal: "forall x. x in A" }, all, Q.PIN);
  L.step(f, { op: "fix", at: "" });
  assert.deepEqual(tys(f), { A: "Set X", x: "X" });
  // Extensionality is about any type: it proves equations between sets of numbers too
  const e = L.start({ id: "t", goal: "{x | x = x+0} = {x | x = x}" }, all, Q.PIN);
  L.step(e, { op: "apply", at: "", m: "ext" });
  assert.match(L.show(L.ctxAt(e, "1").goal), /^∀y\. y ∈ \{x \| x = x\+0\} ↔ y ∈ \{x \| x = x\}$/);
});

test("types (#39): a quest marked any is true for every type, an empty one too", () => {
  let seed = 7;
  const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const valid = goal => {
    const s = L.term(goal), types = L.typesOf([s], {}, true);
    for (let n = 0; n <= 3; n++) {
      const T = { types, open: true, size: ty => (ty[0] === "ℕ" ? 5 : n) };
      const free = Object.keys(types).filter(v => !L.upper(v));
      if (n === 0 && free.length) continue;                                   // no letter can name an element of an empty type
      for (let k = 0; k < 300; k++) {
        const env = {};
        for (const v of Object.keys(types)) {
          if (!L.upper(v)) env[v] = rnd(n);
          else if (types[v][0] === "⇒") { const tbl = Array.from({ length: 16 }, () => rnd(2) === 1); env[v] = (...a) => tbl[a.reduce((h, y) => h * 4 + y, 0) % 16]; }
          else env[v] = rnd(2) === 1;
        }
        if (!L.holds(s, env, 5, T)) return false;
      }
    }
    return true;
  };
  const any = [...Q.QUESTS, ...Q.BOUNTIES].filter(q => q.any);
  assert.deepEqual(any.map(q => q.id).sort(), ["isym", "qand", "qdm", "qen", "qo", "qsw", "sym", "trans"]);
  for (const q of any) assert.ok(valid(q.goal), q.id + " is true for every type");
  assert.ok(!valid("(forall a. P(a)) -> exists a. P(a)"), "the check sees an empty type");
  assert.ok(!valid("exists a. a = a"));
  // every quest whose statement leaves a type open is either marked any or stays about numbers on purpose
  const open = [...Q.QUESTS, ...Q.BOUNTIES].filter(q => Object.values(L.typesOf([L.term(q.goal)], {}, true)).some(t => L.showT(t).includes("α")));
  assert.deepEqual(open.filter(q => !q.any && !q.types).map(q => q.id), [], "decide for each: any (true for every type), its own `types`, or numbers");
});

test("random play with types: every block is well typed, and true with 0 to 3 elements in X", () => {
  let seed = 4242;
  const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const M = Q.playMachines(allDone(Q.QUESTS.length), undefined, ["add", "mul", "eq", "prop", "logic", "iff", "quant", "set", "any"]);
  const nat = { id: "fk", name: "ℕ is not empty", premises: [L.parse("forall a. P(a)")], concl: L.parse("exists a. P(a)") };
  const ms = [...M, nat, ...Q.QUESTS.filter(q => ["qex", "qw", "qzs", "qs"].includes(q.id)).map(L.questMachine)];
  const items = [
    { id: "tmix", goal: "(forall x. x in A) -> (A subset B -> exists y. y in B | y in C)", trap: true },   // false when X is empty
    { id: "tmix2", goal: "(exists x. x in A) -> (A subset B -> exists y. y in B)" },
    { id: "tmix3", goal: "(forall x. x in A) -> 0 in A cup B" },                                           // a set of numbers
    { id: "tmix4", goal: "(forall x. x in A <-> x in B) -> (y in A -> exists z. z in B & z = y)" },
    { id: "ttrap1", goal: "(forall x. x in A) -> exists x. x in A", trap: true },
    { id: "ttrap2", goal: "(forall x. P(x)) -> exists x. P(x) & x in A", trap: true },
    { id: "tsym", goal: "(x = y) -> (x in A -> y in A)" },
  ];
  let checked = 0, empty = 0;
  for (const q of items) for (let run = 0; run < 60; run++) {
    const g = L.start(q, ms, Q.PIN);
    assert.ok(g.types, q.id + " types");
    for (let move = 0; move < 30; move++) {
      const ws = L.shops(g).filter(x => !x.c.kids), at = ws[rnd(ws.length)].at, c = L.ctxAt(g, at), r = rnd(12);
      const ts = ["0", "x", "y", "z", "A", "B", "S(0)", ...[...g.names].filter(n => !L.upper(n))], pick = () => ts[rnd(ts.length)];
      try {
        if (r === 0) L.step(g, { op: "assume", at });
        else if (r === 1) L.step(g, rnd(2) ? { op: "fix", at } : { op: "witness", at, t: pick() });
        else if (r === 2 && c.bench.length) L.step(g, rnd(2) ? { op: "spec", at, b: rnd(c.bench.length), t: pick() } : { op: "obtain", at, b: rnd(c.bench.length) });
        else if (r === 3) { const a = L.applies(g, at); if (a.length) L.step(g, a[rnd(a.length)].step); }
        else if (r === 4) L.step(g, { op: "induct", at, v: pick() });
        else if (r === 5) L.step(g, { op: "refl", at, t: pick() });
        else if (r === 6 && c.bench.length) L.step(g, { op: "cases", at, b: rnd(c.bench.length) });
        else if (c.bench.length) {
          const b = rnd(c.bench.length), ps = [[], ...L.paths(c.bench[b].s)], o = L.options(g, at, b, ps[rnd(ps.length)]);
          if (o.length) { const st = o[rnd(o.length)].step; L.step(g, st.fill && rnd(2) ? { ...st, fill: Object.fromEntries(Object.keys(st.fill).map(k => [k, pick()])) } : st); }
        }
      } catch (e) { /* refused */ }
      L.closeAll(g);
      for (const w of L.shops(g)) for (const blk of [...w.c.bench, ...(w.c.done ? [{ s: w.c.goal, goal: true }] : [])]) {
        assert.doesNotThrow(() => L.typesOf([blk.s, ...w.c.hyps], g.types), `${q.id}: ill-typed ${L.show(blk.s)}`);
        for (let n = 0; n <= 3; n++) {
          const T = { types: { ...g.types }, size: ty => (ty[0] === "ℕ" ? 5 : n) };
          const names = [...g.names].filter(v => v in g.types);
          if (n === 0 && names.some(v => g.types[v][0] === "T")) continue;
          for (let k = 0; k < 4; k++) {
            const env = {};
            for (const v of names) {
              const ty = g.types[v];
              if (ty[0] === "T") env[v] = rnd(n);
              else if (ty[0] === "ℕ") env[v] = rnd(5);
              else if (ty[0] === "⇒" && ty[1][0] === "T") env[v] = rnd(1 << n);
              else if (ty[0] === "⇒") env[v] = L.term(q.goal).toString().includes("@") || [...L.preds(L.term(q.goal)) && Object.keys(L.preds(L.term(q.goal)))].includes(v) ? (t => (...a) => t[a[0] % 5])(Array.from({ length: 5 }, () => rnd(2) === 1)) : rnd(32);
              else env[v] = rnd(2) === 1;
            }
            let ok;
            try { if (!w.c.hyps.every(h => L.holds(h, env, 5, T))) continue; ok = L.holds(blk.s, env, 5, T); } catch (e) { continue; }
            assert.ok(ok, `${q.id}: false ${L.show(blk.s)} in "${w.at}" holding ${w.c.hyps.map(L.show).join("; ")} with ${n} elements in X at ${JSON.stringify(env, (key, val) => (typeof val === "function" ? "pred" : val))}`);
            checked++; if (n === 0) empty++;
          }
        }
      }
    }
    if (q.trap) assert.ok(!L.ctxAt(g, "").done, q.id + " is false and must stay unproved");
  }
  assert.ok(checked > 5000 && empty > 500, `${checked} checks, ${empty} with X empty`);
});

/* functions (#39): a model gives each type letter its own size, 0 to 3, and each function a table */
const funModel = (types, rnd, sizes) => {
  const sz = sizes || { X: rnd(4), Y: rnd(4), Z: rnd(4), W: rnd(4) }, size = ty => (ty[0] === "ℕ" ? 5 : ty[0] === "T" ? sz[ty[1]] : ty[0] === "⇒" && ty[2][0] === "Prop" ? 1 << size(ty[1]) : 2);
  const env = {};
  for (const [v, ty] of Object.entries(types)) {
    if (ty[0] === "⇒" && ty[2][0] !== "Prop") {
      const dn = size(ty[1]), cn = size(ty[2]);
      if (dn > 0 && cn === 0) return null;                                      // no function from a non-empty type into an empty one
      const tbl = Array.from({ length: dn }, () => rnd(cn));
      env[v] = k => tbl[k];
    } else if (ty[0] === "⇒") env[v] = rnd(1 << size(ty[1]));
    else if (ty[0] === "Prop") env[v] = rnd(2) === 1;
    else { const n = size(ty); if (!n) return null; env[v] = rnd(n); }        // a letter names an element: its type isn't empty
  }
  return { env, T: { types, size } };
};

test("functions (#39): f(x), ∘, id, Inj and Surj read, type, unfold and fold", () => {
  for (const s of ["f(x) = f(y)", "f ∘ id = f", "h ∘ (g ∘ f) = (h ∘ g) ∘ f", "(g ∘ f)(x) = g(f(x))", "Inj f → (Inj g → Inj (g ∘ f))", "¬Surj f", "id(x) = x"])
    assert.equal(L.show(L.parse(s)), s);
  assert.equal(L.show(L.parse("inj f -> surj (g circ f)")), "Inj f → Surj (g ∘ f)");
  const ty = L.typesOf([L.parse("g ∘ f = h")], { f: "X -> Y", g: "Y -> Z" });
  assert.equal(L.showT(ty.h), "X → Z");
  assert.throws(() => L.typesOf([L.parse("g ∘ f = f")], { f: "X -> Y", g: "X -> Y" }), /g ∘ f needs a function from Y/);
  assert.throws(() => L.typesOf([L.parse("f(x) = x")], { f: "X -> Y" }), /x is an element of X, but .* needs an element of Y/);
  assert.throws(() => L.typesOf([L.parse("x(y) = 0 & x = 0")]), /not a function|is a number/);
  assert.throws(() => L.parse("f(P)"), /not a statement/);
  assert.equal(L.unfold(L.parse("(g ∘ f)(x) = y")[1]), null, "∘ and id are machines now, not definitions (airetho)");
  assert.equal(L.show(L.unfold(L.parse("(x |-> g(f(x)))(a) = y")[1])), "g(f(a))");
  assert.equal(L.show(L.unfold(L.parse("Inj f"))), "∀x. ∀y. f(x) = f(y) → x = y");
  assert.equal(L.show(L.unfold(L.parse("Surj f"), ["y"])), "∀z. ∃x. f(x) = z");
  for (const s of ["Inj (g ∘ f)", "Surj f"]) assert.deepEqual(L.folds(L.unfold(L.parse(s))).map(L.show), [s]);
  // step 3: x ↦ t, ∀x : X, images and preimages, and sets that are f(x)
  for (const s of ["∃f. ∀x : X. f(x) = x", "(x ↦ g(f(x)))(a) = g(f(a))", "(g ∘ f)⁻¹(C) = f⁻¹(g⁻¹(C))", "A ⊆ f⁻¹(f[A])", "f(w) = {x | x ∉ f(x)}", "w ∈ f(w)"]) assert.equal(L.show(L.parse(s)), s);
  assert.equal(L.show(L.unfold(L.parse("y in f[A]"))), "∃x. x ∈ A ∧ f(x) = y");
  assert.equal(L.show(L.unfold(L.parse("x in f^-1(B)"))), "f(x) ∈ B");
  assert.deepEqual(L.folds(L.parse("exists x. x in A & f(x) = y")).map(L.show), ["y ∈ f[A]"]);
  assert.throws(() => L.parse("g cirf f circ h"), /did you mean “circ”/);
  assert.ok(!L.same(L.parse("∃f. ∀x : X. f(x) = x"), L.parse("∃f. ∀x. f(x) = x")), "a type written on a binder is part of the statement");
});

test("functions (#39): every quest of the Functions world is true for types of 0 to 3 elements, and the traps are not", () => {
  let seed = 11;
  const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  const valid = (goal, types) => {
    const s = L.term(goal), ty = L.typesOf([s], types);
    for (let k = 0; k < 3000; k++) { const m = funModel(ty, rnd); if (m && !L.holds(s, m.env, 5, m.T)) return false; }
    return true;
  };
  const fun = Q.QUESTS.filter(q => q.world === "fun" || q.world === "img");
  assert.equal(fun.length, 23);
  for (const q of fun) { assert.ok(q.types || q.id === "fexid", q.id + " says its types"); assert.ok(valid(q.goal, q.types), q.id + " is true"); }
  assert.ok(!valid("f[A inter B] = f[A] inter f[B]", { f: "X -> Y" }), "only an injective f does better");
  assert.ok(!valid("f^-1(f[A]) subset A", { f: "X -> Y" }));
  assert.ok(!valid("exists f. forall x : X. f(x) = f(f(x)) -> false", {}), "an empty X");
  assert.ok(!valid("inj f -> false", { f: "X -> Set X" }), "Cantor is about Surj");
  const XY = { f: "X -> Y", g: "Y -> Z" };
  assert.ok(!valid("Inj (g ∘ f) → Inj g", XY), "the model sees a wrong inner/outer");
  assert.ok(!valid("Surj (g ∘ f) → Surj f", XY));
  assert.ok(!valid("Surj f → Inj f", XY));
  assert.ok(!valid("(forall x. f(x) = f(x)) -> exists x. f(x) = f(x)", XY), "an empty X");
});

test("functions (#39): machines only take functions of the right types, and Function extensionality is the only way to an equation of functions", () => {
  const ALL = new Set(Q.QUESTS.map(q => q.id)), ms = Q.playMachines(ALL);
  const g = L.start({ id: "t", goal: "surj f -> surj g", types: { f: "X -> Y", g: "Y -> Z" } }, ms, Q.PIN);
  L.step(g, { op: "assume", at: "" });
  L.step(g, { op: "fix", at: "a" });                                          // y : Z
  assert.equal(L.showT(g.types.y), "Z");
  assert.throws(() => L.step(g, { op: "spec", at: "af", b: 0, t: "y" }), /element of Z, but .* stands for an element of Y/);
  assert.throws(() => L.step(g, { op: "witness", at: "af", t: "y" }), /element of Z, but .* stands for an element of Y/);
  assert.throws(() => L.step(g, { op: "witness", at: "af", t: "f(y)" }), /element of Z|element of Y/);
  // Function extensionality fits an equation between functions of the same types only
  const h = L.start({ id: "t2", goal: "g ∘ f = id", types: { f: "X -> Y", g: "Y -> X" } }, ms, Q.PIN);
  L.step(h, { op: "apply", at: "", m: "fext" });
  assert.equal(L.show(L.ctxAt(h, "1").goal), "∀x. (g ∘ f)(x) = id(x)");
  L.step(h, { op: "fix", at: "1" });
  assert.equal(L.showT(h.types.x), "X");
  assert.throws(() => L.step(h, { op: "reflg", at: "1f" }), /same/);
  // a theorem about any X → Y works for functions between other types too: Doing nothing first on g ∘ f
  const k = L.start({ id: "t3", goal: "(g ∘ f) ∘ id = g ∘ f", types: { f: "X -> Y", g: "Y -> Z" } }, ms, Q.PIN);
  L.step(k, { op: "rwg", at: "", path: [0], m: "fidr", dir: "lr" });
  L.step(k, { op: "reflg", at: "" });
  assert.ok(k.root.done);
  // ... but not a number theorem: Adding zero doesn't take f(x)
  const n = L.start({ id: "t4", goal: "f(x) = f(x)", types: { f: "X -> Y" } }, ms, Q.PIN);
  assert.throws(() => L.step(n, { op: "rwg", at: "", path: [0], m: "add0", dir: "rl" }), /doesn't fit|stands for a number|is an element/);
});

test("random play with functions: every block is well typed, and true whatever the sizes of X, Y, Z", () => {
  let seed = 977;
  const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  const ALL = new Set(Q.QUESTS.map(q => q.id));
  // with a rule that is only true for numbers: a ∀ over X must not take it
  const nat = { id: "fk", name: "ℕ is not empty", premises: [L.parse("forall a. P(a)")], concl: L.parse("exists a. P(a)") };
  const ms = [...Q.playMachines(ALL, undefined, ["prop", "logic", "iff", "quant", "set", "eq", "fun", "any"]), nat];
  const XY = { f: "X -> Y", g: "Y -> Z", h: "Y -> Z" };
  const items = [
    { id: "ftrap1", goal: "inj (g circ f) -> inj g", types: XY, trap: true },
    { id: "ftrap2", goal: "surj (g circ f) -> surj f", types: XY, trap: true },
    { id: "ftrap3", goal: "(forall x. f(x) = f(x)) -> exists x. f(x) = f(x)", types: XY, trap: true },   // false when X is empty
    { id: "ftrap5", goal: "(forall x. x = x) -> exists x. f(x) = f(x)", types: XY, trap: true },
    { id: "ftrap4", goal: "g circ f = h circ f -> g = h", types: XY, trap: true },
    { id: "fmix1", goal: "inj f -> (g circ f = h circ f -> (forall x. g(f(x)) = h(f(x))))", types: XY },
    { id: "fmix2", goal: "surj f -> (surj g -> forall z. exists x. g(f(x)) = z)", types: XY },
    { id: "fmix3", goal: "g = h -> g circ f = h circ f", types: XY },
  ];
  let checked = 0;
  for (const q of items) for (let run = 0; run < 40; run++) {
    const g = L.start(q, ms, Q.PIN);
    assert.ok(g.types, q.id + " types");
    for (let move = 0; move < 30; move++) {
      const ws = L.shops(g).filter(x => !x.c.kids), at = ws[rnd(ws.length)].at, c = L.ctxAt(g, at), r = rnd(12);
      const ls = [...g.names].filter(n => !L.upper(n)), el = ["x", "y", "z", "w", ...ls], fs = ["f", "g", "h", "id"];
      const pick = () => { const k = rnd(4); return k === 0 ? el[rnd(el.length)] : k === 1 ? fs[rnd(4)] + "(" + el[rnd(el.length)] + ")" : k === 2 ? fs[rnd(4)] + " circ " + fs[rnd(4)] : fs[rnd(3)] + "(" + fs[rnd(3)] + "(" + el[rnd(el.length)] + "))"; };
      try {
        if (r === 0) L.step(g, { op: "assume", at });
        else if (r === 1) L.step(g, rnd(2) ? { op: "fix", at } : { op: "witness", at, t: pick() });
        else if (r === 2 && c.bench.length) L.step(g, rnd(2) ? { op: "spec", at, b: rnd(c.bench.length), t: pick() } : { op: "obtain", at, b: rnd(c.bench.length) });
        else if (r === 3) { const a = L.applies(g, at); if (a.length) L.step(g, a[rnd(a.length)].step); }
        else if (r === 4) L.step(g, { op: "refl", at, t: pick() });
        else if (r === 5) L.step(g, { op: "reflg", at });
        else if (r === 6 && c.bench.length) L.step(g, { op: "cases", at, b: rnd(c.bench.length) });
        else if (r === 7) { const ps = [[], ...L.paths(c.goal)], o = L.options(g, at, "g", ps[rnd(ps.length)]); if (o.length) L.step(g, o[rnd(o.length)].step); }
        else if (c.bench.length) {
          const b = rnd(c.bench.length), ps = [[], ...L.paths(c.bench[b].s)], o = L.options(g, at, b, ps[rnd(ps.length)]);
          if (o.length) { const st = o[rnd(o.length)].step; L.step(g, st.fill && rnd(2) ? { ...st, fill: Object.fromEntries(Object.keys(st.fill).map(k => [k, pick()])) } : st); }
        }
      } catch (e) { /* refused */ }
      L.closeAll(g);
      for (const w of L.shops(g)) for (const blk of [...w.c.bench, ...(w.c.done ? [{ s: w.c.goal }] : [])]) {
        assert.doesNotThrow(() => L.typesOf([blk.s, ...w.c.hyps], g.types), `${q.id}: ill-typed ${L.show(blk.s)}`);
        for (let k = 0; k < 6; k++) {
          const names = Object.fromEntries([...g.names].filter(v => v in g.types).map(v => [v, g.types[v]]));
          const m = funModel(names, rnd);
          if (!m) continue;
          let ok;
          try { if (!w.c.hyps.every(x => L.holds(x, m.env, 5, m.T))) continue; ok = L.holds(blk.s, m.env, 5, m.T); } catch (e) { continue; }
          assert.ok(ok, `${q.id}: false ${L.show(blk.s)} in "${w.at}" holding ${w.c.hyps.map(L.show).join("; ")}`);
          checked++;
        }
      }
    }
    if (q.trap) assert.ok(!L.ctxAt(g, "").done, q.id + " is false and must stay unproved");
  }
  assert.ok(checked > 3000, checked + " checks");
});

test("in the two numeral quests before induction, refl does not read through numerals (airetho)", () => {
  for (const id of ["isone", "oneone"]) assert.ok(Q.QUESTS[idx(id)].strict, id);
  const i = idx("isone"), g = fresh(i);
  assert.throws(() => L.step(g, { op: "reflg", at: "" }), /two sides are the same/);
  L.step(g, { op: "unfoldg", at: "", path: [1] });
  L.step(g, { op: "reflg", at: "" });
  assert.ok(g.root.done && L.count(g.steps) === 1, "unfolding is free");
  // everywhere else refl still reads 1 as S(0)
  const h = L.start({ id: "t", goal: "S(0)=1" }, []);
  L.step(h, { op: "reflg", at: "" });
  assert.ok(h.root.done);
});

test("two inclusions merge into one equality once both are crafted, and it is true", () => {
  for (const x of Q.MERGED) {
    const all = allDone(Q.QUESTS.length), but = new Set([...all].filter(id => id !== x.of[1]));
    assert.ok(Q.playMachines(all).some(m => m.id === x.id) && !Q.playMachines(but).some(m => m.id === x.id));
    assert.ok(!Q.machinesFor(idx(x.of[1]), all).some(m => m.id === x.id), "not in the quest that proves the second half");
    const g = L.start({ id: "u", goal: x.goal, types: x.types }, Q.playMachines(all), Q.PIN);
    L.step(g, { op: "rwg", at: "", path: [0], m: x.id, dir: "lr" });
    L.step(g, { op: "reflg", at: "" });
    assert.ok(g.root.closed || g.root.done);
  }
});

test("types a player declares for a conjecture (#39): read, refused in words, and never left half open", () => {
  const D = (text, s) => L.declared(text, L.parse(s));
  assert.equal(D("  ", "a=a"), null);
  assert.deepEqual(D("f, g : X -> Y, a : X", "f(a)=g(a)"), { f: "X → Y", g: "X → Y", a: "X" });
  assert.deepEqual(D("A : Set X", "A subset A"), { A: "Set X" });
  assert.throws(() => D("f : X -> Q", "f(a)=f(a)"), /can’t read the type/);
  assert.throws(() => D("f", "inj f"), /Add a type for f/);
  assert.throws(() => D("f X", "inj f"), /Write types like/);
  assert.throws(() => D("h : X", "inj f"), /free variable/);
  assert.throws(() => D("a : X, a : Y", "a=a"), /two types/);
  assert.throws(() => D("a : X", "a+0=a"), /needs a number/);
  assert.throws(() => D("a : X", "a=a and b=b"), /Add a type for b/);
  // a workshop would settle y to X and the machine to ℕ: "X has one element, so ℕ has" must not get through
  const bad = "a=a -> ((forall x : X. forall z : X. x=z) -> forall y. forall w. y=w)";
  assert.throws(() => D("a : X", bad), /undecided/);
  assert.throws(() => D("a : X", "a=a -> inj id"), /undecided/);
  assert.ok(D("a : X", bad.replace("forall y. forall w.", "forall y : X. forall w : X.")));
  // the lemma's machine keeps its types: it takes any X → Y, and nothing that doesn't fit
  const types = D("f : X -> Y, a : X, b : X", "a=b -> f(a)=f(b)");
  const m = L.questMachine({ id: "u1", name: "Lemma 1", goal: "a=b -> f(a)=f(b)", types });
  assert.deepEqual(Object.fromEntries(Object.entries(L.scheme(m)).map(([k, t]) => [k, L.showT(t)])), { a: "X", b: "X", f: "X → Y" });
  const g = L.start({ goal: "h(c)=h(c)", types: { h: "Y -> Z" } }, [m], Q.PIN);
  L.step(g, { op: "make", at: "", m: "u1", fill: { a: "c", b: "c", f: "h" } });
  assert.equal(L.show(g.root.bench[0].s), "c = c → h(c) = h(c)");
  assert.throws(() => L.step(g, { op: "make", at: "", m: "u1", fill: { a: "0", b: "0", f: "h" } }));
});
