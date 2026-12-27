/* Mathcraft proof engine (#33). Pure: no DOM, runs in the page and in Node.
 *
 * Terms are arrays. Numbers: ["0"], ["S", t], ["+", a, b], ["*", a, b], ["^", a, b], ["v", "a"] (lowercase letter),
 * and numerals ["#", k] for k ≥ 1: a numeral is a definition, like ∨ (airetho): 1 is S(0), 2 is S(1). A typed 2 stays
 * a 2 (a·1 = a reads as it should); a pattern S(b) sees through it, a pattern 1 never matches a plain S(0) until
 * it is folded, and folding or unfolding one is a free `unfold` step.
 * Quantifiers (#33): ["∀", ["v", "a"], A] and ["∃", ["v", "a"], A] bind a number; ["@", ["v", "P"], t, …] is a
 * predicate P(t, …) about numbers. ∃a. A is a definition, ¬∀a. ¬A. Statements are the same up to the names of
 * bound variables (`same`), `subst` never captures, and `vars` are the free ones. In a machine a predicate is a
 * slot too: P(a) under a ∀a takes whatever statement about a stands there (`match`).
 * Statements: ["=", l, r] between numbers; ["→", A, B], ["∧", A, B], ["∨", A, B], ["↔", A, B] between statements; ["⊥"] (false),
 * ["⊤"] (true); ["v", "P"] (capital letter). "not A" is A → ⊥ and has no node of its own: `show` (and the page)
 * just write A → ⊥ as ¬A, as notation (#33), so ¬(P → ¬Q) is how the definition of P ∧ Q reads.
 * Order (#33): ["≤", a, b] between numbers is a definition too, ∃c. a + c = b (c the first letter from c on that a
 * and b don't use). Witness and Take a witness read a ≤ as that ∃; Unfold shows it. ["<", a, b] is S(a) ≤ b.
 * Divisibility (#33): ["∣", a, b] is a definition the same way, ∃c. a·c = b.
 * Set-builder (#33): ["{", ["v", "x"], P] is the set of the elements x with P, a binder like ∀. y ∈ {x | P} is a
 * definition, P with y for x (comprehension; safe here because elements and sets are different sorts), and so is
 * y ∈ ∅, which is ⊥: ∅ is {x | ⊥}, so that nothing is in it is a theorem, not an axiom (airetho).
 * Definitions (#33): A ∨ B is ¬A → B, A ∧ B is ¬(A → ¬B), ⊤ is ⊥ → ⊥, A ↔ B is (A → B) ∧ (B → A) (`unfold`,
 * `folds`). The engine sees through them one way only: wherever a pattern wants an implication (modus ponens,
 * Assume, Apply, any → in a machine), a ∧ / ∨ / ⊤ / ↔ is read as its definition, and where it wants an ∧ so is a
 * ↔ (the and-machines take it apart and make it); a machine about ∨ never matches a plain ¬A → B until it is
 * folded. A goal counts as reached by a block that is the same once both are unfolded (`sameDef`).
 * A path is a list of child indexes (0-based), so [1, 0] in an equation is the first child of the right side.
 *
 * A variable means two different things depending on where it sits:
 *   - in a machine (axiom or proved theorem) it is a SLOT that matches any term of its kind;
 *   - on the bench and in a hypothesis it is one fixed unknown number (or statement), matching only itself.
 * That difference is the whole soundness story of the workshops: inside, 0+a=a is a fact about this a; once the
 * quest is done it becomes a machine with a slot.
 *
 * Machines: { id, name, stmt } states a theorem. If it is an equation it rewrites numbers in either direction on
 *             any subterm; if it is a biconditional A ↔ B it rewrites statements the same way (a part that reads
 *             A becomes B, anywhere, or the whole block); any stmt can be put on the bench with its slots filled
 *             (`make`).
 *           { id, name, premises: [stmt], concl } is a rule: blocks matching the premises, in order, are used up
 *             and the conclusion takes the first one's place. A proved implication A → (B → C) becomes the rule
 *             A, B gives C (questMachine), and keeps `stmt` so the implication itself can still be made as a block.
 *             A quest's `takes` says how many of its arrows are hypotheses (default: all): Swapping assumptions,
 *             (P → (Q → R)) → (Q → (P → R)), takes 1 and gives Q → (P → R), not R from three blocks.
 *           { id: "induct" } and { id: "assume" } open workshops.
 *
 * A proof is a list of steps replayed by `replay`, each aimed at a workshop `at`: "" is the quest itself, "b" / "s"
 * the base and step workshops of its induction, "a" the workshop of its assumption, "sb" the base inside the step...
 *   { op: "refl", at, t }                     new block t = t (t: number term or string)
 *   { op: "hyp", at, i }                      copy hypothesis i onto the bench (tagged as depending on it)
 *   { op: "make", at, m, fill }               put machine m's statement on the bench, its slots filled from
 *                                             fill = { a: term, ... } ("stamp" is the old name for the slotless case)
 *   { op: "rw", at, b, path, m, dir, fill }   rewrite block b at path with equality or biconditional m ("h0" =
 *                                             hypothesis 0), dir "lr" | "rl"; fill gives the slots that direction
 *                                             leaves open (0 → a·0 needs an a); path [] (the whole block) only
 *                                             for a biconditional
 *   { op: "rule", at, b, m, others, fill }    apply rule m to block b (+ other blocks, in premise order): they are
 *                                             used up and the conclusion replaces b; fill gives slots of the
 *                                             conclusion that the premises don't fix (⊥ gives P, for any P)
 *   { op: "induct", at, v }                   split the goal by induction on the number v: workshops for 0 and S(v)
 *   { op: "assume", at }                      for a goal A → B: a workshop that holds A (already on its bench) with
 *                                             goal B
 *   { op: "apply", at, b | m, fill }          work backwards: block b (or held fact m = "h0") of the form P → goal,
 *                                             used up, leaves the goal P; a rule m whose conclusion fits the goal
 *                                             leaves one workshop per premise ("1", "2", ...); fill = open slots
 *   { op: "have", at, s }                     a lemma mid-proof: workshop "l" with goal s, then "c" with the old goal
 *                                             that holds s
 *   { op: "rwg", at, path, m, dir, fill }     rewrite the goal itself with an equality (the Goal lever upgrade)
 *   { op: "unfold", at, b, path, as }         free: replace a ∧ / ∨ / ⊤ by its definition, or with `as` fold a
 *                                             definition back into that connective
 *   { op: "unfoldg", at, path, as }           free: the same on the goal
 *   { op: "byc", at }                         proof by contradiction: a workshop "x" that holds ¬goal with goal ⊥
 *                                             (Apply Double negation + Assume in one go; one step, airetho)
 *   { op: "fix", at, v }                      for a goal ∀a. A: a workshop "f" whose goal is A about one fixed, arbitrary
 *                                             number (named v, by default the bound letter, fresh if that is taken)
 *   { op: "spec", at, b, t }                  a block ∀a. A becomes A with the number t for a
 *   { op: "witness", at, t }                  for a goal ∃a. A: a workshop "w" whose goal is A with t for a
 *   { op: "obtain", at, b, v }                a block ∃a. A: a workshop "o" with the same goal that holds A about a
 *                                             number v nothing else is known about (fresh)
 *   { op: "cases", at, b }                    take block b apart: P ∧ Q (or P ↔ Q) becomes two blocks; P ∨ Q splits
 *                                             the workshop in two with the same goal, "p" holding P and "q" Q
 *   { op: "qed", at, b }                      free: block b is the goal, so this workshop is done. Nothing finishes
 *                                             by itself (airetho): the player says when. `withQed` adds these to
 *                                             step lists written before it existed.
 * New workshops start with a copy of the bench they split from (with 0 for v in an induction's base case): those
 * blocks hold for every value of v, since the facts held about v go back into the goal (`induct` puts each
 * hypothesis that mentions v in front of the goal as A → …, and puts away the blocks made from them).
 *   { op: "make", at, m, fill, one }         (one: "lr" / "rl") a ↔ machine stamps A → B / B → A instead of itself
 *   held implications: a rule step with m "hN" uses hypothesis N, A → B, as a rule taking A (no slots)
 *   { op: "dup", at, b }                      a copy of block b next to it (a step: rules use blocks up)
 *   { op: "del", at, b }                      throw block b away, not counted as a step
 *   { op: "reflg", at }                       refl closes a goal that reads t = t (airetho): one step, no block
 *   { op: "pin", at, b }                      free: pin or unpin block b. A pinned block is never used up or changed:
 *                                             a rule leaves it where it is and puts its conclusion next to it, a
 *                                             rewrite or Specialise makes a new block right after it, and it can't
 *                                             be thrown away. With start(…, { pin: "ih" }) (the page, and the
 *                                             reference proofs) the induction hypothesis starts on the bench of
 *                                             the step, pinned (airetho: pinning everything held was clutter), and
 *                                             in a base case the letter being inducted on is not in play. With
 *                                             { pin: true } (proofs saved in the first week of pins) everything a
 *                                             workshop holds starts pinned. Without it (older proofs) nothing is.
 *   blocks as machines (airetho): m "bN" in a rw / rwg step is block N of the bench, an equation or a ↔ about
 *                                             these particular numbers (no slots, like a held fact); in a rule
 *                                             step it is a block A → B, which takes a block A and gives B.
 * A workshop is done once a qed step closes it, or when its sub-workshops are all done.
 * `follow` finds where a player stands on a reference proof, one workshop at a time (the page's hints).
 */
