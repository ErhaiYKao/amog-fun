/* Mathcraft quests (#33): the shop machines, the quest worlds and Amog's reference proof of each quest.
 * Needs logic.js first. Pure (page and Node).
 *
 * A quest: { id, world, name, goal, given?, takes?, pay, needs?, after?, intro, hint, proof, guide?, amog?, short? }. Finishing it adds its
 * theorem to the library as a machine (a rule if it has `given` premises); a quest may only use the shop machines
 * owned and the finished quests listed before it (machinesFor), so nothing is ever circular. `proof` is a list of
 * engine steps (see logic.js); its length is the par shown to the player, and the tests replay it, so every quest
 * is known to be provable. A quest opens when every quest in `after` is finished (default: the one before it in its
 * world), `needs` lists the shop machines its proof uses, and `guide` makes the page point at each next step
 * without being asked (the first use of a mechanic; everywhere else the hint button does it on request).
 * Amog's proof is the natural one, not always the shortest (airetho): where a trick is shorter, `short` holds it,
 * { proof, hint }; the page quotes the hint (a sentence of Amog's, no final period) once the quest is done and the step count once the player
 * ties or beats Amog. `amog` is a spelled-out hint for Amog's own proof, also shown once the quest is done, so
 * `hint` can stay a nudge.
 * `takes` is how many arrows of an implication are hypotheses of its rule (logic.js questMachine): read the goal as
 * a theorem, "from these, that", so Chain is "P → Q, Q → R give P → R" rather than a disguised modus ponens.
 *
 * Worlds branch (Pope Amog's choice): addition is the trunk; implication opens after Zero plus zero, equality
 * (Symmetry and Transitivity as implications between equations, airetho) after Identity, logic (and, or, false,
 * true) after the third implication quest, equivalence (↔ and the laws of logic, proved by rewriting) after Or
 * commutes, quantifiers (∀, ∃ and predicates) after the Double negation ↔ and Zero on the left,
 * multiplication after Associativity, powers after Associativity of ·, divisibility (a ∣ b, a definition like
 * ≤) after Times one and Whoever it is, each started by getting its
 * machines. A world only sees machines from the worlds in SEES (logic sees implication, equivalence sees logic,
 * multiplication sees addition, powers see multiplication, the number worlds see equality); bounties and the
 * playground see everything. A world's quests need
 * not sit together in QUESTS: the order of the list is what a quest may use (the finished quests before it), so
 * the equality quests sit before Zero on the left.
 *
 * Economy: finishing a quest pays `pay` ∎ (tombstones), plus PAR_BONUS if the best proof is no longer than Amog's;
 * BOUNTIES are optional theorems that pay once, each open once the machines its reference proof uses are there; each
 * has a `home` world, whose quest list it is shown in (airetho), though it may use any finished quest. ∎ buys the SHOP: `gate` machines (axioms, Induction, Assume, Modus
 * ponens; each appears once the quests in its `after` are finished, i.e. when there is a quest it helps with) and
 * convenience upgrades. Nothing is stored as a balance: `balance` derives it from what is done and owned, so it
 * can't be farmed or drift. `canBuy` looks ahead (`alive`) and refuses any purchase after which some quest could no longer be
 * reached; the tests search every reachable state (worst case: no bonuses, no bounties) for a dead end.
 * machinesFor / playMachines take the set of owned shop ids; without it (tests, reference proofs) all are owned.
 */