(function (root) {
  "use strict";

  const Z = ["0"];
  const S = t => ["S", t];
  const plus = (a, b) => ["+", a, b];
  const V = n => ["v", n];
  const eq = (l, r) => ["=", l, r];
  const isVar = t => t[0] === "v" || t[0] === "s";                     // ["s", "A"] is a set (#33): its own sort, not a statement
  const upper = n => n >= "A" && n <= "Z";
  /* statements (as opposed to numbers) */
  const CONNECTIVES = "→∧∨↔", QUANT = "∀∃", SETOPS = "∪∩∖";
  const BIND = "∀∃{↦";                                                  // the binders: the quantifiers, {x | P} and x ↦ t
  const isForm = t => t[0] === "=" || t[0] === "≤" || t[0] === "<" || t[0] === "∣" || t[0] === "∈" || t[0] === "∉" || t[0] === "⊆" || t[0] === "inj" || t[0] === "surj" || CONNECTIVES.includes(t[0]) || QUANT.includes(t[0]) || t[0] === "@" || t[0] === "⊥" || t[0] === "⊤" || (t[0] === "v" && upper(t[1]));
  /* sets (#33): a capital letter where a set is wanted, ∅, and A ∪ B, A ∩ B, A ∖ B */
  const isSet = t => t[0] === "s" || t[0] === "∅" || t[0] === "{" || t[0] === "img" || t[0] === "pre" || (t[0].length === 1 && SETOPS.includes(t[0]));
  /* the sort of a term: "n" a number (or, in the sets world, an element), "p" a statement, "s" a set */
  const sortOf = t => (isForm(t) ? "p" : isSet(t) ? "s" : "n");
  /* a capital letter read as a set instead of a statement (null if t is neither a set nor a capital letter) */
  const toSet = t => (isSet(t) ? t : t[0] === "v" && upper(t[1]) ? ["s", t[1]] : null);
  /* the parts of a term, which is what paths count: a quantifier has one (its body, not the variable it binds), a
     predicate P(a, b) has its arguments (not its name) */
  const off = t => (BIND.includes(t[0]) || t[0] === "@" ? 2 : 1);
  const kids = t => (isVar(t) || t[0] === "0" || t[0] === "#" || t[0] === "∅" ? [] : t.slice(off(t)));
  const rebuild = (t, f) => [...t.slice(0, off(t)), ...kids(t).map(f)];
  /* ¬A, i.e. A → ⊥ */
  const neg = t => t[0] === "→" && t[2][0] === "⊥";
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  /* a binder's letter may carry the type it ranges over, ["v", "x", type] (#39: ∀x : X. …, where nothing else in the
     statement says what x is). Renaming keeps it; two binders are the same only if they carry the same type. */
  const rebind = (node, y) => (node.length > 2 ? ["v", y, node[2]] : V(y));
  const sameAnn = (a, b) => (a.length > 2) === (b.length > 2) && (a.length < 3 || JSON.stringify(a[2]) === JSON.stringify(b[2]));

  /* the same statement, up to the names of bound variables: ∀a. P(a) is ∀b. P(b) */
  function same(a, b, ea = [], eb = []) {
    if (a[0] !== b[0] || a.length !== b.length) return false;
    if (a[0] === "#") return a[1] === b[1];
    if (isVar(a)) { const i = ea.lastIndexOf(a[1]), j = eb.lastIndexOf(b[1]); return i === j && (i >= 0 || a[1] === b[1]); }
    if (BIND.includes(a[0])) return sameAnn(a[1], b[1]) && same(a[2], b[2], [...ea, a[1][1]], [...eb, b[1][1]]);
    if (a[0] === "@" && a[1][1] !== b[1][1]) return false;
    for (let i = off(a); i < a.length; i++) if (!same(a[i], b[i], ea, eb)) return false;
    return true;
  }
  /* the free variables of a term: letters for numbers, capitals for statements and for predicates (P in P(a)) */
  function vars(t, out = new Set(), bound = []) {
    if (isVar(t)) { if (!bound.includes(t[1])) out.add(t[1]); }
    else if (BIND.includes(t[0])) vars(t[2], out, [...bound, t[1][1]]);
    else { if (t[0] === "@") out.add(t[1][1]); for (const k of kids(t)) vars(k, out, bound); }
    return out;
  }
  /* what kind of thing each free letter is: { a: "n", P: "p", A: "s", R: "pred" } */
  function sorts(t, out = {}, bound = []) {
    if (t[0] === "v") { if (!bound.includes(t[1])) out[t[1]] = upper(t[1]) ? "p" : "n"; }
    else if (t[0] === "s") out[t[1]] = "s";
    else if (BIND.includes(t[0])) sorts(t[2], out, [...bound, t[1][1]]);
    else { if (t[0] === "@") out[t[1][1]] = "pred"; for (const k of kids(t)) sorts(k, out, bound); }
    return out;
  }
  /* the predicates a statement applies, with how many arguments: { P: 1, R: 2 } */
  function preds(t, out = {}) {
    if (t[0] === "@") out[t[1][1]] = t.length - 2;
    for (const k of kids(t)) preds(k, out);
    return out;
  }
  function at(t, path) {
    for (const i of path) { t = kids(t)[i]; if (!t) return null; }
    return t;
  }
  /* the variables bound around the part at path (by the quantifiers on the way down to it) */
  function boundAt(t, path) {
    const out = [];
    for (const i of path) { if (BIND.includes(t[0])) out.push(t[1][1]); t = kids(t)[i]; if (!t) break; }
    return out;
  }
  function put(t, path, sub) {
    if (!path.length) return sub;
    const c = t.slice(), k = path[0] + off(t);
    c[k] = put(t[k], path.slice(1), sub);
    return c;
  }
  const LETTERS = "abcdefghijklmnopqrstuvwxyz";
  const fresh = (want, taken) => (taken.has(want) ? [...LETTERS].find(x => !taken.has(x)) || want + "'" : want);
  /* Replace free variables: b maps a name to a term, or (for a predicate) to { lam: [names], body } or to another
     predicate's variable. Never captures: a bound variable that would catch something put under it is renamed. */
  function subst(t, b) {
    if (isVar(t)) return own(b, t[1]) && !b[t[1]].lam ? b[t[1]] : t;
    if (t[0] === "0" || t[0] === "#") return t;
    if (BIND.includes(t[0])) {
      const x = t[1][1], inner = {}, incoming = new Set();
      for (const k of vars(t[2])) if (k !== x && own(b, k)) { inner[k] = b[k]; vars(b[k].lam ? b[k].body : b[k], incoming, b[k].lam || []); }
      if (!Object.keys(inner).length) return t;
      if (!incoming.has(x)) return [t[0], t[1], subst(t[2], inner)];
      const y = fresh(x, new Set([...incoming, ...vars(t[2])]));
      return [t[0], rebind(t[1], y), subst(subst(t[2], { [x]: V(y) }), inner)];
    }
    if (t[0] === "@") {
      const args = t.slice(2).map(k => subst(k, b)), h = own(b, t[1][1]) ? b[t[1][1]] : null;
      if (h && h.lam) return subst(h.body, Object.fromEntries(h.lam.map((x, i) => [x, args[i]])));
      return ["@", h && isVar(h) ? h : t[1], ...args];
    }
    return rebuild(t, k => subst(k, b));
  }
  /* every letter a binder binds somewhere in t */
  function binders(t, out = new Set()) {
    if (BIND.includes(t[0])) out.add(t[1][1]);
    for (const k of kids(t)) binders(k, out);
    return out;
  }
  /* The same statement with no letter bound twice, one inside the other (airetho): ∀x. x ∈ {x | x ∈ A} is correct and
     unreadable, ∀y. y ∈ {x | x ∈ A} says the same. The outer one changes, to a letter the statement doesn't use. */
  function tidy(t) {
    const used = new Set([...binders(t), ...vars(t)]);
    return (function walk(u) {
      if (!kids(u).length) return u;
      const r = rebuild(u, walk);
      if (!BIND.includes(r[0]) || !binders(r[2]).has(r[1][1])) return r;
      const x = r[1][1], i = LETTERS.indexOf(x), y = [...LETTERS.slice(i + 1), ...LETTERS.slice(0, i)].find(l => !used.has(l));
      if (!y) return r;
      used.add(y);
      return [r[0], rebind(r[1], y), subst(r[2], { [x]: V(y) })];
    })(t);
  }
  /* Match a pattern against a term. With slots, the pattern's free variables bind, consistently: letters to numbers,
     capitals to statements, and a predicate P(x) whose arguments are variables the pattern binds takes whatever
     stands there, as a statement about x ({ lam, body }); P(…) elsewhere is then checked against that. Without
     slots (a fact held in a workshop) every variable must be itself. Bound variables match by position, and
     nothing bound in the term may leak into a slot. With slots given as a machine's types (`scheme`) and a workshop
     in TY, types have to agree too (#39): a slot takes only a term of its type, and a ∀ in the pattern only a ∀ over
     the same type (pt / tt: the types of the letters bound so far). The open types of the machine go in b.τ. */
  function match(pat, t, b, slots, ep = [], et = [], pt = [], tt = []) {
    if (!b) return null;
    if (pat[0] === "→") while (isDef(t)) t = unfold(t);                   // a definition is read as what it stands for
    else if (pat[0] === "∧" && t[0] === "↔") t = unfold(t);
    else if ("∨∧⊥".includes(pat[0]) && t[0] === "∈" && isDef(t)) t = unfold(t);   // x ∈ A ∪ B is read as x ∈ A ∨ x ∈ B (sets, #33)
    else if (pat[0] === "∀" && (t[0] === "⊆" || t[0] === "inj" || t[0] === "surj")) t = unfold(t);   // A ⊆ B, Inj f, Surj f as their ∀                 // A ⊆ B as its ∀
    else if (pat[0] === "S" && t[0] === "#") t = unfold(t);              // S(b) fits 2, with b = 1
    const leaks = x => { for (const v of vars(x)) if (et.includes(v)) return true; return false; };
    if (isVar(pat)) {
      const i = ep.lastIndexOf(pat[1]);
      if (i >= 0) return isVar(t) && et.lastIndexOf(t[1]) === i ? b : null;      // bound in the pattern: the same position
      if (!slots) return t[0] === pat[0] && t[1] === pat[1] && !et.includes(t[1]) ? b : null;
      if (sortOf(pat) !== sortOf(t) || leaks(t)) return null;
      if (own(b, pat[1])) return !b[pat[1]].lam && same(b[pat[1]], t) ? b : null;
      return typed(slots) ? fitSlot({ ...b, [pat[1]]: t }, slots[pat[1]], t, et, tt) : { ...b, [pat[1]]: t };
    }
    if (pat[0] === "@") {
      const P = pat[1][1], args = pat.slice(2);
      if (!slots || ep.includes(P)) {
        if (t[0] !== "@" || t[1][1] !== P || t.length !== pat.length) return null;
        for (let i = 2; i < pat.length && b; i++) b = match(pat[i], t[i], b, slots, ep, et, pt, tt);
        return b;
      }
      if (!isForm(t)) return null;
      const here = args.map(a => (isVar(a) ? ep.lastIndexOf(a[1]) : -1));
      if (own(b, P)) {                                                    // known: put the arguments in and compare
        if (!b[P].lam) return null;
        const ren = {};
        ep.forEach((x, i) => { ren[x] = V(et[i]); });
        const filled = args.map(a => subst(subst(a, ren), b));
        for (const a of args) for (const v of vars(a)) if (!ep.includes(v) && !own(b, v)) return null;
        return same(subst(b[P].body, Object.fromEntries(b[P].lam.map((x, i) => [x, filled[i]]))), t) ? b : null;
      }
      if (here.some(i => i < 0) || new Set(here).size !== here.length) return null;   // P(x, y) with x, y bound and different
      const lam = here.map(i => et[i]);
      for (const v of vars(t)) if (et.includes(v) && !lam.includes(v)) return null;   // something else bound would leak
      if (!typed(slots) || !slots[P]) return { ...b, [P]: { lam, body: t } };
      const s = unifyT(inst(slots[P]), here.reduceRight((r, i) => FN(tt[i] || tvar(), r), PROP), b.τ || {});   // a predicate on the bound letters' types
      return s ? { ...b, [P]: { lam, body: t }, τ: s } : null;
    }
    if (pat[0] !== t[0] || pat.length !== t.length) return null;
    if (pat[0] === "#") return pat[1] === t[1] ? b : null;
    if (BIND.includes(pat[0])) {
      if (!sameAnn(pat[1], t[1])) return null;
      let pT = tvar(), tT = tvar();
      if (typed(slots)) {                                                 // ∀a in the pattern only takes a ∀ over a's type
        try {
          const p = binderT(pat, instAll(slots), ep.map((x, i) => [x, pt[i]]), b.τ || {}), q = binderT(t, TY, et.map((x, i) => [x, tt[i]]), p.s);
          const s = unifyT(p.ty, q.ty, q.s);
          if (!s) return null;
          [pT, tT, b] = [p.ty, q.ty, { ...b, τ: s }];
        } catch (e) { /* a term that doesn't type: leave it to the slots */ }
      }
      return match(pat[2], t[2], b, slots, [...ep, pat[1][1]], [...et, t[1][1]], [...pt, pT], [...tt, tT]);
    }
    for (let i = 1; i < pat.length && b; i++) b = match(pat[i], t[i], b, slots, ep, et, pt, tt);
    return b;
  }
  /* types are checked when slots are a machine's types and the step is in a workshop (TY) */
  const typed = slots => !!TY && !!slots && slots !== true;
  const instAll = sch => Object.fromEntries(Object.entries(sch).map(([k, ty]) => [k, inst(ty)]));
  /* bind a slot of type ty to term t (letters et bound around it, of types tt): null if t is of another type */
  function fitSlot(b, ty, t, et, tt) {
    if (!ty) return b;
    let r;
    try { r = typeIn(t, TY, et.map((x, i) => [x, tt[i]]), b.τ || {}); } catch (e) { return null; }
    const s = unifyT(inst(ty), r.ty, r.st.s);
    return s ? { ...b, τ: s } : null;
  }

  /* ---------- definitions ---------- */
  const DEFS = "∧∨⊤↔∃≤<⊆∉∣", F = ["⊥"], isF = t => t[0] === "⊥";
  /* x ∈ A is a definition only when A is not a plain set letter: x ∈ A ∪ B is x ∈ A ∨ x ∈ B, and so on; x ∈ {y | P}
     is P about x, and x ∈ ∅ is ⊥ (∅ is {y | ⊥}) */
  const isDef = t => DEFS.includes(t[0]) || (t[0] === "∈" && (SETOPS.includes(t[2][0]) || t[2][0] === "{" || t[2][0] === "∅" || t[2][0] === "img" || t[2][0] === "pre")) || funDef(t);
  /* functions (#39): (x ↦ t)(a) is t about a, Inj f and Surj f are their ∀ statements. id and ∘ are not
     definitions (airetho): the player proves that such functions exist, and then id(x) = x and (g ∘ f)(x) = g(f(x))
     are machines (gates fid, fcomp). */
  const funDef = t => (t[0] === "ap" && t[1][0] === "↦") || t[0] === "inj" || t[0] === "surj";
  /* two letters for an unfolded Inj / Surj, neither used by f nor in `avoid` */
  const twoFor = (t, avoid, first) => {
    const taken = new Set([...vars(t), ...(avoid || [])]), pick = from => [...from].find(l => !taken.has(l) && (taken.add(l), true));
    return first === "y" ? [pick("yzwvutsrqp"), pick("xwvutsrqpn")] : [pick("xyzwvutsrq"), pick("yzwvutsrqp")];
  };
  /* a bound letter for an unfolded ≤ or ∣: the first from c on that neither side uses, nor anything in `avoid` */
  const boundFor = (t, avoid) => { const taken = new Set([...vars(t[1]), ...vars(t[2]), ...(avoid || [])]); return [..."cdefghijklmnopqrstuvwxyzab"].find(l => !taken.has(l)) || "c'"; };
  function unfold(t, avoid) {
    if (t[0] === "ap" && t[1][0] === "↦") return subst(t[1][2], { [t[1][1][1]]: t[2] });   // (x ↦ t)(a) is t with a for x
    if (t[0] === "inj") {                                                 // ∀x. ∀y. f(x) = f(y) → x = y
      const [x, y] = twoFor(t, avoid, "x"), f = t[1];
      return ["∀", V(x), ["∀", V(y), ["→", eq(["ap", f, V(x)], ["ap", f, V(y)]), eq(V(x), V(y))]]];
    }
    if (t[0] === "surj") {                                                // ∀y. ∃x. f(x) = y
      const [y, x] = twoFor(t, avoid, "y");
      return ["∀", V(y), ["∃", V(x), eq(["ap", t[1], V(x)], V(y))]];
    }
    if (t[0] === "∈") {                                                   // membership of a union, intersection, difference
      const [x, A] = [t[1], t[2]], m = Y => ["∈", x, Y];
      if (A[0] === "∪") return ["∨", m(A[1]), m(A[2])];
      if (A[0] === "∩") return ["∧", m(A[1]), m(A[2])];
      if (A[0] === "∖") return ["∧", m(A[1]), ["∉", x, A[2]]];
      if (A[0] === "{") return subst(A[2], { [A[1][1]]: x });           // comprehension: x ∈ {y | P} is P about x
      if (A[0] === "∅") return F;                                         // ∅ is {y | ⊥}
      if (A[0] === "pre") return ["∈", ["ap", A[1], x], A[2]];             // x ∈ f⁻¹(B): f(x) ∈ B
      if (A[0] === "img") {                                               // y ∈ f[A]: some z in A that f sends to y
        const taken = new Set([...vars(x), ...vars(A), ...(avoid || [])]), z = [..."xzwuvtsrqpnmkjhgedcba"].find(l => !taken.has(l)) || "x'";
        return ["∃", V(z), ["∧", ["∈", V(z), A[2]], eq(["ap", A[1], V(z)], x)]];
      }
      return null;
    }
    if (t[0] === "∉") return ["→", ["∈", t[1], t[2]], F];              // x ∉ A is ¬(x ∈ A), which may unfold further (airetho)
    if (t[0] === "⊆") {                                                   // A ⊆ B: every element of A is in B
      const taken = new Set([...vars(t[1]), ...vars(t[2]), ...(avoid || [])]), x = [..."xyzwuvtsrqpnmkjhgfedcba"].find(l => !taken.has(l)) || "x'";
      return ["∀", V(x), ["→", ["∈", V(x), t[1]], ["∈", V(x), t[2]]]];
    }
    if (t[0] === "<") return ["≤", S(t[1]), t[2]];                        // a < b: the next number after a is still at most b
    if (t[0] === "∣") { const x = boundFor(t, avoid); return ["∃", V(x), eq(["*", t[1], V(x)], t[2])]; }   // a ∣ b: a times something is b
    if (t[0] === "≤") {                                                   // a ≤ b: some number added to a gives b
      // the bound letter: none that either side uses, nor (avoid) any the workshop already speaks about (airetho)
      const taken = new Set([...vars(t[1]), ...vars(t[2]), ...(avoid || [])]), x = [..."cdefghijklmnopqrstuvwxyzab"].find(l => !taken.has(l)) || "c'";
      return ["∃", V(x), eq(plus(t[1], V(x)), t[2])];
    }
    if (t[0] === "∃") return ["→", ["∀", t[1], ["→", t[2], F]], F];
    if (t[0] === "#") return S(t[1] > 1 ? ["#", t[1] - 1] : Z);
    if (t[0] === "↔") return ["∧", ["→", t[1], t[2]], ["→", t[2], t[1]]];
    if (t[0] === "∨") return ["→", ["→", t[1], F], t[2]];
    if (t[0] === "∧") return ["→", ["→", t[1], ["→", t[2], F]], F];
    if (t[0] === "⊤") return ["→", F, F];
    return null;
  }
  /* the connectives a statement can be folded back into, as terms (¬¬A is both A ∨ ⊥ and nothing else) */
  function folds(t) {
    const out = [];
    const mem = (a, b) => a[0] === "∈" && b[0] === "∈" && same(a[1], b[1]);   // two memberships of the same element
    if (t[0] === "∨" && mem(t[1], t[2])) out.push(["∈", t[1][1], ["∪", t[1][2], t[2][2]]]);
    if (t[0] === "∧" && mem(t[1], t[2])) out.push(["∈", t[1][1], ["∩", t[1][2], t[2][2]]]);
    if (t[0] === "∧" && (neg(t[2]) ? mem(t[1], t[2][1]) : t[2][0] === "∉" && mem(t[1], ["∈", ...t[2].slice(1)]))) out.push(["∈", t[1][1], ["∖", t[1][2], (neg(t[2]) ? t[2][1] : t[2])[2]]]);
    if (t[0] === "∀" && t[2][0] === "→" && mem(t[2][1], t[2][2]) && same(t[2][1][1], t[1]) && !vars(t[2][1][2]).has(t[1][1]) && !vars(t[2][2][2]).has(t[1][1])) out.push(["⊆", t[2][1][2], t[2][2][2]]);
    if (t[0] === "S" && (t[1][0] === "0" || (t[1][0] === "#" && t[1][1] < 20))) out.push(["#", t[1][0] === "0" ? 1 : t[1][1] + 1]);
    if (t[0] === "∧" && t[1][0] === "→" && t[2][0] === "→" && same(t[1][1], t[2][2]) && same(t[1][2], t[2][1])) out.push(["↔", t[1][1], t[1][2]]);
    if (t[0] === "∃" && t[2][0] === "=" && t[2][1][0] === "+" && same(t[2][1][2], t[1]) && !vars(t[2][1][1]).has(t[1][1]) && !vars(t[2][2]).has(t[1][1])) out.push(["≤", t[2][1][1], t[2][2]]);
    if (t[0] === "∃" && t[2][0] === "=" && t[2][1][0] === "*" && same(t[2][1][2], t[1]) && !vars(t[2][1][1]).has(t[1][1]) && !vars(t[2][2]).has(t[1][1])) out.push(["∣", t[2][1][1], t[2][2]]);
    if (t[0] === "∈" && t[1][0] === "ap") out.push(["∈", t[1][2], ["pre", t[1][1], t[2]]]);   // f(x) ∈ B is x ∈ f⁻¹(B)
    if (t[0] === "∃" && t[2][0] === "∧" && t[2][1][0] === "∈" && t[2][2][0] === "=") {   // ∃z. z ∈ A ∧ f(z) = y is y ∈ f[A]
      const [z, m, e] = [t[1], t[2][1], t[2][2]];
      if (same(m[1], z) && e[1][0] === "ap" && same(e[1][2], z) && [m[2], e[1][1], e[2]].every(u => !vars(u).has(z[1]))) out.push(["∈", e[2], ["img", e[1][1], m[2]]]);
    }
    const nofree = (f, xs) => xs.every(x => !vars(f).has(x));
    if (t[0] === "∀" && t[2][0] === "∀" && t[2][2][0] === "→") {           // ∀x. ∀y. f(x) = f(y) → x = y is Inj f
      const [x, y] = [t[1], t[2][1]], [a, b] = [t[2][2][1], t[2][2][2]];
      if (x[1] !== y[1] && a[0] === "=" && a[1][0] === "ap" && a[2][0] === "ap" && same(a[1][1], a[2][1]) && same(a[1][2], x) && same(a[2][2], y) && nofree(a[1][1], [x[1], y[1]]) && b[0] === "=" && same(b[1], x) && same(b[2], y)) out.push(["inj", a[1][1]]);
    }
    if (t[0] === "∀" && t[2][0] === "∃" && t[2][2][0] === "=") {          // ∀y. ∃x. f(x) = y is Surj f
      const [y, x, e] = [t[1], t[2][1], t[2][2]];
      if (x[1] !== y[1] && e[1][0] === "ap" && same(e[1][2], x) && same(e[2], y) && nofree(e[1][1], [x[1], y[1]])) out.push(["surj", e[1][1]]);
    }
    if (t[0] === "≤" && (t[1][0] === "S" || t[1][0] === "#")) out.push(["<", t[1][0] === "S" ? t[1][1] : unfold(t[1])[1], t[2]]);
    if (t[0] !== "→") return out;
    const [a, b] = [t[1], t[2]];
    if (isF(b) && a[0] === "∈") out.push(["∉", a[1], a[2]]);
    if (isF(b) && a[0] === "∀" && neg(a[2])) out.push(["∃", a[1], a[2][1]]);
    if (isF(b) && a[0] === "→" && a[2][0] === "→" && isF(a[2][2])) out.push(["∧", a[1], a[2][1]]);
    if (a[0] === "→" && isF(a[2])) out.push(["∨", a[1], b]);
    if (isF(a) && isF(b)) out.push(["⊤"]);
    return out;
  }
  function expand(t) {
    const u = unfold(t);
    if (u) return expand(u);
    return isVar(t) || t[0] === "0" ? t : rebuild(t, expand);   // numerals unfold all the way to S(…S(0))
  }
  const sameDef = (a, b) => same(a, b) || same(expand(a), expand(b));

  /* ---------- types (#39) ----------
   * Every letter has a type: ℕ ["ℕ"], Prop ["Prop"], a type letter X ["T", "X"], or a function type A → B
   * ["⇒", A, B]. A set of X's is a predicate on X, X → Prop, and a predicate P(a, b) on numbers is ℕ → ℕ → Prop.
   * ["?", n] is a type not known yet. In a workshop the type letters are fixed (X is one arbitrary type); in a
   * machine they are slots, like its letters: a theorem about any X holds for ℕ too.
   * Types are inferred from how a letter is used. What is still open at the end is settled by `settle`: a type
   * that something is a set of becomes X, anything else ℕ (so a = b → b = a is about numbers and A ⊆ A about the
   * elements of X, as they always were). A quest with `any: true` is true for every type, including an empty
   * one (the tests check that), so its machine leaves those types open: Symmetry works on elements and sets too.
   * Not settling everything to X is a soundness matter: ∃a. a = a holds in ℕ and fails for an empty type. */
  const NAT = ["ℕ"], PROP = ["Prop"], TL = x => ["T", x], FN = (a, b) => ["⇒", a, b], SETOF = a => FN(a, PROP);
  let tick = 0;
  const tvar = () => ["?", ++tick];
  function walkT(ty, s) { while (ty[0] === "?" && own(s, ty[1])) ty = s[ty[1]]; return ty; }
  function resolveT(ty, s) { ty = walkT(ty, s); return ty[0] === "⇒" ? FN(resolveT(ty[1], s), resolveT(ty[2], s)) : ty; }
  const occursT = (n, ty, s) => { ty = walkT(ty, s); return ty[0] === "?" ? ty[1] === n : ty[0] === "⇒" && (occursT(n, ty[1], s) || occursT(n, ty[2], s)); };
  /* unify two types under substitution s: the extended substitution, or null if they can't be the same */
  function unifyT(a, b, s) {
    a = walkT(a, s); b = walkT(b, s);
    if (a[0] === "?") return b[0] === "?" && b[1] === a[1] ? s : occursT(a[1], b, s) ? null : { ...s, [a[1]]: b };
    if (b[0] === "?") return unifyT(b, a, s);
    if (a[0] !== b[0]) return null;
    if (a[0] === "T") return a[1] === b[1] ? s : null;
    if (a[0] === "⇒") { s = unifyT(a[1], b[1], s); return s && unifyT(a[2], b[2], s); }
    return s;
  }
  const sameT = (a, b) => a[0] === b[0] && (a[0] === "T" ? a[1] === b[1] : a[0] === "⇒" ? sameT(a[1], b[1]) && sameT(a[2], b[2]) : a[0] !== "?" || a[1] === b[1]);
  function showT(ty, set) {
    if (ty[0] === "T") return ty[1];
    if (ty[0] === "?") return "?";
    if (ty[0] !== "⇒") return ty[0];
    if (ty[2][0] === "Prop" && (set || ty[1][0] === "T")) return "Set " + showT(ty[1]);   // X → Prop is Set X; ℕ → Prop stays a predicate unless asked
    return (ty[1][0] === "⇒" ? "(" + showT(ty[1]) + ")" : showT(ty[1])) + " → " + showT(ty[2]);
  }
  const bare = ty => (ty[0] === "ℕ" ? "numbers" : ty[0] === "T" ? ty[1] : ty[0] === "?" ? "something" : showT(ty));
  function wordT(ty) {
    if (ty[0] !== "⇒") return ty[0] === "ℕ" ? "a number" : ty[0] === "Prop" ? "a statement" : ty[0] === "T" ? "an element of " + ty[1] : "something";
    let n = 0, u = ty;
    while (u[0] === "⇒") { n++; u = u[2]; }
    if (u[0] !== "Prop") return "a function from " + bare(ty[1]) + " to " + bare(ty[2]);
    if (n > 1) return "a predicate of " + n + " things";
    return ty[1][0] === "ℕ" ? "a set of numbers" : ty[1][0] === "T" ? "a set of elements of " + ty[1][1] : "a set";
  }
  /* Infer the type of t. st = { s: substitution, env: free letter → type (filled in as letters are met), sets: the
     type variables something was a set of, binders: WeakMap binder node → the type of the letter it binds }.
     bound = [[name, type], …] for the letters bound around t. Throws an Error in words when t mixes types up. */
  function inferT(t, st, bound) {
    const ty = inferT0(t, st, bound);
    if (st.nodes) st.nodes.set(t, ty);
    return ty;
  }
  function inferT0(t, st, bound) {
    const need = (u, want, who) => {
      const ty = inferT(u, st, bound), s = unifyT(ty, want, st.s);
      if (!s) throw new Error(show(u) + " is " + wordT(resolveT(ty, st.s)) + ", but " + who + " needs " + wordT(resolveT(want, st.s)));
      st.s = s;
    };
    const setOf = () => { const a = tvar(); st.sets.push(a); return a; };
    const letter = n => { if (!own(st.env, n)) st.env[n] = tvar(); return st.env[n]; };
    const fit = (u, ty, want) => { const s = unifyT(ty, want, st.s); if (!s) throw new Error(u + " is " + wordT(resolveT(ty, st.s)) + " here, not " + wordT(resolveT(want, st.s))); st.s = s; return want; };
    switch (t[0]) {
      case "0": case "#": return NAT;
      case "S": need(t[1], NAT, "S(…)"); return NAT;
      case "+": case "*": case "^": need(t[1], NAT, { "*": "·" }[t[0]] || t[0]); need(t[2], NAT, { "*": "·" }[t[0]] || t[0]); return NAT;
      case "≤": case "<": case "∣": need(t[1], NAT, t[0]); need(t[2], NAT, t[0]); return PROP;
      case "=": { const a = inferT(t[1], st, bound); need(t[2], a, "the other side of = (" + show(t[1]) + ")"); return PROP; }
      case "∈": case "∉": { const x = inferT(t[1], st, bound); st.sets.push(x); need(t[2], SETOF(x), t[0] + " with " + show(t[1]) + " on its left"); return PROP; }
      case "⊆": { const a = setOf(); need(t[1], SETOF(a), "⊆"); need(t[2], SETOF(a), "⊆"); return PROP; }
      case "∪": case "∩": case "∖": { const a = setOf(); need(t[1], SETOF(a), t[0]); need(t[2], SETOF(a), t[0]); return SETOF(a); }
      case "∅": return SETOF(setOf());
      case "↦": {                                                         // x ↦ t: a function, from x's type to t's
        const a = t[1].length > 2 ? t[1][2] : tvar();
        st.binders.set(t, a);
        const ty = inferT(t[2], st, [...bound, [t[1][1], a]]);
        if (walkT(ty, st.s)[0] === "Prop") throw new Error("use x ↦ … for a function and {x | …} for a set");
        return FN(a, ty);
      }
      case "{": case "∀": case "∃": {
        const a = t[1].length > 2 ? t[1][2] : t[0] === "{" ? setOf() : tvar();
        if (t[0] === "{" && t[1].length > 2) st.sets.push(a);
        st.binders.set(t, a);
        const ty = inferT(t[2], st, [...bound, [t[1][1], a]]), s = unifyT(ty, PROP, st.s);
        if (!s) throw new Error("what follows " + (t[0] === "{" ? "the | in a set" : t[0] + t[1][1] + ".") + " has to be a statement");
        st.s = s;
        return t[0] === "{" ? SETOF(a) : PROP;
      }
      case "→": case "∧": case "∨": case "↔": need(t[1], PROP, t[0]); need(t[2], PROP, t[0]); return PROP;
      case "⊥": case "⊤": return PROP;
      case "@": {
        const args = t.slice(2).map(u => inferT(u, st, bound));
        return fit(t[1][1], letter(t[1][1]), args.reduceRight((r, a) => FN(a, r), PROP)), PROP;
      }
      case "s": return fit(t[1], letter(t[1]), SETOF(setOf()));
      case "id": { const a = tvar(); return FN(a, a); }
      case "∘": {                                                         // g ∘ f: first f, then g
        const [a, b, c] = [tvar(), tvar(), tvar()];
        need(t[2], FN(a, b), show(t[1]) + " ∘ " + show(t[2]));
        need(t[1], FN(b, c), show(t[1]) + " ∘ " + show(t[2]));
        return FN(a, c);
      }
      case "ap": {
        const f = inferT(t[1], st, bound), r = walkT(f, st.s);
        if (r[0] !== "⇒" && r[0] !== "?") throw new Error(show(t[1]) + " is " + wordT(resolveT(r, st.s)) + ", not a function: it can't be applied to " + show(t[2]));
        const a = tvar(), b = tvar(), s = unifyT(f, FN(a, b), st.s);
        if (!s) throw new Error(show(t[1]) + " is not a function");
        st.s = s;
        need(t[2], a, show(t[1]) + "(…)");
        return b;
      }
      case "inj": case "surj": need(t[1], FN(tvar(), tvar()), t[0] === "inj" ? "Inj" : "Surj"); return PROP;
      case "img": case "pre": {                                           // f[A] ⊆ Y and f⁻¹(B) ⊆ X, for f : X → Y
        const [a, b] = [setOf(), setOf()], name = show(t);
        need(t[1], FN(a, b), name);
        need(t[2], SETOF(t[0] === "img" ? a : b), name);
        return SETOF(t[0] === "img" ? b : a);
      }
      case "v": {
        if (upper(t[1])) return fit(t[1], letter(t[1]), PROP);
        for (let i = bound.length - 1; i >= 0; i--) if (bound[i][0] === t[1]) return bound[i][1];
        return letter(t[1]);
      }
    }
    throw new Error("the type of " + show(t) + " is unclear");
  }
  const newSt = env => ({ s: {}, env: { ...(env || {}) }, sets: [], binders: new WeakMap() });
  /* a type with what is still open settled: what something is a set of becomes X, anything else ℕ (or, with
     `open`, a type letter that stays a slot in a machine) */
  /* What an open type settles to in the workshop being played: ℕ, or, in a quest that declares types, its first
     type letter (X if it has one). One default for the whole workshop, so that id in "Inj id" and in "g ∘ f = id"
     is one function: rewriting one into the other never changes what a statement ranges over. */
  let DEF = null;
  const defaultFor = known => {
    const ls = [];
    const walk = ty => { if (ty[0] === "T") ls.push(ty[1]); else if (ty[0] === "⇒") { walk(ty[1]); walk(ty[2]); } };
    for (const ty of Object.values(typesIn(known) || {})) walk(ty);
    return ls.length ? TL(ls.includes("X") ? "X" : ls.sort()[0]) : NAT;
  };
  function settle(ty, st, open) {
    ty = resolveT(ty, st.s);
    const setty = new Set(st.sets.map(a => walkT(a, st.s)).filter(a => a[0] === "?").map(a => a[1]));
    const greek = st.greek || (st.greek = {});
    const go = u => (u[0] === "?" ? (setty.has(u[1]) ? TL("X") : open ? TL(greek[u[1]] || (greek[u[1]] = "αβγδεζ"[Object.keys(greek).length] || "ω")) : DEF || NAT) : u[0] === "⇒" ? FN(go(u[1]), go(u[2])) : u);
    return go(ty);
  }
  /* a type written as text: ℕ (N, nat), Prop, a capital type letter, Set A, A → B (→ to the right) */
  function parseT(src) {
    if (typeof src !== "string") return src;
    const toks = String(src).replace(/->|=>|⇒/g, "→").replace(/\bnat\b|\bN\b/g, "ℕ").match(/ℕ|Prop|Set|[A-Z]|→|\(|\)/g) || [];
    let i = 0;
    const atom = () => {
      const k = toks[i++];
      if (k === "(") { const t = arrow(); if (toks[i++] !== ")") throw new Error("bad type " + src); return t; }
      if (k === "ℕ") return NAT;
      if (k === "Prop") return PROP;
      if (k === "Set") return SETOF(atom());
      if (k && /^[A-Z]$/.test(k)) return TL(k);
      throw new Error("bad type " + src);
    };
    const arrow = () => { const a = atom(); if (toks[i] !== "→") return a; i++; return FN(a, arrow()); };
    const t = arrow();
    if (i !== toks.length) throw new Error("bad type " + src);
    return t;
  }
  const typesIn = known => (known ? Object.fromEntries(Object.entries(known).map(([k, v]) => [k, parseT(v)])) : known);
  /* the types of the letters in some statements, settled: { a: ℕ, A: Set X, P: Prop, … } */
  function typesOf(stmts, known, open) {
    const st = newSt(typesIn(known));
    for (const t of stmts) { const ty = inferT(t, st, []); if (!unifyT(ty, PROP, st.s)) throw new Error(show(t) + " is not a statement"); }
    return Object.fromEntries(Object.entries(st.env).map(([k, ty]) => [k, settle(ty, st, open)]));
  }
  /* Types typed by a player for a conjecture (#39): "f, g : X -> Y, a : X" → { f: "X → Y", … }, or null for none.
     A workshop and the lemma's machine settle an open type to different defaults, so a proof about one type could
     come out as a theorem about two: with types declared, nothing in the statement may be left open. */
  function declared(text, stmt) {
    const out = {}, free = vars(stmt);
    let waiting = [];
    if (!String(text || "").trim()) return null;
    for (const part of String(text).split(",")) {
      const [names, ty, more] = part.split(":").map(x => x.trim());
      if (!/^[A-Za-z]$/.test(names) || more != null) throw new Error("Write types like f : X -> Y, a : X.");
      waiting.push(names);
      if (ty == null) continue;
      if (!/^(\s|->|→|\(|\)|ℕ|\b(N|nat|Prop|Set|[W-Z])\b)+$/.test(ty)) throw new Error("I can’t read the type " + ty + ". Use N, Prop, X, Y, Z, W, Set X, or an arrow such as X -> Y.");
      let t; try { t = parseT(ty); } catch (e) { throw new Error("I can’t read the type " + ty + ". Try something like X -> Y."); }
      for (const n of waiting) {
        if (!free.has(n)) throw new Error(n + " isn’t a free variable in your statement.");
        if (own(out, n)) throw new Error("You gave " + n + " two types.");
        out[n] = showT(t);
      }
      waiting = [];
    }
    if (waiting.length) throw new Error("Add a type for " + waiting.join(", ") + ", such as " + waiting[0] + " : X.");
    const st = newSt(typesIn(out)), before = tick, ty = inferT(stmt, st, []);
    if (!unifyT(ty, PROP, st.s)) throw new Error(show(stmt) + " is not a statement");
    const open = u => { u = resolveT(u, st.s); return u[0] === "?" || (u[0] === "⇒" && (open(u[1]) || open(u[2]))); };
    const loose = Object.keys(st.env).filter(k => open(st.env[k]));
    if (loose.length) throw new Error("Add a type for " + loose.join(", ") + " too.");
    for (let k = before + 1; k <= tick; k++) if (open(["?", k])) throw new Error("Your types leave part of the statement undecided. Give each quantifier a type, as in forall x : X. P(x). If you use id, compose it or compare it with a function whose type you gave.");
    return out;
  }
  /* The types a machine's slots take, with its type letters as slots (cached). An `any` theorem leaves the
     types its statement doesn't fix open. */
  const SCHEMES = new WeakMap();
  function scheme(m) {
    if (!m || typeof m !== "object") return null;
    if (!SCHEMES.has(m)) {
      const all = [...(m.premises || []), ...(m.concl ? [m.concl] : []), ...(m.stmt ? [m.stmt] : []), ...(m.all ? [m.all] : [])];
      let ty = null;
      const def = DEF;                       // a machine's open types default to ℕ, never to the default of whichever
      DEF = null;                            // workshop happens to read it first (the result is cached)
      try { ty = typesOf(all, m.types || {}, !!m.any); } catch (e) { ty = null; } finally { DEF = def; }
      SCHEMES.set(m, ty);
    }
    return SCHEMES.get(m);
  }
  /* a machine's type, with its type letters turned into open types shared by one use of it ("?X") */
  const inst = ty => (ty[0] === "T" ? ["?", "@" + ty[1]] : ty[0] === "⇒" ? FN(inst(ty[1]), inst(ty[2])) : ty);
  /* the workshop the step being planned is in: the types of its letters (null: don't check types) */
  let TY = null;
  /* the type of a term in a workshop (letters bound around it given as [[name, type]]); s carries the open types
     of a machine being matched, so the result can be unified with them */
  function typeIn(t, env, bound, s) {
    const st = newSt(env);
    if (s) st.s = s;
    const ty = inferT(t, st, bound || []);
    return { ty: resolveT(ty, st.s), st };
  }
  /* the type of the letter a binder node (∀x, ∃x, {x | …}) binds, in a workshop or (pattern) a machine */
  function binderT(node, env, bound, s) {
    const st = newSt(env);
    if (s) st.s = s;
    inferT(node, st, bound || []);
    return { ty: walkT(st.binders.get(node), st.s), s: st.s, st };
  }

  /* t with every binder carrying its type, for display (the setting "∀x : X", airetho): env and def as in a workshop */
  function annotate(t, env, def) {
    const st = newSt(env || {}), old = DEF;
    DEF = def || null;
    try {
      inferT(t, st, []);
      const go = u => {
        if (!BIND.includes(u[0]) && !kids(u).length) return u;
        const r = rebuild(u, go);
        if (BIND.includes(u[0]) && u[0] !== "↦" && u[1].length < 3 && st.binders.has(u)) r[1] = ["v", u[1][1], settle(st.binders.get(u), st)];
        return r;
      };
      return go(t);
    } catch (e) { return t; } finally { DEF = old; }
  }

  /* ---------- text ---------- */
  function show(t) {
    const fsh = f => (f[0] === "v" || f[0] === "id" || f[0] === "↦" ? show(f) : "(" + show(f) + ")");
    const wrap = (k, ops) => ((ops.includes(k[0]) && !neg(k)) || (QUANT.includes(k[0]) && ops !== "") ? "(" + show(k) + ")" : show(k));
    if (neg(t)) return "¬" + wrap(t[1], "=≤<∈∉⊆" + CONNECTIVES);
    const sw = k => (k[0].length === 1 && SETOPS.includes(k[0]) ? "(" + show(k) + ")" : show(k));   // A ∪ (B ∩ C): always bracketed
    switch (t[0]) {
      case "0": return "0";
      case "#": return String(t[1]);
      case "v": case "s": return t[1];
      case "∅": return "∅";
      case "∈": case "∉": return show(t[1]) + " " + t[0] + " " + show(t[2]);
      case "⊆": return show(t[1]) + " ⊆ " + show(t[2]);
      case "∪": case "∩": case "∖": return sw(t[1]) + " " + t[0] + " " + sw(t[2]);
      case "S": return "S(" + show(t[1]) + ")";
      case "+": return wrap(t[1], "+") + "+" + wrap(t[2], "+");
      case "*": return wrap(t[1], "+*") + "·" + wrap(t[2], "+*");
      case "^": return wrap(t[1], "+*^") + "^" + wrap(t[2], "+*^");
      case "=": return show(t[1]) + " = " + show(t[2]);
      case "≤": return show(t[1]) + " ≤ " + show(t[2]);
      case "<": return show(t[1]) + " < " + show(t[2]);
      case "∣": return show(t[1]) + " ∣ " + show(t[2]);
      case "{": return "{" + t[1][1] + " | " + show(t[2]) + "}";
      case "→": return wrap(t[1], "→↔") + " → " + wrap(t[2], "→↔");
      case "↔": return wrap(t[1], "→↔") + " ↔ " + wrap(t[2], "→↔");
      case "∧": return wrap(t[1], CONNECTIVES) + " ∧ " + wrap(t[2], CONNECTIVES);
      case "∨": return wrap(t[1], CONNECTIVES) + " ∨ " + wrap(t[2], CONNECTIVES);
      case "⊥": case "⊤": return t[0];
      case "∀": case "∃": return t[0] + t[1][1] + (t[1].length > 2 ? " : " + showT(t[1][2], true) : "") + ". " + show(t[2]);     // reaches as far right as it can; bracketed inside anything else
      case "↦": return "(" + t[1][1] + " ↦ " + show(t[2]) + ")";           // always bracketed: (x ↦ g(f(x)))(a)
      case "img": return fsh(t[1]) + "[" + show(t[2]) + "]";
      case "pre": return fsh(t[1]) + "⁻¹(" + show(t[2]) + ")";
      case "@": return t[1][1] + "(" + t.slice(2).map(show).join(", ") + ")";
      case "id": return "id";
      case "ap": return (t[1][0] === "v" || t[1][0] === "id" || t[1][0] === "ap" || t[1][0] === "↦" ? show(t[1]) : "(" + show(t[1]) + ")") + "(" + show(t[2]) + ")";
      case "∘": return [t[1], t[2]].map(k => (k[0] === "∘" ? "(" + show(k) + ")" : show(k))).join(" ∘ ");
      case "inj": case "surj": return (t[0] === "inj" ? "Inj " : "Surj ") + (t[1][0] === "v" || t[1][0] === "id" ? show(t[1]) : "(" + show(t[1]) + ")");
    }
    throw new Error("bad term");
  }
  /* the words parse knows; anything else of two letters or more is a typo (airetho: "cirf" said "I can't read c") */
  const WORDS = ["injective", "inj", "surjective", "surj", "id", "circ", "compose", "divides", "dvd", "notin", "in", "subseteq", "subset", "sub", "union", "cup", "intersect", "inter", "cap", "setminus", "minus", "emptyset", "empty", "forall", "all", "every", "exists", "some", "iff", "and", "or", "not", "false", "true", "mapsto"];
  const dist = (a, b) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  function typo(w) {
    const best = WORDS.map(k => [dist(w.toLowerCase(), k), k]).sort((x, y) => x[0] - y[0])[0];
    if (best[0] <= Math.max(1, Math.floor(w.length / 3))) return "unknown word “" + w + "” · did you mean “" + best[1] + "”?";
    return "unknown word “" + w + "” · use a single letter for each variable" + (/^[a-z]+$/.test(w) ? " (type a*b for multiplication)" : "");
  }
  function parse(src) {
    const s0 = String(src).replace(/\|->|↦|\bmapsto\b/gi, "↦").replace(/\^\s*\(?\s*-\s*1\s*\)?|⁻¹/g, "ⓟ");
    // a type written after a ∀ or ∃ (∀x : X. …) has words of its own
    const word = s0.replace(/[∀∃]\s*[a-z]\s*:[^.]*\./g, "").match(/[A-Za-z]{2,}/g);
    if (word) { const bad = word.find(w => !WORDS.includes(w.toLowerCase())); if (bad) throw new Error(typo(bad)); }
    const s = s0.replace(/\b(injective|inj)\b/gi, "ⓘ").replace(/\b(surjective|surj)\b/gi, "ⓢ").replace(/\bid\b/gi, "ⓓ").replace(/\b(circ|compose)\b/gi, "∘").replace(/\b(divides|dvd)\b/gi, "∣").replace(/\bnotin\b/gi, "∉").replace(/\bin\b/gi, "∈").replace(/\b(subseteq|subset|sub)\b/gi, "⊆").replace(/⊂/g, "⊆").replace(/\b(union|cup)\b/gi, "∪").replace(/\b(intersect|inter|cap)\b/gi, "∩").replace(/\b(setminus|minus)\b/gi, "∖").replace(/\b(emptyset|empty)\b/gi, "∅").replace(/\b(forall|all|every)\b/gi, "∀").replace(/\b(exists|some)\b/gi, "∃").replace(/<->|<=>|⇔|\biff\b/gi, "↔").replace(/<=|=</g, "≤").replace(/\band\b/gi, "∧").replace(/\bor\b/gi, "∨").replace(/\bnot\b/gi, "¬").replace(/\bfalse\b/gi, "⊥").replace(/\btrue\b/gi, "⊤")
      .replace(/\s+/g, "").replace(/->|⇒|=>/g, "→").replace(/[·×]/g, "*").replace(/&+|\/\\/g, "∧").replace(/\|+|\\\//g, "∨").replace(/\\/g, "∖").replace(/[~!]/g, "¬");
    let i = 0;
    const fail = msg => { throw new Error(msg); };
    const num = (t, what) => { if (isForm(t)) fail(what + " takes numbers, not statements"); if (isSet(t)) fail(what + " takes numbers, not sets"); return t; };
    // a set: a capital, ∅, A ∪ B …, or (#39) a small letter or f(x) whose type says it is a set
    const set = (t, what) => toSet(t) || (t[0] === "ap" || (t[0] === "v" && !upper(t[1])) ? t : fail(what + " takes sets (capital letters, ∅, A ∪ B …), not " + (isForm(t) ? "statements" : "numbers")));
    function atom() {
      const c = s[i];
      if (c === undefined) fail("the expression is incomplete");
      if (c === "(") { i++; const e = iff(); if (s[i] !== ")") fail("missing )"); i++; return e; }
      if (c === "S") {
        i++;
        if (s[i] !== "(") fail("put the argument in parentheses, as in S(a)");
        i++; const e = num(iff(), "S"); if (s[i] !== ")") fail("missing )"); i++;
        return S(e);
      }
      if (/[0-9]/.test(c)) {
        let j = i; while (/[0-9]/.test(s[j] || "")) j++;
        const n = +s.slice(i, j); i = j;
        if (n > 20) fail("numerals stop at 20. Use S(20) for 21");
        return n ? ["#", n] : Z;
      }
      if (c === "⊥" || c === "⊤") { i++; return [c]; }
      if (c === "∅") { i++; return ["∅"]; }
      if (c === "ⓓ") { i++; return ["id"]; }
      if (c === "ⓘ" || c === "ⓢ") {                                      // Inj f, Surj (g ∘ f)
        i++;
        const f = app();
        if (isForm(f) || isSet(f)) fail((c === "ⓘ" ? "Inj" : "Surj") + " takes a function");
        return [c === "ⓘ" ? "inj" : "surj", f];
      }
      if (c === "{") {                                                    // set-builder: {x | P} (the | arrives here as ∨)
        i++;
        const x = s[i];
        if (!x || !/[a-z]/.test(x)) fail("write a set as {x | …}, with a small letter");
        i++;
        if (s[i] !== "∨" && s[i] !== ":") fail("write a set as {x | …}");
        i++;
        const e = iff();
        if (!isForm(e)) fail("{" + x + " | …} needs a statement about " + x);
        if (s[i] !== "}") fail("missing }");
        i++;
        return ["{", V(x), e];
      }
      if (c === "¬") { i++; const e = atom(); if (!isForm(e)) fail("put a statement after “not” (for example, not P)"); return ["→", e, ["⊥"]]; }
      if (c === "∀" || c === "∃") {                                       // ∀a. … : everything to the right, up to a closing bracket
        i++;
        const x = s[i];
        if (!x || !/[a-z]/.test(x)) fail(c + " needs a small letter: " + c + "a. …");
        i++;
        let v = V(x);
        const ann = /^:((?:ℕ|Prop|Set|[A-Z]|→|\(|\))+)\./.exec(s.slice(i));   // ∀x : X. … says what x ranges over (#39)
        if (ann) { v = ["v", x, parseT(ann[1])]; i += ann[0].length; }
        else if (s[i] === "." || s[i] === "," || s[i] === ":") i++;
        const e = iff();
        if (!isForm(e)) fail(c + x + ". has to be followed by a statement");
        return [c, v, e];
      }
      if (/[a-z]/.test(c) && s[i + 1] === "↦") {                          // x ↦ t, a function (#39): t reaches as far right as it can
        i += 2;
        const e = iff();
        if (isForm(e)) fail("use {x | …} to form a set from a condition on x");
        return ["↦", V(c), e];
      }
      if (/[A-Z]/.test(c) && s[i + 1] === "(") {                          // a predicate: P(a), R(a, b)
        i += 2;
        const args = [num(iff(), "a predicate")];
        while (s[i] === ",") { i++; args.push(num(iff(), "a predicate")); }
        if (s[i] !== ")") fail("missing )");
        i++;
        return ["@", V(c), ...args];
      }
      if (/[a-zA-Z]/.test(c)) { i++; return V(c); }
      fail("unexpected symbol “" + c + "”");
    }
    /* f(x), (g ∘ f)(x), id(x): a function applied (#39) */
    const fnish = t => (t[0] === "v" && !upper(t[1])) || t[0] === "id" || t[0] === "∘" || t[0] === "ap" || t[0] === "↦";
    function app() {
      let t = atom();
      for (;;) {
        if (s[i] === "(" && fnish(t)) {
          i++;
          const a = iff();
          if (s[i] !== ")") fail("missing )");
          i++;
          if (isForm(a)) fail("a function takes a number or an element, not a statement");
          t = ["ap", t, a];
        } else if (s[i] === "[" && fnish(t)) {                            // f[A], the image of a set
          i++;
          const a = iff();
          if (s[i] !== "]") fail("missing ]");
          i++;
          t = ["img", t, set(a, "f[…]")];
        } else if (s[i] === "ⓟ" && fnish(t)) {                            // f⁻¹(B), the preimage
          i++;
          const close = { "(": ")", "[": "]" }[s[i]];
          if (!close) fail("write the preimage as f^-1(B)");
          i++;
          const a = iff();
          if (s[i] !== close) fail("missing " + close);
          i++;
          t = ["pre", t, set(a, "f⁻¹(…)")];
        } else return t;
      }
    }
    function comp() {
      let t = app();
      while (s[i] === "∘") {
        i++;
        const r = app();
        if (isForm(t) || isForm(r) || isSet(t) || isSet(r)) fail("∘ joins functions");
        t = ["∘", t, r];
      }
      return t;
    }
    function pow() { const t = comp(); if (s[i] !== "^") return t; i++; return ["^", num(t, "^"), num(pow(), "^")]; }
    function prod() { let t = pow(); while (s[i] === "*") { i++; t = ["*", num(t, "·"), num(pow(), "·")]; } return t; }
    function sum() {
      let t = prod();
      while (s[i] === "+") { i++; t = plus(num(t, "+"), num(prod(), "+")); }
      while (s[i] && SETOPS.includes(s[i])) { const op = s[i]; i++; t = [op, set(t, op), set(prod(), op)]; }
      return t;
    }
    function cmp() {
      const t = sum(), op = s[i];
      if (op === "∈" || op === "∉") { i++; const m = ["∈", num(t, "∈ on its left"), set(sum(), "∈ on its right")]; return op === "∈" ? m : ["∉", m[1], m[2]]; }
      if (op === "⊆") { i++; return ["⊆", set(t, "⊆"), set(sum(), "⊆")]; }
      if (op !== "=" && op !== "≤" && op !== "<" && op !== "∣") return t;
      i++;
      const r = sum();
      if (op === "=" && (isSet(t) || isSet(r))) return ["=", set(t, "="), set(r, "=")];   // A = B between sets, f(x) = {y | …}
      if (op === "=" && (toSet(t) || toSet(r)) && !(isVar(t) && !upper(t[1])) && !(isVar(r) && !upper(r[1]))) return ["=", set(t, "="), set(r, "=")];   // A = B between sets
      return [op, num(t, op), num(r, op)];
    }
    const join = (next, op, word) => function level() {
      let t = next();
      while (s[i] === op) { i++; const r = next(); if (!isForm(t) || !isForm(r)) fail(word + " joins statements, not numbers"); t = [op, t, r]; }
      return t;
    };
    const conj = join(cmp, "∧", "and"), disj = join(conj, "∨", "or");
    function imp() {
      const t = disj();
      if (s[i] !== "→") return t;
      i++;
      const r = imp();
      if (!isForm(t) || !isForm(r)) fail("→ joins statements, not numbers");
      return ["→", t, r];
    }
    function iff() {
      const t = imp();
      if (s[i] !== "↔") return t;
      i++;
      const r = imp();
      if (!isForm(t) || !isForm(r)) fail("↔ joins statements, not numbers");
      return ["↔", t, r];
    }
    const t = iff();
    if (i < s.length) fail("unexpected symbol “" + s[i] + "”");
    return t;
  }
  const term = t => (typeof t === "string" ? parse(t) : t);

  /* ---------- machines ---------- */
  function machine(def) {
    const m = { id: def.id, name: def.name, ...(def.types ? { types: def.types } : {}) };
    if (def.premises && def.premises.length) { m.premises = def.premises.map(term); m.concl = term(def.concl || def.stmt); }
    else m.stmt = term(def.stmt || def.concl);
    return m;
  }
  /* The theorem a finished quest turns into. An implication becomes a rule that takes its hypotheses as blocks and
     gives the consequent (so nothing has to go through modus ponens), and keeps the whole statement as `stmt`. */
  function questMachine(q) {
    const given = (q.given || []).map(term), premises = given.slice(), all = term(q.goal);
    // a theorem ∀a. P(a) is a machine about any a, like a+0 = a (airetho, #33): its letter is a slot, so it is
    // stamped or used without Specialise. `all` keeps the ∀ form, which a make without that letter still stamps.
    let goal = all, freed = [];
    while (!given.length && goal[0] === "∀") { freed.push(goal[1][1]); goal = goal[2]; }
    let concl = goal, n = q.takes == null ? Infinity : q.takes;
    while (concl[0] === "→" && n-- > 0) { premises.push(concl[1]); concl = concl[2]; }
    const keep = { ...(freed.length ? { all, freed } : {}), ...(q.any ? { any: true } : {}), ...(q.types ? { types: q.types } : {}) };
    if (!premises.length) return { id: q.id, name: q.name, stmt: goal, ...keep };
    return { id: q.id, name: q.name, premises, concl, ...(given.length ? {} : { stmt: goal }), ...keep };
  }

  /* ---------- workshops ---------- */
  const newCtx = (goal, hyps) => ({ goal, hyps, bench: [], kids: null, done: false, closed: false });
  function start(quest, machines, opts) {
    const goal = term(quest.goal), hyps = (quest.given || []).map(term), pin = (opts && opts.pin) || false;   // false | true | "ih"
    const names = new Set(), kinds = {}; [goal, ...hyps].forEach(t => { vars(t, names); sorts(t, kinds); });
    const root = newCtx(goal, hyps);
    if (pin === true) root.bench = hyps.map((s, i) => ({ s, deps: [i], pin: true }));
    // the type of every letter (#39); a statement that mixes types up (an old playground lemma) is played untyped
    let types = null, typeError = null;
    const def = defaultFor(quest.types), old = DEF;
    DEF = def;
    try { types = typesOf([goal, ...hyps], quest.types); } catch (e) { typeError = e.message; } finally { DEF = old; }
    return { quest, machines: machines.slice(), root, names, sorts: kinds, types, def, typeError, steps: [], pin, strict: !!quest.strict };
  }
  /* can refl close this goal? It reads through definitions, except in a `strict` quest (airetho, #40: the two numeral
     quests before induction), where both sides have to be written the same */
  const reflable = (game, goal) => { const g = game.strict ? goal : expand(goal); return g[0] === "=" && same(g[1], g[2]); };
  /* what a workshop holds, as the block that starts on its bench (pinned, if this game pins) */
  const heldBlock = (game, s, n, ih) => ({ s, deps: [n], ...(game.pin === true || (ih && game.pin) ? { pin: true } : {}) });
  /* In the base case of an induction on a (and below it), a is not in play: the case is about 0 (airetho). Only
     with pins, so that older proofs replay; a Fix or a witness may take the letter up again. */
  function outOfPlay(game, at) {
    const out = new Set();
    if (!game.pin) return out;
    let c = game.root;
    for (const ch of at || "") {
      if (!c.kids) break;
      if (c.kids.kind === "induct" && ch === "b") out.add(c.kids.v);
      if ((c.kids.kind === "fix" || c.kids.kind === "obtain") && c.kids.v) out.delete(c.kids.v);
      const hit = subs(c).find(x => x[0] === ch);
      if (!hit) break;
      c = hit[1];
    }
    return out;
  }
  let OUT = new Set();   // the letters out of play in the workshop of the step being planned
  /* the sub-workshops of a split workshop, as [letter, workshop] */
  const subs = c => (c.kids ? c.kids.list : []);
  const carry = (bench, f = s => s) => bench.map(b => ({ ...b, s: f(b.s) }));
  /* put `made` where block i was, or right after it if it is pinned (a pinned block is never changed) */
  const place = (bench, i, made) => (bench[i].pin ? [...bench.slice(0, i + 1), ...made, ...bench.slice(i + 1)] : [...bench.slice(0, i), ...made, ...bench.slice(i + 1)]);
  /* the bench without block i, unless it is pinned */
  const without = (bench, i) => bench.filter((b, k) => k !== i || b.pin);
  const child = (goal, hyps, bench) => Object.assign(newCtx(goal, hyps), { bench });
  function ctxAt(game, where) {
    let c = game.root;
    for (const ch of where || "") {
      const hit = subs(c).find(x => x[0] === ch);
      if (!hit) throw new Error("there is no such workshop");
      c = hit[1];
    }
    return c;
  }
  function refresh(c) {
    const ss = subs(c);
    ss.forEach(x => refresh(x[1]));
    c.done = c.closed || (ss.length > 0 && ss.every(x => x[1].done));
  }
  const union = (a, b) => [...new Set([...a, ...b])].sort((x, y) => x - y);

  /* what a machine id states in this workshop: { s, slots, dep, name } */
  function statement(game, c, id) {
    const h = /^h(\d+)$/.exec(id);
    if (h) {
      const s = c.hyps[+h[1]];
      if (!s) throw new Error("no such hypothesis");
      return { s, slots: false, dep: [+h[1]], name: "that fact" };
    }
    const bk = /^b(\d+)$/.exec(id);
    if (bk) {
      const blk = c.bench[+bk[1]];
      if (!blk) throw new Error("no such block");
      return { s: blk.s, slots: false, dep: blk.deps, name: "that block" };
    }
    const m = game.machines.find(x => x.id === id);
    if (!m) throw new Error("you don't have that machine");
    if (!m.stmt) throw new Error(m.name + (m.premises ? " is a rule, not an equality" : " doesn't state anything"));
    if (m.premises && m.stmt[0] === "=") throw new Error(m.name + " is a rule, not an equality");
    return { s: m.stmt, slots: scheme(m) || true, dep: [], name: m.name };
  }
  /* a held implication A → B (hypothesis id "hN") is a rule too: it takes a block that says A and gives B, about
     these particular numbers and statements (no slots); what it makes depends on the hypothesis (airetho) */
  /* x ∉ A is used as the implication it is short for, x ∈ A → ⊥ */
  const asImp = s => (s && s[0] === "∉" ? unfold(s) : s);
  function heldRule(c, id) {
    const h = /^h(\d+)$/.exec(id || ""), s = asImp(h && c.hyps[+h[1]]);
    if (s) return s[0] === "→" ? { id, name: "that fact", premises: [s[1]], concl: s[2], held: +h[1] } : null;
    // a block A → B is one as well (airetho): about the same things, and what it makes depends on what the block does
    const bk = /^b(\d+)$/.exec(id || ""), blk = bk && c.bench[+bk[1]], bs = blk && asImp(blk.s);
    return blk && bs[0] === "→" ? { id, name: "that block", premises: [bs[1]], concl: bs[2], held: -1, deps: blk.deps, block: +bk[1] } : null;
  }
  /* ... as something that rewrites, { l, r, slots, dep, iff }: an equation (numbers) or a biconditional (statements) */
  function equation(game, c, id) {
    const e = statement(game, c, id);
    if (e.s[0] !== "=" && e.s[0] !== "↔") throw new Error(e.name + " isn't an equality or a ↔, so it can't rewrite");
    return { l: e.s[1], r: e.s[2], slots: e.slots, dep: e.dep, iff: e.s[0] === "↔" };
  }
  /* the sort of a letter in play: a set if the game says so, else by its case */
  const sortIn = (game, x) => (game.sorts && game.sorts[x]) || (upper(x) ? "p" : "n");
  /* a term the player supplies for slot v (of sort want: "n", "p" or "s"): right kind, and only about the numbers,
     sets and statements in play */
  /* t, supplied for something of type want (open types of a machine in s): the substitution, or an Error in words */
  function fillT(t, want, s, v, also) {
    if (!TY || !want) return s;
    const r = typeIn(t, TY, (also || []).filter(x => !own(TY, x)).map(x => [x, tvar()]), s), u = unifyT(want, r.ty, r.st.s);
    if (!u) throw new Error(show(t) + " is " + wordT(resolveT(r.ty, r.st.s)) + ", but " + v + " stands for " + wordT(resolveT(want, r.st.s)));
    return u;
  }
  /* a letter's type in this workshop (ℕ if nothing says otherwise) */
  const typeOfLetter = (game, x) => (game.types && game.types[x]) || (upper(x) ? PROP : NAT);
  /* the sort a term for a letter of this type is written in: a set, or (undefined) as the letter's name says */
  const sortFor = ty => (ty && ty[0] === "⇒" ? (ty[2][0] === "Prop" ? "s" : "f") : undefined);
  function supplied(game, v, raw, also = [], want) {
    if (raw == null || raw === "") throw new Error("give a term for " + v);
    want = want || (upper(v) ? "p" : "n");
    let t = term(raw);
    if (want === "s" && toSet(t)) t = toSet(t);
    if (want === "f") want = "n";                                         // a function is written like a number: f, g ∘ f, x ↦ t
    const setish = want === "s" && (t[0] === "ap" || (t[0] === "v" && !upper(t[1])));   // a set that is f(x) or a letter (#39)
    if (sortOf(t) !== want && !setish) throw new Error(want === "s" ? v + " stands for a set" : want === "p" ? v + " stands for a statement" : "give a number for " + v + ", not a " + (isSet(t) ? "set" : "statement"));
    for (const x of vars(t)) if (sorts(t)[x] !== "pred" && game.names.has(x) && sortIn(game, x) !== sorts(t)[x] && !also.includes(x)) throw new Error(x + " is " + { n: "a number", p: "a statement", s: "a set" }[sortIn(game, x)] + " here");
    for (const x of vars(t)) if ((!game.names.has(x) || OUT.has(x)) && !also.includes(x)) throw new Error(OUT.has(x) ? x + " isn't in play here. The base case uses 0" : "there is nothing called " + x + " here");
    return t;
  }
  /* ... or, for a slot that stmt uses as a predicate, the name of a predicate in play */
  function suppliedFor(game, stmt, v, raw, also, ty) {
    if (!own(preds(stmt), v)) {
      const t = supplied(game, v, raw, also, sorts(stmt)[v]);
      if (ty) ty.s = fillT(t, ty.sch && ty.sch[v] && inst(ty.sch[v]), ty.s, v, also);   // ty = { sch, s }: the machine's types, kept up to date
      return t;
    }
    const name = String(raw == null ? "" : raw).trim();
    if (!/^[A-Z]$/.test(name) || !game.names.has(name)) throw new Error(v + " is a predicate. Enter the letter of a predicate in this workshop");
    if (ty && TY && ty.sch && ty.sch[v]) {
      const u = unifyT(inst(ty.sch[v]), typeOfLetter(game, name), ty.s);
      if (!u) throw new Error(name + " is " + wordT(typeOfLetter(game, name)) + ", but " + v + " stands for " + wordT(resolveT(inst(ty.sch[v]), ty.s)));
      ty.s = u;
    }
    return V(name);
  }
  /* the names a workshop speaks about: free in what it holds, in its goal or on its bench */
  function spoken(c) {
    const out = new Set();
    for (const t of [...c.hyps, c.goal, ...c.bench.map(b => b.s)]) vars(t, out);
    return out;
  }
  const asExists = s => { while (s[0] === "≤" || s[0] === "<" || s[0] === "∣" || (s[0] === "∈" && s[2][0] === "img")) s = unfold(s); return s; };   // y ∈ f[A] too (#39)
  const asForall = (s, avoid) => (s[0] === "⊆" || s[0] === "inj" || s[0] === "surj" ? unfold(s, avoid) : s);
  /* a term as the connective it is read as: x ∈ A ∪ B as an ∨, x ∈ A ∩ B as an ∧, A ⊆ B as a ∀ (the page's goal
     buttons and Cases look through these, as Fix and Specialise do) */
  const look = t => ((t[0] === "∈" && isDef(t)) || t[0] === "⊆" || t[0] === "inj" || t[0] === "surj" ? unfold(t) : t);
  const inPlay = (game, c) => new Set([...game.names, ...spoken(c)]);
  /* a letter for a new fixed number: the one asked for if this workshop doesn't speak about it, else the first free one */
  const newName = (c, want) => fresh(want && /^[a-z]$/.test(want) ? want : "a", spoken(c));

  /* the definition of a statement part, or with `as` what it folds into */
  function translate(sub, as, avoid) {
    if (!sub) throw new Error("no such part");
    const to = as ? folds(sub).find(f => f[0] === as) : unfold(sub, avoid);
    if (!to) throw new Error(as ? "that isn't the definition of " + (as === "#" ? "a numeral" : as === "∈" ? "a membership" : as === "ap" ? "a composition" : as) : "only ∧, ∨, ↔, ⊤, ∃, ≤, <, ∣, ⊆, ∉, x ∈ (a ∪, ∩, ∖, ∅ or {y | …}), (g ∘ f)(x), id(x), Inj, Surj and numerals unfold");
    return to;
  }
  /* the types of the letters bound around the part of stmt at path (by ∀, ∃ and {x | …} on the way down) */
  function aroundT(stmt, path) {
    const out = {}, st = newSt(TY);
    try { inferT(stmt, st, []); } catch (e) { return out; }
    let node = stmt;
    for (const i of path) {
      if (BIND.includes(node[0]) && st.binders.has(node)) out[node[1][1]] = settle(st.binders.get(node), st);
      node = kids(node)[i];
      if (!node) break;
    }
    return out;
  }
  /* the type of the letter a ∀ / ∃ node binds, in the workshop being planned (settled), or null when untyped */
  function letterT(node) {
    if (!TY) return null;
    const r = binderT(node, TY);
    return settle(r.ty, r.st);
  }
  /* work out what a step does without doing it: returns a function that applies it */
  function plan(game, st) {
    const old = DEF;
    DEF = game.def || null;
    try { return plan0(game, st); } finally { DEF = old; }
  }
  /* the type of the part of statement t at path, in a workshop (null if t doesn't type) */
  function typeAt(t, path, env) {
    const st = newSt(env);
    st.nodes = new Map();
    try { inferT(t, st, []); } catch (e) { return null; }
    const n = at(t, path);
    return n && st.nodes.has(n) ? settle(st.nodes.get(n), st) : null;
  }
  function plan0(game, st) {
    const c = ctxAt(game, st.at);
    OUT = outOfPlay(game, st.at);
    TY = game.types || null;
    const block = i => { const b = c.bench[i]; if (!b) throw new Error("no such block"); return b; };
    const have = id => game.machines.some(m => m.id === id);
    switch (st.op) {
      case "refl": {
        let t = term(st.t);
        if (isForm(t) && toSet(t) && [...vars(toSet(t))].every(v => sortIn(game, v) === "s")) t = toSet(t);   // a set: A = A
        if (isForm(t)) throw new Error("give a term, not an equation");
        for (const v of vars(t)) if (!game.names.has(v) || OUT.has(v)) throw new Error(OUT.has(v) ? v + " isn't in play here. The base case uses 0" : "there is no number called " + v + " here");
        if (TY) typeIn(t, TY);                                             // x + 0 with x an element: refused, in words
        return () => c.bench.push({ s: eq(t, t), deps: [] });
      }
      case "hyp": {
        const s = c.hyps[st.i];
        if (!s) throw new Error("no such hypothesis");
        return () => c.bench.push({ s, deps: [st.i] });
      }
      case "stamp": {
        const e = equation(game, c, st.m);
        if (e.iff || vars(e.l).size || vars(e.r).size) throw new Error("that machine needs inputs");
        return () => c.bench.push({ s: eq(e.l, e.r), deps: [] });
      }
      case "make": {
        const mm = game.machines.find(x => x.id === st.m);
        if (mm && mm.all && !mm.freed.some(v => st.fill && st.fill[v] != null && st.fill[v] !== "")) {   // stamped whole, ∀ and all
          if (st.one) throw new Error("only a ↔ lets you stamp a single direction");
          return () => c.bench.push({ s: mm.all, deps: [] });
        }
        const e = statement(game, c, st.m);
        if (!e.slots) throw new Error("a given fact goes on the bench as it is");
        const fill = {}, ty = { sch: e.slots === true ? null : e.slots, s: {} };
        for (const v of vars(e.s)) fill[v] = suppliedFor(game, e.s, v, st.fill && st.fill[v], undefined, ty);
        // a ↔ can also stamp one direction of itself (airetho), so it can stand in for the one-way theorems
        if (st.one && e.s[0] !== "↔") throw new Error("only a ↔ lets you stamp a single direction");
        const s = !st.one ? e.s : st.one === "lr" ? ["→", e.s[1], e.s[2]] : ["→", e.s[2], e.s[1]];
        return () => c.bench.push({ s: tidy(subst(s, fill)), deps: [] });
      }
      case "rw": case "rwg": {
        const goal = st.op === "rwg";
        if (goal && c.kids) throw new Error("this workshop is already split");
        const b = goal ? { s: c.goal, deps: [] } : block(st.b), e = equation(game, c, st.m);
        if (!e.iff && (!st.path || !st.path.length)) throw new Error("pick a part of one side");
        const sub = at(b.s, st.path || []);
        if (!sub) throw new Error("no such part");
        if (!e.iff && isForm(sub)) throw new Error("equalities rewrite numbers, not whole statements");
        if (e.iff && !isForm(sub)) throw new Error("a ↔ rewrites statements, not numbers");
        const [from, to] = st.dir === "rl" ? [e.r, e.l] : [e.l, e.r];
        // under a ∀a the letter a is the bound one: a fact about some other a doesn't speak about it
        const around = boundAt(b.s, st.path || []);
        if (TY) TY = { ...TY, ...aroundT(b.s, st.path || []) };            // the letters bound around the part, with their types
        if (!e.slots) for (const v of [...vars(e.l), ...vars(e.r)]) if (around.includes(v)) throw new Error("the " + v + " there is bound by a quantifier: it isn't the " + v + " that fact is about");
        let bind = match(from, sub, {}, e.slots);
        if (!bind) throw new Error("that machine doesn't fit there");
        const ty = { sch: e.slots === true ? null : e.slots, s: bind.τ || {} };
        if (e.slots) for (const v of vars(to)) if (!(v in bind)) {
          if (!st.fill || st.fill[v] == null || st.fill[v] === "") throw new Error("that direction needs a term for " + v);
          bind = { ...bind, [v]: suppliedFor(game, to, v, st.fill[v], around, ty) };
        }
        const s = put(b.s, st.path || [], e.slots ? subst(to, bind) : to);
        if (game.types) {                                                 // the part keeps its type (#39: an id stays the same id)
          const was = typeAt(b.s, st.path || [], game.types), now = typeAt(s, st.path || [], game.types);
          if (was && (!now || !sameT(was, now))) throw new Error("that would turn " + wordT(was) + " into " + (now ? wordT(now) : "something else"));
        }
        if (goal) return () => { c.goal = s; };
        if (st.m === "b" + st.b) throw new Error("a block can't rewrite itself");
        return () => { c.bench = place(c.bench, st.b, [{ s, deps: union(b.deps, e.dep) }]); };
      }
      case "rule": {
        const m = heldRule(c, st.m) || game.machines.find(x => x.id === st.m);
        if (!m || !m.premises) throw new Error("you don't have that rule");
        const idx = [st.b, ...(st.others || [])];
        if (idx.length !== m.premises.length || new Set(idx).size !== idx.length) throw new Error(m.name + " needs " + m.premises.length + " different blocks");
        let bind = {}, deps = [];
        const sch = m.held == null ? scheme(m) || true : false;
        idx.forEach((i, k) => { const b = block(i); bind = bind && match(m.premises[k], b.s, bind, sch); deps = union(deps, b.deps); });
        if (m.block != null && idx.includes(m.block)) throw new Error("a block can’t be applied to itself. Choose another block");
        if (m.held != null) deps = union(deps, m.deps || [m.held]);
        if (!bind) throw new Error("those blocks don't fit " + m.name);
        if (m.held == null) for (const v of vars(m.concl)) if (!(v in bind)) {   // a held fact has no slots: its letters are fixed
          if (!st.fill || st.fill[v] == null || st.fill[v] === "") throw new Error(m.name + " needs to be told what " + v + " is");
          const ty = { sch: sch === true ? null : sch, s: bind.τ || {} };
          bind = { ...bind, [v]: suppliedFor(game, m.concl, v, st.fill[v], undefined, ty), τ: ty.s };
        }
        const s = subst(m.concl, bind), used = idx.slice(1);
        // pinned blocks stay: the conclusion goes next to a pinned first block, and pinned others aren't used up
        return () => { c.bench = place(c.bench.map((x, i) => (used.includes(i) && !x.pin ? null : x)), st.b, [{ s, deps }]).filter(Boolean); };
      }
      case "induct": {
        if (!have("induct")) throw new Error("You don’t have the Induction machine yet.");
        if (c.kids) throw new Error("this workshop is already split");
        if (!st.v || upper(st.v)) throw new Error("choose a small letter that represents a natural number");
        if (game.types && game.types[st.v] && game.types[st.v][0] !== "ℕ") throw new Error("induction runs over a number, and " + st.v + " is " + wordT(game.types[st.v]));
        // what the workshop holds about v goes back into the goal first (airetho): holding a + c = b + c, inducting
        // on c proves a + c = b + c → a = b for every c. Blocks made from those facts are put away with them.
        const back = c.hyps.map((h, i) => i).filter(i => vars(c.hyps[i]).has(st.v));
        const goal = back.reduceRight((g, i) => ["→", c.hyps[i], g], c.goal);
        if (!vars(goal).has(st.v)) throw new Error(st.v + " isn't in the goal");
        const keep = c.hyps.map((h, i) => i).filter(i => !back.includes(i)), hyps = keep.map(i => c.hyps[i]);
        const bench = c.bench.filter(b => !b.deps.some(d => back.includes(d))).map(b => ({ ...b, deps: b.deps.map(d => keep.indexOf(d)) }));
        const v = V(st.v), zero = s => subst(s, { [st.v]: Z });
        return () => {
          c.kids = { kind: "induct", v: st.v, back, list: [
            ["b", child(zero(goal), hyps, carry(bench, zero))],
            ["s", child(subst(goal, { [st.v]: S(v) }), [...hyps, goal], [...carry(bench), ...(game.pin ? [heldBlock(game, goal, hyps.length, true)] : [])])]] };
        };
      }
      case "assume": {
        if (!have("assume")) throw new Error("you don't have the Assume machine yet");
        if (c.kids) throw new Error("this workshop is already split");
        let g = c.goal;
        while (isDef(g)) g = unfold(g);
        if (g[0] !== "→") throw new Error("Assume needs a goal of the form A → B");
        return () => { c.kids = { kind: "assume", list: [["a", child(g[2], [...c.hyps, g[1]], [...carry(c.bench), heldBlock(game, g[1], c.hyps.length)])]] }; };
      }
      case "apply": {
        if (!have("apply")) throw new Error("you don't have the Apply machine yet");
        if (c.kids) throw new Error("this workshop is already split");
        let goals, used = -1;
        const h = st.m != null && /^h(\d+)$/.exec(st.m);
        if (st.b != null || h) {
          let s;
          if (h) { s = c.hyps[+h[1]]; if (!s) throw new Error("no such hypothesis"); }
          else { s = block(st.b).s; used = st.b; }
          while (isDef(s)) s = unfold(s);
          if (s[0] !== "→") throw new Error("Apply works backward from a block of the form P → Q");
          if (!sameDef(s[2], c.goal)) throw new Error("that ends in " + show(s[2]) + ", not in the goal");
          goals = [s[1]];
        } else {
          const m = game.machines.find(x => x.id === st.m);
          if (!m || !m.premises) throw new Error("choose a rule or an implication that concludes with this goal");
          const sch = scheme(m) || true;
          let bind = match(m.concl, c.goal, {}, sch);
          if (!bind) throw new Error(m.name + " doesn't conclude anything shaped like the goal");
          const seen = vars(m.concl), ty = { sch: sch === true ? null : sch, s: bind.τ || {} };
          for (const p of m.premises) for (const v of vars(p)) if (!seen.has(v) && !(v in bind)) {
            if (!st.fill || st.fill[v] == null || st.fill[v] === "") throw new Error("working backward, " + m.name + " needs to be told what " + v + " is");
            bind = { ...bind, [v]: suppliedFor(game, p, v, st.fill[v], undefined, ty) };
          }
          goals = m.premises.map(p => tidy(subst(p, bind)));
        }
        const rest = used < 0 ? c.bench : without(c.bench, used);
        const f = () => { c.kids = { kind: "apply", list: goals.map((g, k) => [String(k + 1), child(g, c.hyps, carry(rest))]) }; };
        f.goals = goals;
        return f;
      }
      case "have": {
        if (!have("have")) throw new Error("you don't have the Lemma machine yet");
        if (c.kids) throw new Error("this workshop is already split");
        const s = term(st.s);
        if (!isForm(s)) throw new Error("Enter a statement for the lemma, such as a+0 = 0+a or P -> Q.");
        for (const v of vars(s)) if (!game.names.has(v) || OUT.has(v)) throw new Error(OUT.has(v) ? v + " isn't in play here. The base case uses 0" : "there is nothing called " + v + " here");
        if (TY) typeIn(s, TY);
        return () => {
          c.kids = { kind: "have", list: [["l", child(s, c.hyps, carry(c.bench))],
            ["c", child(c.goal, [...c.hyps, s], [...carry(c.bench), heldBlock(game, s, c.hyps.length)])]] };
        };
      }
      case "unfold": {
        const b = block(st.b), s = put(b.s, st.path || [], translate(at(b.s, st.path || []), st.as, inPlay(game, c)));
        return () => { c.bench[st.b] = { ...b, s }; };                       // the same statement written another way: a pin stays
      }
      case "unfoldg": {
        if (c.kids) throw new Error("this workshop is already split");
        const s = put(c.goal, st.path || [], translate(at(c.goal, st.path || []), st.as, inPlay(game, c)));
        return () => { c.goal = s; };
      }
      case "byc": {
        if (!have("byc")) throw new Error("you don't have the Contradiction machine yet");
        if (!have("dne")) throw new Error("proof by contradiction needs Double negation");
        if (c.kids) throw new Error("this workshop is already split");
        const n = ["→", c.goal, F];
        return () => { c.kids = { kind: "byc", list: [["x", child(F, [...c.hyps, n], [...carry(c.bench), heldBlock(game, n, c.hyps.length)])]] }; };
      }
      case "fix": {
        if (!have("fix")) throw new Error("you don't have the Fix machine yet");
        if (c.kids) throw new Error("this workshop is already split");
        const all = asForall(c.goal, inPlay(game, c));                        // a goal A ⊆ B is read as its ∀
        if (all[0] !== "∀") throw new Error("Fix needs a goal of the form ∀a. P(a). You can also use it on A ⊆ B, Inj f, or Surj f.");
        const v = st.v || newName(c, all[1][1]);
        if (!/^[a-z]$/.test(v)) throw new Error("Choose a lowercase letter for the variable.");
        // the fixed number has to be arbitrary: nothing held, and nothing else in the goal, may speak about it
        if (c.hyps.some(h => vars(h).has(v)) || vars(all).has(v) || sortIn(game, v) !== "n") throw new Error("something here already speaks about " + v + ". Choose an unused letter");
        const goal = subst(all[2], { [all[1][1]]: V(v) }), vt = letterT(all);
        return () => { game.names.add(v); if (vt) game.types[v] = vt; c.kids = { kind: "fix", v, list: [["f", child(goal, c.hyps, carry(c.bench))]] }; };
      }
      case "spec": {
        if (!have("spec")) throw new Error("you don't have the Specialize machine yet");
        const b = block(st.b), all = asForall(b.s, inPlay(game, c));
        if (all[0] !== "∀") throw new Error("Specialize takes a block of the form ∀a. P(a). It also works on A ⊆ B, Inj f, and Surj f.");
        const t = supplied(game, all[1][1], st.t != null ? st.t : st.fill && st.fill[all[1][1]], [], sortFor(letterT(all)));
        fillT(t, letterT(all), {}, all[1][1]);                              // ask a ∀ over elements about an element
        const s = subst(all[2], { [all[1][1]]: t });
        return () => { c.bench = place(c.bench, st.b, [{ s, deps: b.deps }]); };
      }
      case "witness": {
        if (!have("witness")) throw new Error("you don't have the Use machine yet");
        if (c.kids) throw new Error("this workshop is already split");
        const ex = asExists(c.goal);                                        // a ≤ b and a < b are read as their ∃
        if (ex[0] !== "∃") throw new Error("The Use machine needs a goal of the form ∃a. P(a). It also works on a ≤ b, a < b, a ∣ b, and y ∈ f[A].");
        const t = supplied(game, ex[1][1], st.t != null ? st.t : st.fill && st.fill[ex[1][1]], [], sortFor(letterT(ex)));
        fillT(t, letterT(ex), {}, ex[1][1]);
        const goal = subst(ex[2], { [ex[1][1]]: t });
        return () => { c.kids = { kind: "witness", list: [["w", child(goal, c.hyps, carry(c.bench))]] }; };
      }
      case "obtain": {
        if (!have("obtain")) throw new Error("you don't have the Take a witness machine yet");
        if (c.kids) throw new Error("this workshop is already split");
        const b = block(st.b), ex = asExists(b.s);                           // a ≤ b and a < b are read as their ∃
        if (ex[0] !== "∃") throw new Error("For Take a witness, tap a block of the form ∃a. P(a). Inequalities, divisibility, and image membership also work.");
        const v = st.v || newName(c, ex[1][1]);
        // the witness is a number nothing else is known about: a letter this workshop doesn't speak about
        if (!/^[a-z]$/.test(v) || spoken(c).has(v)) throw new Error("The witness needs a lowercase letter that’s new here.");
        const s = subst(ex[2], { [ex[1][1]]: V(v) }), rest = without(c.bench, st.b), n = c.hyps.length, vt = letterT(ex);
        return () => { game.names.add(v); if (vt) game.types[v] = vt; c.kids = { kind: "obtain", v, list: [["o", child(c.goal, [...c.hyps, s], [...carry(rest), heldBlock(game, s, n)])]] }; };
      }
      case "cases": {
        if (!have("cases")) throw new Error("you don't have the Cases machine yet");
        const b = block(st.b), s = b.s[0] === "↔" || (b.s[0] === "∈" && isDef(b.s)) ? unfold(b.s) : b.s;   // x ∈ A ∩ B, x ∈ A ∪ B too
        if (s[0] === "∧") return () => { c.bench = place(c.bench, st.b, [{ s: s[1], deps: b.deps }, { s: s[2], deps: b.deps }]); };
        if (s[0] !== "∨") throw new Error("Cases takes apart a block of the form P ∧ Q, P ∨ Q or P ↔ Q");
        if (c.kids) throw new Error("this workshop is already split");
        const rest = without(c.bench, st.b), n = c.hyps.length;
        return () => { c.kids = { kind: "cases", list: [1, 2].map(k => ["pq"[k - 1], child(c.goal, [...c.hyps, s[k]], [...carry(rest), heldBlock(game, s[k], n)])]) }; };
      }
      case "qed": {
        if (c.kids) throw new Error("this workshop is split. Finish each open part");
        if (c.closed) throw new Error("this workshop is already done");
        if (!sameDef(block(st.b).s, c.goal)) throw new Error("that block isn't the goal");
        return () => { c.closed = true; };
      }
      case "reflg": {
        if (c.kids) throw new Error("this workshop is split. Finish each open part");
        if (c.closed) throw new Error("this workshop is already done");
        if (!reflable(game, c.goal)) throw new Error("refl closes an equation if its two sides are the same.");
        return () => { c.closed = true; };
      }
      case "pin": { const b = block(st.b); return () => { c.bench[st.b] = b.pin ? { s: b.s, deps: b.deps } : { ...b, pin: true }; }; }
      case "dup": { const b = block(st.b); return () => c.bench.splice(st.b + 1, 0, { s: b.s, deps: b.deps }); }
      case "del": { if (block(st.b).pin) throw new Error("that block is pinned. Unpin it before deleting it"); return () => c.bench.splice(st.b, 1); }
    }
    throw new Error("unknown step");
  }
  function step(game, st) {
    plan(game, st)();
    game.steps.push(st);
    refresh(game.root);
    return game;
  }
  function replay(quest, machines, steps, opts) {
    const g = start(quest, machines, opts);
    for (const st of steps) step(g, st);
    return g;
  }
  const COUNTED = new Set(["refl", "reflg", "hyp", "stamp", "make", "rw", "rule", "induct", "assume", "dup", "apply", "have", "rwg", "byc", "cases", "fix", "spec", "witness", "obtain"]);
  const count = steps => steps.reduce((n, s) => n + (COUNTED.has(s.op) ? 1 : 0), 0);
  /* close every open workshop that has its goal on the bench (tests, and step lists from before qed) */
  function closeAll(game) {
    for (const { at: w, c } of shops(game)) if (!c.kids && !c.closed) {
      const b = c.bench.findIndex(x => sameDef(x.s, c.goal));
      if (b >= 0) step(game, { op: "qed", at: w, b });
    }
    return game;
  }
  /* a step list with a qed after each step that brings a workshop's goal onto its bench */
  function withQed(quest, machines, steps, opts) {
    const g = closeAll(start(quest, machines, opts));
    for (const st of steps) { if (st.op !== "qed") step(g, st); closeAll(g); }
    return g.steps;
  }

  /* every move available on the selection in block b: a part (path non-empty) offers the equality machines that
   * fit there, the whole block (path []) offers the rules. Each is { step, result, name, from, to, hyp, loose } or
   * { step, result, name, rule, others }. `loose` marks rewrites whose pattern is a bare slot (a → a+0): they fit
   * everywhere, so they sort last and the page keeps them behind "more". A move that leaves a slot open (0 → a·0,
   * ⊥ gives P) comes with `open`: the slots, filled in the step with a guess (guess) the player can change. */
  function guess(game, v, out, want) {
    want = want || (upper(v) ? "p" : "n");
    const live = x => !(out && out.has(x)) && sortIn(game, x) === want;
    if (game.names.has(v) && live(v)) return v;
    const pick = [...game.names].filter(live).sort()[0];
    return pick || { p: "⊤", s: "∅", n: "0" }[want];
  }
  /* the block a step would leave where it acted, without doing it (throws if the step is refused) */
  function preview(game, st) {
    const c = ctxAt(game, st.at), apply = plan(game, st), before = c.bench;
    if (["witness", "obtain", "cases"].includes(st.op)) {
      const kids = c.kids, names = new Set(game.names), types = game.types && { ...game.types };
      c.bench = before.slice();
      try {
        apply();
        if (c.kids === kids) return c.bench[st.b].s;                           // Cases on an ∧: two blocks, the first shown
        const ch = c.kids.list.map(x => x[1]);
        return st.op === "witness" ? ch[0].goal : st.op === "obtain" ? ch[0].hyps[ch[0].hyps.length - 1] : ["∨", ...ch.map(k => k.hyps[k.hyps.length - 1])];
      } finally { c.kids = kids; c.bench = before; game.names = names; game.types = types; }
    }
    if (st.op === "rwg" || st.op === "unfoldg") { const g = c.goal; try { apply(); return c.goal; } finally { c.goal = g; } }
    c.bench = before.slice();
    const gone = st.op === "rule" ? st.others.filter(o => o < st.b && !before[o].pin).length : 0;
    try { apply(); return c.bench[st.b - gone + (before[st.b].pin && ["rw", "rule", "spec"].includes(st.op) ? 1 : 0)].s; }
    finally { c.bench = before; }
  }
  /* b = "g" scans the goal instead: translations and rewrites, no rules */
  function options(game, where, b, path) {
    const c = ctxAt(game, where), onGoal = b === "g", blk = onGoal ? (c.kids ? null : { s: c.goal }) : c.bench[b], out = [], seen = new Set();
    if (!blk) return out;
    const add = (st, info, open, stmt) => {
      if (open.length) st = { ...st, fill: Object.fromEntries(open.map(v => [v, guess(game, v, outOfPlay(game, where), sorts(stmt)[v])])) };
      let result;
      try { result = preview(game, st); } catch (e) { return; }
      const key = show(result);
      if (same(result, blk.s) || seen.has(key)) return;
      seen.add(key);
      out.push({ step: st, result, ...info, ...(open.length ? { open } : {}) });
    };
    const left = (to, from) => [...vars(to)].filter(v => !from.some(f => vars(f).has(v))).sort();
    const node = at(blk.s, path || []);
    if (node) {
      const def = unfold(node, inPlay(game, c)), to = [def, ...folds(node)].filter(Boolean);
      for (const t of to) add({ op: onGoal ? "unfoldg" : "unfold", at: where || "", ...(onGoal ? {} : { b }), path: path || [], ...(t === def ? {} : { as: t[0] }) },
        { name: t === def ? "unfold the definition" : "fold into " + (t[0] === "#" ? "a numeral" : t[0] === "ap" ? "a composition" : t[0] === "inj" ? "Inj" : t[0] === "surj" ? "Surj" : t[0]), from: node, to: t, free: true }, []);
    }
    // rewrites: equalities on a number part, biconditionals on a statement part (or on the whole block)
    if (node) {
      const kind = isForm(node) ? "↔" : "=";
      const ms = [...c.hyps.map((h, i) => ({ id: "h" + i, name: "given", stmt: h, hyp: true })),
        ...c.bench.map((x, i) => ({ id: "b" + i, name: "block " + (i + 1), stmt: x.s, hyp: true })).filter((m, i) => onGoal || i !== b),
        ...game.machines].filter(m => m.stmt && !m.premises && m.stmt[0] === kind);
      for (const m of ms) for (const dir of ["lr", "rl"]) {
        const [from, to] = dir === "lr" ? [m.stmt[1], m.stmt[2]] : [m.stmt[2], m.stmt[1]];
        add(onGoal ? { op: "rwg", at: where || "", path: path || [], m: m.id, dir } : { op: "rw", at: where || "", b, path: path || [], m: m.id, dir }, { name: m.name, from, to, hyp: !!m.hyp, loose: !m.hyp && isVar(from) }, m.hyp ? [] : left(to, [from]), m.stmt);
      }
    }
    if (!(path && path.length) && !onGoal) for (const m of [...c.hyps.map((h, i) => heldRule(c, "h" + i)).filter(Boolean), ...c.bench.map((x, i) => (i === b ? null : heldRule(c, "b" + i))).filter(Boolean), ...game.machines.filter(x => x.premises)]) {
      const n = m.premises.length;
      const rest = c.bench.map((_, i) => i).filter(i => i !== b);
      const picks = n === 1 ? [[]] : n === 2 ? rest.map(i => [i]) : n === 3 ? rest.flatMap(i => rest.filter(j => j !== i).map(j => [i, j])) : [];
      for (const others of picks) add({ op: "rule", at: where || "", b, m: m.id, others }, { name: m.name, rule: m, others, ...(m.held != null ? { hyp: true } : {}) }, m.held != null ? [] : left(m.concl, m.premises), m.concl);
    }
    // tactics (airetho): a ∀ block can be specialised, an ∃ block gives a witness, an ∨ / ∧ / ↔ block takes apart,
    // an ∃ goal takes a witness. Whole blocks or the whole goal only.
    if (!(path && path.length)) {
      const tac = (st, name, v, want) => {
        if (v) st = { ...st, fill: { [v]: guess(game, v, outOfPlay(game, where), want || "n") } };
        let result;
        try { result = preview(game, st); } catch (e) { return; }
        out.push({ step: st, result, name, tac: true, ...(v ? { open: [v] } : {}) });
      };
      if (onGoal) { const ex = asExists(c.goal); if (ex[0] === "∃" && !c.kids) tac({ op: "witness", at: where || "" }, "Use", ex[1][1]); }
      else {
        const all = asForall(blk.s, inPlay(game, c)), ex = asExists(blk.s), lk = look(blk.s);
        if (all[0] === "∀") tac({ op: "spec", at: where || "", b }, "Specialize", all[1][1], sortOf(all[1]) === "s" ? "s" : "n");
        if (ex[0] === "∃") tac({ op: "obtain", at: where || "", b }, "Take a witness");
        if ("∧∨↔".includes(lk[0])) tac({ op: "cases", at: where || "", b }, "Cases");
      }
    }
    // order (airetho): what fits this part exactly comes first, the more specific machine before the more general
    // one (Divisors are no bigger before Zero or no bigger); then what only fits by reading a definition; then
    // fits-anything moves. Unfolding and folding themselves are free and also go under "by definition".
    const size = t => (isVar(t) ? 0 : 1 + kids(t).reduce((n, k) => n + size(k), 0));
    for (const o of out) {
      const m = o.rule, pat = m ? m.premises[0] : o.from;
      if (m && !o.loose && m.premises.every(isVar)) o.loose = true;                   // Weakening, Or: from the left, And: make
      if (o.free || (node && pat && !o.loose && isDef(node) && pat[0] !== node[0] && !o.tac)) o.bydef = true;   // read through a definition
      o.rank = o.tac ? 100 : m ? m.premises.reduce((n, p) => n + size(p), 0) : size(o.from || []);
    }
    const tier = o => (o.loose ? 2 : o.bydef ? 1 : 0);
    return out.sort((x, y) => tier(x) - tier(y) || (y.hyp ? 1 : 0) - (x.hyp ? 1 : 0) || y.rank - x.rank);
  }
  /* the ways to work backwards from this workshop's goal: [{ step, goals, name, open?, loose? }]. A rule whose
     conclusion is a bare slot (Double negation, modus ponens) fits any goal: `loose`. */
  function applies(game, where) {
    const c = ctxAt(game, where), out = [];
    if (!c || c.kids || !game.machines.some(m => m.id === "apply")) return out;
    const tryIt = (st, info) => {
      let goals;
      try { goals = plan(game, st).goals; } catch (e) { return; }
      if (goals.length === 1 && sameDef(goals[0], c.goal)) return;          // no progress (Identity backwards)
      out.push({ step: st, goals, ...info });
    };
    c.bench.forEach((blk, b) => tryIt({ op: "apply", at: where, b }, { name: "block " + (b + 1) }));
    for (const m of game.machines.filter(x => x.premises)) {
      const bind = match(m.concl, c.goal, {}, true);
      if (!bind) continue;
      const seen = vars(m.concl), open = [...new Set(m.premises.flatMap(p => [...vars(p)]))].filter(v => !seen.has(v) && !(v in bind)).sort();
      tryIt({ op: "apply", at: where, m: m.id, ...(open.length ? { fill: Object.fromEntries(open.map(v => [v, guess(game, v, outOfPlay(game, where), sorts(m.premises.reduce((a, p) => ["∧", a, p], m.concl))[v])])) } : {}) },
        { name: m.name, ...(open.length ? { open } : {}), loose: isVar(m.concl) });
    }
    return out.sort((x, y) => (x.loose ? 1 : 0) - (y.loose ? 1 : 0));
  }
  /* the goals an apply step would leave, without doing it */
  const applyGoals = (game, st) => plan(game, st).goals;
  function paths(t, p = [], out = []) {
    if (p.length) out.push(p);
    kids(t).forEach((k, i) => paths(k, [...p, i], out));
    return out;
  }
  /* where machine m does something on this workshop's bench: [{ b, path }] (path [] for a rule; loose fits left out) */
  function fits(game, where, m) {
    const c = ctxAt(game, where), out = [];
    c.bench.forEach((blk, b) => {
      for (const path of [[], ...paths(blk.s)]) if (options(game, where, b, path).some(o => o.step.m === m && !o.loose)) out.push({ b, path });
    });
    return out;
  }
  /* every workshop of a game, as [{ at, c }], parents before children */
  function shops(game) {
    const out = [];
    (function walk(c, at) { out.push({ at, c }); subs(c).forEach(x => walk(x[1], at + x[0])); })(game.root, "");
    return out;
  }

  /* Where the player stands on a reference proof, one workshop at a time (the page's hints, #33): the next step
     `proof` takes in workshop `where`, with its block numbers moved to the player's bench, or null if that
     workshop isn't on the proof's route (another goal, other hypotheses, or its blocks aren't there). The player
     may hold extra blocks: the furthest point of the proof whose blocks are all on the bench is where they stand.
     `machines` must hold everything the proof uses, whether or not the player has it yet. */
  function follow(game, where, proof, machines) {
    let me;
    try { me = ctxAt(game, where); } catch (e) { return null; }
    if (me.kids || me.closed) return null;
    const key = c => show(c.goal) + "|" + c.hyps.map(show).join("|");
    const mine = me.bench.map(b => show(b.s)), ref = start(game.quest, machines, { pin: game.pin });
    let best = null;
    for (const st of proof) {
      if (st.at === where) {
        let c = null;
        try { c = ctxAt(ref, where); } catch (e) {}
        if (c && !c.kids && key(c) === key(me)) {
          const used = new Set(), map = [];
          for (let i = 0; i < c.bench.length; i++) {
            // a block the proof has pinned has to be pinned on the player's bench too (or the proof's next uses of it
            // would use it up); the player may have pinned more
            const s = show(c.bench[i].s), ok = k => mine[k] === s && !used.has(k) && (!c.bench[i].pin || me.bench[k].pin);
            const j = ok(i) ? i : mine.findIndex((x, k) => ok(k));
            if (j < 0) break;
            used.add(j); map.push(j);
          }
          if (map.length === c.bench.length) best = { st, map };
        }
      }
      try { step(ref, st); } catch (e) { return null; }
    }
    if (!best) return null;
    const { st, map } = best;
    const bm = /^b(\d+)$/.exec(st.m || "");
    return { ...st, ...(st.b != null ? { b: map[st.b] } : {}), ...(st.others ? { others: st.others.map(o => map[o]) } : {}), ...(bm ? { m: "b" + map[+bm[1]] } : {}) };
  }

  /* Numbers (as BigInt, powers get large) and truth under an assignment (numbers for small letters, booleans for
     capitals, functions for predicates): the tests use this to check that every block is true whenever its
     workshop's hypotheses are. With mod, numbers are counted modulo it: the integers mod 5 satisfy every axiom
     here and induction too, and a quantifier can simply try all five (powers have no meaning there). */
  function value(t, env, mod) {
    const m = x => (mod ? ((x % BigInt(mod)) + BigInt(mod)) % BigInt(mod) : x);
    switch (t[0]) {
      case "0": return 0n;
      case "#": return m(BigInt(t[1]));
      case "v": return m(BigInt(env[t[1]]));
      case "S": return m(value(t[1], env, mod) + 1n);
      case "+": return m(value(t[1], env, mod) + value(t[2], env, mod));
      case "*": return m(value(t[1], env, mod) * value(t[2], env, mod));
      case "^": { if (mod) throw new Error("no powers modulo"); const e = value(t[2], env); if (e > 64n) throw new Error("too big"); return value(t[1], env) ** e; }
      case "ap": return m(BigInt(fval(t[1], env, mod)(Number(value(t[2], env, mod)))));
      case "s": case "∅": case "∪": case "∩": case "∖": case "{": case "img": case "pre": return BigInt(setv(t, env, mod, value.T));
    }
    throw new Error("not a number");
  }
  /* a function (#39), as a JS function on element numbers: env gives each function letter one */
  function fval(t, env, mod) {
    if (t[0] === "v") { if (typeof env[t[1]] !== "function") throw new Error(t[1] + " is not a function here"); return env[t[1]]; }
    if (t[0] === "id") return k => k;
    if (t[0] === "∘") { const g = fval(t[1], env, mod), f = fval(t[2], env, mod); return k => Number(g(Number(f(k)))); }
    if (t[0] === "↦") return k => Number(value(t[2], { ...env, [t[1][1]]: k }, mod));
    throw new Error("not a function");
  }
  /* is t a function (with T, the types of the letters)? */
  const fnTerm = (t, T) => t[0] === "∘" || t[0] === "id" || t[0] === "↦" || (t[0] === "v" && !upper(t[1]) && !!T && !!T.types[t[1]] && T.types[t[1]][0] === "⇒" && T.types[t[1]][2][0] !== "Prop");
  /* is t a set (a small letter or f(x) whose type is a set, #39)? */
  const setTerm = (t, T) => { if (isSet(t)) return true; if (!T || (t[0] !== "v" && t[0] !== "ap")) return false; try { const r = typeIn(t, T.types); const ty = settle(r.ty, r.st); return ty[0] === "⇒" && ty[2][0] === "Prop"; } catch (e) { return false; } };
  /* the size of a function's domain */
  const domOf = (f, T) => { const r = typeIn(f, T.types); return T.size(settle(r.ty, r.st, T.open)[1]); };
  /* every value of a type in the model: elements, sets as masks, functions as tables (small types only) */
  function values(ty, T, mod) {
    if (!T || ty[0] !== "⇒") return [...Array(T ? T.size(ty) : mod).keys()];
    if (ty[2][0] === "Prop") return [...Array(1 << T.size(ty[1])).keys()];
    const n = T.size(ty[1]), m = T.size(ty[2]);
    if (m ** n > 4096) throw new Error("too many functions");
    return [...Array(m ** n).keys()].map(c => k => Math.floor(c / m ** k) % m);
  }
  /* a set, as a bit mask of its elements (sets live in a finite model: the tests take mod 3, three elements) */
  function setv(t, env, mod, T) {
    switch (t[0]) {
      case "s": case "v": return env[t[1]];
      case "ap": return Number(fval(t[1], env, mod)(Number(value(t[2], env, mod))));
      case "img": { const f = fval(t[1], env, mod), A = setv(t[2], env, mod, T); let r = 0; for (let k = 0, n = domOf(t[1], T); k < n; k++) if ((A >> k) & 1) r |= 1 << Number(f(k)); return r; }
      case "pre": { const f = fval(t[1], env, mod), B = setv(t[2], env, mod, T); let r = 0; for (let k = 0, n = domOf(t[1], T); k < n; k++) if ((B >> Number(f(k))) & 1) r |= 1 << k; return r; }
      case "∅": return 0;
      case "∪": return setv(t[1], env, mod, T) | setv(t[2], env, mod, T);
      case "∩": return setv(t[1], env, mod, T) & setv(t[2], env, mod, T);
      case "∖": return setv(t[1], env, mod, T) & ~setv(t[2], env, mod, T);
      case "{": {                                                         // the elements of the model where P holds
        const n = T ? T.size(boundT(t, T)) : mod;
        if (!n && n !== 0) throw new Error("a set needs a finite model");
        let m = 0;
        for (let k = 0; k < n; k++) if (holds(t[2], { ...env, [t[1][1]]: k }, mod, T && under(T, t))) m |= 1 << k;
        return m;
      }
    }
    throw new Error("not a set");
  }
  /* With T = { types, size } (#39) the model has a size per type: types gives the letters' types, size(type) how
     many elements it has (ℕ is still counted mod `mod`), so X may have 0 to 3 elements while numbers go mod 5. */
  const boundT = (node, T) => { const o = DEF; DEF = T.def || o; try { const r = binderT(node, T.types); return settle(r.ty, r.st, T.open); } finally { DEF = o; } };
  const under = (T, node) => ({ ...T, types: { ...T.types, [node[1][1]]: boundT(node, T) } });
  function holds(s, env, mod, T) {
    const h = x => holds(x, env, mod, T);
    value.T = T;
    if (s[0] === "=" && (setTerm(s[1], T) || setTerm(s[2], T))) return setv(s[1], env, mod, T) === setv(s[2], env, mod, T);
    if (s[0] === "=" && (fnTerm(s[1], T) || fnTerm(s[2], T))) {          // functions are equal when they agree everywhere
      if (!T) throw new Error("functions need a typed model");
      const r = typeIn(s[1][0] === "id" ? s[2] : s[1], T.types), dom = settle(r.ty, r.st, T.open)[1], n = T.size(dom);
      const f = fval(s[1], env, mod), g = fval(s[2], env, mod);
      for (let k = 0; k < n; k++) if (Number(f(k)) !== Number(g(k))) return false;
      return true;
    }
    if (s[0] === "=") return value(s[1], env, mod) === value(s[2], env, mod);
    if (s[0] === "inj" || s[0] === "surj") return h(unfold(s));
    if (s[0] === "∉") return !holds(["∈", s[1], s[2]], env, mod, T);
    if (s[0] === "∈") { const x = value(s[1], env, mod); if (x > 30n) throw new Error("too big"); return ((setv(s[2], env, mod, T) >> Number(x)) & 1) === 1; }
    if (s[0] === "⊆") return (setv(s[1], env, mod, T) & ~setv(s[2], env, mod, T)) === 0;
    if (s[0] === "≤") return mod ? true : value(s[1], env) <= value(s[2], env);
    if (s[0] === "<") return mod ? true : value(s[1], env) < value(s[2], env);   // modulo, some number always closes the gap
    if (s[0] === "∣") {                                                   // some c with a·c = b: in ℕ by remainders, modulo by trying them all
      const a = value(s[1], env, mod), b = value(s[2], env, mod);
      if (!mod) return a === 0n ? b === 0n : b % a === 0n;
      for (let k = 0n; k < BigInt(mod); k++) if ((a * k) % BigInt(mod) === b) return true;
      return false;
    }
    if (s[0] === "→") return !h(s[1]) || h(s[2]);
    if (s[0] === "∧") return h(s[1]) && h(s[2]);
    if (s[0] === "∨") return h(s[1]) || h(s[2]);
    if (s[0] === "↔") return h(s[1]) === h(s[2]);
    if (s[0] === "⊥") return false;
    if (s[0] === "⊤") return true;
    if (s[0] === "@") return !!env[s[1][1]](...s.slice(2).map(a => Number(value(a, env, mod))));
    if (QUANT.includes(s[0])) {
      if (!mod) throw new Error("a quantifier needs a finite model");
      const all = values(T ? boundT(s, T) : null, T, mod).map(k => holds(s[2], { ...env, [s[1][1]]: k }, mod, T && under(T, s)));
      return s[0] === "∀" ? all.every(Boolean) : all.some(Boolean);
    }
    if (s[0] === "v" && upper(s[1])) return !!env[s[1]];
    throw new Error("not a statement");
  }

  root.MathcraftLogic = {
    NAT, PROP, TL, FN, SETOF, parseT, unifyT, annotate, resolveT, showT, wordT, typesOf, declared, scheme, typeIn, binderT, settle,
    Z, S, plus, V, eq, same, vars, sorts, look, asImp, sortOf, isSet, toSet, preds, at, boundAt, put, subst, match, show, parse, term, isForm, upper, neg, machine, questMachine,
    start, ctxAt, subs, shops, step, replay, count, closeAll, withQed, follow, options, preview, guess, applies, applyGoals, unfold, folds, expand, sameDef, reflable, fits, paths, value, holds, tidy, outOfPlay,
  };
})(typeof window !== "undefined" ? window : globalThis);