(function (root) {
  "use strict";
  const L = root.MathcraftLogic;

  /* the machines the shop sells, in floor order; `w` is the world each belongs to */
  const thm = (id, name, goal) => L.questMachine({ id, name, goal });
  const GATES = [
    ["add", L.machine({ id: "add0", name: "Adding zero", stmt: "a+0=a" })],
    ["add", L.machine({ id: "addS", name: "Adding a successor", stmt: "a+S(b)=S(a+b)" })],
    ["add", { id: "induct", name: "Induction" }],
    ["prop", { id: "assume", name: "Assume" }],
    ["any", { id: "have", name: "Lemma" }],
    ["logic", thm("dne", "Double negation", "((P->false)->false)->P")],
    ["logic", { id: "apply", name: "Apply" }],
    ["logic", { id: "byc", name: "Contradiction" }],
    ["logic", { id: "cases", name: "Cases" }],
    ["quant", { id: "fix", name: "Fix" }],
    ["quant", { id: "spec", name: "Specialize" }],
    ["quant", { id: "witness", name: "Use" }],
    ["quant", { id: "obtain", name: "Take a witness" }],
    ["set", thm("ext", "Extensionality", "(forall x. x in A <-> x in B) -> A = B")],
    ["fun", L.questMachine({ id: "fext", name: "Function extensionality", goal: "(forall x. f(x) = g(x)) -> f = g", types: { f: "X -> Y", g: "X -> Y" } })],
    // id and ∘ are not definitions (airetho): once a quest shows such a function exists, its equation is a machine
    ["fun", L.questMachine({ id: "fid", name: "Doing nothing", goal: "id(x) = x", types: { x: "X" } })],
    ["fun", L.questMachine({ id: "fcomp", name: "One after the other", goal: "(g circ f)(x) = g(f(x))", types: { f: "X -> Y", g: "Y -> Z", x: "X" } })],
    ["peano", thm("szero", "Zero comes first", "S(a)=0->false")],
    ["peano", thm("sinj", "Successors cancel", "S(a)=S(b)->a=b")],
    ["mul", L.machine({ id: "mul0", name: "Times zero", stmt: "a*0=0" })],
    ["mul", L.machine({ id: "mulS", name: "Times a successor", stmt: "a*S(b)=a*b+a" })],
    ["pow", L.machine({ id: "pow0", name: "Power zero", stmt: "a^0=1" })],
    ["pow", L.machine({ id: "powS", name: "Power of a successor", stmt: "a^S(b)=a^b*a" })],
  ].map(([w, m]) => ({ ...m, w }));
  const WORLDS = [["add", "Addition"], ["prop", "Implication"], ["eq", "Equality"], ["logic", "Logic"], ["iff", "Equivalence"], ["quant", "Quantifiers"], ["set", "Sets"], ["fun", "Functions"], ["img", "Images"], ["peano", "Successors"], ["ord", "Order"], ["mul", "Multiplication"], ["pow", "Powers"], ["div", "Divisibility"], ["div2", "Divisibility 2"]];
  const SEES = { add: ["add", "eq"], prop: ["prop"], eq: ["eq", "prop"], logic: ["prop", "logic"], iff: ["prop", "logic", "iff", "eq"], quant: ["prop", "logic", "iff", "add", "eq", "quant"], set: ["prop", "logic", "iff", "quant", "set"], fun: ["prop", "logic", "iff", "quant", "set", "eq", "fun"], img: ["prop", "logic", "iff", "quant", "set", "eq", "fun", "img"], peano: ["add", "eq", "prop", "logic", "iff", "peano"], ord: ["add", "eq", "prop", "logic", "iff", "quant", "peano", "ord"], mul: ["add", "mul", "eq"], pow: ["add", "mul", "eq", "pow"], div: ["add", "mul", "eq", "pow", "prop", "logic", "iff", "quant", "div"], div2: ["add", "mul", "eq", "pow", "prop", "logic", "iff", "quant", "peano", "ord", "div", "div2"] };
  /* does a quest in `world` see things from world w? (no world = bounties and the playground: everything) */
  const sees = (world, w) => !world || w === "any" || SEES[world].includes(w);
  /* tactics open workshops instead of stating something */
  const TACTICS = ["induct", "assume", "apply", "have", "byc", "cases", "fix", "spec", "witness", "obtain"];

  const rw = (at, path, m, dir = "lr", fill) => ({ op: "rw", at, b: 0, path, m, dir, ...(fill ? { fill } : {}) });
  const refl = (at, t) => ({ op: "refl", at, t });
  const induct = v => ({ op: "induct", at: "", v });
  const assume = at => ({ op: "assume", at });
  const hyp = (at, i) => ({ op: "hyp", at, i });
  const rule = (at, b, m, others = [], fill) => ({ op: "rule", at, b, m, others, ...(fill ? { fill } : {}) });
  const mp = (at, b, other) => rule(at, b, "mp", [other]);
  const make = (at, m, fill) => ({ op: "make", at, m, fill });
  const dup = (at, b) => ({ op: "dup", at, b });
  const applyB = (at, b) => ({ op: "apply", at, b });
  const applyR = (at, m, fill) => ({ op: "apply", at, m, ...(fill ? { fill } : {}) });
  const unf = (at, path, as) => ({ op: "unfold", at, b: 0, path, ...(as ? { as } : {}) });
  const cases = (at, b) => ({ op: "cases", at, b });
  const byc = at => ({ op: "byc", at });
  const fix = at => ({ op: "fix", at });
  const spec = (at, b, t) => ({ op: "spec", at, b, t });
  const rwg = (at, path, m, dir = "lr") => ({ op: "rwg", at, path, m, dir });
  const reflg = at => ({ op: "reflg", at });
  const witness = (at, t) => ({ op: "witness", at, t });
  const obtain = (at, b) => ({ op: "obtain", at, b });
  const unfg = (at, path) => ({ op: "unfoldg", at, path });
  const both = (m, a, b) => [make("", m, a), make("", m, b), rule("", 0, "landi", [1])];   // each direction stamped, then And: make

  const QUESTS = [
    {
      id: "refl0", toy: true, name: "Something from nothing", pay: 2, goal: "0=0", guide: true,
      intro: "How can you “prove” something as simple as $0=0$? The <b>refl</b> machine might help. It can prove any equation of the form $x=x$.",
      hint: "Open <b>refl</b> and tap <b>close the goal</b>.",
      proof: [refl("", "0")],
    },
    {
      id: "zz", toy: true, name: "Zero plus zero", pay: 3, needs: ["add0"], goal: "0+0=0", guide: true,
      intro: "You’ve unlocked a new machine, <i>Adding zero</i>. It says that any number plus zero is still that number ($a+0=a$). You can use it to replace $a+0$ with $a$ or vice versa. The idea is to rewrite the goal until it’s easier to prove. Here one rewrite takes you back to the equation you just proved.",
      hint: "Set <i>Adding zero</i> to $a+0 \\to a$ and tap $0+0$ in the goal. Use <b>refl</b> to close $0=0$.",
      proof: [refl("", "0+0"), rw("", [1], "add0")],
    },
    /* two small steps before induction (airetho, #40). `strict`: refl wants both sides written the same here, so a
       numeral is unfolded by hand before refl starts reading through them */
    {
      id: "isone", toy: true, name: "1 follows 0", pay: 2, goal: "S(0)=1", strict: true, guide: true, pin: true,
      intro: "In Peano arithmetic we build every natural number from $0$ and the <b>successor function</b> $S$. Taking the successor of a number gives you the next one, so $S(6)=7$. Mathcraft treats $2$ as shorthand for $S(1)$, which in turn stands for $S(S(0))$. The <b>Unfold</b> tactic lets you go back and forth one step at a time. Try it on $1$.",
      hint: "Open <b>Unfold</b> and tap $1$. Now both sides say $S(0)$, so <b>refl</b> works.",
      proof: [unfg("", [1]), reflg("")],
    },
    {
      id: "oneone", toy: true, name: "One plus one", pay: 3, needs: ["addS"], goal: "1+1=2", strict: true, pin: true,
      intro: "Since $1=S(0)$, adding one is a special case of <i>Adding a successor</i>. The rule $a+S(b)=S(a+b)$ lets you work out $a+1$ from $a+0$.",
      hint: "Set <i>Adding a successor</i> to $a+S(b) \\to S(a+b)$ and tap $1+1$. The machine reads the second $1$ as $S(0)$ automatically. Use <i>Adding zero</i> on the $1+0$ inside $S(1+0)$. Unfold $2$ to get $S(1)$ on the right, then close with <b>refl</b>.",
      proof: [rwg("", [0], "addS"), rwg("", [0, 0], "add0"), unfg("", [1]), reflg("")],
      short: { pin: true, hint: "I stamped <i>Adding a successor</i> with $1$ and $0$. That left just the $1+0$ to tidy up", proof: [make("", "addS", { a: "1", b: "0" }), rw("", [1, 0], "add0")] },
    },
    /* ---- equality: Symmetry and Transitivity in the logic world's framing (airetho). They sit here in the list
       so the number worlds can use them as rules, but they open after Identity. ---- */
    {
      id: "sym", any: true, world: "eq", after: ["pid"], name: "Symmetry", pay: 2, goal: "a=b->b=a",
      intro: "An $a=b$ block already lets you rewrite in either direction. You still need a proof if you want a block that says $b=a$.",
      hint: "Run <b>Assume</b>. Tap <b>use</b> on the $a=b$ block, set the lever to $b \\to a$, and tap $b$ in the goal. Close $a=a$ with <b>refl</b>.",
      proof: [assume(""), refl("a", "b"), { ...rw("a", [1], "h0", "rl"), b: 1 }],
    },
    {
      id: "trans", any: true, world: "eq", name: "Transitivity", pay: 2, goal: "a=b->(b=c->a=c)",
      intro: "When you write $a=b=c$, you’ve written down two equations. There’s a third one you can read off just by looking at the two ends.",
      hint: "Run <b>Assume</b> twice. Tap <b>use</b> on $b=c$, then tap the $b$ in $a=b$. Finish with <b>✓ use it</b> on $a=c$.",
      proof: [assume(""), assume("a"), rw("aa", [1], "h1")],
    },
    {
      id: "zadd", name: "Zero on the left", pay: 3, needs: ["induct"], goal: "0+a=a", guide: true,
      intro: "Amog gave you $a+0=a$ for free but wants a proof of $0+a=a$. You’ve already proved $0+0=0$. Suppose you can turn a proof of $0+a=a$ into one of $0+S(a)=S(a)$. Starting with your proof for $0$, you’d get one for $1$, then $2$, and so on through all the natural numbers. That’s the idea behind <b>Induction</b>.",
      hint: "Induct on $a$. In the base case use <i>Adding zero</i>. In the step, <i>Adding a successor</i> gives $S(0+a)=S(a)$. Tap <b>use</b> on the pinned induction hypothesis, then tap $0+a$ inside the parentheses. Close each goal with <b>refl</b>.",
      proof: [{ op: "induct", at: "", v: "a" }, refl("b", "0+0"), rw("b", [1], "add0"), refl("s", "0+S(a)"), rw("s", [1], "addS"), rw("s", [1, 0], "h0")],
    },
    {
      id: "sadd", name: "Successor on the left", pay: 3, goal: "S(a)+b=S(a+b)",
      intro: "<i>Adding a successor</i> deals with the $S$ in $a+S(b)$. What about $S(a)+b$?",
      hint: "Induct on $b$. For $b=0$, simplify both sums with <i>Adding zero</i>. In the step, rewrite $S(a)+S(b)$ as $S(S(a)+b)$. Use the induction hypothesis inside the outer $S$, then run <i>Adding a successor</i> backward on the inner $S(a+b)$.",
      proof: [{ op: "induct", at: "", v: "b" },
        refl("b", "S(a)+0"), rw("b", [1], "add0"), rw("b", [1, 0], "add0", "rl"),
        refl("s", "S(a)+S(b)"), rw("s", [1], "addS"), rw("s", [1, 0], "h0"), rw("s", [1, 0], "addS", "rl")],
    },
    {
      id: "comm", name: "Commutativity of +", pay: 4, goal: "a+b=b+a",
      intro: "Amog has been swapping summands for years. He’s finally been asked for a proof.",
      hint: "Induct on $b$. Use <i>Adding zero</i> and <i>Zero on the left</i> in the base case. In the step, move $S$ outside each sum. The induction hypothesis lets you swap $a$ and $b$ inside the parentheses.",
      proof: [{ op: "induct", at: "", v: "b" },
        refl("b", "a+0"), rw("b", [1], "add0"), rw("b", [1], "zadd", "rl"),
        refl("s", "a+S(b)"), rw("s", [1], "addS"), rw("s", [1, 0], "h0"), rw("s", [1], "sadd", "rl")],
    },
    {
      id: "assoc", name: "Associativity of +", pay: 4, goal: "(a+b)+c=a+(b+c)",
      intro: "Amog has been leaving the parentheses out of $a+b+c$ too.",
      hint: "Induct on $c$. In the base case, <i>Adding zero</i> reduces both sides to $a+b$. In the step, use <i>Adding a successor</i> and the induction hypothesis to get $S(a+(b+c))$ on the left. Run <i>Adding a successor</i> backward to get $a+S(b+c)$, then again on $S(b+c)$.",
      proof: [{ op: "induct", at: "", v: "c" },
        refl("b", "(a+b)+0"), rw("b", [1], "add0"), rw("b", [1, 1], "add0", "rl"),
        refl("s", "(a+b)+S(c)"), rw("s", [1], "addS"), rw("s", [1, 0], "h0"), rw("s", [1], "addS", "rl"), rw("s", [1, 1], "addS", "rl")],
    },

    /* ---- propositions: implication only, by assuming and by modus ponens ---- */
    {
      id: "pid", world: "prop", after: ["zz"], name: "Identity", pay: 2, needs: ["assume"], goal: "P->P", guide: true,
      intro: "The letters $P$ and $Q$ stand for statements. To prove $P \\to Q$ (“if $P$, then $Q$”), you can assume $P$ while you prove $Q$. Try reading this first goal with “it’s raining” in place of $P$.",
      hint: "Run <b>Assume</b>. The $P$ on your bench matches the new goal. Tap <b>✓ use it</b>.",
      proof: [assume("")],
    },
    {
      id: "pk", takes: 1, world: "prop", name: "Weakening", pay: 2, goal: "P->(Q->P)",
      intro: "It’s raining. Now suppose, in addition, that it’s Tuesday.",
      hint: "Run <b>Assume</b> twice, then finish with the first block.",
      proof: [assume(""), assume("a")],
    },
    {
      /* Modus ponens is Identity with P → Q in its slot (airetho): a theorem, not an axiom. Its id is the old
         shop machine's, so proofs that used the bought one replay unchanged. */
      id: "mp", world: "prop", name: "Modus ponens", pay: 2, goal: "(P->Q)->(P->Q)",
      intro: "You can read $A \\to (B \\to C)$ as a rule with inputs $A$ and $B$ and output $C$. Here $A$ is the whole implication $P \\to Q$ on the left. The $P \\to Q$ on the right tells you what to supply next ($P$) and what you’ll get back ($Q$).",
      hint: "For the proof, look at the outer arrow. You can use <i>Identity</i> with a whole implication in its $P$ slot. Enter <code>P -&gt; Q</code> and tap <b>make the block</b>.",
      proof: [make("", "pid", { P: "P->Q" })],
    },
    {
      id: "pchain", takes: 2, world: "prop", name: "Chain", pay: 4, guide: true, goal: "(P->Q)->((Q->R)->(P->R))",
      intro: "If it rains ($P$), the concert is canceled ($Q$). If the concert is canceled, you get a refund ($R$). So if it rains, you get a refund.",
      hint: "Run <b>Assume</b> three times. Open <i>Modus ponens</i> and tap $P \\to Q$ followed by $P$ to get $Q$. Then tap $Q \\to R$ followed by $Q$ to get $R$.",
      proof: [assume(""), assume("a"), assume("aa"), mp("aaa", 0, 2), mp("aaa", 1, 0)],
    },
    {
      id: "pswap", takes: 1, world: "prop", name: "Swapping assumptions", pay: 4, goal: "(P->(Q->R))->(Q->(P->R))",
      intro: "It makes no difference which of $P$ and $Q$ you assume first.",
      hint: "Run <b>Assume</b> three times. You get $Q$ before $P$, but you can leave $Q$ on the bench. Give <i>Modus ponens</i> the rule $P \\to (Q \\to R)$ and $P$. That leaves $Q \\to R$ and $Q$ for the second use of <i>Modus ponens</i>.",
      proof: [assume(""), assume("a"), assume("aa"), mp("aaa", 0, 2), mp("aaa", 0, 1)],
    },
    {
      id: "pdist", takes: 2, world: "prop", name: "Distributing an assumption", pay: 5, goal: "(P->(Q->R))->((P->Q)->(P->R))",
      intro: "Both rules need $P$, but you only get to assume it once.",
      hint: "Assume three times and pin $P$. With <i>Modus ponens</i>, use $P$ once to get $Q \\to R$ and again to get $Q$. A final use of <i>Modus ponens</i> gives you $R$.",
      proof: [assume(""), assume("a"), assume("aa"), dup("aaa", 2), mp("aaa", 0, 2), mp("aaa", 1, 2), mp("aaa", 0, 1)],
    },

    /* ---- logic: ¬, ∨, ∧, ⊤ are definitions in terms of → and ⊥; one classical axiom, ¬¬P → P (airetho) ---- */
    {
      id: "lnn", world: "logic", after: ["pchain"], name: "Double negation in", pay: 2, goal: "P->((P->false)->false)",
      intro: "We write $\\bot$ for falsehood. Mathcraft defines $\\lnot P$ (“not $P$”) as $P \\to \\bot$. To prove $\\lnot P$, assume $P$ and derive a contradiction.",
      hint: "Run <b>Assume</b> twice. The $\\lnot P$ block is the rule $P \\to \\bot$. Give <i>Modus ponens</i> that block first, then $P$.",
      proof: [assume(""), assume("a"), mp("aa", 1, 0)],
      short: { hint: "I put <code>false</code> in the $Q$ slot of <i>Modus ponens</i>. The two assumptions come out in the wrong order. I used <i>Swapping assumptions</i> from Implication", proof: [make("", "mp", { P: "P", Q: "false" }), rule("", 0, "pswap")] },
    },
    {
      id: "lefq", world: "logic", name: "From false, anything", pay: 3, needs: ["dne"], goal: "false->P",
      intro: "With $\\bot$ on the bench you can prove anything, including that it’s Tuesday. After all, for $\\bot \\to P$ to be false, its premise would have to be true. You can prove it here with <i>Double negation</i>, the new axiom that lets you deduce $P$ from $\\lnot\\lnot P$.",
      hint: "Assume $\\bot$. On <i>Weakening</i>, enter <code>not P</code> in the $Q$ slot in the “tell it” row. Tap the $\\bot$ block to get $\\lnot P \\to \\bot$. Give that block to <i>Double negation</i>.",
      proof: [assume(""), rule("a", 0, "pk", [], { Q: "P->false" }), rule("a", 0, "dne")],
    },
    {
      id: "lcp", takes: 1, world: "logic", name: "Contrapositive", pay: 3, goal: "(P->Q)->((Q->false)->(P->false))",
      intro: "Every square is a rectangle. If a shape isn’t a rectangle, it can’t be a square.",
      hint: "Assume twice. Use <i>Chain</i> on $P \\to Q$ and $Q \\to \\bot$ to get $P \\to \\bot$.",
      proof: [assume(""), assume("a"), rule("aa", 0, "pchain", [1])],
      short: { hint: "<i>Chain</i> has three slots. I put <code>false</code> in the last one", proof: [make("", "pchain", { P: "P", Q: "Q", R: "false" })] },
    },
    {
      id: "le", world: "logic", name: "Or: from the left", pay: 3, goal: "P->P|Q",
      intro: "Suppose I tell you I ordered tea or coffee. I might have ordered both, but if I didn’t order tea, I must have ordered coffee. Mathcraft uses that last implication, $\\lnot P \\to Q$, as its definition of $P \\lor Q$.",
      hint: "Assume $P$. Open the <b>Assume</b> machine and tap <b>run</b> again. It reads $P \\lor Q$ as $\\lnot P \\to Q$, so you get $\\lnot P$. Use <i>Modus ponens</i> on $\\lnot P$ and $P$ to get $\\bot$. On <i>From false, anything</i>, put $Q$ in the “tell it” row and tap the $\\bot$ block.",
      proof: [assume(""), assume("a"), mp("aa", 1, 0), rule("aa", 0, "lefq", [], { P: "Q" })],
    },
    {
      id: "lre", world: "logic", name: "Or: from the right", pay: 2, goal: "Q->P|Q",
      intro: "If you saw me order coffee, you can vouch for “tea or coffee” without asking about the tea.",
      hint: "Assume $Q$, then $\\lnot P$. Finish with the $Q$ already on the bench.",
      proof: [assume(""), assume("a")],
      short: { hint: "Written out in full, $Q \\to (\\lnot P \\to Q)$ is an instance of <i>Weakening</i>", proof: [make("", "pk", { P: "Q", Q: "P->false" })] },
    },
    {
      id: "landi", takes: 2, world: "logic", name: "And: make", pay: 3, goal: "P->(Q->P&Q)",
      intro: "“If I ordered tea, I didn’t order coffee.” The only way that can be false is if I ordered both. That’s how Mathcraft defines $P \\land Q$ (“$P$ and $Q$”). It’s the negation of $P \\to \\lnot Q$, written $\\lnot(P \\to \\lnot Q)$.",
      hint: "Assume $P$, $Q$, and $P \\to \\lnot Q$. Use <i>Modus ponens</i> to get $\\lnot Q$, then use it again with $Q$.",
      proof: [assume(""), assume("a"), assume("aa"), mp("aaa", 2, 0), mp("aaa", 1, 0)],
    },
    {
      id: "landl", world: "logic", name: "And: left", pay: 4, needs: ["apply"], goal: "P&Q->P",
      intro: "<b>Apply</b> lets you work backward. If you want $Q$ and have $P \\to Q$ on the bench, applying that block changes the goal to $P$. The panel also lists rules whose conclusions match your goal.",
      hint: "Assume $P \\land Q$. Apply <i>Double negation</i> and assume $\\lnot P$. Now apply the block $P \\land Q$, which means $\\lnot(P \\to \\lnot Q)$. To prove $P \\to \\lnot Q$, assume $P$ and $Q$. The $P$ and $\\lnot P$ blocks give $\\bot$.",
      proof: [assume(""), applyR("a", "dne"), assume("a1"), applyB("a1a", 0), assume("a1a1"), assume("a1a1a"), mp("a1a1aa", 0, 1)],
    },
    {
      id: "landr", world: "logic", name: "And: right", pay: 3, goal: "P&Q->Q",
      intro: "On paper you might get away with writing “similarly.” Here the definition $\\lnot(P \\to \\lnot Q)$ makes it a little easier to get $Q$ out than it was to get $P$ out.",
      hint: "Assume $P \\land Q$, apply <i>Double negation</i>, and assume $\\lnot Q$. Apply the $P \\land Q$ block, then assume $P$. The goal is now the $\\lnot Q$ you assumed earlier.",
      proof: [assume(""), applyR("a", "dne"), assume("a1"), applyB("a1a", 0), assume("a1a1")],
    },
    {
      id: "lore", world: "logic", name: "Or: by cases", pay: 5, needs: ["byc"], goal: "(P->R)->((Q->R)->(P|Q->R))",
      intro: "We defined $P \\lor Q$ as $\\lnot P \\to Q$. Where in that definition does it say we can argue by cases?",
      hint: "Assume all three premises. Run <b>Contradiction</b> to get $\\lnot R$ on the bench and $\\bot$ as your goal. Pin $\\lnot R$. Apply $\\lnot R$, then $Q \\to R$, then $P \\lor Q$ (which means $\\lnot P \\to Q$). To prove $\\lnot P$, assume $P$ and use $P \\to R$ to contradict the pinned block.",
      proof: [assume(""), assume("a"), assume("aa"), byc("aaa"), dup("aaax", 3), applyB("aaax", 3), applyB("aaax1", 1), applyB("aaax11", 1), assume("aaax111"), mp("aaax111a", 0, 2), mp("aaax111a", 1, 0)],
    },
    {
      id: "la", world: "logic", name: "And commutes", pay: 3, needs: ["cases"], goal: "P&Q->Q&P",
      intro: "Try <b>Cases</b> on $P \\land Q$. You get both statements on the same bench. On $P \\lor Q$ you’d get two workshops, one for each possibility.",
      hint: "Assume $P \\land Q$ and use <b>Cases</b> on it. Give <i>And: make</i> first $Q$, then $P$.",
      proof: [assume(""), cases("a", 0), rule("a", 1, "landi", [0])],
    },
    {
      id: "lc", takes: 1, world: "logic", name: "Currying", pay: 3, goal: "(P&Q->R)->(P->(Q->R))",
      intro: "Suppose a rule takes a pair of inputs. Currying lets you supply the first input now and the second one later.",
      hint: "Assume three times. Use <i>And: make</i> on $P$ and $Q$, then use <i>Modus ponens</i> with the first assumption.",
      proof: [assume(""), assume("a"), assume("aa"), rule("aaa", 1, "landi", [2]), mp("aaa", 0, 1)],
    },
    {
      id: "lu", takes: 1, world: "logic", name: "Uncurrying", pay: 4, goal: "(P->(Q->R))->(P&Q->R)",
      intro: "Now the two inputs arrive together. The rule still takes them one at a time.",
      hint: "Assume twice and use <b>Cases</b> on $P \\land Q$. Use <i>Modus ponens</i> first with $P$ and then with $Q$.",
      proof: [assume(""), assume("a"), cases("aa", 1), mp("aa", 0, 1), mp("aa", 0, 1)],
    },
    {
      id: "lo", world: "logic", name: "Or commutes", pay: 4, goal: "P|Q->Q|P",
      intro: "The proof has to work even if you don’t know which alternative is true.",
      hint: "Assume $P \\lor Q$ and use <b>Cases</b> on the block. The goal in each workshop is $Q \\lor P$. With $P$ on the bench, tap <b>right</b> on the goal. With $Q$, tap <b>left</b>.",
      proof: [assume(""), cases("a", 0), rule("ap", 0, "lre", [], { P: "Q" }), rule("aq", 0, "le", [], { Q: "P" })],
    },
    {
      id: "lt", world: "logic", name: "True can be dropped", pay: 2, goal: "(true->P)->P",
      intro: "To define $\\top$, our symbol for truth, we need a statement we can always prove. Mathcraft uses $\\bot \\to \\bot$.",
      hint: "Assume $\\top \\to P$. On <i>Identity</i>, enter <code>false</code> in the $P$ slot and tap <b>make the block</b>. It says $\\bot \\to \\bot$, usually shown as $\\lnot\\bot$. Use <b>Unfold</b> to fold it into $\\top$, then finish with <i>Modus ponens</i>.",
      proof: [assume(""), make("a", "pid", { P: "false" }), { op: "unfold", at: "a", b: 1, path: [], as: "⊤" }, mp("a", 0, 1)],
    },
    {
      id: "lk", takes: 1, world: "logic", name: "Modus tollens", pay: 4, goal: "(P->Q)&(Q->false)->(P->false)",
      intro: "If it rains, the concert is canceled. They’re halfway through the encore.",
      hint: "Assume the conjunction and split it with <b>Cases</b>. To prove $\\lnot P$, assume $P$. Use <i>Modus ponens</i> to get $Q$ and again to get $\\bot$.",
      proof: [assume(""), cases("a", 0), assume("a"), mp("aa", 0, 2), mp("aa", 1, 0)],
      short: { hint: "I put <code>false</code> in the last slot of <i>Chain</i> again. <i>Uncurrying</i> puts the two premises on a single block", proof: [make("", "pchain", { P: "P", Q: "Q", R: "false" }), applyR("", "lu")] },
    },
    {
      id: "lem", world: "logic", name: "Excluded middle", pay: 2, goal: "P|(P->false)",
      intro: "I either ordered tea or I didn’t. You can prove $P \\lor \\lnot P$ without finding out what I ordered.",
      curious: "Mathcraft defines $P \\lor Q$ as $\\lnot P \\to Q$. So $P \\lor \\lnot P$ amounts to $\\lnot P \\to \\lnot P$, which holds even in intuitionistic logic. Where did we use classical logic? In <i>Or: by cases</i>, we needed double negation elimination to justify reasoning by cases with this definition. In intuitionistic logic, $P \\lor Q$ implies $\\lnot P \\to Q$, but the converse fails in general.",
      hint: "Expand $P \\lor \\lnot P$ and look at the two sides of the arrow.",
      proof: [assume("")],
    },
    {
      id: "lpeirce", world: "logic", name: "Peirce’s law", pay: 5, goal: "((P->Q)->P)->P",
      intro: "Suppose I promise you a proof of $P$ in exchange for a proof of $P \\to Q$. Is the promise alone enough to prove $P$?",
      hint: "Assume the premise and run <b>Contradiction</b>. Pin $\\lnot P$, then apply it and the premise in turn. For $P \\to Q$, assume $P$ and use the pinned block to get $\\bot$. <i>From false, anything</i> gives $Q$.",
      proof: [assume(""), byc("a"), dup("ax", 1), applyB("ax", 1), applyB("ax1", 0), assume("ax11"), mp("ax11a", 0, 1), rule("ax11a", 0, "lefq", [], { P: "Q" })],
      short: { pin: true, hint: "For $P \\to Q$, I had $P \\to \\bot$ already. All <i>Chain</i> needed was $\\bot \\to Q$", proof: [assume(""), byc("a"), { op: "pin", at: "ax", b: 1 }, applyB("ax", 1), applyB("ax1", 0), make("ax11", "lefq", { P: "Q" }), rule("ax11", 0, "pchain", [1])] },
    },

    /* ---- equivalence (airetho): A ↔ B is (A → B) ∧ (B → A), and a proved ↔ rewrites statements the way an equation
       rewrites numbers. The laws of logic, most of them crafted by rewriting instead of by assuming. ---- */
    {
      id: "ir", world: "iff", after: ["lo"], name: "If and only if", pay: 2, goal: "P<->P", guide: true,
      intro: "Read $P \\leftrightarrow Q$ as “$P$ if and only if $Q$.” It means $(P \\to Q) \\land (Q \\to P)$, so there are two directions to prove. Why bother proving $P \\leftrightarrow P$? Later you can stamp a block with the same statement on both sides and rewrite just one of them.",
      hint: "The <b>split</b> button on the goal opens a workshop for each direction. Since both need $P \\to P$, stamp <i>Identity</i> with $P$ before you split. That way both workshops inherit the block.",
      proof: [make("", "pid", { P: "P" }), applyR("", "landi")],
    },
    {
      id: "idn", world: "iff", name: "Double negation", pay: 2, goal: "not not P<->P",
      intro: "With this equivalence you can add or remove $\\lnot\\lnot$ anywhere, even deep inside a block.",
      hint: "Tap <b>split</b>. Stamp the axiom <i>Double negation</i> for $\\lnot\\lnot P \\to P$ and the theorem <i>Double negation in</i> for $P \\to \\lnot\\lnot P$.",
      amog: "I stamped both arrows on the same bench. An equivalence is a conjunction, so <i>And: make</i> took them both.",
      proof: both("dne", { P: "P" }, { P: "P" }).map((st, k) => (k === 1 ? { ...st, m: "lnn" } : st)),
    },
    {
      id: "idm", world: "iff", name: "De Morgan: not or", pay: 3, goal: "not (P|Q)<->not P&not Q",
      intro: "“I ordered neither tea nor coffee” rules out tea and rules out coffee. The converse is part of De Morgan’s law too.",
      hint: "Stamp <i>If and only if</i> with <code>not (P or Q)</code>. On the right, unfold the $\\lor$ to get $\\lnot(\\lnot P \\to Q)$. Use <i>Double negation</i> backward on $Q$. The result is the definition of $\\lnot P \\land \\lnot Q$.",
      amog: "On the right I got $\\lnot(\\lnot P \\to Q)$. I’d expected to be getting rid of negations. It turned out I needed two more on the $Q$.",
      proof: [make("", "ir", { P: "not (P|Q)" }), unf("", [1, 0]), rw("", [1, 0, 1], "idn", "rl")],
    },
    {
      id: "idm2", world: "iff", name: "De Morgan: not and", pay: 3, goal: "not (P&Q)<->not P|not Q",
      intro: "“I didn’t order both” leaves open three possibilities. I might have ordered just tea, just coffee, or neither.",
      hint: "Unfold the $\\land$ on the left and the $\\lor$ on the right. Use <i>Double negation</i> to remove the two outer negations on the left. Use it again on $\\lnot\\lnot P$ on the right. Both sides now say $P \\to \\lnot Q$. Tap <b>refl&nbsp;✓</b> if it’s there, or stamp <i>If and only if</i> with <code>P -&gt; not Q</code>.",
      amog: "I started with $\\lnot(P \\land Q)$ on both sides. Expanding the right gave me $\\lnot\\lnot(P \\to \\lnot Q)$. I moved that double negation onto the $P$.",
      proof: [make("", "ir", { P: "not (P&Q)" }), unf("", [1, 0]), rw("", [1], "idn"), rw("", [1, 0], "idn", "rl")],
    },
    {
      id: "iac", world: "iff", name: "And commutes", pay: 2, goal: "P&Q<->Q&P",
      intro: "The old <i>And commutes</i> swaps the two halves of a whole block. The new one will also work inside a longer statement.",
      hint: "Stamp <i>And commutes</i> from Logic twice. Swap $P$ and $Q$ the second time, then combine the blocks with <i>And: make</i>.",
      amog: "I used <i>And commutes</i> to prove <i>And commutes</i>. Perfectly respectable. The old one only has one arrow.",
      proof: both("la", { P: "P", Q: "Q" }, { P: "Q", Q: "P" }),
    },
    {
      id: "ioc", world: "iff", name: "Or commutes", pay: 2, goal: "P|Q<->Q|P",
      intro: "Once you’ve proved this, you can swap the alternatives in any $P \\lor Q$, even under a negation.",
      hint: "Stamp <i>Or commutes</i> from Logic twice, first with $P$ and $Q$, then with $Q$ and $P$. Join the two blocks with <i>And: make</i>.",
      amog: "I paid you once for <i>Or commutes</i> and got to use it twice.",
      proof: both("lo", { P: "P", Q: "Q" }, { P: "Q", Q: "P" }),
    },
    {
      id: "isym", any: true, world: "iff", name: "Symmetry", pay: 2, goal: "a=b<->b=a",
      intro: "In $(a=b) \\to P$, can you turn the equation around without changing the rest of the statement?",
      hint: "Tap <b>split</b>. In each workshop, assume the equation and use it to make the two sides of the goal match. If you have <i>Symmetry</i> from Equality, you can stamp the two implications directly.",
      proof: [...both("sym", { a: "a", b: "b" }, { a: "b", b: "a" })],
    },
    {
      id: "icur", world: "iff", name: "Currying", pay: 2, goal: "(P&Q->R)<->(P->(Q->R))",
      intro: "A rule that takes two inputs together can also take them one at a time.",
      hint: "Tap <b>split</b>. Stamp <i>Currying</i> from Logic in the first workshop and <i>Uncurrying</i> in the second. The inputs are $P$, $Q$, and $R$ both times.",
      amog: "I kept both implications on the bench and joined them with <i>And: make</i>. The order matters here. Switching the blocks gives the reverse equivalence.",
      proof: both("lc", { P: "P", Q: "Q", R: "R" }, { P: "P", Q: "Q", R: "R" }).map((st, k) => (k === 1 ? { ...st, m: "lu" } : st)),
    },
    {
      id: "iaa", world: "iff", name: "And associates", pay: 4, goal: "(P&Q)&R<->P&(Q&R)",
      intro: "Either way you get all three statements. The parentheses tell you which two will still be paired up after one use of <b>Cases</b>.",
      hint: "Tap <b>split</b> and assume the premise in each workshop. Use <b>Cases</b> twice to separate $P$, $Q$, and $R$. Use <i>And: make</i> twice, starting with the pair inside the new parentheses.",
      proof: [applyR("", "landi"),
        assume("1"), cases("1a", 0), cases("1a", 0), rule("1a", 1, "landi", [2]), rule("1a", 0, "landi", [1]),
        assume("2"), cases("2a", 0), cases("2a", 1), rule("2a", 0, "landi", [1]), rule("2a", 0, "landi", [1])],
      short: { hint: "I stamped $(P \\land Q) \\land R$ on both sides and unfolded the outer $\\land$ on the right. I used <i>Currying</i> forward on $(P \\land Q) \\to \\lnot R$ and backward on $Q \\to \\lnot R$", proof: [make("", "ir", { P: "(P&Q)&R" }), unf("", [1]), rw("", [1, 0], "icur"), rw("", [1, 0, 1], "icur", "rl")] },
    },
    {
      id: "ioa", world: "iff", name: "Or associates", pay: 4, goal: "(P|Q)|R<->P|(Q|R)",
      intro: "When you take cases on $(P \\lor Q) \\lor R$, you deal with $R$ separately. On the other side, $P$ gets a workshop of its own.",
      hint: "Stamp <i>If and only if</i> with <code>(P or Q) or R</code>. On the right, unfold the outer $\\lor$. Use <i>De Morgan: not or</i> on the premise of the implication, then try <i>Currying</i>.",
      amog: "After using De Morgan’s law I had $(\\lnot P \\land \\lnot Q) \\to R$. One use of <i>Currying</i> gave me $\\lnot P \\to (\\lnot Q \\to R)$, which is the other side written out.",
      proof: [make("", "ir", { P: "(P|Q)|R" }), unf("", [1]), rw("", [1, 0], "idm"), rw("", [1], "icur")],
    },
    {
      id: "iof", world: "iff", name: "Or with false", pay: 2, goal: "P|false<->P",
      intro: "One of the two alternatives is impossible.",
      hint: "Tap <b>split</b>. Going forward, assume $P \\lor \\bot$ and use <b>Cases</b>. One case gives you $P$ directly. In the other, use <i>From false, anything</i>. Going back, assume $P$ and tap <b>left</b> on the goal. For a shortcut, write out $P \\lor \\bot$ and count the negations.",
      amog: "I got $P \\lor \\bot$ for the price of $\\lnot\\lnot P$. They both mean $(P \\to \\bot) \\to \\bot$.",
      proof: [make("", "idn", { P: "P" })],
    },
    {
      id: "iat", plain: true, world: "iff", name: "And with true", pay: 3, goal: "P&true<->P",
      intro: "Adding “and $0=0$” to a claim changes nothing. Any true statement would do. Mathcraft uses $\\top$ for truth and defines it as $\\bot \\to \\bot$.",
      hint: "For a direct proof, tap <b>split</b>. Going forward, assume $P \\land \\top$ and use <b>Cases</b>. Going back, assume $P$ before you split the goal. You can prove $\\top$ by assuming $\\bot$ and using that very block. For a shorter proof, compare $\\lnot\\top$ with $\\lnot\\lnot\\bot$.",
      amog: "I stamped $\\lnot\\lnot P \\leftrightarrow P$ and used <b>Unfold</b> to show the arrows. On the left I had $(P \\to \\bot) \\to \\bot$. I used <i>Double negation</i> backward on the first $\\bot$, since $\\lnot\\lnot\\bot$ is just $\\lnot\\top$.",
      proof: [make("", "idn", { P: "P" }), rw("", [0, 0, 1], "idn", "rl")],
    },
    {
      id: "iotr", world: "iff", name: "Or with true", pay: 3, goal: "P|true<->true",
      intro: "The right-hand alternative is true whatever $P$ says.",
      hint: "Tap <b>split</b>. In the forward direction, assume the premise and prove $\\top$ as $\\bot \\to \\bot$. In reverse, assume $\\top$ and use <i>Or: from the right</i>.",
      proof: [applyR("", "landi"), assume("1"), assume("1a"), assume("2"), rule("2a", 0, "lre", [], { P: "P" })],
    },
    {
      id: "iafl", world: "iff", name: "And with false", pay: 3, goal: "P&false<->false",
      intro: "A proof of $P \\land \\bot$ would already contain a proof of $\\bot$.",
      hint: "Tap <b>split</b>. In the first workshop, assume $P \\land \\bot$ and use <b>Cases</b>. In the second, stamp <i>From false, anything</i> with <code>P and false</code>.",
      proof: [applyR("", "landi"), assume("1"), cases("1a", 0), make("2", "lefq", { P: "P&false" })],
    },
    {
      id: "ioid", world: "iff", name: "Or with itself", pay: 3, goal: "P|P<->P",
      intro: "Amog offers you a choice of $P$ or $P$.",
      hint: "Split the goal. In the forward direction assume $P \\lor P$ and use <b>Cases</b>. Both workshops give you $P$. In reverse, assume $P$ and use <i>Or: from the left</i>.",
      proof: [applyR("", "landi"), assume("1"), cases("1a", 0), assume("2"), rule("2a", 0, "le", [], { Q: "P" })],
      short: { pin: true, hint: "I went back to Logic for <i>Peirce’s law</i>. With <code>false</code> in the $Q$ slot it says exactly $(P \\lor P) \\to P$", proof: [applyR("", "landi"), make("1", "lpeirce", { P: "P", Q: "false" }), make("2", "le", { P: "P", Q: "P" })] },
    },
    {
      id: "iaid", world: "iff", name: "And with itself", pay: 3, goal: "P&P<->P",
      intro: "Amog requires two copies of the proof.",
      hint: "Split the goal. In the first direction, assume $P \\land P$ and use <b>Cases</b>. In the second, assume $P$ before you split $P \\land P$. Both workshops get a copy.",
      proof: [applyR("", "landi"), assume("1"), cases("1a", 0), assume("2"), applyR("2a", "landi")],
      short: { pin: true, hint: "Both slots of <i>And: left</i> will take $P$. There’s no need to open the pair", proof: [applyR("", "landi"), make("1", "landl", { P: "P", Q: "P" }), assume("2"), applyR("2a", "landi")] },
    },
    {
      id: "idist", world: "iff", name: "Distributivity", pay: 6, goal: "P&(Q|R)<->(P&Q)|(P&R)",
      intro: "Compare this with $a \\cdot (b+c)=a \\cdot b+a \\cdot c$. Which part of the goal plays the role of $a$?",
      hint: "Split the equivalence. Going forward, separate the assumption into $P$ and $Q \\lor R$ before taking cases. In one case build $P \\land Q$ and choose the left alternative. In the other build $P \\land R$ and choose the right. Going back, take cases first. In each case keep $P$ aside while you build $Q \\lor R$.",
      proof: [applyR("", "landi"),
        assume("1"), cases("1a", 0), cases("1a", 1),
        rule("1ap", 0, "landi", [1]), rule("1ap", 0, "le", [], { Q: "P&R" }),
        rule("1aq", 0, "landi", [1]), rule("1aq", 0, "lre", [], { P: "P&Q" }),
        assume("2"), cases("2a", 0),
        cases("2ap", 0), rule("2ap", 1, "le", [], { Q: "R" }), rule("2ap", 0, "landi", [1]),
        cases("2aq", 0), rule("2aq", 1, "lre", [], { P: "Q" }), rule("2aq", 0, "landi", [1])],
    },

    /* ---- quantifiers (airetho): ∀ and ∃ over numbers, and predicates P(a). ∃a. A is short for ¬∀a. ¬A. Four tactics:
       Fix and Specialise for ∀, Witness and Take a witness for ∃. ---- */
    {
      id: "qa", toy: true, world: "quant", after: ["idn", "zadd"], name: "For every number", pay: 3, needs: ["fix"], goal: "forall a. a+0=a", guide: true,
      intro: "$\\forall a$ means “for every number $a$.” The rule $a+0=a$ has meant this all along. To prove it with the quantifier written out, use <b>Fix</b>. It gives the number a name without assuming anything special about it.",
      hint: "Run <b>Fix</b>. The goal is now $a+0=a$, so use <i>Adding zero</i>.",
      proof: [fix(""), refl("f", "a+0"), rw("f", [1], "add0")],
    },
    {
      id: "qs", world: "quant", name: "A right identity is zero", pay: 3, needs: ["spec"], goal: "(forall a. a+b=a)->b=0", guide: true,
      intro: "The assumption says that adding $b$ leaves every number unchanged. With <b>Specialize</b> you get to choose which number to try.",
      hint: "Assume the premise. In <b>Specialize</b>, choose $0$ and tap the assumption. The block becomes $0+b=0$. With <i>Zero on the left</i> it becomes $b=0$.",
      proof: [assume(""), spec("a", 0, "0"), rw("a", [0], "zadd")],
    },
    {
      id: "qsw", any: true, world: "quant", name: "The order of ∀", pay: 4, goal: "(forall a. forall b. R(a,b))->forall b. forall a. R(a,b)",
      intro: "A predicate $R(a,b)$ is a statement about $a$ and $b$. Suppose it says there’s a check mark in row $a$, column $b$ of a table. If every row is full of check marks, so is every column. Either way, $R(2,5)$ still refers to row $2$, column $5$.",
      hint: "Assume, then fix $b$ and $a$ in that order. Specialize the assumption first to $a$, then to $b$.",
      proof: [assume(""), fix("a"), fix("af"), spec("aff", 0, "a"), spec("aff", 0, "b")],
    },
    {
      id: "qand", any: true, world: "quant", name: "∀ and ∧", pay: 4, goal: "(forall a. P(a)&Q(a))->(forall a. P(a))&(forall a. Q(a))",
      intro: "Every student passed both exams. The school wants a separate report for each exam.",
      hint: "Assume, then tap <b>split</b>. In each workshop fix a number, specialize the assumption to it, and use <b>Cases</b> to separate the two properties.",
      proof: [assume(""), applyR("a", "landi"), fix("a1"), spec("a1f", 0, "a"), cases("a1f", 0), fix("a2"), spec("a2f", 0, "a"), cases("a2f", 0)],
    },
    {
      id: "qex", toy: true, world: "quant", name: "There is one", pay: 4, goal: "exists a. a+a=a",
      intro: "$\\exists a$ means “there is at least one number $a$.” Mathcraft takes a roundabout view of existence. To say that some number works, we say it’s false that every number fails. In symbols, $\\exists a.\\,P(a)$ means $\\lnot\\forall a.\\,\\lnot P(a)$.",
      hint: "<b>Assume</b> gives you $\\forall a.\\,\\lnot(a+a=a)$. Specialize to $0$. Now make a $0+0=0$ block and use <i>Modus ponens</i> to get the contradiction.",
      proof: [assume(""), spec("a", 0, "0"), refl("a", "0+0"), { ...rw("a", [1], "add0"), b: 1 }, mp("a", 0, 1)],
    },
    {
      id: "qw", toy: true, world: "quant", name: "Every number has a next one", pay: 3, needs: ["witness"], goal: "exists b. b=S(a)",
      intro: "The $0$ you found in the last quest is called a <b>witness</b>. It’s an example that proves $\\exists a.\\,a+a=a$, since $0+0=0$. With <b>Use</b>, you can give the witness first and then prove it works.",
      hint: "In <b>Use</b>, enter $S(a)$ and tap <b>run</b>. Close $S(a)=S(a)$ with <b>refl</b>.",
      proof: [witness("", "S(a)"), refl("w", "S(a)")],
    },
    {
      id: "qzs", world: "quant", name: "Zero or a successor", pay: 5, goal: "a=0|exists b. a=S(b)",
      intro: "When you count up from $0$ to $a$, either you’re there already or you say some number just before $a$.",
      hint: "Induct on $a$. Prove $0=0$ on the left in the base case. In the step, choose the right side and use $a$ as the witness for $\\exists b.\\,S(a)=S(b)$. You won’t need the induction hypothesis.",
      proof: [induct("a"), refl("b", "0"), rule("b", 0, "le", [], { Q: "exists b. 0=S(b)" }), applyR("s", "lre"), witness("s1", "a"), refl("s1w", "S(a)")],
    },
    {
      id: "qo", any: true, world: "quant", name: "Whoever it is", pay: 4, needs: ["obtain"], goal: "(exists a. P(a))->exists a. P(a)|Q(a)",
      intro: "With <b>Use</b>, you got to choose the witness. This time someone has found a number with property $P$ and neglected to tell you which one. <b>Take a witness</b> lets you give it a name.",
      hint: "Assume the premise, open <b>Take a witness</b>, and tap the existential block. If you leave the name blank, Mathcraft picks a letter. In <b>Use</b>, enter that letter and tap <b>run</b>. Then tap <b>left</b> on the goal.",
      proof: [assume(""), obtain("a", 0), witness("ao", "a"), rule("aow", 0, "le", [], { Q: "Q(a)" })],
    },
    {
      id: "qdm", any: true, world: "quant", name: "Not all", pay: 4, goal: "not (forall a. P(a))<->exists a. not P(a)",
      intro: "If a claim about every number is false, some number must be a counterexample.",
      hint: "Expand the existential quantifier on the right to get $\\lnot\\forall a.\\,\\lnot\\lnot P(a)$. Use <i>Double negation</i> on $\\lnot\\lnot P(a)$ inside the quantifier. With the two sides identical, tap <b>refl&nbsp;✓</b> if it’s there, or stamp <i>If and only if</i> with <code>not (forall a. P(a))</code>.",
      amog: "The double negation belongs around $P(a)$, inside the $\\forall$. I started with $\\lnot\\forall a.\\,P(a)$ on both sides and rewrote the right.",
      proof: [make("", "ir", { P: "not forall a. P(a)" }), rw("", [1, 0, 0], "idn", "rl")],
    },
    {
      id: "qen", any: true, world: "quant", name: "Quantifier De Morgan", pay: 3, goal: "not (exists a. P(a))<->forall a. not P(a)",
      intro: "“There are no solutions” and “every candidate fails” say the same thing.",
      hint: "Unfold the $\\exists$ in $\\lnot(\\exists a.\\,P(a))$. The left side becomes $\\lnot\\lnot(\\forall a.\\,\\lnot P(a))$. Stamp <i>Double negation</i> from Equivalence with <code>forall a. not P(a)</code>.",
      proof: [make("", "idn", { P: "forall a. not P(a)" })],
    },

    /* ---- sets (airetho, #33): elements and sets are the two kinds of thing, an element has no properties but which
       sets it is in, x ∈ A is the only basic statement, and ⊆, ∪, ∩, ∖, ∉ are definitions that unfold into logic.
       Two axioms: nothing is in ∅ (airetho), and Extensionality. Written for the pin rules directly. ---- */
    {
      id: "sref", world: "set", after: ["qand"], name: "Inside itself", pay: 2, goal: "A subset A", guide: true, pin: true,
      intro: "Let $A=\\{1,2\\}$. We write $2 \\in A$ because $2$ is an element of $A$, and $\\{2\\} \\subseteq A$ because the set $\\{2\\}$ is a subset of $A$. In general, $A \\subseteq B$ means every element of $A$ belongs to $B$. In symbols, $\\forall x.\\,(x \\in A \\to x \\in B)$.",
      hint: "Run <b>Fix</b>. The goal is $x \\in A \\to x \\in A$. Assume the premise and use the resulting block.",
      proof: [fix(""), assume("f")],
    },
    {
      id: "sunl", world: "set", name: "Into a union", pay: 3, goal: "A subset A cup B", pin: true,
      intro: "The <b>union</b> $A \\cup B$ contains anything that belongs to $A$ or to $B$. Something in both sets still counts. For instance, $\\{1,2\\} \\cup \\{2,3\\}=\\{1,2,3\\}$.",
      hint: "Fix $x$ and assume $x \\in A$. Tap <b>left</b> on the union goal. The block on your bench now matches.",
      proof: [fix(""), assume("f"), applyR("fa", "le")],
    },
    {
      id: "sinl", world: "set", name: "Out of an intersection", pay: 3, goal: "A cap B subset A", pin: true,
      intro: "For the <b>intersection</b> $A \\cap B$, keep only the elements the sets have in common. With the same two sets we get $\\{1,2\\} \\cap \\{2,3\\}=\\{2\\}$.",
      hint: "Fix $x$, assume $x \\in A \\cap B$, and use <b>Cases</b> on that block. Keep $x \\in A$.",
      proof: [fix(""), assume("f"), cases("fa", 0)],
    },
    {
      id: "enone", world: "set", name: "Nothing in the empty set", pay: 2, goal: "x in empty -> false", pin: true,
      intro: "The empty set $\\emptyset$ has no elements. Mathcraft therefore reads $x \\in \\emptyset$ as $\\bot$.",
      hint: "Try assuming $x \\in \\emptyset$. That should be contradiction enough.",
      proof: [assume("")],
    },
    {
      id: "sempty", world: "set", name: "Nothing is inside everything", pay: 3, goal: "empty subset A", pin: true,
      intro: "Amog has checked every element of $\\emptyset$ by hand and found them all in $A$.",
      hint: "After <b>Fix</b> and <b>Assume</b>, use <i>Nothing in the empty set</i> to get $\\bot$. On <i>From false, anything</i>, enter <code>x in A</code> in the “tell it” row and tap the $\\bot$ block.",
      proof: [fix(""), assume("f"), rule("fa", 0, "enone"), rule("fa", 0, "lefq", [], { P: "x in A" })],
    },
    {
      id: "strans", takes: 2, world: "set", name: "⊆ is transitive", pay: 4, goal: "A subset B -> (B subset C -> A subset C)", pin: true,
      intro: "Every square is a rectangle, and every rectangle is a quadrilateral.",
      hint: "Assume both inclusions. Fix $x$ and assume $x \\in A$. Specialize each inclusion to $x$. The first implication gives $x \\in B$ and the second gives $x \\in C$.",
      proof: [assume(""), assume("a"), fix("aa"), assume("aaf"), spec("aafa", 0, "x"), spec("aafa", 1, "x"), rule("aafa", 2, "b0"), rule("aafa", 2, "b1")],
    },
    {
      id: "sucomm", world: "set", name: "Unions commute", pay: 4, needs: ["ext"], goal: "A cup B = B cup A", guide: true, pin: true,
      intro: "The axiom of <i>Extensionality</i> lets you prove two sets equal by checking that they have exactly the same elements. For example, $\\{1,2\\}=\\{2,1\\}$.",
      hint: "Apply <i>Extensionality</i> and fix $x$. If <i>Or commutes</i> has a double arrow, stamp it with <code>x in A</code> and <code>x in B</code>. If it has a single arrow, tap <b>split</b> and stamp it once in each direction.",
      proof: [applyR("", "ext"), fix("1"), make("1f", "ioc", { P: "x in A", Q: "x in B" })],
    },
    {
      id: "sidem", world: "set", name: "Union with itself", pay: 5, goal: "A cup A = A", pin: true,
      intro: "$\\{1,1,1\\}$ has one element.",
      hint: "Apply <i>Extensionality</i>, fix $x$, and tap <b>split</b>. Going forward, assume membership in the union and use <b>Cases</b>. Going back, assume $x \\in A$ and tap either <b>left</b> or <b>right</b>.",
      proof: [applyR("", "ext"), fix("1"), applyR("1f", "landi"), assume("1f1"), cases("1f1a", 0), assume("1f2"), applyR("1f2a", "le")],
    },
    {
      id: "sdist", world: "set", name: "∩ over ∪", pay: 3, goal: "A cap (B cup C) = (A cap B) cup (A cap C)", pin: true,
      intro: "The membership test for $A \\cap (B \\cup C)$ has the same shape as $P \\land (Q \\lor R)$.",
      hint: "Apply <i>Extensionality</i> and fix $x$. If you have <i>Distributivity</i> from Equivalence, stamp it with <code>x in A</code>, <code>x in B</code>, and <code>x in C</code>. Otherwise tap <b>split</b> and assume the premise in each workshop. Going forward, use <b>Cases</b> on the intersection first, then on the union. Both cases keep $x \\in A$. Going back, start with the union and unpack the intersection in each case.",
      proof: [applyR("", "ext"), fix("1"), make("1f", "idist", { P: "x in A", Q: "x in B", R: "x in C" })],
    },
    {
      id: "sdm", world: "set", name: "Taking away a union", pay: 5, goal: "A minus (B cup C) = (A minus B) minus C", pin: true,
      intro: "The difference $A \\setminus B$ consists of the elements of $A$ that aren’t in $B$. For example, $\\{1,2,3\\} \\setminus \\{2,4\\}=\\{1,3\\}$. It doesn’t matter that $4$ wasn’t there to begin with.",
      hint: "Apply <i>Extensionality</i> and fix $x$. Tap <b>split</b>. Going forward, assume the premise and use <b>Cases</b>. You have $x \\in A$. Neither $x \\in B$ nor $x \\in C$ is possible, since either would put $x$ in $B \\cup C$. Going back, assume the premise and use <b>Cases</b> twice to unpack it. Tap <b>split</b>. For $x \\notin B \\cup C$, assume $x \\in B \\cup C$ and use <b>Cases</b>. Each case contradicts a block on the bench. With the Equivalence theorems you can skip the first split. Use <b>Unfold</b> on the left, rewrite the left with <i>De Morgan: not or</i> and the right with <i>And associates</i>, then finish with <i>If and only if</i>.",
      proof: [applyR("", "ext"), fix("1"), unfg("1f", [0]), rwg("1f", [0, 1], "idm"), rwg("1f", [1], "iaa"), make("1f", "ir", { P: "x in A & (not (x in B) & not (x in C))" })],
    },
    {
      id: "snone", world: "set", name: "Only one empty set", pay: 5, goal: "(forall x. x notin A) -> A = empty", pin: true,
      intro: "We’ve been calling it <i>the</i> empty set. It’s time to justify the definite article.",
      hint: "Assume the premise, apply <i>Extensionality</i>, and fix $x$. Specialize the assumption to $x$ before you split the goal. Since $x \\in \\emptyset$ means $\\bot$, you already have the forward implication. For the reverse, put <code>x in A</code> in the “or stamp” row of <i>From false, anything</i> and tap <b>make the block</b>.",
      proof: [assume(""), applyR("a", "ext"), fix("a1"), spec("a1f", 0, "x"), applyR("a1f", "landi"), make("a1f2", "lefq", { P: "x in A" })],
    },
    {
      id: "santi", takes: 2, world: "set", name: "Inside each other", pay: 5, goal: "A subset B -> (B subset A -> A = B)", pin: true,
      intro: "To prove $A=B$ on paper you’d often start by writing “We show the two inclusions.” Here you get to justify that first line.",
      hint: "Assume both inclusions, apply <i>Extensionality</i>, fix $x$, and tap <b>split</b>. In each workshop specialize the relevant inclusion to $x$.",
      proof: [assume(""), assume("a"), applyR("aa", "ext"), fix("aa1"), applyR("aa1f", "landi"), spec("aa1f1", 0, "x"), spec("aa1f2", 1, "x")],
    },
    {
      id: "scomp", world: "set", name: "Comprehension", pay: 3, goal: "y in {x | P(x)} <-> P(y)", pin: true,
      curious: "Would $\\{x \\mid x \\notin x\\}$ belong to itself? Either answer gives the opposite one. That’s Russell’s paradox. Mathcraft rejects the expression before you can ask the question. If the first $x$ has type $X$, the second would have to be a set of elements of $X$. Those are different types.",
      intro: "$\\{x \\mid P(x)\\}$ is the set of all $x$ satisfying $P(x)$. Among the natural numbers, $\\{x \\mid x \\lt 3\\}=\\{0,1,2\\}$. You can enter this set as <code>{x | x &lt; 3}</code>.",
      hint: "Unfold the membership test. You’ll have $P(y)$ on both sides. Tap <b>refl&nbsp;✓</b> if it’s there, or stamp <i>If and only if</i> with <code>P(y)</code>.",
      proof: [make("", "ir", { P: "y in {x | P(x)}" })],
    },
    {
      id: "sbuild", world: "set", name: "Built from its elements", pay: 3, goal: "{x | x in A} = A", pin: true,
      intro: "$\\{x \\mid x \\in A\\}$ is a long way to write $A$.",
      hint: "Apply <i>Extensionality</i> and fix an element, say $y$. Unfold the membership test on the left. Both sides now say $y \\in A$, so you can stamp <i>If and only if</i> with <code>y in A</code>.",
      proof: [applyR("", "ext"), fix("1"), make("1f", "ir", { P: "y in A" })],
    },

    /* ---- functions (#39, airetho agreed): a function f : X → Y between two types. f(x) is basic, x ↦ t makes a
       function, Inj and Surj are definitions, Function extensionality is the one axiom. id and ∘ come from quests
       that show they exist (airetho), after which id(x) = x and (g ∘ f)(x) = g(f(x)) are machines. Written for the
       pin rules directly. ---- */
    {
      id: "fcong", world: "fun", after: ["sucomm", "qo"], name: "Same in, same out", pay: 2, goal: "x = y -> f(x) = f(y)", types: { f: "X -> Y" }, guide: true, pin: true,
      intro: "A function $f \\colon X \\to Y$ assigns each $x$ in $X$ exactly one value $f(x)$ in $Y$. If $f$ squares a number, for instance, it had better give the same answer for $2+3$ as for $5$.",
      hint: "Assume $x=y$. Use that block to rewrite the $x$ inside $f(x)$, then close with <b>refl</b>.",
      curious: "Compare the arrows in $f \\colon X \\to Y$ and $P \\to Q$. The function $f$ takes an element of $X$ and returns an element of $Y$. In type theory, a proof of $P \\to Q$ is a function from proofs of $P$ to proofs of $Q$. You’ve been applying these functions with <i>Modus ponens</i>.",
      proof: [assume(""), { op: "rwg", at: "a", path: [0, 1], m: "b0", dir: "lr" }, reflg("a")],
    },
    {
      id: "fexid", toy: true, world: "fun", name: "A function that does nothing", pay: 2, goal: "exists f. forall x : X. f(x) = x", guide: true, pin: true,
      intro: "The function $x \\mapsto x+1$ sends each input $x$ to $x+1$. You can type <code>x |-&gt; x+1</code>. Here $\\forall x \\colon X$ means “for every input $x$ in $X$.” Amog would like a function that leaves everything exactly as it found it.",
      hint: "In <b>Use</b>, enter <code>x |-&gt; x</code> and tap <b>run</b>. After <b>Fix</b>, the left side applies the function to $x$, which gives $x$ back. You can close the goal with <b>refl</b>.",
      curious: "In <i>Identity</i>, you proved $P \\to P$ by handing back the very proof of $P$ you’d been given. That’s the identity function on proofs. <i>Weakening</i> returns the first of its two arguments. <i>Swapping assumptions</i> reverses the order in which a function takes its arguments. (Credit to airetho.)",
      proof: [witness("", "x |-> x"), fix("w"), reflg("wf")],
    },
    {
      id: "fexcomp", toy: true, world: "fun", name: "First one, then the other", pay: 2, goal: "exists h. forall x. h(x) = g(f(x))", types: { f: "X -> Y", g: "Y -> Z" }, pin: true,
      intro: "The function $h$ we’re looking for is called the <b>composition</b> of $g$ and $f$, written $g \\circ f$. The function on the right acts first. For example, let $f$ add one and $g$ double. Then $(g \\circ f)(3)=g(4)=8$, whereas $(f \\circ g)(3)=f(6)=7$.",
      hint: "Enter <code>x |-&gt; g(f(x))</code> as the witness in <b>Use</b>. Once you fix $x$, both sides evaluate to $g(f(x))$, so <b>refl</b> works. You’ll be able to write the composite as <code>g circ f</code>.",
      curious: "On proofs, composition goes by the name <i>Chain</i>. Given $P \\to Q$ and $Q \\to R$, it passes the output of the first proof straight to the second.",
      proof: [witness("", "x |-> g(f(x))"), fix("w"), reflg("wf")],
    },
    {
      id: "fidr", world: "fun", name: "Doing nothing first", pay: 3, needs: ["fext", "fid", "fcomp"], goal: "f circ id = f", types: { f: "X -> Y" }, guide: true, pin: true,
      intro: "The function $x \\mapsto x$ you built earlier is called the <b>identity function</b>, written $\\mathrm{id}$. You proved sets equal by checking membership one element at a time. With <i>Function extensionality</i>, you prove functions equal by checking that they agree on every input.",
      hint: "Apply <i>Function extensionality</i> and fix $x$. Use <i>One after the other</i> to get $f(\\mathrm{id}(x))$ on the left, then use <i>Doing nothing</i> inside the parentheses.",
      proof: [applyR("", "fext"), fix("1"), rwg("1f", [0], "fcomp"), rwg("1f", [0, 1], "fid"), reflg("1f")],
    },
    {
      id: "fidl", world: "fun", name: "Doing nothing after", pay: 2, goal: "id circ f = f", types: { f: "X -> Y" }, pin: true,
      intro: "Doing $f$ and then nothing is also just $f$.",
      hint: "Use <i>Function extensionality</i> again. After expanding the composition you’ll have $\\mathrm{id}(f(x))$ on the left. Rewrite the whole expression with <i>Doing nothing</i>.",
      proof: [applyR("", "fext"), fix("1"), rwg("1f", [0], "fcomp"), rwg("1f", [0], "fid"), reflg("1f")],
    },
    {
      id: "fassoc", world: "fun", name: "Composing is associative", pay: 3, goal: "h circ (g circ f) = (h circ g) circ f", types: { f: "X -> Y", g: "Y -> Z", h: "Z -> W" }, pin: true,
      intro: "In both expressions, $x$ goes through $f$, then $g$, then $h$.",
      hint: "Apply <i>Function extensionality</i> and fix $x$. Use <i>One after the other</i> twice on each side to get $h(g(f(x)))$.",
      proof: [applyR("", "fext"), fix("1"), rwg("1f", [0], "fcomp"), rwg("1f", [0, 1], "fcomp"), rwg("1f", [1], "fcomp"), rwg("1f", [1], "fcomp"), reflg("1f")],
    },
    {
      id: "finj", takes: 2, world: "fun", name: "Injective after injective", pay: 5, goal: "inj f -> (inj g -> inj (g circ f))", types: { f: "X -> Y", g: "Y -> Z" }, pin: true,
      intro: "A function is <b>injective</b> if distinct inputs give distinct outputs. Taking the remainder on division by $2$ fails this test, since $1$ and $3$ both give $1$. To prove $\\operatorname{Inj} f$, show that whenever $f(x)=f(y)$, you must have $x=y$.",
      hint: "Assume twice and fix $x$ and $y$. Specialize the injectivity of $g$ first to $f(x)$, then to $f(y)$. Do the same for $f$ with $x$ and $y$, in that order. Join the implications with <i>Chain</i>, then expand the compositions in the goal.",
      amog: "After fixing $x$ and $y$, I almost ran <b>Assume</b> again. I left the arrow in the goal instead. The two implications meet at $f(x)=f(y)$, so <i>Chain</i> can take it from there.",
      proof: [assume(""), assume("a"), fix("aa"), fix("aaf"), spec("aaff", 1, "f(x)"), spec("aaff", 1, "f(y)"), spec("aaff", 0, "x"), spec("aaff", 0, "y"),
        rule("aaff", 1, "pchain", [0]), rwg("aaff", [0, 0], "fcomp"), rwg("aaff", [0, 1], "fcomp")],
    },
    {
      id: "fsurj", takes: 2, world: "fun", name: "Surjective after surjective", pay: 5, goal: "surj f -> (surj g -> surj (g circ f))", types: { f: "X -> Y", g: "Y -> Z" }, pin: true,
      intro: "A function $f \\colon X \\to Y$ is <b>surjective</b> if every $y$ in $Y$ occurs as an output. We write $\\operatorname{Surj} f$ for $\\forall y.\\,\\exists x.\\,f(x)=y$. On the natural numbers, $x \\mapsto x+1$ misses $0$.",
      hint: "Assume twice and fix an output $y$. Specialize the surjectivity of $g$ to $y$ and take a witness $x$ with $g(x)=y$. Now specialize the surjectivity of $f$ to $x$ and take a witness $w$ with $f(w)=x$. Use $w$ for the goal and expand the composition.",
      proof: [assume(""), assume("a"), fix("aa"), spec("aaf", 1, "y"), obtain("aaf", 1), spec("aafo", 0, "x"), obtain("aafo", 0), witness("aafoo", "w"),
        rwg("aafoow", [0], "fcomp"), { op: "rwg", at: "aafoow", path: [0, 1], m: "b1", dir: "lr" }, { op: "qed", at: "aafoow", b: 0 }],
    },
    {
      id: "finner", takes: 1, world: "fun", name: "The inner one", pay: 4, goal: "inj (g circ f) -> inj f", types: { f: "X -> Y", g: "Y -> Z" }, pin: true,
      intro: "If $f$ sends two different inputs to the same place, no choice of $g$ can tell them apart again.",
      hint: "Assume the premise, fix $x$ and $y$, and assume $f(x)=f(y)$. Specialize the first assumption to $x$ and then to $y$. Apply it and expand the compositions. In the “tell it” row of <i>Same in, same out</i>, put $g$ in the $f$ slot before you tap the $f(x)=f(y)$ block.",
      amog: "I nearly put $f$ in the slot marked $f$. It’s $g$ that has to act on the two sides of $f(x)=f(y)$.",
      proof: [assume(""), fix("a"), fix("af"), assume("aff"), spec("affa", 0, "x"), spec("affa", 0, "y"), applyB("affa", 0),
        rwg("affa1", [0], "fcomp"), rwg("affa1", [1], "fcomp"), rule("affa1", 0, "fcong", [], { f: "g" })],
    },
    {
      id: "fouter", takes: 1, world: "fun", name: "The outer one", pay: 3, goal: "surj (g circ f) -> surj g", types: { f: "X -> Y", g: "Y -> Z" }, pin: true,
      intro: "Every output of $g \\circ f$ is also an output of $g$.",
      hint: "Assume surjectivity and fix $y$. Specialize the assumption to $y$ and take a witness $x$. Use $f(x)$ for the new witness and rewrite the composition.",
      proof: [assume(""), fix("a"), spec("af", 0, "y"), obtain("af", 0), witness("afo", "f(x)"), rwg("afow", [0], "fcomp", "rl")],
    },
    {
      id: "fundo", takes: 1, world: "fun", name: "Undoable means injective", pay: 5, needs: ["have"], goal: "g circ f = id -> inj f", types: { f: "X -> Y", g: "Y -> X" }, pin: true,
      intro: "If $f$ sent two different inputs to the same output, how would $g$ know which one to give back? It helps to prove something about $\\mathrm{id}$ first. The <b>Lemma</b> tactic gives you a separate workshop for that proof.",
      hint: "Assume the equation. In <b>Lemma</b>, enter <code>inj id</code> and tap <b>open a workshop</b>. Fix two inputs and assume their outputs are equal. Simplify both sides of that equation with <i>Doing nothing</i>. Back in the original workshop, rewrite $\\mathrm{id}$ as $g \\circ f$ in the lemma block, then use <i>The inner one</i>.",
      amog: "My lemma was $\\operatorname{Inj}\\,\\mathrm{id}$. The equation $\\mathrm{id}(x)=\\mathrm{id}(y)$ looks much less imposing after two uses of <i>Doing nothing</i>.",
      proof: [assume(""), { op: "have", at: "a", s: "inj id" }, fix("al"), fix("alf"), assume("alff"), { op: "rw", at: "alffa", b: 1, path: [0], m: "fid", dir: "lr" }, { op: "rw", at: "alffa", b: 1, path: [1], m: "fid", dir: "lr" },
        { op: "rw", at: "ac", b: 1, path: [0], m: "b0", dir: "rl" }, rule("ac", 1, "finner")],
    },
    {
      id: "fundo2", takes: 1, world: "fun", name: "Undoing is surjective", pay: 3, goal: "g circ f = id -> surj g", types: { f: "X -> Y", g: "Y -> X" }, pin: true,
      intro: "If $g$ undoes $f$, every input to $f$ turns up as an output of $g$.",
      hint: "Assume the equation, fix $y$, and use $f(y)$ as the witness. Rewrite $g(f(y))$ as $(g \\circ f)(y)$, then as $\\mathrm{id}(y)$.",
      proof: [assume(""), fix("a"), witness("af", "f(y)"), rwg("afw", [0], "fcomp", "rl"), { op: "rwg", at: "afw", path: [0, 0], m: "b0", dir: "lr" }, rwg("afw", [0], "fid"), reflg("afw")],
    },
    {
      id: "finv", takes: 2, world: "fun", name: "Only one inverse", pay: 5, goal: "g circ f = id -> (f circ h = id -> g = h)", types: { f: "X -> Y", g: "Y -> X", h: "Y -> X" }, pin: true,
      intro: "You found a left inverse $g$ of $f$, so $g \\circ f=\\mathrm{id}$. A friend found a right inverse $h$, so $f \\circ h=\\mathrm{id}$. Even if your formulas look nothing alike, they describe the same function.",
      hint: "Assume both equations. Rewrite $g$ as $g \\circ (f \\circ h)$ by inserting the identity first. Regroup to get $(g \\circ f) \\circ h$, then use the other assumption and simplify.",
      proof: [assume(""), assume("a"), { op: "rwg", at: "aa", path: [0], m: "fidr", dir: "rl" }, { op: "rwg", at: "aa", path: [0, 1], m: "b1", dir: "rl" },
        { op: "rwg", at: "aa", path: [0], m: "fassoc", dir: "lr" }, { op: "rwg", at: "aa", path: [0, 0], m: "b0", dir: "lr" }, { op: "rwg", at: "aa", path: [0], m: "fidl", dir: "lr" }, reflg("aa")],
    },
    {
      id: "fcl", takes: 2, world: "fun", name: "Canceling on the left", pay: 5, goal: "inj f -> (f circ g = f circ h -> g = h)", types: { f: "Y -> Z", g: "X -> Y", h: "X -> Y" }, pin: true,
      intro: "If $g(x)+1=h(x)+1$ for every $x$, you can cancel the $+1$ to see that $g$ and $h$ agree everywhere. Here $f$ can be any injective function.",
      hint: "Assume twice, apply <i>Function extensionality</i>, and fix $x$. Specialize injectivity first to $g(x)$, then to $h(x)$. Apply the resulting block. Write the two sides as $(f \\circ g)(x)$ and $(f \\circ h)(x)$ so you can use the second assumption.",
      proof: [assume(""), assume("a"), applyR("aa", "fext"), fix("aa1"), spec("aa1f", 0, "g(x)"), spec("aa1f", 0, "h(x)"), applyB("aa1f", 0),
        rwg("aa1f1", [0], "fcomp", "rl"), rwg("aa1f1", [1], "fcomp", "rl"), { op: "rwg", at: "aa1f1", path: [0, 0], m: "b0", dir: "lr" }, reflg("aa1f1")],
    },
    {
      id: "fcr", takes: 2, world: "fun", name: "Canceling on the right", pay: 5, goal: "surj f -> (g circ f = h circ f -> g = h)", types: { f: "X -> Y", g: "Y -> Z", h: "Y -> Z" }, pin: true,
      intro: "The equation tells you that $g$ and $h$ agree on every output of $f$. If $f$ missed a value, the two functions could quietly disagree there.",
      hint: "Assume twice, apply <i>Function extensionality</i>, and fix $x$. Specialize surjectivity to $x$ and take a witness $w$. Replace $x$ by $f(w)$ on each side. Rewrite as $(g \\circ f)(w)=(h \\circ f)(w)$ and use the second assumption.",
      proof: [assume(""), assume("a"), applyR("aa", "fext"), fix("aa1"), spec("aa1f", 0, "x"), obtain("aa1f", 0),
        { op: "rwg", at: "aa1fo", path: [0, 1], m: "b1", dir: "rl" }, { op: "rwg", at: "aa1fo", path: [1, 1], m: "b1", dir: "rl" },
        rwg("aa1fo", [0], "fcomp", "rl"), rwg("aa1fo", [1], "fcomp", "rl"), { op: "rwg", at: "aa1fo", path: [0, 0], m: "b0", dir: "lr" }, reflg("aa1fo")],
    },

    /* ---- images (#39 step 3): f[A] and f⁻¹(B) are definitions, read through membership like ∪ and ∩. Ends with
       Cantor's theorem, which needs a function whose outputs are sets (f : X → Set X). ---- */
    {
      id: "ipre2", world: "img", after: ["fcr"], name: "Pulling back twice", pay: 3, goal: "(g circ f)^-1(C) = f^-1(g^-1(C))", types: { f: "X -> Y", g: "Y -> Z" }, guide: true, pin: true,
      intro: "The <b>preimage</b> $f^{-1}(B)$ is the set of inputs $x$ with $f(x) \\in B$. You can type <code>f^-1(B)</code>. If $f(x)$ is the remainder when you divide $x$ by $2$ (called $x$ modulo $2$), then $f^{-1}(\\{1\\})$ is the set of odd numbers. We can take preimages even when $f$ has no inverse.",
      hint: "Apply <i>Extensionality</i> and fix $x$. Unfold preimage membership once on the left and twice on the right. Expand the composition to get $g(f(x)) \\in C$ on both sides. If you see <b>refl&nbsp;✓</b> on the goal, tap it. Otherwise stamp <i>If and only if</i> with <code>g(f(x)) in C</code>.",
      proof: [applyR("", "ext"), fix("1"), unfg("1f", [0]), unfg("1f", [1]), unfg("1f", [1]), rwg("1f", [0, 0], "fcomp"), make("1f", "ir", { P: "g(f(x)) in C" })],
    },
    {
      id: "iback", world: "img", name: "There and back", pay: 3, goal: "A subset f^-1(f[A])", types: { f: "X -> Y" }, pin: true,
      intro: "The <b>image</b> $f[A]$ (type <code>f[A]</code>) is the set of outputs you can get from inputs in $A$. So $y \\in f[A]$ means there’s an $x \\in A$ with $f(x)=y$. With our remainder function, the image of $\\{3\\}$ is $\\{1\\}$. The preimage of $\\{1\\}$ is the set of all odd numbers. At least we got our $3$ back.",
      hint: "Fix $x$ and assume $x \\in A$. Unfold the goal to $f(x) \\in f[A]$. In <b>Use</b>, choose $x$ and tap <b>run</b>. Then tap <b>split</b>. One half is on the bench and the other is an equation for <b>refl</b>.",
      proof: [fix(""), assume("f"), unfg("fa", []), witness("fa", "x"), applyR("faw", "landi"), reflg("faw2")],
    },
    {
      id: "ipush", world: "img", name: "Push or pull", pay: 6, goal: "f[A] subset B <-> A subset f^-1(B)", types: { f: "X -> Y" }, pin: true,
      intro: "Read both sides as “$f$ sends every element of $A$ into $B$.”",
      hint: "Tap <b>split</b>. Going forward, assume $f[A] \\subseteq B$, fix $x$, and assume $x \\in A$. Unfold the goal to get $f(x) \\in B$. Specialize the inclusion to $f(x)$ and apply it. Now $x$ is your witness. Going back, assume $A \\subseteq f^{-1}(B)$, fix $y$, and assume $y \\in f[A]$. Take a witness $z$ and use <b>Cases</b> to get $z \\in A$ and $f(z)=y$. Specialize the inclusion to $z$ to deduce $z \\in f^{-1}(B)$ from $z \\in A$. Unfold and replace $f(z)$ by $y$.",
      proof: [applyR("", "landi"),
        assume("1"), { op: "fix", at: "1a", v: "x" }, assume("1af"), unfg("1afa", []), spec("1afa", 0, "f(x)"), applyB("1afa", 0), witness("1afa1", "x"), applyR("1afa1w", "landi"), reflg("1afa1w2"),
        assume("2"), { op: "fix", at: "2a", v: "y" }, assume("2af"), { op: "obtain", at: "2afa", b: 1, v: "z" }, cases("2afao", 1), spec("2afao", 0, "z"), rule("2afao", 1, "b0"), { ...unf("2afao", []), b: 1 }, { op: "rw", at: "2afao", b: 1, path: [0], m: "b2", dir: "lr" }],
    },
    {
      id: "iunion", world: "img", name: "Image of a union", pay: 5, goal: "f[A union B] subset f[A] union f[B]", types: { f: "X -> Y" }, pin: true,
      intro: "Let $A$ be the even numbers and $B$ the odd numbers. Taking remainders modulo $2$ gives $f[A]=\\{0\\}$ and $f[B]=\\{1\\}$. Putting the inputs together can’t give us any new remainders.",
      hint: "Fix an output and assume it belongs to the image. Take a witness $z$. Use <b>Cases</b> to separate $z \\in A \\cup B$ from the equation, then again on the union. Choose the corresponding image in each case and reuse $z$.",
      proof: [fix(""), assume("f"), obtain("fa", 0), cases("fao", 0), cases("fao", 0),
        applyR("faop", "le"), witness("faop1", "z"), applyR("faop1w", "landi"),
        applyR("faoq", "lre"), witness("faoq1", "z"), applyR("faoq1w", "landi")],
    },
    {
      id: "iunion2", world: "img", name: "Images join up", pay: 5, goal: "f[A] union f[B] subset f[A union B]", types: { f: "X -> Y" }, pin: true,
      intro: "Could we have lost any outputs when we combined the sets? This inclusion completes the proof that $f[A \\cup B]=f[A]\\cup f[B]$.",
      hint: "Fix an output and assume it belongs to the union. Use <b>Cases</b> first. In each workshop, take a witness from the image and show that the same input belongs to $A \\cup B$.",
      proof: [fix(""), assume("f"), cases("fa", 0),
        { op: "obtain", at: "fap", b: 0, v: "z" }, cases("fapo", 0), witness("fapo", "z"), applyR("fapow", "landi"), applyR("fapow1", "le"),
        { op: "obtain", at: "faq", b: 0, v: "w" }, cases("faqo", 0), witness("faqo", "w"), applyR("faqow", "landi"), applyR("faqow1", "lre")],
    },
    {
      id: "iinter", world: "img", name: "Image of an intersection", pay: 5, goal: "f[A inter B] subset f[A] inter f[B]", types: { f: "X -> Y" }, pin: true,
      intro: "For unions we got equality. Would you put an equals sign here if $A=\\{1\\}$, $B=\\{3\\}$, and $f$ took remainders modulo $2$?",
      hint: "Fix $x$ and assume $x \\in f[A \\cap B]$. Take a witness $z$. Use <b>Cases</b> twice to get $z \\in A$, $z \\in B$, and $f(z)=x$. Tap <b>split</b> and use $z$ as the witness in both workshops.",
      proof: [fix(""), assume("f"), obtain("fa", 0), cases("fao", 0), cases("fao", 0), applyR("fao", "landi"),
        witness("fao1", "z"), applyR("fao1w", "landi"), witness("fao2", "z"), applyR("fao2w", "landi")],
    },
    {
      id: "iinj", takes: 1, world: "img", name: "Injective does better", pay: 7, goal: "inj f -> f[A] inter f[B] subset f[A inter B]", types: { f: "X -> Y" }, pin: true,
      intro: "Our remainder function is disqualified for sending both $1$ and $3$ to $1$.",
      hint: "Assume injectivity, fix $x$, and assume $x \\in f[A] \\cap f[B]$. Use <b>Cases</b> and take witnesses $z$ and $w$ for the two images. Use <b>Cases</b> on each witness block. With $z$ as the witness for the goal, tap <b>split</b>. The equation $f(z)=x$ is on the bench. Tap <b>split</b> again on $z \\in A \\cap B$. You already have $z \\in A$. For $z \\in B$, use $f(z)=x=f(w)$ and injectivity to get $z=w$, then rewrite the goal as $w \\in B$.",
      proof: [assume(""), fix("a"), assume("af"), cases("afa", 1), obtain("afa", 1), cases("afao", 2), { op: "obtain", at: "afao", b: 1, v: "w" }, cases("afaoo", 3),
        witness("afaoo", "z"), applyR("afaoow", "landi"), applyR("afaoow1", "landi"),
        spec("afaoow12", 0, "z"), spec("afaoow12", 0, "w"), { op: "rw", at: "afaoow12", b: 2, path: [1], m: "b4", dir: "rl" }, rule("afaoow12", 2, "b0"), rwg("afaoow12", [0], "b2")],
    },
    {
      id: "cantor", takes: 1, world: "img", name: "Cantor’s theorem", pay: 10, goal: "surj f -> false", types: { f: "X -> Set X" }, pin: true,
      intro: "Suppose we try to list all the subsets of $X$. Our function $f$ assigns one subset $f(x)$ to each element $x$ of $X$. Cantor proved that every such list misses a subset. Even an infinite set has more subsets than elements.",
      hint: "Put $z$ in $D$ exactly when $z$ doesn’t belong to $f(z)$. In symbols, $D=\\{z \\mid z \\notin f(z)\\}$. So $D$ and $f(z)$ disagree about $z$ itself. Assume surjectivity, enter <code>{z | z notin f(z)}</code> in <b>Specialize</b>, and tap the assumption. Take a witness $x$ with $f(x)=D$. In <b>Lemma</b>, prove $x \\notin f(x)$. Assume $x \\in f(x)$ and pin the block. Rewriting it gives $x \\in D$, which means $x \\notin f(x)$. Back on the main bench, pin the lemma and use <b>Apply</b> on it. Rewrite the new goal $x \\in f(x)$ as $x \\in D$ using $f(x)=D$. That’s exactly what the lemma says.",
      amog: "I needed two copies of $x \\in f(x)$ in the lemma and two copies of $x \\notin f(x)$ afterward. I recommend the pin.",
      proof: [assume(""), spec("a", 0, "{z | z notin f(z)}"), obtain("a", 0), { op: "have", at: "ao", s: "x notin f(x)" },
        assume("aol"), { op: "pin", at: "aola", b: 1 }, { op: "rw", at: "aola", b: 1, path: [1], m: "b0", dir: "lr" }, { ...unf("aola", []), b: 2 }, rule("aola", 1, "b2"),
        { op: "pin", at: "aoc", b: 1 }, applyB("aoc", 1), rwg("aoc1", [1], "b0")],
    },

    /* ---- successors (airetho): the two Peano axioms that tell numbers apart. Nothing before them can craft 0 ≠ 1. ---- */
    {
      id: "sn10", toy: true, world: "peano", after: ["lefq", "zadd"], name: "One is not zero", pay: 2, needs: ["szero"], goal: "1=0->false", guide: true,
      intro: "Our addition rules would work even in a world with just one number, $0$, where $S(0)=0$. The axiom <i>Zero comes first</i> rules that out. It says $0$ is nobody’s successor.",
      hint: "Assume $1=0$. <i>Zero comes first</i> reads that block as $S(0)=0$.",
      proof: [assume(""), rule("a", 0, "szero")],
      short: { hint: "<i>Zero comes first</i> says exactly this when you put $0$ in the slot", proof: [make("", "szero", { a: "0" })] },
    },
    {
      id: "sn01", toy: true, world: "peano", name: "Zero is not one", pay: 2, goal: "0=1->false",
      intro: "Amog would also like it in writing the other way around.",
      hint: "Assume $0=1$. You need $1=0$ for <i>Zero comes first</i>. If you have <i>Symmetry</i>, use it to turn the equation around. Otherwise stamp $1=1$ with <b>refl</b> and use $0=1$ backward on the second $1$.",
      proof: [assume(""), rule("a", 0, "sym"), rule("a", 0, "szero")],
      short: { hint: "I stamped <i>Zero comes first</i> with $0$ and used <i>Symmetry</i> from Equivalence inside the premise. That saved me an assumption", proof: [make("", "szero", { a: "0" }), rw("", [0], "isym")] },
    },
    {
      id: "sn21", toy: true, world: "peano", name: "Two is not one", pay: 3, needs: ["sinj"], goal: "2=1->false",
      intro: "Can two different numbers have the same successor? The axiom <i>Successors cancel</i> says they can’t. If $S(a)=S(b)$, then $a=b$. We say that $S$ is <b>injective</b>.",
      hint: "Assume $2=1$. <i>Successors cancel</i> reads this as $S(1)=S(0)$ and gives you $1=0$. You’ve already ruled that out.",
      proof: [assume(""), rule("a", 0, "sinj"), rule("a", 0, "szero")],
    },
    {
      id: "snself", world: "peano", name: "Never its own successor", pay: 4, goal: "S(a)=a->false",
      intro: "If you ever reached a number equal to its successor, counting would get stuck there.",
      hint: "Induct on $a$. Use <i>Zero comes first</i> for $0$. In the step assume $S(S(a))=S(a)$ and cancel to get $S(a)=a$, which contradicts the induction hypothesis.",
      proof: [induct("a"), assume("b"), rule("ba", 0, "szero"), assume("s"), rule("sa", 0, "sinj"), hyp("sa", 0), mp("sa", 1, 0)],
      short: { hint: "<i>Successors cancel</i> ends with $S(a)=a$. The induction hypothesis takes it from there. I let <i>Chain</i> join them", proof: [induct("a"), make("b", "szero", { a: "0" }), hyp("s", 0), make("s", "sinj", { a: "S(a)", b: "a" }), rule("s", 1, "pchain", [0])] },
    },
    {
      id: "scancel", world: "peano", name: "Adding cancels", pay: 5, goal: "a+c=b+c->a=b",
      intro: "In $a+5=b+5$, you can write out the five successors on each side and use <i>Successors cancel</i> five times. Amog hasn’t told you how big $c$ is.",
      hint: "Induct on $c$. In the step, use <i>Adding a successor</i> on both sides of the assumed equation. Cancel the two outer $S$’s and use the induction hypothesis.",
      proof: [induct("c"), assume("b"), rw("ba", [0], "add0"), rw("ba", [1], "add0"),
        assume("s"), rw("sa", [0], "addS"), rw("sa", [1], "addS"), rule("sa", 0, "sinj"), hyp("sa", 0), mp("sa", 1, 0)],
    },
    {
      id: "szsum", world: "peano", name: "Nothing adds up to zero", pay: 4, goal: "a+b=0->b=0",
      intro: "If two natural numbers add up to $0$, both are $0$. We’ll settle for $b=0$.",
      hint: "Induct on $b$. In the base case, assume $a+0=0$ and close $0=0$ with <b>refl</b>. In the step, rewrite $a+S(b)=0$ as $S(a+b)=0$. Use <i>Zero comes first</i>, then <i>From false, anything</i>.",
      proof: [induct("b"), assume("b"), refl("ba", "0"), assume("s"), rw("sa", [0], "addS"), rule("sa", 0, "szero"), rule("sa", 0, "lefq", [], { P: "S(b)=0" })],
    },

    /* ---- order (#33): a ≤ b is a definition, ∃c. a + c = b. Witness and Take a witness read it as that ∃. The
       world leans on everything before it: quantifiers, both Peano axioms, Adding cancels. ---- */
    {
      id: "ole", world: "ord", after: ["qo", "szsum"], name: "No bigger than itself", pay: 3, goal: "a<=a", guide: true,
      intro: "We know $3 \\le 5$ because $3+2=5$. In general, $a \\le b$ means $\\exists c.\\,a+c=b$. The witness measures the gap from $a$ to $b$.",
      hint: "In <b>Use</b>, choose $0$ and tap <b>run</b>. That leaves $a+0=a$.",
      proof: [witness("", "0"), refl("w", "a+0"), rw("w", [1], "add0")],
    },
    {
      id: "ozero", world: "ord", name: "Zero is the least", pay: 3, goal: "0<=a",
      intro: "You can get from zero to any natural number by addition.",
      hint: "Choose $a$ as the gap in <b>Use</b>, then rewrite $0+a$ with <i>Zero on the left</i>.",
      proof: [witness("", "a"), refl("w", "0+a"), rw("w", [1], "zadd")],
    },
    {
      id: "osucc", world: "ord", name: "The next one is no smaller", pay: 3, goal: "a<=S(a)",
      intro: "We can get from $a$ to $S(a)$ by counting. The definition of $\\le$ asks us to get there by addition.",
      hint: "In <b>Use</b>, enter $S(0)$ as the witness. Rewrite $a+S(0)$ as $S(a+0)$, then simplify inside the parentheses.",
      proof: [witness("", "S(0)"), refl("w", "a+S(0)"), rw("w", [1], "addS"), rw("w", [1, 0], "add0")],
    },
    {
      id: "otrans", world: "ord", name: "≤ is transitive", pay: 5, goal: "a<=b->(b<=c->a<=c)",
      intro: "For $3 \\le 7 \\le 12$ the two gaps are $4$ and $5$. You need one witness for $3 \\le 12$.",
      hint: "This proof uses <i>Associativity of +</i>, the last theorem in Addition. Assume both inequalities and take witnesses $d$ and $e$ with $a+d=b$ and $b+e=c$. Enter $d+e$ in <b>Use</b>. Replace $b$ in the second equation by $a+d$, then regroup.",
      proof: [assume(""), assume("a"), obtain("aa", 0), obtain("aao", 0), witness("aaoo", "d+e"),
        { ...rw("aaoow", [0, 0], "h2", "rl"), b: 1 }, { ...rw("aaoow", [0], "assoc"), b: 1 }],
    },
    {
      id: "oadd", world: "ord", name: "Adding keeps the order", pay: 5, goal: "a<=b->a+c<=b+c",
      intro: "Adding $10$ to both sides of $2 \\le 5$ gives $12 \\le 15$. The gap is still $3$.",
      hint: "Take a witness $d$ with $a+d=b$ and use $d$ again for the goal. The last two theorems in Addition let you regroup $(a+c)+d$ as $a+(c+d)$, swap $c$ and $d$, and regroup to get $(a+d)+c$.",
      proof: [assume(""), obtain("a", 0), witness("ao", "d"), refl("aow", "(a+c)+d"),
        { ...rw("aow", [1], "assoc"), b: 1 }, { ...rw("aow", [1, 1], "comm"), b: 1 }, { ...rw("aow", [1], "assoc", "rl"), b: 1 }, { ...rw("aow", [1, 0], "h1"), b: 1 }],
      short: { hint: "With $d$ for the gap, <i>Associativity of +</i> gives $(a+c)+d=a+(c+d)$ in one stamp", proof: [assume(""), obtain("a", 0), witness("ao", "d"), make("aow", "assoc", { a: "a", b: "c", c: "d" }),
        { ...rw("aow", [1, 1], "comm"), b: 1 }, { ...rw("aow", [1], "assoc", "rl"), b: 1 }, { ...rw("aow", [1, 0], "h1"), b: 1 }] },
    },
    {
      id: "oz", world: "ord", name: "Only zero is below zero", pay: 4, goal: "a<=0->a=0",
      intro: "Try our definition of $\\le$ on a clock with hours numbered $0$ through $11$. Since $11+1=0$ on that clock, we’d get $11 \\le 0$. Why can’t that happen here?",
      hint: "Assume $a \\le 0$ and take a witness to get $a+c=0$. Use <i>Commutativity of +</i> from Addition, then <i>Nothing adds up to zero</i>.",
      proof: [assume(""), obtain("a", 0), rw("ao", [0], "comm"), rule("ao", 0, "szsum")],
    },
    {
      id: "onil", world: "ord", name: "Adding nothing", pay: 4, goal: "a+b=a->b=0",
      intro: "There’s no subtraction machine in the workshop.",
      hint: "Assume $a+b=a$. Write the lone $a$ as $a+0$. Use <i>Commutativity of +</i> on both sides so that <i>Adding cancels</i> applies.",
      proof: [assume(""), rw("a", [1], "add0", "rl"), rw("a", [0], "comm"), rw("a", [1], "comm"), rule("a", 0, "scancel")],
      short: { hint: "I wrote the lone $a$ as $0+a$. It saved a swap", proof: [assume(""), rw("a", [1], "zadd", "rl"), rw("a", [0], "comm"), rule("a", 0, "scancel")] },
    },
    {
      id: "oanti", world: "ord", name: "Antisymmetry of order", pay: 6, goal: "a<=b->(b<=a->a=b)", pin: true,
      intro: "On our 12-hour clock, it takes three hours to get from $2$ to $5$ and another nine to get back. That would give us both $2 \\le 5$ and $5 \\le 2$.",
      hint: "Assume both inequalities. Take witnesses $c$ and $d$ with $a+c=b$ and $b+d=a$. Replace $b$ in the second equation by $a+c$ and regroup to get $a+(c+d)=a$. <i>Adding nothing</i> gives $c+d=0$. Swap the summands and use <i>Nothing adds up to zero</i> to get $c=0$. Substitute that into $a+c=b$.",
      proof: [assume(""), assume("a"), obtain("aa", 0), obtain("aao", 0),
        { ...rw("aaoo", [0, 0], "b0", "rl"), b: 1 }, { ...rw("aaoo", [0], "assoc"), b: 1 }, rule("aaoo", 1, "onil"), { ...rw("aaoo", [0], "comm"), b: 1 }, rule("aaoo", 1, "szsum"),
        rw("aaoo", [0, 1], "b1"), rw("aaoo", [0], "add0")],
    },
    {
      id: "ostep", world: "ord", name: "Equal or a step below", pay: 6, goal: "a<=b->a=b|S(a)<=b",
      intro: "If $3 \\le b$, then either $b=3$ or $4 \\le b$. There’s no natural number in between.",
      hint: "Take a witness $c$ with $a+c=b$. Stamp <i>Zero or a successor</i> with $c$ and split into cases. If $c=0$, simplify to get $a=b$. If $c=S(d)$, use $d$ as the gap from $S(a)$ to $b$. The rule <i>Successor on the left</i> is in Addition.",
      proof: [assume(""), obtain("a", 0), make("ao", "qzs", { a: "c" }), cases("ao", 1),
        rw("aop", [0, 1], "h2"), rw("aop", [0], "add0"), rule("aop", 0, "le", [], { Q: "S(a)<=b" }),
        obtain("aoq", 1), applyR("aoqo", "lre"), witness("aoqo1", "d"), rw("aoqo1w", [0, 1], "h3"), rw("aoqo1w", [0], "addS"), rw("aoqo1w", [0], "sadd", "rl")],
    },
    {
      id: "ototal", world: "ord", name: "One way or the other", pay: 8, goal: "a<=b|b<=a",
      intro: "For any two natural numbers, at least one of the comparisons holds. You’re allowed to prove either one when they’re equal.",
      hint: "Induct on $a$ with $b$ fixed. For $a=0$, choose $0 \\le b$. In the step, use <b>Cases</b> on the induction hypothesis. If $b \\le a$, combine it with $a \\le S(a)$. If $a \\le b$, use <i>Equal or a step below</i>. You’ll get either $S(a) \\le b$ or $a=b$. In the equality case, rewrite $a \\le S(a)$ to get $b \\le S(a)$.",
      proof: [induct("a"), make("b", "ozero", { a: "b" }), rule("b", 0, "le", [], { Q: "b<=0" }),
        hyp("s", 0), cases("s", 0),
        rule("sp", 0, "ostep"), cases("sp", 0),
        make("spp", "osucc", { a: "a" }), { ...rw("spp", [0], "h2"), b: 1 }, rule("spp", 1, "lre", [], { P: "S(a)<=b" }),
        rule("spq", 0, "le", [], { Q: "b<=S(a)" }),
        make("sq", "osucc", { a: "a" }), rule("sq", 0, "otrans", [1]), rule("sq", 0, "lre", [], { P: "S(a)<=b" })],
    },

    /* strict order (airetho): a < b is a definition on top of ≤, S(a) ≤ b. Written for the pin rules directly. */
    {
      id: "olt1", world: "ord", name: "Below the next one", pay: 3, goal: "a<S(a)", pin: true,
      intro: "On the natural numbers, $a \\lt b$ means there’s room for at least one step from $a$ to $b$. We write this as $S(a) \\le b$.",
      hint: "Stamp <i>No bigger than itself</i> with $S(a)$. The goal expands to $S(a) \\le S(a)$.",
      proof: [make("", "ole", { a: "S(a)" })],
    },
    {
      id: "oltle", world: "ord", name: "Strictly below is below", pay: 4, goal: "a<b->a<=b", pin: true,
      intro: "For $3 \\lt 8$ we measure the gap from $4$ to $8$. For $3 \\le 8$ we measure it from $3$ instead.",
      hint: "Take a witness $c$ with $S(a)+c=b$. Enter $S(c)$ in <b>Use</b>. Rewrite $a+S(c)$ as $S(a+c)$, then run <i>Successor on the left</i> backward.",
      proof: [assume(""), obtain("a", 0), witness("ao", "S(c)"), { op: "rwg", at: "aow", path: [0], m: "addS", dir: "lr" }, { op: "rwg", at: "aow", path: [0], m: "sadd", dir: "rl" }],
    },
    {
      id: "oirr", world: "ord", name: "Never below itself", pay: 5, goal: "a<a->false", pin: true,
      intro: "On our clock, starting at $5$ and taking twelve steps gets you back to $5$. By our definition that would count as $5 \\lt 5$.",
      hint: "Assume $a \\lt a$ and take a witness $c$ with $S(a)+c=a$. The two successor rules from Addition turn this into $a+S(c)=a$. Now <i>Adding nothing</i> gives $S(c)=0$, contradicting <i>Zero comes first</i>.",
      proof: [assume(""), obtain("a", 0), rw("ao", [0], "sadd"), rw("ao", [0], "addS", "rl"), rule("ao", 0, "onil"), rule("ao", 0, "szero")],
    },
    {
      id: "oltt", world: "ord", name: "Chains with <", pay: 4, goal: "a<b->(b<=c->a<c)", pin: true,
      intro: "In a chain of two inequalities a single strict step is enough. Here it’s the first one.",
      hint: "Assume twice and unfold $a \\lt b$ to $S(a) \\le b$. Combine this with $b \\le c$ using <i>≤ is transitive</i>. The result means $a \\lt c$.",
      proof: [assume(""), assume("a"), unf("aa", []), rule("aa", 0, "otrans", [1])],
      // airetho's record: one stamp, since a < b is S(a) ≤ b written short
      short: { hint: "On <i>≤ is transitive</i> I only had to change $a$ to $S(a)$. I left $b$ and $c$ alone", proof: [make("", "otrans", { a: "S(a)", b: "b", c: "c" })] },
    },
    {
      id: "otri", world: "ord", name: "Three ways", pay: 8, goal: "a<b|(a=b|b<a)", pin: true,
      intro: "<b>Trichotomy</b> says exactly one of three comparisons holds. This goal asks you to prove the “at least one” part.",
      hint: "Stamp <i>One way or the other</i> and use <b>Cases</b>. In each workshop, <i>Equal or a step below</i> gives you two more cases. Choose the matching alternative in the goal. If you get $b=a$, <i>Symmetry</i> from Equality saves a step. Without it, choose $a=b$, rewrite the goal as $a=a$, and close with <b>refl</b>.",
      proof: [make("", "ototal", { a: "a", b: "b" }), cases("", 0),
        rule("p", 0, "ostep"), cases("p", 0),
        rule("pp", 0, "le", [], { Q: "b<a" }), rule("pp", 0, "lre", [], { P: "a<b" }),
        rule("pq", 0, "le", [], { Q: "a=b|b<a" }),
        rule("q", 0, "ostep"), cases("q", 0),
        rule("qp", 0, "sym"), rule("qp", 0, "le", [], { Q: "b<a" }), rule("qp", 0, "lre", [], { P: "a<b" }),
        rule("qq", 0, "lre", [], { P: "a=b" }), rule("qq", 0, "lre", [], { P: "a<b" })],
    },

    /* ---- multiplication: two more axioms, on top of all of addition ---- */
    {
      id: "mz", world: "mul", after: ["assoc"], name: "Zero times", pay: 3, needs: ["mul0", "mulS"], goal: "0*a=0",
      intro: "Think of $a \\cdot b$ as the sum of $b$ copies of $a$. With no copies we have $a \\cdot 0=0$. One more copy gives $a \\cdot S(b)=a \\cdot b+a$. Once again Amog has supplied the rule for zero on only one side.",
      hint: "Induct on $a$. In the step, expand $0 \\cdot S(a)$ to $0 \\cdot a+0$. Simplify the sum and use the induction hypothesis.",
      proof: [induct("a"), refl("b", "0*0"), rw("b", [1], "mul0"),
        refl("s", "0*S(a)"), rw("s", [1], "mulS"), rw("s", [1], "add0"), rw("s", [1], "h0")],
    },
    {
      id: "ms", world: "mul", name: "Successor times", pay: 5, goal: "S(a)*b=a*b+b",
      intro: "Going from $2 \\cdot 4$ to $3 \\cdot 4$ adds another $4$. Our multiplication rule only tells us what happens when the second factor increases.",
      hint: "Induct on $b$. Expand $S(a) \\cdot S(b)$ and use the induction hypothesis to get $(a \\cdot b+b)+S(a)$. Move the $S$ outside, then regroup so you can swap $b+a$ to $a+b$. The first two terms now make $a \\cdot S(b)$.",
      proof: [induct("b"),
        refl("b", "S(a)*0"), rw("b", [1], "mul0"), rw("b", [1], "add0", "rl"), rw("b", [1, 0], "mul0", "rl", { a: "a" }),
        refl("s", "S(a)*S(b)"), rw("s", [1], "mulS"), rw("s", [1, 0], "h0"), rw("s", [1], "addS"), rw("s", [1, 0], "assoc"),
        rw("s", [1, 0, 1], "comm"), rw("s", [1, 0], "assoc", "rl"), rw("s", [1], "addS", "rl"), rw("s", [1, 0], "mulS", "rl")],
    },
    {
      id: "mdist", world: "mul", name: "Distributivity", pay: 4, goal: "a*(b+c)=a*b+a*c",
      intro: "To multiply by $12$, you can multiply by $10$ and add twice the original number.",
      hint: "Induct on $c$. At $0$, simplify $a \\cdot b+a \\cdot 0$. In the step, expand $b+S(c)$ and then the product. The induction hypothesis gives $(a \\cdot b+a \\cdot c)+a$. Regroup to bring $a \\cdot c$ and $a$ together.",
      proof: [induct("c"),
        refl("b", "a*b+a*0"), rw("b", [0, 1], "mul0"), rw("b", [0], "add0"), rw("b", [0, 1], "add0", "rl"),
        refl("s", "a*(b+S(c))"), rw("s", [1, 1], "addS"), rw("s", [1], "mulS"), rw("s", [1, 0], "h0"), rw("s", [1], "assoc"), rw("s", [1, 1], "mulS", "rl")],
      short: { pin: true, hint: "Expand the last product on the right as well. The goal becomes <i>Associativity of +</i>, ready to stamp", proof: [induct("c"), rwg("b", [1, 1], "mul0"), rwg("b", [1], "add0"), rwg("b", [1, 1], "add0", "rl"), reflg("b"),
        rwg("s", [0, 1], "addS"), rwg("s", [0], "mulS"), rwg("s", [0, 0], "h0"), rwg("s", [1, 1], "mulS"), make("s", "assoc", { a: "a*b", b: "a*c", c: "a" })] },
    },
    {
      id: "mcomm", world: "mul", name: "Commutativity of ·", pay: 4, goal: "a*b=b*a",
      intro: "Three rows of four dots become four rows of three when you turn the page sideways. Now to explain that to a machine that’s never seen a rectangle.",
      hint: "Induct on $b$. In the base case, use <i>Times zero</i> on $a \\cdot 0$ and <i>Zero times</i> on $0 \\cdot a$. Close $0=0$ with <b>refl</b>. In the step, expand $a \\cdot S(b)$, use the induction hypothesis, and run <i>Successor times</i> backward.",
      proof: [induct("b"),
        refl("b", "a*0"), rw("b", [1], "mul0"), rw("b", [1], "mz", "rl", { a: "a" }),
        refl("s", "a*S(b)"), rw("s", [1], "mulS"), rw("s", [1, 0], "h0"), rw("s", [1], "ms", "rl")],
    },
    {
      id: "massoc", world: "mul", name: "Associativity of ·", pay: 5, goal: "(a*b)*c=a*(b*c)",
      curious: "The natural numbers form a <b>commutative semiring</b>. Addition and multiplication are both associative and commutative, with identities $0$ and $1$ respectively. Multiplication distributes over addition, and multiplying by $0$ gives $0$. The first quest in Powers asks you to prove $a \\cdot 1=a$.",
      intro: "In a $2 \\times 3 \\times 4$ box of unit cubes, you can count four layers of six or two layers of twelve.",
      hint: "Induct on $c$. At $c=0$, both sides reduce to $0$. In the step, expand $(a \\cdot b) \\cdot S(c)$ and use the induction hypothesis to get $a \\cdot (b \\cdot c)+a \\cdot b$. Run <i>Distributivity</i> backward, then rewrite $b \\cdot c+b$ as $b \\cdot S(c)$.",
      proof: [induct("c"),
        refl("b", "(a*b)*0"), rw("b", [1], "mul0"), rw("b", [1], "mul0", "rl", { a: "a" }), rw("b", [1, 1], "mul0", "rl", { a: "b" }),
        refl("s", "(a*b)*S(c)"), rw("s", [1], "mulS"), rw("s", [1, 0], "h0"), rw("s", [1], "mdist", "rl"), rw("s", [1, 1], "mulS", "rl")],
    },

    /* ---- powers: two more axioms, on top of multiplication ---- */
    {
      id: "t1", world: "pow", after: ["massoc"], name: "Times one", pay: 2, goal: "a*1=a",
      intro: "A running total starts at $0$ because $a+0=a$. When we define powers, we’ll start our running product at $1$. For that to work, multiplying by $1$ has to leave every number unchanged.",
      hint: "Use <i>Times a successor</i> to get $a \\cdot 0+a$, then <i>Times zero</i> and <i>Zero on the left</i>.",
      proof: [refl("", "a*1"), rw("", [1], "mulS"), rw("", [1, 0], "mul0"), rw("", [1], "zadd")],
    },
    {
      id: "pone", world: "pow", name: "First power", pay: 3, needs: ["pow0", "powS"], goal: "a^1=a",
      intro: "The exponent in $a^b$ tells you how many factors of $a$ to multiply together. Start with the empty product $a^0=1$. Each step adds one factor, so $a^{S(b)}=a^b \\cdot a$. Type <code>a^b</code> for $a^b$.",
      hint: "Expand $a^{S(0)}$ to $a^0 \\cdot a$. Replace $a^0$ by $1$ and swap the factors so you can use <i>Times one</i>.",
      proof: [refl("", "a^1"), rw("", [1], "powS"), rw("", [1, 0], "pow0"), rw("", [1], "mcomm"), rw("", [1], "t1")],
    },
    {
      id: "p1", world: "pow", name: "One to any power", pay: 3, goal: "1^a=1",
      intro: "A product of a hundred ones has the same value as the empty product.",
      hint: "Induct on $a$. In the step, expand $1^{S(a)}$ to $1^a \\cdot 1$. Use <i>Times one</i> and the induction hypothesis.",
      proof: [induct("a"), refl("b", "1^0"), rw("b", [1], "pow0"),
        refl("s", "1^S(a)"), rw("s", [1], "powS"), rw("s", [1], "t1"), rw("s", [1], "h0")],
    },
    {
      id: "padd", world: "pow", name: "Adding exponents", pay: 5, goal: "a^(b+c)=a^b*a^c",
      intro: "You can count the factors of $2$ in $2^2 \\cdot 2^3$ without working out either power.",
      hint: "Induct on $c$. At $c=0$, simplify $b+0$ and replace $a^0$ by $1$ on the right. Then <i>Times one</i> takes care of $a^b \\cdot 1$. In the step, rewrite $b+S(c)$, expand the power, and use the induction hypothesis. Regroup the factors to get $a^c \\cdot a$ together.",
      proof: [induct("c"),
        refl("b", "a^(b+0)"), rw("b", [1, 1], "add0"), rw("b", [1], "t1", "rl"), rw("b", [1, 1], "pow0", "rl", { a: "a" }),
        refl("s", "a^(b+S(c))"), rw("s", [1, 1], "addS"), rw("s", [1], "powS"), rw("s", [1, 0], "h0"), rw("s", [1], "massoc"), rw("s", [1, 1], "powS", "rl")],
    },
    {
      id: "ppow", world: "pow", name: "Power of a power", pay: 5, goal: "(a^b)^c=a^(b*c)",
      intro: "Squaring $2^3$ gives two groups of three factors of $2$. That makes six factors altogether.",
      hint: "Induct on $c$. In the step, expand the outer power and use the induction hypothesis. Run <i>Adding exponents</i> backward to get $a^{b \\cdot c+b}$, then rewrite the exponent as $b \\cdot S(c)$.",
      proof: [induct("c"),
        refl("b", "(a^b)^0"), rw("b", [1], "pow0"), rw("b", [1], "pow0", "rl", { a: "a" }), rw("b", [1, 1], "mul0", "rl", { a: "b" }),
        refl("s", "(a^b)^S(c)"), rw("s", [1], "powS"), rw("s", [1, 0], "h0"), rw("s", [1], "padd", "rl"), rw("s", [1, 1], "mulS", "rl")],
    },

    /* ---- divisibility (#33): a ∣ b is a definition like ≤, ∃c. a·c = b, so Witness and Take a witness work on it.
       Everything about multiplication is here, and Times one from Powers. ---- */
    {
      id: "dself", world: "div", after: ["t1", "qo"], name: "Divides itself", pay: 3, goal: "a divides a", guide: true,
      intro: "Read $3 \\mid 12$ as “$3$ divides $12$.” We know it does because $3 \\cdot 4=12$. In general, $a \\mid b$ means $\\exists c.\\,a \\cdot c=b$. Type <code>a divides b</code>.",
      hint: "What can you multiply $a$ by without changing it? Enter that number in <b>Use</b> and tap <b>run</b>.",
      proof: [witness("", "1"), refl("w", "a*1"), rw("w", [1], "t1")],
    },
    {
      id: "done", world: "div", name: "One divides everything", pay: 3, goal: "1 divides a",
      intro: "In the last quest you needed $a \\cdot 1=a$. This time the $1$ is on the left. We’ve had this problem before.",
      hint: "Use $a$ as the witness. Swap the factors in $1 \\cdot a$ and use <i>Times one</i>.",
      proof: [witness("", "a"), refl("w", "1*a"), rw("w", [1], "mcomm"), rw("w", [1], "t1")],
      short: { pin: true, hint: "I stamped $1 \\cdot a=a \\cdot 1$ first. <i>Times one</i> then works on the right", proof: [witness("", "a"), make("w", "mcomm", { a: "1", b: "a" }), rw("w", [1], "t1")] },
    },
    {
      id: "dzero", world: "div", name: "Everything divides zero", pay: 3, goal: "a divides 0",
      intro: "In particular, $0 \\mid 0$. This sometimes causes alarm. We only asked for a number $c$ with $0 \\cdot c=0$. If anything, there are too many to choose from.",
      hint: "Pick a witness that also works for the nonzero divisors. You’ll have an axiom ready for the result.",
      proof: [witness("", "0"), refl("w", "a*0"), rw("w", [1], "mul0")],
    },
    {
      id: "dzr", world: "div", name: "Zero divides only zero", pay: 4, goal: "0 divides a -> a=0",
      intro: "All those choices of $c$ give the same value for $0 \\cdot c$.",
      hint: "Take a witness $c$ with $0 \\cdot c=a$. Replace $a$ in the goal by $0 \\cdot c$ and use <i>Zero times</i>.",
      proof: [assume(""), obtain("a", 0), refl("ao", "a"), { ...rw("ao", [1], "h1", "rl"), b: 1 }, { ...rw("ao", [1], "mz"), b: 1 }],
      short: { pin: true, hint: "I simplified the equation on the bench to $0=a$. <i>Symmetry</i> from Equality took care of the rest", proof: [assume(""), obtain("a", 0), rw("ao", [0], "mz"), rule("ao", 0, "sym")] },
    },
    {
      id: "dmul", takes: 1, world: "div", name: "Divides a multiple", pay: 5, goal: "a divides b -> a divides b*c",
      intro: "Every multiple of $6$ is a multiple of $3$.",
      hint: "Take a witness $d$ with $a \\cdot d=b$. In <b>Use</b>, enter <code>d*c</code> as the witness. Regroup the product so you can replace $a \\cdot d$ by $b$.",
      proof: [assume(""), obtain("a", 0), witness("ao", "d*c"), refl("aow", "a*(d*c)"), { ...rw("aow", [1], "massoc", "rl"), b: 1 }, { ...rw("aow", [1, 0], "h1"), b: 1 }],
    },
    {
      id: "dsum", takes: 2, world: "div", name: "Divides a sum", pay: 5, goal: "a divides b -> (a divides c -> a divides b+c)",
      intro: "$3$ divides $6$ and $9$, so it divides $15$.",
      hint: "Take witnesses $d$ and $e$ for the two assumptions. Enter $d+e$ in <b>Use</b>, then expand $a \\cdot (d+e)$ with <i>Distributivity</i>.",
      proof: [assume(""), assume("a"), obtain("aa", 0), obtain("aao", 0), witness("aaoo", "d+e"), refl("aaoow", "a*(d+e)"), ...[[[1], "mdist"], [[1, 0], "h2"], [[1, 1], "h3"]].map(([p, m]) => ({ ...rw("aaoow", p, m), b: 2 }))],
      short: { pin: true, hint: "I stamped $a \\cdot (d+e)=a \\cdot d+a \\cdot e$. Both products on the right were on the bench", proof: [assume(""), assume("a"), obtain("aa", 0), obtain("aao", 0), witness("aaoo", "d+e"), make("aaoow", "mdist", { a: "a", b: "d", c: "e" }), { ...rw("aaoow", [1, 0], "b0"), b: 2 }, { ...rw("aaoow", [1, 1], "b1"), b: 2 }] },
    },
    {
      id: "dtrans", takes: 2, world: "div", name: "Divisors chain", pay: 6, goal: "a divides b -> (b divides c -> a divides c)",
      intro: "Amog bought five boxes of donuts, six to a box. You didn’t need the word “five” to know he bought an even number of donuts.",
      hint: "Take witnesses $d$ and $e$ with $a \\cdot d=b$ and $b \\cdot e=c$. Enter <code>d*e</code> in <b>Use</b>. Regroup the product, then replace $a \\cdot d$ by $b$.",
      pin: true, proof: [assume(""), assume("a"), obtain("aa", 0), obtain("aao", 0), witness("aaoo", "d*e"), rwg("aaoow", [0], "massoc", "rl"), rwg("aaoow", [0, 0], "b0")],
    },
    /* ---- divisibility 2 (airetho, #33): what divisibility owes to order and to the successor axioms. Cancelling a
       factor leans on Order (one of the two numbers is at most the other), and so does a ∣ b ∣ a. ---- */
    {
      id: "d2zp", takes: 1, world: "div2", after: ["dtrans", "otri"], name: "Zero product property", pay: 5, goal: "a*b=0 -> a=0|b=0", pin: true,
      intro: "On the 12-hour clock from Order, four jumps of three hours take you back to where you started. In arithmetic modulo $12$, that’s $3 \\cdot 4=0$. Can a product of two natural numbers be zero if neither factor is zero?",
      hint: "Induct on $b$. When $b=0$, assume the premise and tap <b>right</b> on the goal. In the step, assume $a \\cdot S(b)=0$ and expand the product. Now <i>Nothing adds up to zero</i> gives $a=0$, the left side of the goal.",
      proof: [induct("b"), assume("b"), applyR("ba", "lre"), reflg("ba1"), assume("s"), { ...rw("sa", [0], "mulS"), b: 1 }, rule("sa", 1, "szsum"), applyR("sa", "le")],
    },
    {
      id: "d2cl", takes: 2, world: "div2", name: "Canceling, in order", pay: 7, goal: "b<=c -> (S(a)*b=S(a)*c -> b=c)", pin: true,
      intro: "Canceling a factor of $0$ in $0 \\cdot 2=0 \\cdot 3$ would give $2=3$. Here the common factor is a successor, so we know it’s nonzero. For now you may also assume $b \\le c$.",
      hint: "Assume both premises and take a witness $d$ with $b+d=c$. Substitute for $c$ and distribute. Reverse the equation with <i>Symmetry</i> from Equality. If you don’t have it, stamp $S(a) \\cdot b$ on both sides with <b>refl</b> and rewrite the left side using the equation on the bench. Now <i>Adding nothing</i> gives $S(a) \\cdot d=0$. Use <i>Zero product property</i> and take cases. $S(a)=0$ gives a contradiction. If $d=0$, substitute back into $b+d=c$.",
      proof: [assume(""), assume("a"), obtain("aa", 0), rw("aao", [1, 1], "b1", "rl"), rw("aao", [1], "mdist"), rule("aao", 0, "sym"), rule("aao", 0, "onil"), rule("aao", 0, "d2zp"), cases("aao", 0),
        rule("aaop", 1, "szero"), rule("aaop", 1, "lefq", [], { P: "b=c" }), rw("aaoq", [0, 1], "b1"), rw("aaoq", [0], "add0")],
    },
    {
      id: "d2can", takes: 1, world: "div2", name: "Canceling a factor", pay: 5, goal: "S(a)*b=S(a)*c -> b=c", pin: true,
      intro: "In the last proof, $b \\le c$ let us write $c$ as $b$ plus a gap. What if the gap runs the other way?",
      hint: "Assume the equation, stamp <i>One way or the other</i> with $b$ and $c$, and use <b>Cases</b>. When $b \\le c$, use <i>Canceling, in order</i> directly. When $c \\le b$, reverse the product equation, use the same rule, then reverse its conclusion. If you don’t have <i>Symmetry</i> from Equality, you can turn $u=v$ around by stamping $v=v$ with <b>refl</b> and rewriting the second $v$.",
      proof: [assume(""), make("a", "ototal", { a: "b", b: "c" }), cases("a", 1), rule("ap", 1, "d2cl", [0]), rule("aq", 0, "sym"), rule("aq", 1, "d2cl", [0]), rule("aq", 0, "sym")],
    },
    {
      id: "d2len", takes: 1, world: "div2", name: "Zero or no bigger", pay: 7, goal: "a divides b -> b=0|a<=b", pin: true,
      intro: "A divisor can be bigger than the number it divides. For instance, $17 \\mid 0$. Prove that zero is the only exception.",
      hint: "Take a witness $c$ with $a \\cdot c=b$. Stamp <i>Zero or a successor</i> with $c$ and take cases. If $c=0$, simplify to $0=b$ and use <i>Symmetry</i>. Without that machine, tap <b>left</b> and use $0=b$ to rewrite $b=0$ as $0=0$. If $c=S(d)$, expand the product to $a \\cdot d+a$. Swap the summands to see the gap from $a$ to $b$.",
      proof: [assume(""), obtain("a", 0), make("ao", "qzs", { a: "c" }), cases("ao", 1),
        rw("aop", [0, 1], "b1"), rw("aop", [0], "mul0"), rule("aop", 0, "sym"), applyR("aop", "le"),
        obtain("aoq", 1), rw("aoqo", [0, 1], "b1"), rw("aoqo", [0], "mulS"), rw("aoqo", [0], "comm"), applyR("aoqo", "lre"), witness("aoqo1", "a*d")],
    },
    {
      id: "d2le", takes: 1, world: "div2", name: "Divisors are no bigger", pay: 4, goal: "a divides S(b) -> a<=S(b)", pin: true,
      intro: "If you’re listing the divisors of $12$, it’s safe to stop at $12$.",
      hint: "Use <i>Zero or no bigger</i> on the assumption. In the case $S(b)=0$, use <i>Zero comes first</i> and <i>From false, anything</i>. The other case is the goal.",
      proof: [assume(""), rule("a", 0, "d2len"), cases("a", 0), rule("ap", 0, "szero"), rule("ap", 0, "lefq", [], { P: "a<=S(b)" })],
    },
    {
      id: "d2anti", takes: 2, world: "div2", name: "Dividing each other", pay: 8, goal: "a divides b -> (b divides a -> a=b)", pin: true,
      curious: "Divisibility gives a different ordering of the natural numbers. Both $2$ and $3$ come before $6$, but neither comes before the other. Where does $0$ go in this order?",
      intro: "Two numbers that divide each other are equal. This is the same property you proved for $\\le$.",
      hint: "Assume both divisibilities and pin the blocks. Use <i>Zero or no bigger</i> on $a \\mid b$ and take cases. If $b=0$, rewrite $b \\mid a$ as $0 \\mid a$. Then <i>Zero divides only zero</i> gives $a=0$. In the $a \\le b$ case, use <i>Zero or no bigger</i> on $b \\mid a$. Handle $a=0$ the same way. If $b \\le a$, finish with <i>Antisymmetry of order</i>.",
      proof: [assume(""), assume("a"), { op: "pin", at: "aa", b: 0 }, { op: "pin", at: "aa", b: 1 }, rule("aa", 0, "d2len"), cases("aa", 1),
        { ...rw("aap", [0], "b2"), b: 1 }, rule("aap", 2, "dzr"), rwg("aap", [1], "b3"),
        rule("aaq", 1, "d2len"), cases("aaq", 2),
        rw("aaqp", [0], "b3"), rule("aaqp", 1, "dzr"), rwg("aaqp", [1], "b1"),   // b = 0 on the goal leaves a = 0, which is held (airetho)
        rule("aaqq", 2, "oanti", [3])],
    },
    {
      id: "d2one", takes: 1, world: "div2", name: "Only one divides one", pay: 4, goal: "a divides 1 -> a=1", pin: true,
      intro: "In the usual order, $0$ is the least natural number. If we order the numbers by divisibility instead, $1$ takes its place.",
      hint: "Assume $a \\mid 1$. Stamp <i>One divides everything</i> with $a$ to get $1 \\mid a$. Give <i>Dividing each other</i> the two blocks in that order.",
      proof: [assume(""), make("a", "done", { a: "a" }), rule("a", 0, "d2anti", [1])],
    },
  ].map(q => ({ world: "add", ...q }));

  /* Stamping (the Block press) turns refl t followed by one rewrite of the right side into one step, which beats
     the par of most arithmetic quests by a step or two (airetho). Amog's proofs stay the natural ones and these are
     the best known: [the workshop of the refl, the slots of the machine the rewrite right after it uses]. */
  const PRESSED = {
    zz: [["", { a: "0" }]],
    zadd: [["b", { a: "0" }], ["s", { a: "0", b: "a" }]],
    sadd: [["b", { a: "S(a)" }], ["s", { a: "S(a)", b: "b" }]],
    comm: [["b", { a: "a" }], ["s", { a: "a", b: "b" }]],
    assoc: [["b", { a: "a+b" }], ["s", { a: "a+b", b: "c" }]],
    qa: [["f", { a: "a" }]],
    qex: [["a", { a: "0" }]],
    ole: [["w", { a: "a" }]],
    ozero: [["w", { a: "a" }]],
    dself: [["w", { a: "a" }]],
    dzero: [["w", { a: "a" }]],
    mz: [["b", { a: "0" }], ["s", { a: "0", b: "a" }]],
    ms: [["b", { a: "S(a)" }], ["s", { a: "S(a)", b: "b" }]],
    mcomm: [["b", { a: "a" }], ["s", { a: "a", b: "b" }]],
    massoc: [["b", { a: "a*b" }], ["s", { a: "a*b", b: "c" }]],
    p1: [["b", { a: "1" }], ["s", { a: "1", b: "a" }]],
    ppow: [["b", { a: "a^b" }], ["s", { a: "a^b", b: "c" }]],
  };
  const PRESS_HINTS = {
    zz: "I entered $0$ in the block press on <i>Adding zero</i>. The block already matched the goal",
    zadd: "One stamp from <i>Adding zero</i> was enough for the base case. In the step I stamped $0+S(a)=S(0+a)$",
    sadd: "I put $S(a)$ in the $a$ slot when I stamped <i>Adding zero</i> and <i>Adding a successor</i>",
    comm: "I stamped $a+0=a$ in the base case and $a+S(b)=S(a+b)$ in the step. All the rewriting was on the right",
    assoc: "The block press takes a whole sum. In both workshops I put $a+b$ in the $a$ slot",
    qa: "Once I’d fixed $a$, I could stamp the whole goal with <i>Adding zero</i>",
    qex: "I remembered that $0+0=0$ took me just one step back in Addition",
    ole: "With $0$ for the gap, <i>Adding zero</i> can stamp the goal exactly",
    ozero: "I used $a$ twice, once for the gap and once in the block press on <i>Zero on the left</i>",
    mz: "Both multiplication rules have a block press. I used one in each workshop",
    ms: "I stamped <i>Times zero</i> with $S(a)$. For $S(a)\\cdot S(b)$ I entered $S(a)$ and $b$. <i>Times a successor</i> supplies the second $S$",
    mcomm: "I saved a step in each workshop by stamping a block with the left side already in place",
    massoc: "I put <code>a*b</code> in the $a$ slot of the block press in both workshops",
    p1: "I got the base case in one stamp from <i>Power zero</i>. In the step I started with $1^{S(a)}=1^a\\cdot 1$ from <i>Power of a successor</i>",
    ppow: "The base of the outer power is $a^b$, so that’s what I put in the $a$ slot of the block press both times",
    dself: "I chose $1$ as my witness. The block press on <i>Times one</i> did the rest",
    dzero: "With $0$ as my witness, all I had to do was stamp $a\\cdot 0=0$ with <i>Times zero</i>",
  };
  for (const q of QUESTS) {
    const at = PRESSED[q.id];
    if (!at || q.short) continue;
    const proof = q.proof.slice();
    for (const [w, fill] of at) {
      const k = proof.findIndex((st, i) => st.op === "refl" && st.at === w && proof[i + 1] && proof[i + 1].op === "rw" && proof[i + 1].at === w);
      proof.splice(k, 2, make(w, proof[k + 1].m, fill));
    }
    q.short = { hint: PRESS_HINTS[q.id], proof };
  }

  /* First hints (airetho, #33): a nudge that says where to look, not what to tap. The written `hint` is the second
     one ("more"), and "what do I do next?" the third. A quest without an entry here has a hint that is a nudge already. */
  const NUDGE = {
    zz: "Which part of the goal has the form $a+0$?",
    isone: "Here and in the next quest, <b>refl</b> needs the two sides written the same way.",
    oneone: "Read $1+1$ as $1+S(0)$.",
    sym: "You only need to change one letter in $b=a$.",
    trans: "The letter $b$ is the one you want to get rid of.",
    zadd: "In the step, look for a copy of $0+a$ inside a larger expression.",
    sadd: "For induction, check which summand the addition rules take apart.",
    comm: "In the base case the zero will turn up on opposite sides of the two sums. The same thing happens with $S$ in the step.",
    assoc: "Which letter could you replace with $0$ to make both sides simplify to $a+b$?",
    pk: "There’s no obligation to use everything on the bench.",
    mp: "Try reading the goal aloud with a pause at the middle arrow.",
    pchain: "The conclusion of one rule is the premise of the other.",
    pswap: "The first arrow in $P \\to (Q \\to R)$ tells you which block to use first.",
    dmul: "Write $b$ as a multiple of $a$ before you multiply by $c$.",
    dsum: "Count the copies of $a$ in each summand separately.",
    dtrans: "You multiply by $3$ to get from $2$ to $6$, then by $5$ to reach $30$. What takes you straight from $2$ to $30$?",
    d2zp: "When the second factor is a successor you can write the product as a sum.",
    d2cl: "Write $c$ as $b+d$. What would the product equation tell you about $d$?",
    d2can: "Any two numbers compare one way or the other.",
    d2len: "Take a witness and consider the two possible forms of a natural number.",
    d2le: "One of the two alternatives in <i>Zero or no bigger</i> would contradict a successor axiom.",
    d2anti: "Try to prove $a \\le b$ and $b \\le a$. Keep an eye on the cases involving zero.",
    d2one: "The assumption gives you one direction of divisibility. You’ve proved the other direction for every natural number.",
    pdist: "A rule usually uses up its inputs. Tap <b>⚲</b> to pin the block you’ll need twice.",
    lnn: "Write out just the outer negation in $\\lnot\\lnot P$.",
    lefq: "To use the new axiom, you need $\\lnot P \\to \\bot$. You already have the conclusion.",
    lcp: "Write out $\\lnot Q$. One implication ends where the next one starts.",
    le: "What follows from having both $P$ and $\\lnot P$ on the bench?",
    lre: "Expand the goal and see which letter occurs twice.",
    landi: "After assuming $P$ and $Q$, you can still run <b>Assume</b> once more.",
    landl: "Working backward from $P$, can you get a pair of negations in front of it?",
    landr: "Follow the proof of <i>And: left</i> until a goal turns up that’s already on the bench.",
    lore: "The new <b>Contradiction</b> machine lets you assume $\\lnot R$ while you try to derive $\\bot$. Try ruling out $P$ first.",
    la: "Which block should come first when you put the pair back together?",
    lc: "Your first assumption expects a single block.",
    lu: "Separate the two inputs before you use the first assumption.",
    lo: "What would you do with $P$ alone? What about $Q$ alone?",
    lt: "You’ve proved a more general version of $\\bot \\to \\bot$.",
    lk: "Use <b>Cases</b> to separate the premises. Read the goal as $P \\to \\bot$.",
    lpeirce: "Suppose $\\lnot P$. How would you prove $P \\to Q$ under that assumption?",
    idn: "Find a rule for each direction. One is an axiom.",
    idm: "Write out both sides using the definitions of $\\lor$ and $\\land$. How many negations are there immediately before $Q$ on each side?",
    idm2: "If you expand the two sides, where does the double negation end up on each one?",
    iac: "The two directions are the same theorem with $P$ and $Q$ exchanged.",
    ioc: "How many different theorems do you need for the two directions?",
    isym: "An equivalence needs an implication in each direction.",
    icur: "Look for two theorems in Logic with their premises and conclusions exchanged.",
    iaa: "In each direction, start by getting three separate blocks.",
    ioa: "Expand the outer $\\lor$ in $(P \\lor Q) \\lor R$. Leave the inner one alone for now.",
    idist: "Whichever direction you’re proving, keep an eye out for a disjunction on the bench.",
    qa: "You don’t need to pick a value for $a$.",
    qs: "You want a sum you can simplify from the left.",
    qsw: "Compare the order in which you fix the two numbers with the order in which the assumption takes them.",
    qand: "Split the goal while you still have the statement about every number.",
    qex: "Find a counterexample to “doubling always changes a number.”",
    qw: "The witness can depend on $a$.",
    qzs: "Which half of the statement is meant to deal with $0$?",
    qo: "One witness can do both jobs.",
    qdm: "There’s a $\\forall$ hiding on the right.",
    sref: "Expand $A \\subseteq A$ and look at the arrow inside the quantifier.",
    fexid: "If $x$ goes in, what should come out? That’s what goes to the right of the arrow.",
    fexcomp: "Write down what happens to a single input $x$, starting with $f$.",
    finj: "In $g(f(x))=g(f(y))$, which function can you cancel first?",
    fsurj: "Pick an output you want from $g \\circ f$ and work backward.",
    finner: "The assumption is about $g \\circ f$. The equation on the bench only mentions $f$.",
    fouter: "If $(g \\circ f)(x)=y$, what input did $g$ receive?",
    fundo: "You know something about the inner function of an injective composite. Here the composite is particularly simple.",
    fundo2: "Evaluate the assumed equation at $y$.",
    finv: "Find a way to get $g$, $f$, and $h$ into a single expression.",
    fcl: "At a fixed $x$, which two inputs to $f$ do you want to compare?",
    fcr: "Surjectivity lets you write an arbitrary input of $g$ as $f(w)$.",
    ipush: "Try writing $x \\in f^{-1}(B)$ as a statement about $f(x)$.",
    iunion: "If $y \\in f[A \\cup B]$, there’s an $x \\in A \\cup B$ with $f(x)=y$. Which cases does that give you?",
    iunion2: "Read $f[A] \\cup f[B]$ from the outside in.",
    iinter: "Follow a single input from $A \\cap B$ through $f$.",
    iinj: "An output in both images comes with two witnesses. Could they be different?",
    cantor: "For a given $x \\in X$, which output of $f$ could you rule out just by deciding whether to include $x$ in your subset?",
    sunl: "Read $x \\in A \\cup B$ as $x \\in A \\lor x \\in B$.",
    sinl: "The block $x \\in A \\cap B$ is shorthand for $x \\in A \\land x \\in B$.",
    sempty: "What would follow from $x \\in \\emptyset$?",
    strans: "Specialize both inclusions to the same element.",
    sucomm: "What does changing the order of a union do to its membership test?",
    sidem: "Try saying $x \\in A \\cup A$ out loud.",
    sdist: "How would you write each side as a statement about one element?",
    sdm: "If $x$ lies outside a union, what can you say about its membership in each set?",
    snone: "If $x$ belonged to $A$, what would the assumption give you?",
    santi: "Each inclusion accounts for one direction of an equivalence.",
    sn10: "What does the $1$ in the goal stand for?",
    sn01: "Which way does the equation in <i>Zero comes first</i> face?",
    sn21: "Write both numbers as successors.",
    snself: "In the induction step the alleged equality has an $S$ on each side.",
    scancel: "Induct on the summand common to both sides.",
    szsum: "Think about what the sum would look like if $b$ were a successor.",
    ole: "You need a witness for the gap from $a$ to itself.",
    ozero: "Read the goal as $\\exists c.\\,0+c=a$.",
    osucc: "The same witness works for every $a$.",
    otrans: "Take a witness from each assumption. The two equations meet at $b$.",
    oadd: "You have a witness for the old gap. Look at the order of the summands in the new one.",
    oz: "<i>Nothing adds up to zero</i> only tells you about the second summand.",
    onil: "To cancel $a$, you need it at the end of a sum on each side.",
    oanti: "Give the two gaps different names and add them.",
    ostep: "The gap is either zero or a successor.",
    ototal: "Try induction on $a$, keeping $b$ fixed. Advancing $a$ by one might change which comparison holds.",
    olt1: "Expand $\\lt$ and look at the two sides of $\\le$.",
    oltle: "What happens to the gap when you move the starting point back one step?",
    oirr: "What sort of number would you have to add to $a$ to get back to $a$?",
    oltt: "Expand both occurrences of $\\lt$. Leave the middle inequality alone.",
    otri: "Start with the two comparisons using $\\le$. Each leaves open the possibility of equality.",
    mz: "The number of copies is a good variable to induct on.",
    ms: "Which factor would you set to zero to make both products disappear?",
    mdist: "When $c$ increases by one, where does the extra copy of $a$ appear on each side?",
    mcomm: "You have rules for zero and a successor on either side of a product.",
    massoc: "Induct on $c$. Look for a common factor in the step.",
    t1: "Read the second factor as $S(0)$.",
    pone: "Watch which side the $1$ appears on when you expand the power.",
    p1: "Keep the base fixed and vary the exponent.",
    padd: "Choose a variable that occurs on the right of a plus sign in the exponent.",
    ppow: "The outer exponent counts the groups. How many factors does one more group add?",
  };
  for (const q of QUESTS) if (NUDGE[q.id]) q.nudge = NUDGE[q.id];

  /* optional theorems that pay once; they use every quest finished so far */
  const BOUNTIES = [
    { id: "bplus1", home: "add", name: "Plus one", goal: "S(a)=a+1", pay: 2,
      proof: [refl("", "a+1"), rw("", [0], "addS"), rw("", [0, 0], "add0")] },
    { id: "b22", home: "add", name: "Two plus two", goal: "2+2=4", pay: 2,
      proof: [refl("", "2+2"), rw("", [1], "addS"), rw("", [1, 0], "addS"), rw("", [1, 0, 0], "add0")] },
    { id: "bss", home: "add", name: "Two successors", goal: "S(a)+S(b)=S(S(a+b))", pay: 2,
      proof: [refl("", "S(a)+S(b)"), rw("", [1], "addS"), rw("", [1, 0], "sadd")] },
    { id: "bswap", home: "add", name: "Swap the front", goal: "a+(b+c)=b+(a+c)", pay: 3,
      proof: [refl("", "a+(b+c)"), rw("", [1], "assoc", "rl"), rw("", [1, 0], "comm"), rw("", [1], "assoc")] },
    { id: "bmid", home: "add", name: "Middle four", goal: "(a+b)+(c+d)=(a+c)+(b+d)", pay: 5,
      proof: [refl("", "(a+b)+(c+d)"), rw("", [1], "assoc"), rw("", [1, 1], "assoc", "rl"), rw("", [1, 1, 0], "comm"), rw("", [1, 1], "assoc"), rw("", [1], "assoc", "rl")] },
    { id: "ln", home: "prop", name: "Triple negation", goal: "(((P->false)->false)->false)->(P->false)", pay: 4, worlds: ["prop"], unfold: true,
      intro: "$\\lnot P$ means “not $P$.” It’s shorthand for $P \\to \\bot$, where $\\bot$ stands for falsehood. You can use <b>Unfold</b> to see the arrows. Can you get rid of two of the three negations using just the rules from Implication?",
      proof: [assume(""), assume("a"), make("aa", "mp", { P: "P", Q: "false" }), rule("aa", 2, "pswap"), mp("aa", 2, 1), mp("aa", 0, 1)] },
    { id: "bdbl", home: "mul", name: "Doubling", goal: "a*2=a+a", pay: 3,
      proof: [refl("", "a*2"), rw("", [1], "mulS"), rw("", [1, 0], "mulS"), rw("", [1, 0, 0], "mul0"), rw("", [1, 0], "zadd")] },
    { id: "b2x2", home: "mul", name: "Two times two", goal: "2*2=4", pay: 3,
      proof: [refl("", "2*2"), rw("", [1], "mulS"), rw("", [1, 0], "mulS"), rw("", [1, 0, 0], "mul0"), rw("", [1, 0], "zadd"), rw("", [1], "addS"), rw("", [1, 0], "addS"), rw("", [1, 0, 0], "add0")] },
    { id: "brd", home: "mul", name: "Distributing from the right", goal: "(a+b)*c=a*c+b*c", pay: 3,
      proof: [refl("", "(a+b)*c"), rw("", [1], "mcomm"), rw("", [1], "mdist"), rw("", [1, 0], "mcomm"), rw("", [1, 1], "mcomm")] },
    { id: "bz", home: "pow", name: "Zero to a power", goal: "0^S(a)=0", pay: 2,
      proof: [refl("", "0^S(a)"), rw("", [1], "powS"), rw("", [1], "mul0")] },
    { id: "bsq", home: "pow", name: "Squaring", goal: "a^2=a*a", pay: 2,
      proof: [refl("", "a^2"), rw("", [1], "powS"), rw("", [1, 0], "pone")] },
    { id: "bic", home: "set", name: "Intersections commute", goal: "A cap B = B cap A", pay: 2,
      proof: [applyR("", "ext"), fix("1"), make("1f", "iac", { P: "x in A", Q: "x in B" })] },
    { id: "bimp", home: "iff", name: "Implication as or", goal: "(P->Q)<->(not P|Q)", pay: 3,
      proof: [make("", "ir", { P: "P->Q" }), rw("", [1, 0], "idn", "rl")] },
    { id: "bcontra", home: "iff", name: "A contradiction is false", goal: "P&not P<->false", pay: 3,
      proof: [applyR("", "landi"), assume("1"), cases("1a", 0), mp("1a", 1, 0), make("2", "lefq", { P: "P&not P" })] },
    { id: "bdist", home: "iff", name: "The other distributivity", goal: "P|(Q&R)<->(P|Q)&(P|R)", pay: 5,
      intro: "This time $\\lor$ plays the part of multiplication.",
      proof: [make("", "ir", { P: "P|(Q&R)" }), rw("", [1], "idn", "rl"), rw("", [1, 0], "idm"), rw("", [1, 0, 1], "idm2"), rw("", [1, 0], "idist"),
        rw("", [1, 0, 0], "idm", "rl"), rw("", [1, 0, 1], "idm", "rl"), rw("", [1, 0], "idm2", "rl"), rw("", [1], "idn")] },
    { id: "babs", home: "iff", name: "Absorption", goal: "P&(P|Q)<->P", pay: 3,
      proof: [applyR("", "landi"), assume("1"), cases("1a", 0), assume("2"), applyR("2a", "landi"), rule("2a2", 0, "le", [], { Q: "Q" })] },
    { id: "bnil", home: "set", name: "Nothing, built", goal: "{x | false} = empty", pay: 2, pin: true,
      proof: [applyR("", "ext"), fix("1"), make("1f", "ir", { P: "false" })] },
    { id: "bdab", home: "div", name: "A divisor of its multiples", goal: "a divides a*b", pay: 2,
      intro: "The symbol $\\mid$ means “divides.” For example, $3 \\mid 12$ because $3 \\cdot 4=12$.",
      proof: [witness("", "b"), refl("w", "a*b")] },
    { id: "bdsq", home: "div", name: "A divisor of its square", goal: "a divides a^2", pay: 3,
      intro: "To say that $a$ divides $a^2$ is to say that $a \\cdot c=a^2$ for some number $c$.",
      proof: [witness("", "a"), refl("w", "a^2"), { ...rw("w", [0], "powS"), path: [0] }, { ...rw("w", [0, 0], "pone"), path: [0, 0] }] },
  ].map(b => ({ ...b, bounty: true }));

  const EVERY = [...GATES, ...QUESTS.map(L.questMachine)], PIN = { pin: "ih" }, PIN_ALL = { pin: true };
  /* The proofs above are written in the old bench rules; the game now plays with pins (airetho, #33): what a
     workshop holds starts on its bench, pinned, and is never used up. `modern` replays a proof in both rules side
     by side and moves each block number over to the bench as it is with pins. Where the old proof fetched a held
     fact again (`hyp`) or copied a block (`dup`), the new one pins that block when it first appears, for free. */
  function modern(q, proof, keep = new Set()) {
    const old = L.start(q, EVERY), neu = L.start(q, EVERY, PIN), out = [];
    const idx = (at, i) => {
      const a = L.ctxAt(old, at).bench, b = L.ctxAt(neu, at).bench, used = new Set();
      let hit = -1;
      for (let k = 0; k <= i; k++) {
        const text = L.show(a[k].s);
        let j = b.findIndex((x, n) => !x.pin && !used.has(n) && L.show(x.s) === text);
        if (j < 0) j = b.findIndex(x => x.pin && L.show(x.s) === text);
        if (j < 0) throw new Error(q.id + ": block " + text + " is missing with pins");
        used.add(j); hit = j;
      }
      return hit;
    };
    // a block that is needed again later (the old proof fetched or copied it) is pinned as soon as it is on a bench:
    // pinning is free, and it is what a player does (airetho: only the induction hypothesis starts pinned)
    const pinKept = () => {
      for (const { at, c } of L.shops(neu)) if (!c.kids && !c.done) c.bench.forEach((x, b) => {
        if (!x.pin && keep.has(at + "|" + L.show(x.s))) { const st = { op: "pin", at, b }; L.step(neu, st); out.push(st); }
      });
    };
    const again = (at, text) => {                                          // where that block first stood: the shortest workshop on the way that had it
      for (let n = 0; n <= at.length; n++) { const p = at.slice(0, n); try { if (L.ctxAt(neu, p).bench.some(x => L.show(x.s) === text) || keep.has(p + "|" + text)) return p + "|" + text; } catch (e) {} }
      return at + "|" + text;
    };
    pinKept();
    for (const st of proof) {
      let t = st;
      if (st.op === "hyp" || st.op === "dup") {
        const text = L.show(st.op === "hyp" ? L.ctxAt(old, st.at).hyps[st.i] : L.ctxAt(old, st.at).bench[st.b].s);
        if (L.ctxAt(neu, st.at).bench.some(x => x.pin && L.show(x.s) === text)) { L.step(old, st); continue; }
        const key = again(st.at, text);
        if (keep.has(key)) throw new Error(q.id + ": " + text + " can't be kept");
        return modern(q, proof, new Set([...keep, key]));                  // start again, pinning it this time
      }
      if (typeof st.b === "number") t = { ...t, b: idx(st.at, st.b) };
      if (st.others) t = { ...t, others: st.others.map(o => idx(st.at, o)) };
      L.step(neu, t); L.step(old, st); out.push(t);
      pinKept();
    }
    return out;
  }
  /* Amog proves an equation goal-first now (airetho): where a proof made t = t with refl from one side of the goal
     and rewrote the other side of that block until it was the goal, it rewrites that side of the goal instead and
     lets refl close it. The same machines in the same order, and as many steps. */
  function goalFirst(q, proof) {
    const done = p => { try { return L.replay(q, EVERY, L.withQed(q, EVERY, p, PIN), PIN).root.done; } catch (e) { return false; } };
    for (let k = 0; k < proof.length; k++) {
      const st = proof[k];
      if (st.op !== "refl") continue;
      let c, side;
      try { c = L.ctxAt(L.replay(q, EVERY, proof.slice(0, k), PIN), st.at); } catch (e) { continue; }
      if (c.kids || c.goal[0] !== "=") continue;
      const t = L.term(st.t), b = c.bench.length;
      if (L.same(t, c.goal[1])) side = 0; else if (L.same(t, c.goal[2])) side = 1; else continue;
      let n = k + 1;
      while (n < proof.length && proof[n].at === st.at && proof[n].op === "rw" && proof[n].b === b && proof[n].path[0] === 1 - side && !/^b\d+$/.test(proof[n].m)) n++;
      if (proof.slice(n).some(x => x.at === st.at)) continue;              // the block was used for something else
      const run = proof.slice(k + 1, n).map(x => { const { b: _, ...rest } = x; return { ...rest, op: "rwg", path: [side, ...x.path.slice(1)] }; });
      const next = [...proof.slice(0, k), ...run, { op: "reflg", at: st.at }, ...proof.slice(n)];
      if (done(next)) { proof = next; k += run.length; }
    }
    return proof;
  }
  for (const q of [...QUESTS, ...BOUNTIES]) q.proof = goalFirst(q, q.pin ? q.proof : modern(q, q.proof));   // `pin: true`: written for the new rules already
  for (const q of QUESTS) if (q.short && !q.short.pin) q.short.proof = modern(q, q.short.proof);
  /* a workshop finishes only when the player says so (a qed step, free): add those to the reference proofs */
  for (const q of [...QUESTS, ...BOUNTIES]) q.proof = L.withQed(q, EVERY, q.proof, PIN);
  for (const q of QUESTS) if (q.short) q.short.proof = L.withQed(q, EVERY, q.short.proof, PIN);
  /* a bounty opens once the machines Amog's proof of it uses are there (airetho): shop machines owned, theorems crafted */
  for (const b of BOUNTIES) b.tools = [...new Set(b.proof.flatMap(s => [TACTICS.includes(s.op) ? s.op : null, s.m]).filter(m => m && !/^[hb]\d+$/.test(m)))];

  const PAR_BONUS = 1;
  /* Machines are free (airetho): every `gate` costs ∎0 and the page hands it over the moment it goes on sale, so
     ∎ only buys the upgrades. The buying rules below still hold for those.
     Once its ↔ is crafted, a one-way machine is replaced on the floor by the ↔, in its place and under its name
     (airetho): the ↔ rewrites a whole block
     either way and stamps either direction, so it does both jobs. Old proofs still use the old machines. */
  const SUPERSEDES = { idn: ["lnn", "dne"], ir: ["pid"], iac: ["la"], ioc: ["lo"], icur: ["lc", "lu"], isym: ["sym"] };
  /* Two quests that are the two inclusions of one equality: once both are crafted, their machines are replaced by
     the equality (airetho). Proofs never have to use it, so par and replays are untouched. */
  const MERGED = [{ id: "iimg", of: ["iunion", "iunion2"], world: "img", name: "Image of a union", goal: "f[A union B] = f[A] union f[B]", types: { f: "X -> Y" } }];
  const merged = list => MERGED.filter(x => x.of.every(id => list.some(q => q.id === id))).map(L.questMachine);
  const SHOP = [
    { id: "add0", gate: true, price: 0, after: ["refl0"] },
    { id: "addS", gate: true, price: 0, after: ["isone"] },
    { id: "induct", gate: true, price: 0, after: ["oneone"] },
    { id: "assume", gate: true, price: 0, after: ["zz"] },
    { id: "have", gate: true, extra: true, price: 0, after: ["pchain"] },
    { id: "dne", gate: true, price: 0, after: ["lnn"] },
    { id: "apply", gate: true, price: 0, after: ["landi"] },
    { id: "byc", gate: true, price: 0, after: ["landr"] },
    { id: "cases", gate: true, price: 0, after: ["lore"] },
    { id: "fix", gate: true, price: 0, after: ["idn", "zadd"] },
    { id: "spec", gate: true, price: 0, after: ["qa"] },
    { id: "witness", gate: true, price: 0, after: ["qex"] },
    { id: "obtain", gate: true, price: 0, after: ["qzs"] },
    { id: "ext", gate: true, price: 0, after: ["strans"] },
    { id: "fext", gate: true, price: 0, after: ["fexcomp"] },
    { id: "fid", gate: true, price: 0, after: ["fexid"] },
    { id: "fcomp", gate: true, price: 0, after: ["fexcomp"] },
    { id: "szero", gate: true, price: 0, after: ["lefq", "zadd"] },
    { id: "sinj", gate: true, price: 0, after: ["sn01"] },
    { id: "mul0", gate: true, price: 0, after: ["assoc"] },
    { id: "mulS", gate: true, price: 0, after: ["assoc"] },
    { id: "pow0", gate: true, price: 0, after: ["t1"] },
    { id: "powS", gate: true, price: 0, after: ["t1"] },
    // Block press and the Goal lever used to be sold here; everyone has them from the start now (airetho, #33), and
    // a save that bought them gets its ∎ back (the balance is derived from what is still on this list)
    { id: "autofill", name: "Autofill", price: 3, text: "In <b>refl</b>, you can stamp either side of the goal equation with one tap. In <b>Induction</b>, tapping a number variable starts induction on it." },
    { id: "quick", name: "Goal buttons", price: 4, text: "As you unlock machines, shortcuts appear on the goal. <b>refl\u00a0✓</b> closes $t=t$ or $P\\leftrightarrow P$. Tap <b>assume</b> for an implication or negation, and <b>fix</b> for a universal quantifier." },
    { id: "scanner", name: "Scanner", price: 6, text: "With no machine open, tap part of a block or goal to list matching moves. Open a machine to see where it fits." },
  ];
  const price = id => (SHOP.find(x => x.id === id) || { price: 0 }).price;
  const gate = id => GATES.find(m => m.id === id);
  const par = q => L.count(q.proof);
  const all = (ids, done) => (ids || []).every(id => id in done);
  /* done: { id: best step count }. A quest is open once the quests it comes after are finished. */
  function isOpen(q, done) {
    if (q.after) return all(q.after, done);
    const chain = QUESTS.filter(x => x.world === q.world), k = chain.indexOf(q);
    return k <= 0 || chain[k - 1].id in done;
  }
  /* bounties arrive once 1 + 1 = 2 is crafted (airetho, #40); each then opens once its machines are there */
  const bountiesOut = done => "oneone" in done;
  const bountyOpen = (b, done, owned) => bountiesOut(done) && b.tools.every(id => (gate(id) ? owned.has(id) : id in done));
  /* does a world work with numbers (so refl belongs on its floor)? */
  const numeric = w => QUESTS.some(q => q.world === w && q.goal.includes("="));
  /* a shop item is on sale once the quests it comes after are finished */
  const onSale = (id, done) => { const it = SHOP.find(x => x.id === id); return !!it && all(it.after, done); };
  /* quests taken out of the game (airetho: Using an implication was modus ponens stamped): finished ones keep paying */
  const RETIRED = { pmp: { pay: 3, par: 3 }, beq: { pay: 2, par: -1 }, b11: { pay: 1, par: -1 } };   // beq, b11: bounties that became quests (no par bonus)
  function earned(done) {
    let n = 0;
    for (const [id, r] of Object.entries(RETIRED)) if (id in done) n += r.pay + (done[id] <= r.par ? PAR_BONUS : 0);
    for (const q of QUESTS) if (q.id in done) n += q.pay + (done[q.id] <= par(q) ? PAR_BONUS : 0);
    for (const b of BOUNTIES) if (b.id in done) n += b.pay;
    return n;
  }
  const balance = (done, owned) => earned(done) - [...owned].reduce((a, id) => a + price(id), 0);
  /* what the machines a quest still needs would cost */
  const missing = (q, owned) => (q.needs || []).filter(id => !owned.has(id)).reduce((a, id) => a + price(id), 0);
  /* Can every quest still be finished from here, even with no bonuses and no bounties? done = the quests finished,
     mask = gates owned, bal = ∎ in hand. Upgrades only ever cost, so they don't appear. Finishing a quest never
     hurts (it pays, and only ever opens things), so every quest that can be done is done first; what is left to
     search is the order of purchases. */
  const GATE_IDS = SHOP.filter(x => x.gate).map(x => x.id);
  const NEEDED = new Set(QUESTS.flatMap(q => q.needs || []));
  const memo = new Map();
  function alive(done, mask, bal) {
    done = { ...done };
    const owns = id => mask >> GATE_IDS.indexOf(id) & 1;
    for (let moved = true; moved;) {
      moved = false;
      for (const q of QUESTS) if (!(q.id in done) && isOpen(q, done) && (q.needs || []).every(owns)) { done[q.id] = 1; bal += q.pay; moved = true; }
    }
    if (QUESTS.every(q => q.id in done)) return true;
    const key = QUESTS.map(q => (q.id in done ? 1 : 0)).join("") + "|" + mask + "|" + bal;
    if (memo.has(key)) return memo.get(key);
    let ok = false;
    for (let k = 0; k < GATE_IDS.length && !ok; k++) {
      const id = GATE_IDS[k];
      if (!(mask >> k & 1) && NEEDED.has(id) && onSale(id, done) && price(id) <= bal) ok = alive(done, mask | 1 << k, bal - price(id));
    }
    memo.set(key, ok);
    return ok;
  }
  /* "" if id can be bought now, otherwise the reason it can't. The last check is what keeps a choice from
     becoming a trap: a purchase is refused if it could leave some quest forever out of reach. */
  function canBuy(id, done, owned) {
    const it = SHOP.find(x => x.id === id), have = balance(done, owned);
    if (!it) return "no such thing";
    if (owned.has(id)) return "you own it";
    if (!onSale(id, done)) return it.gate ? "not on sale yet" : "on sale once you've crafted " + it.after.map(a => QUESTS.find(q => q.id === a).name).join(" and ");
    if (have < it.price) return "you need ∎" + (it.price - have) + " more";
    const fin = {};
    for (const q of QUESTS) if (q.id in done) fin[q.id] = 1;
    const mask = GATE_IDS.reduce((m, g, k) => m | (owned.has(g) || g === id ? 1 << k : 0), 0);
    if (!alive(fin, mask, have - it.price)) return "that would leave too little for the machines the quests ahead need";
    return "";
  }

  const mine = (owned, world) => GATES.filter(m => (!owned || owned.has(m.id)) && sees(world, m.w));
  /* machines quest number i may use: the shop machines owned and the finished quests listed before it, from the
     worlds its world sees */
  function machinesFor(i, done, owned) {
    const w = QUESTS[i].world, id = QUESTS[i].id;
    // a machine this very quest frees stays off in it, so a replay is the same quest as the first time (airetho:
    // Witness in There is one)
    const later = m => (SHOP.find(x => x.id === m.id) || { after: [] }).after.includes(id);
    const had = QUESTS.slice(0, i).filter(q => done.has(q.id) && sees(w, q.world));
    return [...mine(owned, w).filter(m => !later(m)), ...had.map(L.questMachine), ...merged(had)];
  }
  /* machines for bounties and the playground: the shop machines owned and every finished quest */
  function playMachines(done, owned, worlds) {
    const ok = w => !worlds || w === "any" || worlds.includes(w);
    const had = QUESTS.filter(q => done.has(q.id) && ok(q.world));
    return [...mine(owned).filter(m => ok(m.w)), ...had.map(L.questMachine), ...merged(had)];
  }

  root.MathcraftQuests = { GATES, WORLDS, SEES, sees, TACTICS, QUESTS, BOUNTIES, SHOP, PAR_BONUS, SUPERSEDES, MERGED, RETIRED, PIN, PIN_ALL, gate, machinesFor, playMachines, par, price, isOpen, bountyOpen, bountiesOut, numeric, onSale, missing, earned, balance, canBuy };
})(typeof window !== "undefined" ? window : globalThis);
