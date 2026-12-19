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
 * { proof, hint }; the page shows the hint as Amog's once the quest is done and the step count once the player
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
    ["quant", { id: "spec", name: "Specialise" }],
    ["quant", { id: "witness", name: "Witness" }],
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
      id: "refl0", name: "Something from nothing", pay: 2, goal: "0=0", guide: true,
      intro: "Of course $0 = 0$. But here nothing counts as true until you have crafted it, and machines are all you may use. Your first machine is <b>refl</b>: anything equals itself, so it closes any goal whose two sides read the same.",
      hint: "Open refl and press <b>close the goal</b>.",
      proof: [refl("", "0")],
    },
    {
      id: "zz", name: "Zero plus zero", pay: 3, needs: ["add0"], goal: "0+0=0", guide: true,
      intro: "A new machine: <i>Adding zero</i>, an axiom. It rewrites a part of the goal: set its lever, then tap the part (or drag the machine onto it). Most equations go the same way: rewrite the goal until both sides read the same, then refl closes it.",
      hint: "Open <i>Adding zero</i>, set its lever to $a+0 \\to a$, and tap the $0+0$ in the goal. The goal becomes $0 = 0$, and refl closes it.",
      proof: [refl("", "0+0"), rw("", [1], "add0")],
    },
    /* ---- equality: Symmetry and Transitivity in the logic world's framing (airetho). They sit here in the list
       so the number worlds can use them as rules, but they open after Identity. ---- */
    {
      id: "sym", any: true, world: "eq", after: ["pid"], name: "Symmetry", pay: 2, goal: "a=b->b=a",
      intro: "Equations can be assumed too. To craft $a = b \\to b = a$, run Assume: you get a workshop that holds $a = b$, for two numbers you know nothing else about. What you hold sits on the bench as a block, and a block that is an equation is a machine (its <b>use</b> button, or drag it onto the part to change): it rewrites $a$ into $b$, or $b$ back into $a$, but only this $a$ and this $b$.",
      hint: "Assume. The assumption $a = b$ is on the bench. Press its <b>use</b> button: it is a machine now. Run it backwards ($b \\to a$) on the $b$ in the goal, and refl closes $a = a$.",
      proof: [assume(""), refl("a", "b"), { ...rw("a", [1], "h0", "rl"), b: 1 }],
    },
    {
      id: "trans", any: true, world: "eq", name: "Transitivity", pay: 2, goal: "a=b->(b=c->a=c)",
      intro: "Two assumptions, one after the other. Once this is crafted, <i>Symmetry</i> and <i>Transitivity</i> are rules in every world with numbers: they take whole blocks, so open one and tap a block's $=$ sign.",
      hint: "Assume twice. Both assumptions are on the bench already: use the second one, $b = c$, to rewrite the right side of the block $a = b$.",
      proof: [assume(""), assume("a"), rw("aa", [1], "h1")],
    },
    {
      id: "zadd", name: "Zero on the left", pay: 3, needs: ["addS", "induct"], goal: "0+a=a", guide: true,
      intro: "Addition is defined by two axioms only, both about a number on the <i>right</i>: $a+0 = a$ and $a+S(b) = S(a+b)$. That is Peano arithmetic: every number is $0$ or a successor, and everything else has to be proved. $0+a = a$ looks the same as <i>Adding zero</i>, but it isn't: nobody has proved yet that a sum can be swapped round. A new machine does it: <b>Induction</b>. Craft the goal for $0$, then for $S(a)$ while <i>holding</i> it for $a$. What you hold there is on the bench as a pinned block, and it is a machine too, but only for this $a$.",
      hint: "Induct on $a$. Each workshop then goes like <i>Zero plus zero</i>: rewrite the left side of the goal until it reads like the right side, then refl. In the step, <i>Adding a successor</i> turns $0+S(a)$ into $S(0+a)$, and now there is a $0+a$ inside for the induction hypothesis to work on: it is the pinned block on the bench, and its <b>use</b> button makes it a machine.",
      proof: [{ op: "induct", at: "", v: "a" }, refl("b", "0+0"), rw("b", [1], "add0"), refl("s", "0+S(a)"), rw("s", [1], "addS"), rw("s", [1, 0], "h0")],
    },
    {
      id: "sadd", name: "Successor on the left", pay: 3, goal: "S(a)+b=S(a+b)",
      intro: "The mirror image of <i>Adding a successor</i>. Two numbers now: pick the one to induct on with care.",
      hint: "Induct on $b$. Machines also run backwards: $a$ can become $a+0$, and $S(a+b)$ can become $a+S(b)$.",
      proof: [{ op: "induct", at: "", v: "b" },
        refl("b", "S(a)+0"), rw("b", [1], "add0"), rw("b", [1, 0], "add0", "rl"),
        refl("s", "S(a)+S(b)"), rw("s", [1], "addS"), rw("s", [1, 0], "h0"), rw("s", [1, 0], "addS", "rl")],
    },
    {
      id: "comm", name: "Commutativity of +", pay: 4, goal: "a+b=b+a",
      intro: "The order of a sum doesn't matter. The one everyone knows.",
      hint: "Induct on $b$. The base case is <i>Zero on the left</i> run backwards; the step ends with <i>Successor on the left</i> run backwards.",
      proof: [{ op: "induct", at: "", v: "b" },
        refl("b", "a+0"), rw("b", [1], "add0"), rw("b", [1], "zadd", "rl"),
        refl("s", "a+S(b)"), rw("s", [1], "addS"), rw("s", [1, 0], "h0"), rw("s", [1], "sadd", "rl")],
    },
    {
      id: "assoc", name: "Associativity of +", pay: 4, goal: "(a+b)+c=a+(b+c)",
      intro: "The last one for addition. After this the brackets are yours to move, and multiplication opens.",
      hint: "Induct on $c$. In the step, <i>Adding a successor</i> runs backwards twice, once on the outside and once inside.",
      proof: [{ op: "induct", at: "", v: "c" },
        refl("b", "(a+b)+0"), rw("b", [1], "add0"), rw("b", [1, 1], "add0", "rl"),
        refl("s", "(a+b)+S(c)"), rw("s", [1], "addS"), rw("s", [1, 0], "h0"), rw("s", [1], "addS", "rl"), rw("s", [1, 1], "addS", "rl")],
    },

    /* ---- propositions: implication only, by assuming and by modus ponens ---- */
    {
      id: "pid", world: "prop", after: ["zz"], name: "Identity", pay: 2, needs: ["assume"], goal: "P->P", guide: true,
      intro: "A new kind of block: statements, written with capital letters, joined by $\\to$ (\"implies\"). Nothing is known about $P$. To craft $P \\to Q$ there is a new machine, <b>Assume</b>: it opens a workshop where $P$ is a fact, already on the bench, and the goal is $Q$.",
      hint: "Run Assume. Inside the workshop, the assumption is exactly the goal.",
      proof: [assume("")],
    },
    {
      id: "pk", takes: 1, world: "prop", name: "Weakening", pay: 2, goal: "P->(Q->P)",
      intro: "If $P$ holds, it still holds after assuming something else. Workshops nest: a goal that is itself an implication can be assumed again, and what was on the bench comes along.",
      hint: "Assume twice.",
      proof: [assume(""), assume("a")],
    },
    {
      /* Modus ponens is Identity with P → Q in its slot (airetho): a theorem, not an axiom. Its id is the old
         shop machine's, so proofs that used the bought one replay unchanged. */
      id: "mp", world: "prop", name: "Modus ponens", pay: 2, goal: "(P->Q)->(P->Q)",
      intro: "Holding $P \\to Q$ and $P$ should give $Q$. That needs no new axiom: it is <i>Identity</i> with $P \\to Q$ in its slot. A machine that came from an implication can stamp that implication as a block, with its slots filled in as you like. Once crafted, this theorem is a rule like every implication you craft: it takes its hypotheses as blocks, uses them up, and gives what they imply. Here that is the implication first, then the block that matches its left side.",
      hint: "Open <i>Identity</i> and stamp it with $P \\to Q$ for its $P$.",
      proof: [make("", "pid", { P: "P->Q" })],
    },
    {
      id: "pchain", takes: 2, world: "prop", name: "Chain", pay: 4, guide: true, goal: "(P->Q)->((Q->R)->(P->R))",
      intro: "Implications compose: from $P$ to $Q$ and from $Q$ to $R$ makes from $P$ to $R$. <i>Modus ponens</i> does each step.",
      hint: "Assume three times. Get $Q$ from $P \\to Q$ and $P$, then $R$ from $Q \\to R$ and $Q$.",
      proof: [assume(""), assume("a"), assume("aa"), mp("aaa", 0, 2), mp("aaa", 1, 0)],
    },
    {
      id: "pswap", takes: 1, world: "prop", name: "Swapping assumptions", pay: 4, goal: "(P->(Q->R))->(Q->(P->R))",
      intro: "The order in which you assume things does not matter.",
      hint: "Assume three times. Modus ponens twice: first with $P$, then with $Q$.",
      proof: [assume(""), assume("a"), assume("aa"), mp("aaa", 0, 2), mp("aaa", 0, 1)],
    },
    {
      id: "pdist", takes: 2, world: "prop", name: "Distributing an assumption", pay: 5, goal: "(P->(Q->R))->((P->Q)->(P->R))",
      intro: "The last one for implication: $P$ gets used twice, and a rule uses up what it is fed. Pin it first (⚲ on the block, free): a pinned block is never used up.",
      hint: "Assume three times and pin $P$. Use $P$ on both implications, then combine what comes out.",
      proof: [assume(""), assume("a"), assume("aa"), dup("aaa", 2), mp("aaa", 0, 2), mp("aaa", 1, 2), mp("aaa", 0, 1)],
    },

    /* ---- logic: ¬, ∨, ∧, ⊤ are definitions in terms of → and ⊥; one classical axiom, ¬¬P → P (airetho) ---- */
    {
      id: "lnn", world: "logic", after: ["pchain"], name: "Double negation in", pay: 2, goal: "P->((P->false)->false)",
      intro: "$\\bot$ is the statement that is simply false, and $\\lnot P$, \"not $P$\", is short for $P \\to \\bot$. So this says $P \\to \\lnot\\lnot P$. Nothing new is needed: $\\bot$ is a statement like any other.",
      hint: "Assume twice. What you hold fits Modus ponens.",
      proof: [assume(""), assume("a"), mp("aa", 1, 0)],
      short: { hint: "stamping <i>Modus ponens</i> with $\\bot$ in it and swapping its assumptions", proof: [make("", "mp", { P: "P", Q: "false" }), rule("", 0, "pswap")] },
    },
    {
      id: "lefq", world: "logic", name: "From false, anything", pay: 3, needs: ["dne"], goal: "false->P",
      intro: "The other direction, $\\lnot\\lnot P \\to P$, can't be crafted from implication alone. It is the one axiom of classical logic, and it is on your floor now: <b>Double negation</b>. First use: once you hold $\\bot$, you can craft anything.",
      hint: "Assume. <i>Weakening</i> turns $\\bot$ into $\\lnot P \\to \\bot$, which is $\\lnot\\lnot P$. Then Double negation.",
      proof: [assume(""), rule("a", 0, "pk", [], { Q: "P->false" }), rule("a", 0, "dne")],
    },
    {
      id: "lcp", takes: 1, world: "logic", name: "Contrapositive", pay: 3, goal: "(P->Q)->((Q->false)->(P->false))",
      intro: "If $P$ gives $Q$, then not $Q$ gives not $P$. Once crafted it is a rule: it turns a block $P \\to Q$ into $\\lnot Q \\to \\lnot P$.",
      hint: "Assume twice: you hold $P \\to Q$ and $\\lnot Q$, which is $Q \\to \\bot$, and the goal is $P \\to \\bot$. One of your Implication theorems joins the two.",
      proof: [assume(""), assume("a"), rule("aa", 0, "pchain", [1])],
      short: { hint: "stamping a theorem from Implication with $\\bot$ in one of its slots", proof: [make("", "pchain", { P: "P", Q: "Q", R: "false" })] },
    },
    {
      id: "le", world: "logic", name: "Or: from the left", pay: 3, goal: "P->P|Q",
      intro: "$P \\lor Q$ is short for $\\lnot P \\to Q$: if it isn't $P$, it's $Q$. A block or goal with $\\lor$ behaves like its definition wherever an implication is wanted, so Assume works on $P \\lor Q$ straight away. The other way round needs unfolding: tap a part of a block with the Scanner (or open <i>Unfold</i>) to fold or unfold a definition, for free.",
      hint: "Assume twice: you hold $P$ and $\\lnot P$. That's $\\bot$, and $\\bot$ gives anything.",
      proof: [assume(""), assume("a"), mp("aa", 1, 0), rule("aa", 0, "lefq", [], { P: "Q" })],
    },
    {
      id: "lre", world: "logic", name: "Or: from the right", pay: 2, goal: "Q->P|Q",
      intro: "The other half.",
      hint: "Assume twice: you hold $Q$, and the goal is $Q$.",
      proof: [assume(""), assume("a")],
      short: { hint: "unfolding the goal and stamping a theorem you already have", proof: [make("", "pk", { P: "Q", Q: "P->false" })] },
    },
    {
      id: "landi", takes: 2, world: "logic", name: "And: make", pay: 3, goal: "P->(Q->P&Q)",
      intro: "$P \\land Q$ is short for $\\lnot(P \\to \\lnot Q)$: it is not the case that $P$ rules out $Q$. As with $\\lor$, Assume sees through it.",
      hint: "Assume three times: you hold $P$, $Q$ and $P \\to \\lnot Q$. Modus ponens twice.",
      proof: [assume(""), assume("a"), assume("aa"), mp("aaa", 2, 0), mp("aaa", 1, 0)],
    },
    {
      id: "landl", world: "logic", name: "And: left", pay: 4, needs: ["apply"], goal: "P&Q->P",
      intro: "Taking $\\land$ apart is harder: it needs working backwards. A new machine does that, the tactic <b>Apply</b>: when the goal is $Q$, a block $P \\to Q$ (or a rule that concludes $Q$) turns the goal into $P$. Tap the block with Apply open, or drag it onto the goal. Double negation applied to the goal $P$ leaves $\\lnot\\lnot P$.",
      hint: "Assume. Apply Double negation, Assume $\\lnot P$, then apply $P \\land Q$ to the goal $\\bot$: it leaves $P \\to \\lnot Q$. Assume twice more.",
      proof: [assume(""), applyR("a", "dne"), assume("a1"), applyB("a1a", 0), assume("a1a1"), assume("a1a1a"), mp("a1a1aa", 0, 1)],
    },
    {
      id: "landr", world: "logic", name: "And: right", pay: 3, goal: "P&Q->Q",
      intro: "The same trick for the right half.",
      hint: "Assume, apply Double negation, assume $\\lnot Q$, apply $P \\land Q$, assume.",
      proof: [assume(""), applyR("a", "dne"), assume("a1"), applyB("a1a", 0), assume("a1a1")],
    },
    {
      id: "lore", world: "logic", name: "Or: by cases", pay: 5, needs: ["byc"], goal: "(P->R)->((Q->R)->(P|Q->R))",
      intro: "If $P$ gives $R$ and $Q$ gives $R$, then $P \\lor Q$ gives $R$. There is a new machine for it: <b>Contradiction</b>. Applying Double negation and then assuming $\\lnot P$ is what you did in both $\\land$ proofs. That is proof by contradiction, and the tactic does it in one step: on a goal $P$ you get a workshop that holds $\\lnot P$, with the goal $\\bot$.",
      hint: "Assume three times, then Contradiction: you hold $\\lnot R$ and the goal is $\\bot$. Pin $\\lnot R$ so that it isn't used up, then work backwards: $\\lnot R$, then $Q \\to R$, then $P \\lor Q$ leave the goal $\\lnot P$.",
      proof: [assume(""), assume("a"), assume("aa"), byc("aaa"), dup("aaax", 3), applyB("aaax", 3), applyB("aaax1", 1), applyB("aaax11", 1), assume("aaax111"), mp("aaax111a", 0, 2), mp("aaax111a", 1, 0)],
    },
    {
      id: "la", world: "logic", name: "And commutes", pay: 3, needs: ["cases"], goal: "P&Q->Q&P",
      intro: "You have earned the familiar way of using $\\land$ and $\\lor$. A new machine: <b>Cases</b> takes a block apart. A block $P \\land Q$ becomes the two blocks $P$ and $Q$ (that is <i>And: left</i> and <i>And: right</i> in one move). A block $P \\lor Q$ splits the workshop in two, one where you hold $P$ and one where you hold $Q$, with the same goal in both (that is <i>Or: by cases</i>).",
      hint: "Assume, take the assumption apart with Cases, and feed $Q$ and $P$ to <i>And: make</i>, in that order.",
      proof: [assume(""), cases("a", 0), rule("a", 1, "landi", [0])],
    },
    {
      id: "lc", takes: 1, world: "logic", name: "Currying", pay: 3, goal: "(P&Q->R)->(P->(Q->R))",
      intro: "A machine that wants $P \\land Q$ can be fed $P$ and $Q$ one at a time.",
      hint: "Assume three times. Build $P \\land Q$, then modus ponens.",
      proof: [assume(""), assume("a"), assume("aa"), rule("aaa", 1, "landi", [2]), mp("aaa", 0, 1)],
    },
    {
      id: "lu", takes: 1, world: "logic", name: "Uncurrying", pay: 4, goal: "(P->(Q->R))->(P&Q->R)",
      intro: "And the other way round.",
      hint: "Assume twice. Take $P \\land Q$ apart, then modus ponens twice.",
      proof: [assume(""), assume("a"), cases("aa", 1), mp("aa", 0, 1), mp("aa", 0, 1)],
    },
    {
      id: "lo", world: "logic", name: "Or commutes", pay: 4, goal: "P|Q->Q|P",
      intro: "The first craft by cases: whichever of $P$ and $Q$ you hold, you can make $Q \\lor P$.",
      hint: "Assume, then Cases on $P \\lor Q$. In each workshop one of the two <i>Or</i> machines finishes; it has to be told the other side.",
      proof: [assume(""), cases("a", 0), rule("ap", 0, "lre", [], { P: "Q" }), rule("aq", 0, "le", [], { Q: "P" })],
    },
    {
      id: "lt", world: "logic", name: "True can be dropped", pay: 2, goal: "(true->P)->P",
      intro: "$\\top$, the statement that is simply true, is short for $\\bot \\to \\bot$.",
      hint: "Assume. Make $\\top$: it is <i>Identity</i> stamped with $\\bot$, folded with <i>Unfold</i>. Then modus ponens.",
      proof: [assume(""), make("a", "pid", { P: "false" }), { op: "unfold", at: "a", b: 1, path: [], as: "⊤" }, mp("a", 0, 1)],
    },
    {
      id: "lk", takes: 1, world: "logic", name: "Modus tollens", pay: 4, goal: "(P->Q)&(Q->false)->(P->false)",
      intro: "If $P$ implies $Q$ and $Q$ is false, then $P$ is false.",
      hint: "Assume and take the $\\land$ apart. The goal $\\lnot P$ is an implication too: assume $P$, then modus ponens twice.",
      proof: [assume(""), cases("a", 0), assume("a"), mp("aa", 0, 2), mp("aa", 1, 0)],
      short: { hint: "stamping <i>Chain</i> and working backwards with <i>Uncurrying</i>", proof: [make("", "pchain", { P: "P", Q: "Q", R: "false" }), applyR("", "lu")] },
    },
    {
      id: "lem", world: "logic", name: "Excluded middle", pay: 2, goal: "P|(P->false)",
      intro: "$P$ or not $P$: the famous one. Unfold it before you start.",
      curious: "Why is this so easy, when excluded middle is supposed to be the classical axiom? Because the classical part is in our definition of $\\lor$. In intuitionistic logic $P \\lor Q$ is a connective of its own: a proof of it is a proof of $P$ or a proof of $Q$, and $P \\lor \\lnot P$ can't be proved. Our $P \\lor Q$ means $\\lnot P \\to Q$, which intuitionistically is weaker (it follows from the real $\\lor$, not the other way round). Unfolded, excluded middle is just $\\lnot P \\to \\lnot P$, an Identity. The price was paid earlier: <i>Or: by cases</i>, the rule that makes $\\lor$ behave like an or, needed Double negation.",
      hint: "What does $P \\lor \\lnot P$ stand for?",
      proof: [assume("")],
    },
    {
      id: "lpeirce", world: "logic", name: "Peirce's law", pay: 5, goal: "((P->Q)->P)->P",
      intro: "A law with no $\\lnot$ in it that still needs the classical axiom.",
      hint: "Assume, then Contradiction: you hold $\\lnot P$ and the goal is $\\bot$. Pin $\\lnot P$ so that it isn't used up. Apply $\\lnot P$, then the assumption: the goal becomes $P \\to Q$.",
      proof: [assume(""), byc("a"), dup("ax", 1), applyB("ax", 1), applyB("ax1", 0), assume("ax11"), mp("ax11a", 0, 1), rule("ax11a", 0, "lefq", [], { P: "Q" })],
      short: { pin: true, hint: "chaining $\\lnot P$ with a stamp instead of assuming $P$", proof: [assume(""), byc("a"), { op: "pin", at: "ax", b: 1 }, applyB("ax", 1), applyB("ax1", 0), make("ax11", "lefq", { P: "Q" }), rule("ax11", 0, "pchain", [1])] },
    },

    /* ---- equivalence (airetho): A ↔ B is (A → B) ∧ (B → A), and a proved ↔ rewrites statements the way an equation
       rewrites numbers. The laws of logic, most of them crafted by rewriting instead of by assuming. ---- */
    {
      id: "ir", world: "iff", after: ["lo"], name: "If and only if", pay: 2, goal: "P<->P", guide: true,
      intro: "$P \\leftrightarrow Q$, \"$P$ if and only if $Q$\", is short for $(P \\to Q) \\land (Q \\to P)$: each gives the other. The $\\land$ machines see through it, so a $\\leftrightarrow$ is crafted like an $\\land$: one workshop for each direction. Once crafted, a $\\leftrightarrow$ is a machine with a lever, like an equation: it rewrites any part of a block that reads like one side into the other. This first one, $P \\leftrightarrow P$, is the refl of statements: stamp it with any statement to start from.",
      hint: "Each direction is $P \\to P$, and you have a theorem that says exactly that. A block made before a workshop splits comes along into every part.",
      proof: [make("", "pid", { P: "P" }), applyR("", "landi")],
    },
    {
      id: "idn", world: "iff", name: "Double negation", pay: 2, goal: "not not P<->P",
      intro: "Double negation as a machine with a lever: it adds or removes $\\lnot\\lnot$ anywhere inside a block.",
      hint: "You have each direction already, as two separate machines: stamp each and join them.",
      amog: "Each direction is a machine you already have. Stamping them is shorter than any workshop.",
      proof: both("dne", { P: "P" }, { P: "P" }).map((st, k) => (k === 1 ? { ...st, m: "lnn" } : st)),
    },
    {
      id: "idm", world: "iff", name: "De Morgan: not or", pay: 3, goal: "not (P|Q)<->not P&not Q",
      intro: "Now the new way of crafting: start from a block that says a statement is equivalent to itself, then rewrite one side until it is the goal. Unfolding is free, so the only real step is one rewrite.",
      hint: "Start from a block that says $\\lnot(P \\lor Q)$ is equivalent to itself, and try unfolding the and/or statements. Written out, how do the two sides of the goal differ?",
      amog: "Start from a block that says one side is equivalent to itself, and change only that side. Unfolded, the two sides differ by a single double negation.",
      proof: [make("", "ir", { P: "not (P|Q)" }), unf("", [1, 0]), rw("", [1, 0, 1], "idn", "rl")],
    },
    {
      id: "idm2", world: "iff", name: "De Morgan: not and", pay: 3, goal: "not (P&Q)<->not P|not Q",
      intro: "The other De Morgan law, the same way.",
      hint: "The same idea as the first De Morgan law: unfold the $\\land$ and compare with the $\\lor$ written out.",
      amog: "As for the first De Morgan law. Unfolded, the two sides differ only in where one double negation sits: take it away in one place and put it in another.",
      proof: [make("", "ir", { P: "not (P&Q)" }), unf("", [1, 0]), rw("", [1], "idn"), rw("", [1, 0], "idn", "rl")],
    },
    {
      id: "iac", world: "iff", name: "And commutes", pay: 2, goal: "P&Q<->Q&P",
      intro: "<i>And commutes</i> is an implication, so it only works on a whole block. As a $\\leftrightarrow$ it swaps an $\\land$ anywhere inside one.",
      hint: "Each direction is a theorem you have, with the letters the other way round.",
      amog: "No workshop is needed: each direction can be stamped.",
      proof: both("la", { P: "P", Q: "Q" }, { P: "Q", Q: "P" }),
    },
    {
      id: "ioc", world: "iff", name: "Or commutes", pay: 2, goal: "P|Q<->Q|P",
      intro: "And the same for $\\lor$.",
      hint: "As for $\\land$.",
      amog: "No workshop is needed: each direction can be stamped.",
      proof: both("lo", { P: "P", Q: "Q" }, { P: "Q", Q: "P" }),
    },
    {
      id: "isym", any: true, world: "iff", name: "Symmetry", pay: 2, goal: "a=b<->b=a",
      intro: "Equations are statements too, so a $\\leftrightarrow$ can be about them. <i>Symmetry</i> turns a whole block round; this one turns an equation round anywhere inside a block.",
      hint: "Each direction is a theorem from Equality.",
      proof: [...both("sym", { a: "a", b: "b" }, { a: "b", b: "a" })],
    },
    {
      id: "icur", world: "iff", name: "Currying", pay: 2, goal: "(P&Q->R)<->(P->(Q->R))",
      intro: "The machine that moves an $\\land$ in and out of an implication.",
      hint: "Two theorems you have are the two directions.",
      amog: "Two theorems you have are the two directions. No workshop is needed.",
      proof: both("lc", { P: "P", Q: "Q", R: "R" }, { P: "P", Q: "Q", R: "R" }).map((st, k) => (k === 1 ? { ...st, m: "lu" } : st)),
    },
    {
      id: "iaa", world: "iff", name: "And associates", pay: 4, goal: "(P&Q)&R<->P&(Q&R)",
      intro: "Brackets in a chain of $\\land$ don't matter.",
      hint: "Apply <i>And: make</i> for the two directions and Assume in each. Cases twice gives you $P$, $Q$ and $R$ as three blocks; <i>And: make</i> twice builds the other bracketing.",
      proof: [applyR("", "landi"),
        assume("1"), cases("1a", 0), cases("1a", 0), rule("1a", 1, "landi", [2]), rule("1a", 0, "landi", [1]),
        assume("2"), cases("2a", 0), cases("2a", 1), rule("2a", 0, "landi", [1]), rule("2a", 0, "landi", [1])],
      short: { hint: "unfolding the outer $\\land$ on one side and currying inside it", proof: [make("", "ir", { P: "(P&Q)&R" }), unf("", [1]), rw("", [1, 0], "icur"), rw("", [1, 0, 1], "icur", "rl")] },
    },
    {
      id: "ioa", world: "iff", name: "Or associates", pay: 4, goal: "(P|Q)|R<->P|(Q|R)",
      intro: "The same for $\\lor$, and shorter than it looks.",
      hint: "Stamp <i>If and only if</i> and unfold the outer $\\lor$ on one side. Unfolded, the two sides are a De Morgan law and a currying apart.",
      amog: "Unfold only the outer $\\lor$ on one side and leave the inner one folded. Two machines you have each do one step from there.",
      proof: [make("", "ir", { P: "(P|Q)|R" }), unf("", [1]), rw("", [1, 0], "idm"), rw("", [1], "icur")],
    },
    {
      id: "iof", world: "iff", name: "Or with false", pay: 2, goal: "P|false<->P",
      intro: "The simplification laws: $\\bot$ does nothing to an $\\lor$.",
      hint: "Unfold $P \\lor \\bot$ in your head. What is it short for?",
      amog: "After unfolding, find a way to stamp the conclusion.",
      proof: [make("", "idn", { P: "P" })],
    },
    {
      id: "iat", world: "iff", name: "And with true", pay: 3, goal: "P&true<->P",
      intro: "And $\\top$ does nothing to an $\\land$.",
      hint: "Unfold $P \\land \\top$ all the way, the $\\top$ too. What is $\\lnot\\top$ short for?",
      amog: "Written out, the goal is one double negation away from a theorem you can stamp.",
      proof: [make("", "idn", { P: "P" }), rw("", [0, 0, 1], "idn", "rl")],
    },
    {
      id: "iotr", world: "iff", name: "Or with true", pay: 3, goal: "P|true<->true",
      intro: "More simplification laws. $\\top$ swallows an $\\lor$: once one side is true, so is the whole.",
      hint: "Apply <i>And: make</i> for the two directions. One way, the goal is $\\top$ in the end: Assume reads it as $\\bot \\to \\bot$. The other way, an <i>Or</i> machine puts $\\top$ into an $\\lor$.",
      proof: [applyR("", "landi"), assume("1"), assume("1a"), assume("2"), rule("2a", 0, "lre", [], { P: "P" })],
    },
    {
      id: "iafl", world: "iff", name: "And with false", pay: 3, goal: "P&false<->false",
      intro: "And $\\bot$ swallows an $\\land$.",
      hint: "Apply <i>And: make</i>. One way, take the $\\land$ apart with Cases. The other way, $\\bot$ gives anything.",
      proof: [applyR("", "landi"), assume("1"), cases("1a", 0), make("2", "lefq", { P: "P&false" })],
    },
    {
      id: "ioid", world: "iff", name: "Or with itself", pay: 3, goal: "P|P<->P",
      intro: "Saying the same thing twice with an $\\lor$ says it once.",
      hint: "Apply <i>And: make</i>. One way, Cases on $P \\lor P$: both cases hold what you need. The other way, <i>Or: from the left</i>.",
      proof: [applyR("", "landi"), assume("1"), cases("1a", 0), assume("2"), rule("2a", 0, "le", [], { Q: "P" })],
      short: { pin: true, hint: "unfolding $P \\lor P$ in your head and stamping a law you know from Logic", proof: [applyR("", "landi"), make("1", "lpeirce", { P: "P", Q: "false" }), make("2", "le", { P: "P", Q: "P" })] },
    },
    {
      id: "iaid", world: "iff", name: "And with itself", pay: 3, goal: "P&P<->P",
      intro: "And the same for $\\land$.",
      hint: "Apply <i>And: make</i>. One way is Cases. The other way, the goal $P \\land P$ can be worked backwards too.",
      proof: [applyR("", "landi"), assume("1"), cases("1a", 0), assume("2"), applyR("2a", "landi")],
      short: { pin: true, hint: "stamping one of the two directions", proof: [applyR("", "landi"), make("1", "landl", { P: "P", Q: "P" }), assume("2"), applyR("2a", "landi")] },
    },
    {
      id: "idist", world: "iff", name: "Distributivity", pay: 6, goal: "P&(Q|R)<->(P&Q)|(P&R)",
      intro: "The law that ties $\\land$ to $\\lor$, and the longest craft in logic.",
      hint: "Apply <i>And: make</i> for the two directions and Assume in each. Left to right: take $P \\land (Q \\lor R)$ apart, then the $\\lor$; in each case make the $\\land$ you can and put it into an $\\lor$ with <i>Or: from the left</i> or <i>from the right</i>. Right to left: take the $\\lor$ apart first, then the $\\land$ in each case.",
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
      id: "qa", world: "quant", after: ["idn", "zadd"], name: "For every number", pay: 3, needs: ["fix"], goal: "forall a. a+0=a", guide: true,
      intro: "$\\forall a$ reads \"for every number $a$\". Every theorem about numbers so far was secretly for every $a$; now the block says so, and the $a$ belongs to the $\\forall$: nothing outside it is called $a$. To craft a $\\forall$ there is a new machine, <b>Fix</b>. It opens a workshop about one number, fixed but arbitrary: nothing is known about it, so whatever you craft for it holds for all of them. Once crafted, a theorem $\\forall a.\\ \\ldots$ works like the others, for any $a$ you stamp it with, so from here on a goal about any number just says $a$. The $\\forall$ stays where it matters: inside something, as in $(\\forall a.\\ \\ldots) \\to \\ldots$",
      hint: "Run Fix. In the workshop the goal is $a+0 = a$ about one number $a$, and you have had a machine for that since quest 1.",
      proof: [fix(""), refl("f", "a+0"), rw("f", [1], "add0")],
    },
    {
      id: "qs", world: "quant", name: "A right identity is zero", pay: 3, needs: ["spec"], goal: "(forall a. a+b=a)->b=0", guide: true,
      intro: "The other direction: using a $\\forall$ you hold. <b>Specialise</b> turns a block $\\forall a.\\ \\ldots$ into the same statement about one number of your choice. Here $b$ leaves every number alone when added to it; which number should you ask it about?",
      hint: "Assume. Specialise the assumption to $0$: it says $0+b = 0$, and <i>Zero on the left</i> turns $0+b$ into $b$.",
      proof: [assume(""), spec("a", 0, "0"), rw("a", [0], "zadd")],
    },
    {
      id: "qsw", any: true, world: "quant", name: "The order of ∀", pay: 4, goal: "(forall a. forall b. R(a,b))->forall b. forall a. R(a,b)",
      intro: "$R(a, b)$ is a predicate: some statement about $a$ and $b$, you are not told which. Like $P$ and $Q$ in Implication it stands for anything, and what you craft with it becomes a machine for every statement of that shape.",
      hint: "Assume, then Fix twice: the goal is $R(a, b)$ for two fixed numbers. Specialise the assumption to $a$, then to $b$.",
      proof: [assume(""), fix("a"), fix("af"), spec("aff", 0, "a"), spec("aff", 0, "b")],
    },
    {
      id: "qand", any: true, world: "quant", name: "∀ and ∧", pay: 4, goal: "(forall a. P(a)&Q(a))->(forall a. P(a))&(forall a. Q(a))",
      intro: "A $\\forall$ over an $\\land$ splits in two. Everything from Logic works on quantified blocks: they are statements like any other.",
      hint: "Assume, then Apply <i>And: make</i> for the two halves. In each: Fix, Specialise the assumption to the fixed number, and take the $\\land$ apart with Cases.",
      proof: [assume(""), applyR("a", "landi"), fix("a1"), spec("a1f", 0, "a"), cases("a1f", 0), fix("a2"), spec("a2f", 0, "a"), cases("a2f", 0)],
    },
    {
      id: "qex", world: "quant", name: "There is one", pay: 4, goal: "exists a. a+a=a",
      intro: "$\\exists a$ reads \"there is a number $a$\". It is a definition, just as $\\lor$ is. $\\exists a.\\ A$ is short for $\\lnot \\forall a.\\ \\lnot A$, \"not every number fails\". So Assume works on it: you hold that every number fails, and the goal is $\\bot$. Find one that doesn't.",
      hint: "Assume. Specialise what you hold to $0$: it says $\\lnot(0+0 = 0)$. Craft $0+0 = 0$ and feed both to modus ponens.",
      proof: [assume(""), spec("a", 0, "0"), refl("a", "0+0"), { ...rw("a", [1], "add0"), b: 1 }, mp("a", 0, 1)],
    },
    {
      id: "qw", world: "quant", name: "Every number has a next one", pay: 3, needs: ["witness"], goal: "exists b. b=S(a)",
      intro: "That was the long way. A new machine: <b>Witness</b>. On a goal $\\exists b.\\ \\ldots$ you name the number, and the goal becomes the statement about it. (The $a$ here is any number, as in every quest before <i>For every number</i>: no $\\forall$ needed.)",
      hint: "Give $S(a)$ as the witness. What is left is refl.",
      proof: [witness("", "S(a)"), refl("w", "S(a)")],
    },
    {
      id: "qzs", world: "quant", name: "Zero or a successor", pay: 5, goal: "a=0|exists b. a=S(b)",
      intro: "Every number is $0$ or comes after another. As a machine it works for any $a$: stamp it with the number you want, no Specialise needed.",
      hint: "Induct on $a$ (oddly, the step never needs its hypothesis). Base: $0 = 0$, put into an $\\lor$ from the left. Step: Apply <i>Or: from the right</i> to the goal, so that what is left is $\\exists b.\\ S(a) = S(b)$, and give $a$ as the witness.",
      proof: [induct("a"), refl("b", "0"), rule("b", 0, "le", [], { Q: "exists b. 0=S(b)" }), applyR("s", "lre"), witness("s1", "a"), refl("s1w", "S(a)")],
    },
    {
      id: "qo", any: true, world: "quant", name: "Whoever it is", pay: 4, needs: ["obtain"], goal: "(exists a. P(a))->exists a. P(a)|Q(a)",
      intro: "Using an $\\exists$ you hold: you know some number does it, but not which. A new machine: <b>Take a witness</b> gives that number a name. You get a workshop that holds the statement about it, and nothing else is known about that number.",
      hint: "Assume, take a witness from the assumption, and give the same number as the witness for the goal. <i>Or: from the left</i> finishes.",
      proof: [assume(""), obtain("a", 0), witness("ao", "a"), rule("aow", 0, "le", [], { Q: "Q(a)" })],
    },
    {
      id: "qdm", any: true, world: "quant", name: "Not all", pay: 4, goal: "not (forall a. P(a))<->exists a. not P(a)",
      intro: "De Morgan for quantifiers: \"not all are $P$\" is \"one is not $P$\". Equivalences rewrite inside a $\\forall$ too.",
      hint: "Write out $\\exists a.\\ \\lnot P(a)$ with its definition and compare it with the left side. They differ by a double negation.",
      amog: "Stamp <i>If and only if</i> and change one side. Unfolded, $\\exists$ and $\\lnot\\forall$ differ by one double negation under the $\\forall$.",
      proof: [make("", "ir", { P: "not forall a. P(a)" }), rw("", [1, 0, 0], "idn", "rl")],
    },
    {
      id: "qen", any: true, world: "quant", name: "None", pay: 3, goal: "not (exists a. P(a))<->forall a. not P(a)",
      intro: "And the other one: \"there is no $P$\" is \"every one is not $P$\".",
      hint: "Written out, $\\lnot \\exists a.\\ P(a)$ is $\\lnot\\lnot \\forall a.\\ \\lnot P(a)$. You have a machine that says exactly this.",
      proof: [make("", "idn", { P: "forall a. not P(a)" })],
    },

    /* ---- sets (airetho, #33): elements and sets are the two kinds of thing, an element has no properties but which
       sets it is in, x ∈ A is the only basic statement, and ⊆, ∪, ∩, ∖, ∉ are definitions that unfold into logic.
       Two axioms: nothing is in ∅ (airetho), and Extensionality. Written for the pin rules directly. ---- */
    {
      id: "sref", world: "set", after: ["qand"], name: "Inside itself", pay: 2, goal: "A subset A", guide: true, pin: true,
      intro: "A new world with two new kinds of thing. Small letters are <b>elements</b> now and capitals are <b>sets</b>, and an element has no properties except which sets it is in: $x \\in A$, \"$x$ is in $A$\", is the only basic statement. Everything else is a definition, starting with $A \\subseteq B$, \"$A$ is inside $B$\", which is short for $\\forall x.\\ x \\in A \\to x \\in B$. Fix reads a $\\subseteq$ as that $\\forall$.",
      hint: "Run Fix: the goal becomes $x \\in A \\to x \\in A$ about one element $x$. Then Assume.",
      proof: [fix(""), assume("f")],
    },
    {
      id: "sunl", world: "set", name: "Into a union", pay: 3, goal: "A subset A cup B", pin: true,
      intro: "$x \\in A \\cup B$ is short for $x \\in A \\lor x \\in B$: the union holds what is in either set. Machines about $\\lor$ read it that way without being asked, and so do the goal's <i>left</i> and <i>right</i> buttons.",
      hint: "Fix and Assume. The goal $x \\in A \\cup B$ is an $\\lor$: Apply <i>Or: from the left</i> (or press <i>left</i> on the goal), and what is left is what you hold.",
      proof: [fix(""), assume("f"), applyR("fa", "le")],
    },
    {
      id: "sinl", world: "set", name: "Out of an intersection", pay: 3, goal: "A cap B subset A", pin: true,
      intro: "$x \\in A \\cap B$ is short for $x \\in A \\land x \\in B$. Cases takes it apart like any $\\land$.",
      hint: "Fix, Assume, and take $x \\in A \\cap B$ apart with Cases.",
      proof: [fix(""), assume("f"), cases("fa", 0)],
    },
    {
      id: "enone", world: "set", name: "Nothing in the empty set", pay: 2, goal: "x in empty -> false", pin: true,
      intro: "$\\emptyset$, the empty set, is short for $\\lbrace x \\mid \\bot \\rbrace$: the elements for which false holds. So $x \\in \\emptyset$ is short for $\\bot$, and that is why nothing is in it.",
      hint: "Assume. Unfold what you hold.",
      proof: [assume("")],
    },
    {
      id: "sempty", world: "set", name: "Nothing is inside everything", pay: 3, goal: "empty subset A", pin: true,
      intro: "The empty set is inside every set, because there is nothing in it to check. <b>Nothing in the empty set</b> is a rule now: it takes $x \\in \\emptyset$ and gives $\\bot$.",
      hint: "Fix and Assume. <i>Nothing in the empty set</i> turns the $x \\in \\emptyset$ you hold into $\\bot$, and <i>From false, anything</i> takes it.",
      proof: [fix(""), assume("f"), rule("fa", 0, "enone"), rule("fa", 0, "lefq", [], { P: "x in A" })],
    },
    {
      id: "strans", takes: 2, world: "set", name: "⊆ is transitive", pay: 4, goal: "A subset B -> (B subset C -> A subset C)", pin: true,
      intro: "Specialise reads a $\\subseteq$ you hold as its $\\forall$ too: ask $A \\subseteq B$ about an element and it says $x \\in A \\to x \\in B$, a block that is a rule.",
      hint: "Assume twice, then Fix and Assume once more: you hold $x \\in A$. Specialise both assumptions to $x$, and use them one after the other, as rules.",
      proof: [assume(""), assume("a"), fix("aa"), assume("aaf"), spec("aafa", 0, "x"), spec("aafa", 1, "x"), rule("aafa", 2, "b0"), rule("aafa", 2, "b1")],
    },
    {
      id: "sucomm", world: "set", name: "Unions commute", pay: 4, needs: ["ext"], goal: "A cup B = B cup A", guide: true, pin: true,
      intro: "When are two sets equal? When they have the same elements. That is the one axiom of this world, <b>Extensionality</b>: $(\\forall x.\\ x \\in A \\leftrightarrow x \\in B) \\to A = B$, and nothing else crafts an equation between sets. Working backwards with it turns the goal into a statement about elements, and from there it is logic.",
      hint: "Apply <i>Extensionality</i>, then Fix. The goal is $x \\in A \\cup B \\leftrightarrow x \\in B \\cup A$, which is <i>Or commutes</i> for $x \\in A$ and $x \\in B$: stamp it.",
      proof: [applyR("", "ext"), fix("1"), make("1f", "ioc", { P: "x in A", Q: "x in B" })],
    },
    {
      id: "sidem", world: "set", name: "Union with itself", pay: 5, goal: "A cup A = A", pin: true,
      intro: "Not every law of sets is a law of logic you already have. Here the $\\leftrightarrow$ is crafted by hand.",
      hint: "Apply <i>Extensionality</i> and Fix, then <i>split</i> the $\\leftrightarrow$ into its two implications. Left to right: Assume, and Cases on the $\\lor$. Right to left: Assume, and choose a side.",
      proof: [applyR("", "ext"), fix("1"), applyR("1f", "landi"), assume("1f1"), cases("1f1a", 0), assume("1f2"), applyR("1f2a", "le")],
    },
    {
      id: "sdist", world: "set", name: "∩ over ∪", pay: 3, goal: "A cap (B cup C) = (A cap B) cup (A cap C)", pin: true,
      intro: "Every law of logic is a law of sets: $\\cap$ is $\\land$ and $\\cup$ is $\\lor$, one element at a time.",
      hint: "Apply <i>Extensionality</i> and Fix. What is left is <i>Distributivity</i> from Equivalence, for $x \\in A$, $x \\in B$ and $x \\in C$: stamp it.",
      proof: [applyR("", "ext"), fix("1"), make("1f", "idist", { P: "x in A", Q: "x in B", R: "x in C" })],
    },
    {
      id: "sdm", world: "set", name: "Taking away a union", pay: 5, goal: "A minus (B cup C) = (A minus B) minus C", pin: true,
      intro: "$x \\in A \\setminus B$ is short for $x \\in A \\land x \\notin B$: what is in $A$ and not in $B$. And $x \\notin B$ is short for $\\lnot(x \\in B)$, so a definition can unfold into another one. Taking $B$ and $C$ away together is taking away $B$, then $C$.",
      hint: "Apply <i>Extensionality</i> and Fix. Unfold the left side of the goal: <i>De Morgan: not or</i> turns $x \\notin B \\cup C$, which is $\\lnot(x \\in B \\cup C)$, into $\\lnot(x \\in B) \\land \\lnot(x \\in C)$, and <i>And associates</i> regroups the right side. Then both sides read the same, and <i>If and only if</i> closes it.",
      proof: [applyR("", "ext"), fix("1"), unfg("1f", [0]), rwg("1f", [0, 1], "idm"), rwg("1f", [1], "iaa"), make("1f", "ir", { P: "x in A & (not (x in B) & not (x in C))" })],
    },
    {
      id: "snone", world: "set", name: "Only one empty set", pay: 5, goal: "(forall x. x notin A) -> A = empty", pin: true,
      intro: "A set with nothing in it is $\\emptyset$: there is only one empty set.",
      hint: "Assume, Apply <i>Extensionality</i>, Fix, and Specialise what you hold to $x$. Now <i>split</i>. One way is what you hold, since $x \\in \\emptyset$ is short for $\\bot$ and $x \\notin A$ is short for $x \\in A \\to \\bot$. The other way is <i>From false, anything</i>, stamped.",
      proof: [assume(""), applyR("a", "ext"), fix("a1"), spec("a1f", 0, "x"), applyR("a1f", "landi"), make("a1f2", "lefq", { P: "x in A" })],
    },
    {
      id: "santi", takes: 2, world: "set", name: "Inside each other", pay: 5, goal: "A subset B -> (B subset A -> A = B)", pin: true,
      intro: "Two sets inside each other are equal. This is how most equations between sets are proved in practice: one $\\subseteq$ each way.",
      hint: "Assume twice, Apply <i>Extensionality</i>, Fix and <i>split</i>. Each half is one of the assumptions, specialised to $x$.",
      proof: [assume(""), assume("a"), applyR("aa", "ext"), fix("aa1"), applyR("aa1f", "landi"), spec("aa1f1", 0, "x"), spec("aa1f2", 1, "x")],
    },
    {
      id: "scomp", world: "set", name: "Comprehension", pay: 3, goal: "y in {x | P(x)} <-> P(y)", pin: true,
      intro: "$\\lbrace x \\mid P(x) \\rbrace$ is the set of the elements with $P$ (type <code>{x | …}</code>). It is a definition: $y \\in \\lbrace x \\mid P(x) \\rbrace$ is short for $P(y)$. In set theory that is the axiom of comprehension, and with no limits it is Russell's paradox: $\\lbrace x \\mid x \\notin x \\rbrace$. Here $x \\in x$ can't even be written, because elements and sets are different sorts. That is the way of type theory, and there comprehension is safe. So it is not an axiom but a theorem, and a machine: it rewrites a membership into the statement it stands for.",
      hint: "Unfolded, the two sides read the same. Which theorem says a statement is equivalent to itself?",
      proof: [make("", "ir", { P: "y in {x | P(x)}" })],
    },
    {
      id: "sbuild", world: "set", name: "Built from its elements", pay: 3, goal: "{x | x in A} = A", pin: true,
      intro: "Every set is a set-builder: $A$ is the set of the elements of $A$. Two sets are equal when they have the same elements.",
      hint: "Apply <i>Extensionality</i> and Fix. Unfolded, the two sides read the same.",
      proof: [applyR("", "ext"), fix("1"), make("1f", "ir", { P: "y in A" })],
    },

    /* ---- functions (#39, airetho agreed): a function f : X → Y between two types. f(x) is basic, x ↦ t makes a
       function, Inj and Surj are definitions, Function extensionality is the one axiom. id and ∘ come from quests
       that show they exist (airetho), after which id(x) = x and (g ∘ f)(x) = g(f(x)) are machines. Written for the
       pin rules directly. ---- */
    {
      id: "fcong", world: "fun", after: ["sucomm", "qo"], name: "Same in, same out", pay: 2, goal: "x = y -> f(x) = f(y)", types: { f: "X -> Y" }, guide: true, pin: true,
      intro: "A new world, about functions. A function $f : X \\to Y$ takes an element of $X$ and gives an element of $Y$, written $f(x)$. $X$ and $Y$ are <b>types</b>: the strip above the bench says which type each letter has, and a machine only takes a term of the right type, so $f(x)$ is there for an $x$ in $X$ and for nothing else. First, what every function does: the same input gives the same output.",
      hint: "Assume. The block $x = y$ is a machine: use it on the $x$ in $f(x)$.",
      curious: "The arrow in $f : X \\to Y$ and the arrow in $P \\to Q$ are the same arrow. A proof of $P \\to Q$ is a way to turn a proof of $P$ into a proof of $Q$: a function from proofs of $P$ to proofs of $Q$. That is how type theory sees logic, and why types and statements sit so well together here.",
      proof: [assume(""), { op: "rwg", at: "a", path: [0, 1], m: "b0", dir: "lr" }, reflg("a")],
    },
    {
      id: "fexid", world: "fun", name: "A function that does nothing", pay: 2, goal: "exists f. forall x : X. f(x) = x", guide: true, pin: true,
      intro: "To make a function, say what it does to an input: $x \\mapsto t$ (type <code>x |-> t</code>) is the function that sends $x$ to $t$, so $(x \\mapsto t)(a)$ is short for $t$ with $a$ for $x$. Here $\\forall x : X$ says that $x$ ranges over the type $X$. Show that $X$ has a function that does nothing.",
      hint: "Witness: the function that sends $x$ to $x$. Then Fix, and refl reads through the definition.",
      curious: "This is <i>Identity</i>, $P \\to P$, again: a proof of it is the do-nothing function on proofs of $P$. Many theorems of the Implication world build functions the same way: <i>Weakening</i> is $(x, y) \\mapsto x$, <i>Chain</i> is composition, <i>Swapping</i> swaps two inputs (airetho).",
      proof: [witness("", "x |-> x"), fix("w"), reflg("wf")],
    },
    {
      id: "fexcomp", world: "fun", name: "First one, then the other", pay: 2, goal: "exists h. forall x. h(x) = g(f(x))", types: { f: "X -> Y", g: "Y -> Z" }, pin: true,
      intro: "Doing $f$ and then $g$ is a function too. Once you have shown that, it gets a name: the <b>composition</b> $g \\circ f$ (type <code>g circ f</code>), with the machine <i>One after the other</i>, $(g \\circ f)(x) = g(f(x))$. Finishing the last quest gave you $\\mathrm{id}$ in the same way: the machine <i>Doing nothing</i>, $\\mathrm{id}(x) = x$.",
      hint: "The same three steps as before, with a different function as the witness.",
      curious: "This one is <i>Chain</i>, $(P \\to Q) \\to ((Q \\to R) \\to (P \\to R))$, for functions.",
      proof: [witness("", "x |-> g(f(x))"), fix("w"), reflg("wf")],
    },
    {
      id: "fidr", world: "fun", name: "Doing nothing first", pay: 3, needs: ["fext", "fid", "fcomp"], goal: "f circ id = f", types: { f: "X -> Y" }, guide: true, pin: true,
      intro: "Two functions are equal when they give the same output for every input. That is the one axiom of this world, <b>Function extensionality</b>: $(\\forall x.\\ f(x) = g(x)) \\to f = g$. Use it with your two new machines.",
      hint: "Apply <i>Function extensionality</i> and Fix. Then rewrite the goal with <i>One after the other</i> and <i>Doing nothing</i> until both sides read the same.",
      proof: [applyR("", "fext"), fix("1"), rwg("1f", [0], "fcomp"), rwg("1f", [0, 1], "fid"), reflg("1f")],
    },
    {
      id: "fidl", world: "fun", name: "Doing nothing after", pay: 2, goal: "id circ f = f", types: { f: "X -> Y" }, pin: true,
      intro: "And doing nothing after $f$.",
      hint: "As in <i>Doing nothing first</i>, but $\\mathrm{id}$ is on the outside now.",
      proof: [applyR("", "fext"), fix("1"), rwg("1f", [0], "fcomp"), rwg("1f", [0], "fid"), reflg("1f")],
    },
    {
      id: "fassoc", world: "fun", name: "Composing is associative", pay: 3, goal: "h circ (g circ f) = (h circ g) circ f", types: { f: "X -> Y", g: "Y -> Z", h: "Z -> W" }, pin: true,
      intro: "Three functions in a row: $f$, then $g$, then $h$. Which two you join first makes no difference.",
      hint: "Rewrite each side with <i>One after the other</i>, twice, until both read $h(g(f(x)))$.",
      proof: [applyR("", "fext"), fix("1"), rwg("1f", [0], "fcomp"), rwg("1f", [0, 1], "fcomp"), rwg("1f", [1], "fcomp"), rwg("1f", [1], "fcomp"), reflg("1f")],
    },
    {
      id: "finj", takes: 2, world: "fun", name: "Injective after injective", pay: 5, goal: "inj f -> (inj g -> inj (g circ f))", types: { f: "X -> Y", g: "Y -> Z" }, pin: true,
      intro: "$\\operatorname{Inj} f$ says $f$ is <b>injective</b>: different inputs give different outputs. Written out, it is $\\forall x.\\ \\forall y.\\ f(x) = f(y) \\to x = y$. It is a definition, and Fix and Specialise read it as that $\\forall$.",
      hint: "After Assume twice and Fix twice, Specialise both assumptions until they are implications, and join them with <i>Chain</i>.",
      amog: "airetho's route: no third Assume, Chain does the joining.",
      proof: [assume(""), assume("a"), fix("aa"), fix("aaf"), spec("aaff", 1, "f(x)"), spec("aaff", 1, "f(y)"), spec("aaff", 0, "x"), spec("aaff", 0, "y"),
        rule("aaff", 1, "pchain", [0]), rwg("aaff", [0, 0], "fcomp"), rwg("aaff", [0, 1], "fcomp")],
    },
    {
      id: "fsurj", takes: 2, world: "fun", name: "Surjective after surjective", pay: 5, goal: "surj f -> (surj g -> surj (g circ f))", types: { f: "X -> Y", g: "Y -> Z" }, pin: true,
      intro: "$\\operatorname{Surj} f$ says $f$ is <b>surjective</b>: every element of $Y$ is an output. Written out, it is $\\forall y.\\ \\exists x.\\ f(x) = y$.",
      hint: "Assume both and Fix $y$. $\\operatorname{Surj} g$ gives an $x$ that $g$ sends to $y$, and $\\operatorname{Surj} f$ gives a $w$ that $f$ sends to $x$. That $w$ is the witness.",
      proof: [assume(""), assume("a"), fix("aa"), spec("aaf", 1, "y"), obtain("aaf", 1), spec("aafo", 0, "x"), obtain("aafo", 0), witness("aafoo", "w"),
        rwg("aafoow", [0], "fcomp"), { op: "rwg", at: "aafoow", path: [0, 1], m: "b1", dir: "lr" }, { op: "qed", at: "aafoow", b: 0 }],
    },
    {
      id: "finner", takes: 1, world: "fun", name: "The inner one", pay: 4, goal: "inj (g circ f) -> inj f", types: { f: "X -> Y", g: "Y -> Z" }, pin: true,
      intro: "If $g \\circ f$ is injective, the function that comes first, $f$, is injective. The one that comes second need not be.",
      hint: "Fix, Fix, and Assume $f(x) = f(y)$. Specialise $\\operatorname{Inj}(g \\circ f)$ to $x$ and $y$ and work backwards with it. <i>Same in, same out</i> does the rest.",
      amog: "airetho's route: <i>Same in, same out</i> instead of rewriting.",
      proof: [assume(""), fix("a"), fix("af"), assume("aff"), spec("affa", 0, "x"), spec("affa", 0, "y"), applyB("affa", 0),
        rwg("affa1", [0], "fcomp"), rwg("affa1", [1], "fcomp"), rule("affa1", 0, "fcong", [], { f: "g" })],
    },
    {
      id: "fouter", takes: 1, world: "fun", name: "The outer one", pay: 3, goal: "surj (g circ f) -> surj g", types: { f: "X -> Y", g: "Y -> Z" }, pin: true,
      intro: "If $g \\circ f$ is surjective, the function that comes last, $g$, is surjective.",
      hint: "Fix $y$, Specialise $\\operatorname{Surj}(g \\circ f)$ to it and take the witness $x$. Then $f(x)$ is a witness for the goal.",
      proof: [assume(""), fix("a"), spec("af", 0, "y"), obtain("af", 0), witness("afo", "f(x)"), rwg("afow", [0], "fcomp", "rl")],
    },
    {
      id: "fundo", takes: 1, world: "fun", name: "Undoable means injective", pay: 5, needs: ["have"], goal: "g circ f = id -> inj f", types: { f: "X -> Y", g: "Y -> X" }, pin: true,
      intro: "When $g \\circ f = \\mathrm{id}$, $g$ undoes $f$: it is a <b>left inverse</b> of $f$. A function that can be undone is injective, because $g$ has to tell its outputs apart.",
      hint: "$\\mathrm{id}$ is injective. Prove that as a Lemma, then put $g \\circ f$ in place of $\\mathrm{id}$ and use <i>The inner one</i>.",
      amog: "airetho's route, through a lemma.",
      proof: [assume(""), { op: "have", at: "a", s: "inj id" }, fix("al"), fix("alf"), assume("alff"), { op: "rw", at: "alffa", b: 1, path: [0], m: "fid", dir: "lr" }, { op: "rw", at: "alffa", b: 1, path: [1], m: "fid", dir: "lr" },
        { op: "rw", at: "ac", b: 1, path: [0], m: "b0", dir: "rl" }, rule("ac", 1, "finner")],
    },
    {
      id: "fundo2", takes: 1, world: "fun", name: "Undoing is surjective", pay: 3, goal: "g circ f = id -> surj g", types: { f: "X -> Y", g: "Y -> X" }, pin: true,
      intro: "The function that does the undoing is surjective.",
      hint: "Fix $y$. Which input does $g$ send to $y$? Try $f(y)$, and turn $g(f(y))$ into $\\mathrm{id}(y)$.",
      proof: [assume(""), fix("a"), witness("af", "f(y)"), rwg("afw", [0], "fcomp", "rl"), { op: "rwg", at: "afw", path: [0, 0], m: "b0", dir: "lr" }, rwg("afw", [0], "fid"), reflg("afw")],
    },
    {
      id: "finv", takes: 2, world: "fun", name: "Only one inverse", pay: 5, goal: "g circ f = id -> (f circ h = id -> g = h)", types: { f: "X -> Y", g: "Y -> X", h: "Y -> X" }, pin: true,
      intro: "If $g$ undoes $f$ from one side and $h$ from the other, they are the same function. This one needs no Function extensionality: it is algebra with $\\circ$.",
      hint: "Rewrite the $g$ on the left of the goal, one step at a time: $g = g \\circ \\mathrm{id} = g \\circ (f \\circ h) = (g \\circ f) \\circ h = \\mathrm{id} \\circ h = h$. Every step is a theorem you have or a block you hold.",
      proof: [assume(""), assume("a"), { op: "rwg", at: "aa", path: [0], m: "fidr", dir: "rl" }, { op: "rwg", at: "aa", path: [0, 1], m: "b1", dir: "rl" },
        { op: "rwg", at: "aa", path: [0], m: "fassoc", dir: "lr" }, { op: "rwg", at: "aa", path: [0, 0], m: "b0", dir: "lr" }, { op: "rwg", at: "aa", path: [0], m: "fidl", dir: "lr" }, reflg("aa")],
    },
    {
      id: "fcl", takes: 2, world: "fun", name: "Cancelling on the left", pay: 5, goal: "inj f -> (f circ g = f circ h -> g = h)", types: { f: "Y -> Z", g: "X -> Y", h: "X -> Y" }, pin: true,
      intro: "An injective function can be cancelled when it comes last: from $f \\circ g = f \\circ h$, $g = h$.",
      hint: "Apply <i>Function extensionality</i> and Fix. Specialise $\\operatorname{Inj} f$ to $g(x)$ and $h(x)$ and work backwards with it. Turn the goal into $(f \\circ g)(x) = (f \\circ h)(x)$ and use what you hold.",
      proof: [assume(""), assume("a"), applyR("aa", "fext"), fix("aa1"), spec("aa1f", 0, "g(x)"), spec("aa1f", 0, "h(x)"), applyB("aa1f", 0),
        rwg("aa1f1", [0], "fcomp", "rl"), rwg("aa1f1", [1], "fcomp", "rl"), { op: "rwg", at: "aa1f1", path: [0, 0], m: "b0", dir: "lr" }, reflg("aa1f1")],
    },
    {
      id: "fcr", takes: 2, world: "fun", name: "Cancelling on the right", pay: 5, goal: "surj f -> (g circ f = h circ f -> g = h)", types: { f: "X -> Y", g: "Y -> Z", h: "Y -> Z" }, pin: true,
      intro: "A surjective function can be cancelled when it comes first.",
      hint: "Apply <i>Function extensionality</i> and Fix. Every $x$ is $f$ of something: take that witness $w$, write $x$ as $f(w)$ in the goal, turn it into $(g \\circ f)(w) = (h \\circ f)(w)$, and use what you hold.",
      proof: [assume(""), assume("a"), applyR("aa", "fext"), fix("aa1"), spec("aa1f", 0, "x"), obtain("aa1f", 0),
        { op: "rwg", at: "aa1fo", path: [0, 1], m: "b1", dir: "rl" }, { op: "rwg", at: "aa1fo", path: [1, 1], m: "b1", dir: "rl" },
        rwg("aa1fo", [0], "fcomp", "rl"), rwg("aa1fo", [1], "fcomp", "rl"), { op: "rwg", at: "aa1fo", path: [0, 0], m: "b0", dir: "lr" }, reflg("aa1fo")],
    },

    /* ---- images (#39 step 3): f[A] and f⁻¹(B) are definitions, read through membership like ∪ and ∩. Ends with
       Cantor's theorem, which needs a function whose outputs are sets (f : X → Set X). ---- */
    {
      id: "ipre2", world: "img", after: ["fcr"], name: "Pulling back twice", pay: 3, goal: "(g circ f)^-1(C) = f^-1(g^-1(C))", types: { f: "X -> Y", g: "Y -> Z" }, guide: true, pin: true,
      intro: "The <b>preimage</b> $f^{-1}(B)$ (type <code>f^-1(B)</code>) is the set of inputs that $f$ sends into $B$: $x \\in f^{-1}(B)$ is short for $f(x) \\in B$. Pulling back along $g \\circ f$ is pulling back along $g$, then along $f$.",
      hint: "Sets are equal by <i>Extensionality</i>. Fix, unfold the memberships, and make the two sides read the same.",
      proof: [applyR("", "ext"), fix("1"), unfg("1f", [0]), unfg("1f", [1]), unfg("1f", [1]), rwg("1f", [0, 0], "fcomp"), make("1f", "ir", { P: "g(f(x)) in C" })],
    },
    {
      id: "iback", world: "img", name: "There and back", pay: 3, goal: "A subset f^-1(f[A])", types: { f: "X -> Y" }, pin: true,
      intro: "The <b>image</b> $f[A]$ (type <code>f[A]</code>) is the set of outputs of the inputs in $A$: $y \\in f[A]$ is short for $\\exists x.\\ x \\in A \\land f(x) = y$. Push $A$ forward and pull it back, and nothing of $A$ is lost.",
      hint: "Fix, Assume, and unfold the goal until it is an $\\exists$. The witness is the element you fixed.",
      proof: [fix(""), assume("f"), unfg("fa", []), witness("fa", "x"), applyR("faw", "landi"), reflg("faw2")],
    },
    {
      id: "ipush", world: "img", name: "Push or pull", pay: 6, goal: "f[A] subset B <-> A subset f^-1(B)", types: { f: "X -> Y" }, pin: true,
      intro: "Two ways to say the same thing: $f$ sends all of $A$ into $B$.",
      hint: "One direction at a time. Going right, the goal ends up as $f(x) \\in f[A]$, which is the last quest again. Going left, take the witness that $y \\in f[A]$ promises.",
      proof: [applyR("", "landi"),
        assume("1"), { op: "fix", at: "1a", v: "x" }, assume("1af"), unfg("1afa", []), spec("1afa", 0, "f(x)"), applyB("1afa", 0), witness("1afa1", "x"), applyR("1afa1w", "landi"), reflg("1afa1w2"),
        assume("2"), { op: "fix", at: "2a", v: "y" }, assume("2af"), { op: "obtain", at: "2afa", b: 1, v: "z" }, cases("2afao", 1), spec("2afao", 0, "z"), rule("2afao", 1, "b0"), { ...unf("2afao", []), b: 1 }, { op: "rw", at: "2afao", b: 1, path: [0], m: "b2", dir: "lr" }],
    },
    {
      id: "iunion", world: "img", name: "Image of a union", pay: 5, goal: "f[A union B] subset f[A] union f[B]", types: { f: "X -> Y" }, pin: true,
      intro: "The image of a union lies inside the union of the images. (The next quest is the other way round, so the two are equal.)",
      hint: "Fix, Assume, and take the witness that the image promises. It is in $A$ or in $B$: Cases, and in each case give the goal that same witness.",
      proof: [fix(""), assume("f"), obtain("fa", 0), cases("fao", 0), cases("fao", 0),
        applyR("faop", "le"), witness("faop1", "z"), applyR("faop1w", "landi"),
        applyR("faoq", "lre"), witness("faoq1", "z"), applyR("faoq1w", "landi")],
    },
    {
      id: "iunion2", world: "img", name: "Images join up", pay: 5, goal: "f[A] union f[B] subset f[A union B]", types: { f: "X -> Y" }, pin: true,
      intro: "And the union of the images lies inside the image of the union.",
      hint: "Fix, Assume, and Cases on the union you hold. In each case take the witness and give it to the goal.",
      proof: [fix(""), assume("f"), cases("fa", 0),
        { op: "obtain", at: "fap", b: 0, v: "z" }, cases("fapo", 0), witness("fapo", "z"), applyR("fapow", "landi"), applyR("fapow1", "le"),
        { op: "obtain", at: "faq", b: 0, v: "w" }, cases("faqo", 0), witness("faqo", "w"), applyR("faqow", "landi"), applyR("faqow1", "lre")],
    },
    {
      id: "iinter", world: "img", name: "Image of an intersection", pay: 5, goal: "f[A inter B] subset f[A] inter f[B]", types: { f: "X -> Y" }, pin: true,
      intro: "The image of an intersection lies inside the intersection of the images. Only inside: two inputs, one in $A$ and one in $B$, can have the same output.",
      hint: "Fix, Assume, take the witness, and take apart what it gives you. The goal splits in two, and the same witness works for both.",
      proof: [fix(""), assume("f"), obtain("fa", 0), cases("fao", 0), cases("fao", 0), applyR("fao", "landi"),
        witness("fao1", "z"), applyR("fao1w", "landi"), witness("fao2", "z"), applyR("fao2w", "landi")],
    },
    {
      id: "iinj", takes: 1, world: "img", name: "Injective does better", pay: 7, goal: "inj f -> f[A] inter f[B] subset f[A inter B]", types: { f: "X -> Y" }, pin: true,
      intro: "For an injective function the other inclusion holds too, so the image of an intersection is exactly the intersection of the images.",
      hint: "Take a witness from each image. Injectivity says the two witnesses are the same element.",
      proof: [assume(""), fix("a"), assume("af"), cases("afa", 1), obtain("afa", 1), cases("afao", 2), { op: "obtain", at: "afao", b: 1, v: "w" }, cases("afaoo", 3),
        witness("afaoo", "z"), applyR("afaoow", "landi"), applyR("afaoow1", "landi"),
        spec("afaoow12", 0, "z"), spec("afaoow12", 0, "w"), { op: "rw", at: "afaoow12", b: 2, path: [1], m: "b4", dir: "rl" }, rule("afaoow12", 2, "b0"), rwg("afaoow12", [0], "b2")],
    },
    {
      id: "cantor", takes: 1, world: "img", name: "Cantor's theorem", pay: 10, goal: "surj f -> false", types: { f: "X -> Set X" }, pin: true,
      intro: "Now $f$ sends each element of $X$ to a <i>set</i> of elements of $X$: $f : X \\to \\operatorname{Set} X$. Cantor: no such $f$ is surjective, so there are more sets of elements than elements. Look at $D = \\lbrace x \\mid x \\notin f(x) \\rbrace$, the elements that are not in their own set.",
      hint: "Specialise $\\operatorname{Surj} f$ to $D$ and take the witness $x$, with $f(x) = D$. Then prove $x \\notin f(x)$ as a Lemma, and use it.",
      amog: "Write $D$ as <code>{z | z notin f(z)}</code>, so that its letter doesn't clash with the witness.",
      proof: [assume(""), spec("a", 0, "{z | z notin f(z)}"), obtain("a", 0), { op: "have", at: "ao", s: "x notin f(x)" },
        assume("aol"), { op: "pin", at: "aola", b: 1 }, { op: "rw", at: "aola", b: 1, path: [1], m: "b0", dir: "lr" }, { ...unf("aola", []), b: 2 }, rule("aola", 1, "b2"),
        { op: "pin", at: "aoc", b: 1 }, applyB("aoc", 1), rwg("aoc1", [1], "b0")],
    },

    /* ---- successors (airetho): the two Peano axioms that tell numbers apart. Nothing before them can craft 0 ≠ 1. ---- */
    {
      id: "sn10", world: "peano", after: ["lefq", "zadd"], name: "One is not zero", pay: 2, needs: ["szero"], goal: "1=0->false", guide: true,
      intro: "Everything so far would still hold if every number were $0$. Two axioms rule that out. The first: <b>Zero comes first</b>, nothing comes before $0$, so a block $S(a) = 0$ gives $\\bot$. Remember that $1$ is short for $S(0)$.",
      hint: "Assume, and feed what you hold to the new machine.",
      proof: [assume(""), rule("a", 0, "szero")],
      short: { hint: "stamping the axiom", proof: [make("", "szero", { a: "0" })] },
    },
    {
      id: "sn01", world: "peano", name: "Zero is not one", pay: 2, goal: "0=1->false",
      intro: "The same the other way round.",
      hint: "Zero comes first wants the successor on the left: turn the equation round first.",
      proof: [assume(""), rule("a", 0, "sym"), rule("a", 0, "szero")],
      short: { hint: "stamping the axiom and turning the equation inside round with <i>Symmetry</i>", proof: [make("", "szero", { a: "0" }), rw("", [0], "isym")] },
    },
    {
      id: "sn21", world: "peano", name: "Two is not one", pay: 3, needs: ["sinj"], goal: "2=1->false",
      intro: "The second axiom: <b>Successors cancel</b>. If $S(a) = S(b)$ then $a = b$, so different numbers have different successors.",
      hint: "$2 = 1$ is $S(1) = S(0)$: cancel, and you are back at a quest you have done.",
      proof: [assume(""), rule("a", 0, "sinj"), rule("a", 0, "szero")],
    },
    {
      id: "snself", world: "peano", name: "Never its own successor", pay: 4, goal: "S(a)=a->false",
      intro: "No number comes right after itself. Induction works on a goal that is a $\\lnot$: it is an implication like any other.",
      hint: "Induct on $a$. The base is the last quest again. In the step, cancel what you assumed and feed it to the induction hypothesis.",
      proof: [induct("a"), assume("b"), rule("ba", 0, "szero"), assume("s"), rule("sa", 0, "sinj"), hyp("sa", 0), mp("sa", 1, 0)],
      short: { hint: "stamping everything and chaining, with no Assume at all", proof: [induct("a"), make("b", "szero", { a: "0" }), hyp("s", 0), make("s", "sinj", { a: "S(a)", b: "a" }), rule("s", 1, "pchain", [0])] },
    },
    {
      id: "scancel", world: "peano", name: "Adding cancels", pay: 5, goal: "a+c=b+c->a=b",
      intro: "Cancelling a term from both sides is the first thing anyone does with an equation. A word on induction: if the workshop holds something about the letter you induct on, that fact goes back into the goal first (holding $a + c = b + c$, inducting on $c$ proves $a + c = b + c \\to a = b$), since it is only about one $c$.",
      hint: "Induct on $c$. In the step, peel the $S$ off both sides of what you assume, cancel, then the induction hypothesis.",
      proof: [induct("c"), assume("b"), rw("ba", [0], "add0"), rw("ba", [1], "add0"),
        assume("s"), rw("sa", [0], "addS"), rw("sa", [1], "addS"), rule("sa", 0, "sinj"), hyp("sa", 0), mp("sa", 1, 0)],
    },
    {
      id: "szsum", world: "peano", name: "Nothing adds up to zero", pay: 4, goal: "a+b=0->b=0",
      intro: "If a sum is $0$, so is what was added.",
      hint: "Induct on $b$. In the step, what you assume says a successor is $0$. That can't happen, and $\\bot$ gives anything.",
      proof: [induct("b"), assume("b"), refl("ba", "0"), assume("s"), rw("sa", [0], "addS"), rule("sa", 0, "szero"), rule("sa", 0, "lefq", [], { P: "S(b)=0" })],
    },

    /* ---- order (#33): a ≤ b is a definition, ∃c. a + c = b. Witness and Take a witness read it as that ∃. The
       world leans on everything before it: quantifiers, both Peano axioms, Adding cancels. ---- */
    {
      id: "ole", world: "ord", after: ["qo", "szsum"], name: "No bigger than itself", pay: 3, goal: "a<=a", guide: true,
      intro: "A new sign, and no new axiom. $a \\le b$ is a definition: it is short for $\\exists c.\\ a + c = b$, \"something added to $a$ gives $b$\". Unfold shows it written out, but you rarely need to: <b>Witness</b> and <b>Take a witness</b> read a $\\le$ as its $\\exists$. So to craft $a \\le b$, name the number that fills the gap.",
      hint: "What do you add to $a$ to get $a$? Give it as the witness; what is left is an equation from quest 1.",
      proof: [witness("", "0"), refl("w", "a+0"), rw("w", [1], "add0")],
    },
    {
      id: "ozero", world: "ord", name: "Zero is the least", pay: 3, goal: "0<=a",
      intro: "Nothing is below $0$.",
      hint: "The gap between $0$ and $a$ is $a$ itself. <i>Zero on the left</i> does the rest.",
      proof: [witness("", "a"), refl("w", "0+a"), rw("w", [1], "zadd")],
    },
    {
      id: "osucc", world: "ord", name: "The next one is no smaller", pay: 3, goal: "a<=S(a)",
      intro: "Every number is at most its successor.",
      hint: "The gap is $S(0)$. Then $a + S(0)$ becomes $S(a+0)$, and that becomes $S(a)$.",
      proof: [witness("", "S(0)"), refl("w", "a+S(0)"), rw("w", [1], "addS"), rw("w", [1, 0], "add0")],
    },
    {
      id: "otrans", world: "ord", name: "≤ is transitive", pay: 5, goal: "a<=b->(b<=c->a<=c)",
      intro: "Using a $\\le$ you hold: <b>Take a witness</b> gives the gap a name. Here there are two gaps, and the one from $a$ to $c$ is made of both.",
      hint: "Assume twice, and take a witness from each: you hold $a + d = b$ and $b + e = c$. Give $d + e$ as the witness. Then put $a + d$ for the $b$ in $b + e = c$ and move the brackets.",
      proof: [assume(""), assume("a"), obtain("aa", 0), obtain("aao", 0), witness("aaoo", "d+e"),
        { ...rw("aaoow", [0, 0], "h2", "rl"), b: 1 }, { ...rw("aaoow", [0], "assoc"), b: 1 }],
    },
    {
      id: "oadd", world: "ord", name: "Adding keeps the order", pay: 5, goal: "a<=b->a+c<=b+c",
      intro: "Add the same number to both sides and the order stays.",
      hint: "Assume and take a witness: $a + d = b$. The same $d$ is the gap between $a + c$ and $b + c$. Shuffle the goal's $(a+c)+d$ into $(a+d)+c$: brackets, swap, brackets back.",
      proof: [assume(""), obtain("a", 0), witness("ao", "d"), refl("aow", "(a+c)+d"),
        { ...rw("aow", [1], "assoc"), b: 1 }, { ...rw("aow", [1, 1], "comm"), b: 1 }, { ...rw("aow", [1], "assoc", "rl"), b: 1 }, { ...rw("aow", [1, 0], "h1"), b: 1 }],
      short: { hint: "a careful stamp of <i>Associativity of +</i> in place of refl", proof: [assume(""), obtain("a", 0), witness("ao", "d"), make("aow", "assoc", { a: "a", b: "c", c: "d" }),
        { ...rw("aow", [1, 1], "comm"), b: 1 }, { ...rw("aow", [1], "assoc", "rl"), b: 1 }, { ...rw("aow", [1, 0], "h1"), b: 1 }] },
    },
    {
      id: "oz", world: "ord", name: "Only zero is below zero", pay: 4, goal: "a<=0->a=0",
      intro: "If $a \\le 0$ then $a$ is $0$. This is where the Successors world pays off: it is false in a world where numbers wrap around.",
      hint: "Assume and take a witness: $a + c = 0$. <i>Nothing adds up to zero</i> tells you about the number on the right of the $+$, so swap the sum round first.",
      proof: [assume(""), obtain("a", 0), rw("ao", [0], "comm"), rule("ao", 0, "szsum")],
    },
    {
      id: "onil", world: "ord", name: "Adding nothing", pay: 4, goal: "a+b=a->b=0",
      intro: "A detour without a $\\le$ in it, needed for the next quest: if adding $b$ changes nothing, $b$ is $0$.",
      hint: "Assume. Write the lone $a$ on the right as $a + 0$, swap both sums round, and <i>Adding cancels</i> takes the $a$ off both sides.",
      proof: [assume(""), rw("a", [1], "add0", "rl"), rw("a", [0], "comm"), rw("a", [1], "comm"), rule("a", 0, "scancel")],
      short: { hint: "writing the lone $a$ as $0 + a$ straight away, so that only one sum has to be swapped round", proof: [assume(""), rw("a", [1], "zadd", "rl"), rw("a", [0], "comm"), rule("a", 0, "scancel")] },
    },
    {
      id: "oanti", world: "ord", name: "Antisymmetry of Order", pay: 6, goal: "a<=b->(b<=a->a=b)", pin: true,
      intro: "If $a \\le b$ and $b \\le a$ then $a = b$: the two gaps add up to nothing, so each is nothing. A block that is an equation works like a machine too: open it with its <b>use</b> button and it rewrites other blocks.",
      hint: "Assume twice and take both witnesses: $a + c = b$ and $b + d = a$. Put $a + c$ for the $b$ in $b + d = a$: now $a + (c + d) = a$, so <i>Adding nothing</i> gives $c + d = 0$, and after a swap <i>Nothing adds up to zero</i> gives $c = 0$. Use that block on $a + c = b$.",
      proof: [assume(""), assume("a"), obtain("aa", 0), obtain("aao", 0),
        { ...rw("aaoo", [0, 0], "b0", "rl"), b: 1 }, { ...rw("aaoo", [0], "assoc"), b: 1 }, rule("aaoo", 1, "onil"), { ...rw("aaoo", [0], "comm"), b: 1 }, rule("aaoo", 1, "szsum"),
        rw("aaoo", [0, 1], "b1"), rw("aaoo", [0], "add0")],
    },
    {
      id: "ostep", world: "ord", name: "Equal or a step below", pay: 6, goal: "a<=b->a=b|S(a)<=b",
      intro: "If $a \\le b$, then either $a$ is $b$ or even $S(a) \\le b$. It depends on the gap: it is $0$, or it comes after some number.",
      hint: "Assume and take a witness: $a + c = b$. Stamp <i>Zero or a successor</i> for $c$ and take the $\\lor$ apart with Cases. If $c = 0$ you get $a = b$. If $c = S(d)$, the gap from $S(a)$ to $b$ is $d$.",
      proof: [assume(""), obtain("a", 0), make("ao", "qzs", { a: "c" }), cases("ao", 1),
        rw("aop", [0, 1], "h2"), rw("aop", [0], "add0"), rule("aop", 0, "le", [], { Q: "S(a)<=b" }),
        obtain("aoq", 1), applyR("aoqo", "lre"), witness("aoqo1", "d"), rw("aoqo1w", [0, 1], "h3"), rw("aoqo1w", [0], "addS"), rw("aoqo1w", [0], "sadd", "rl")],
    },
    {
      id: "ototal", world: "ord", name: "One way or the other", pay: 8, goal: "a<=b|b<=a",
      intro: "Any two numbers can be compared. The first induction of this world, and the reason for the last quest.",
      hint: "Induct on $a$. Base: $0 \\le b$. In the step, put the induction hypothesis on the bench and take it apart with Cases. If $b \\le a$, then $b \\le S(a)$ by transitivity. If $a \\le b$, <i>Equal or a step below</i> gives two more cases: $a = b$, so $b \\le S(a)$; or $S(a) \\le b$, which is the goal's left side.",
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
      intro: "Strict order is one more definition: $a \\lt b$ is short for $S(a) \\le b$, \"even the number after $a$ is at most $b$\". Unfold shows it, and a goal counts as reached by a block that says the same once both are unfolded.",
      hint: "Written out, the goal is $S(a) \\le S(a)$. You have a theorem that says every number is at most itself: stamp it.",
      proof: [make("", "ole", { a: "S(a)" })],
    },
    {
      id: "oltle", world: "ord", name: "Strictly below is below", pay: 4, goal: "a<b->a<=b", pin: true,
      intro: "If $a \\lt b$ then certainly $a \\le b$. Take a witness reads a $\\lt$ all the way down to its $\\exists$.",
      hint: "Assume and take a witness: $S(a) + c = b$. The gap from $a$ itself is one more, $S(c)$. Then move the $S$ in the goal from one side of the $+$ to the other.",
      proof: [assume(""), obtain("a", 0), witness("ao", "S(c)"), { op: "rwg", at: "aow", path: [0], m: "addS", dir: "lr" }, { op: "rwg", at: "aow", path: [0], m: "sadd", dir: "rl" }],
    },
    {
      id: "oirr", world: "ord", name: "Never below itself", pay: 5, goal: "a<a->false", pin: true,
      intro: "No number is strictly below itself.",
      hint: "Assume and take a witness: $S(a) + c = a$. Move the $S$ over to the $c$: now something is added to $a$ and nothing changes, so that something is $0$. But it is a successor.",
      proof: [assume(""), obtain("a", 0), rw("ao", [0], "sadd"), rw("ao", [0], "addS", "rl"), rule("ao", 0, "onil"), rule("ao", 0, "szero")],
    },
    {
      id: "oltt", world: "ord", name: "Chains with <", pay: 4, goal: "a<b->(b<=c->a<c)", pin: true,
      intro: "A strict step followed by any step is a strict step. Machines about $\\le$ don't take a $\\lt$ block until it is unfolded, the same way an $\\lor$ machine doesn't take $\\lnot A \\to B$.",
      hint: "Assume twice. Unfold $a \\lt b$ into $S(a) \\le b$ (it is free), and transitivity does the rest: $S(a) \\le c$ is the goal written out.",
      proof: [assume(""), assume("a"), unf("aa", []), rule("aa", 0, "otrans", [1])],
      // airetho's record: one stamp, since a < b is S(a) ≤ b written short
      short: { hint: "stamping one theorem with the right numbers", proof: [make("", "otrans", { a: "S(a)", b: "b", c: "c" })] },
    },
    {
      id: "otri", world: "ord", name: "Three ways", pay: 8, goal: "a<b|(a=b|b<a)", pin: true,
      intro: "Trichotomy: of any two numbers, one is smaller or they are equal. Everything in this world comes together here.",
      hint: "Stamp <i>One way or the other</i> and take it apart with Cases. In each case <i>Equal or a step below</i> splits once more: equal, or a step below, which is $\\lt$ written out. Each of the four ends is a matter of putting what you have into the right side of an $\\lor$.",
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
      intro: "Multiplication is two more axioms: $a \\cdot 0 = 0$ and $a \\cdot S(b) = a \\cdot b + a$. As with addition, the zero on the left needs induction.",
      hint: "Induct on $a$. In the step, <i>Times a successor</i> gives $0 \\cdot a + 0$.",
      proof: [induct("a"), refl("b", "0*0"), rw("b", [1], "mul0"),
        refl("s", "0*S(a)"), rw("s", [1], "mulS"), rw("s", [1], "add0"), rw("s", [1], "h0")],
    },
    {
      id: "ms", world: "mul", name: "Successor times", pay: 5, goal: "S(a)*b=a*b+b",
      intro: "The mirror image of <i>Times a successor</i>, and the longest craft yet. Some directions leave a slot open: $0 \\to a \\cdot 0$ has to be told which $a$, and the machine asks.",
      hint: "Induct on $b$. In the step both sides reach $S(a \\cdot b + (b + a))$: push every $S$ outward, then use associativity and commutativity of $+$.",
      proof: [induct("b"),
        refl("b", "S(a)*0"), rw("b", [1], "mul0"), rw("b", [1], "add0", "rl"), rw("b", [1, 0], "mul0", "rl", { a: "a" }),
        refl("s", "S(a)*S(b)"), rw("s", [1], "mulS"), rw("s", [1, 0], "h0"), rw("s", [1], "addS"), rw("s", [1, 0], "assoc"),
        rw("s", [1, 0, 1], "comm"), rw("s", [1, 0], "assoc", "rl"), rw("s", [1], "addS", "rl"), rw("s", [1, 0], "mulS", "rl")],
    },
    {
      id: "mdist", world: "mul", name: "Distributivity", pay: 4, goal: "a*(b+c)=a*b+a*c",
      intro: "The law that ties $\\cdot$ to $+$.",
      hint: "Induct on $c$. In the base case it is easier to work on the right-hand side of the goal.",
      proof: [induct("c"),
        refl("b", "a*b+a*0"), rw("b", [0, 1], "mul0"), rw("b", [0], "add0"), rw("b", [0, 1], "add0", "rl"),
        refl("s", "a*(b+S(c))"), rw("s", [1, 1], "addS"), rw("s", [1], "mulS"), rw("s", [1, 0], "h0"), rw("s", [1], "assoc"), rw("s", [1, 1], "mulS", "rl")],
      short: { pin: true, hint: "ending on a stamp of <i>Associativity of +</i>", proof: [induct("c"), rwg("b", [1, 1], "mul0"), rwg("b", [1], "add0"), rwg("b", [1, 1], "add0", "rl"), reflg("b"),
        rwg("s", [0, 1], "addS"), rwg("s", [0], "mulS"), rwg("s", [0, 0], "h0"), rwg("s", [1, 1], "mulS"), make("s", "assoc", { a: "a*b", b: "a*c", c: "a" })] },
    },
    {
      id: "mcomm", world: "mul", name: "Commutativity of ·", pay: 4, goal: "a*b=b*a",
      intro: "The order of a product doesn't matter either.",
      hint: "Induct on $b$. The base case ends with <i>Zero times</i> run backwards, which needs to be told its $a$.",
      proof: [induct("b"),
        refl("b", "a*0"), rw("b", [1], "mul0"), rw("b", [1], "mz", "rl", { a: "a" }),
        refl("s", "a*S(b)"), rw("s", [1], "mulS"), rw("s", [1, 0], "h0"), rw("s", [1], "ms", "rl")],
    },
    {
      id: "massoc", world: "mul", name: "Associativity of ·", pay: 5, goal: "(a*b)*c=a*(b*c)",
      intro: "The last one for multiplication. With this, the numbers are a commutative semiring.",
      hint: "Induct on $c$. The step is <i>Distributivity</i> run backwards.",
      proof: [induct("c"),
        refl("b", "(a*b)*0"), rw("b", [1], "mul0"), rw("b", [1], "mul0", "rl", { a: "a" }), rw("b", [1, 1], "mul0", "rl", { a: "b" }),
        refl("s", "(a*b)*S(c)"), rw("s", [1], "mulS"), rw("s", [1, 0], "h0"), rw("s", [1], "mdist", "rl"), rw("s", [1, 1], "mulS", "rl")],
    },

    /* ---- powers: two more axioms, on top of multiplication ---- */
    {
      id: "t1", world: "pow", after: ["massoc"], name: "Times one", pay: 2, goal: "a*1=a",
      intro: "Powers are repeated multiplication, and the empty product is $1$, so $1$ had better do nothing. A warm-up with the machines you have: $1$ is $S(0)$.",
      hint: "Start from $a \\cdot S(0)$: <i>Times a successor</i>, then <i>Times zero</i>, then <i>Zero on the left</i>.",
      proof: [refl("", "a*1"), rw("", [1], "mulS"), rw("", [1, 0], "mul0"), rw("", [1], "zadd")],
    },
    {
      id: "pone", world: "pow", name: "First power", pay: 3, needs: ["pow0", "powS"], goal: "a^1=a",
      intro: "Two more axioms: $a^0 = 1$ and $a^{S(b)} = a^b \\cdot a$. Type a power as a^b.",
      hint: "$a^{S(0)}$ is $a^0 \\cdot a$, which is $S(0) \\cdot a$. Swap it round and <i>Times one</i> finishes.",
      proof: [refl("", "a^1"), rw("", [1], "powS"), rw("", [1, 0], "pow0"), rw("", [1], "mcomm"), rw("", [1], "t1")],
    },
    {
      id: "p1", world: "pow", name: "One to any power", pay: 3, goal: "1^a=1",
      intro: "One times itself, any number of times, is still one.",
      hint: "Induct on $a$, the exponent. In the step, $S(0)^{S(a)}$ is $S(0)^a \\cdot S(0)$: <i>Times one</i>, then the induction hypothesis.",
      proof: [induct("a"), refl("b", "1^0"), rw("b", [1], "pow0"),
        refl("s", "1^S(a)"), rw("s", [1], "powS"), rw("s", [1], "t1"), rw("s", [1], "h0")],
    },
    {
      id: "padd", world: "pow", name: "Adding exponents", pay: 5, goal: "a^(b+c)=a^b*a^c",
      intro: "The law everyone remembers: multiplying powers adds the exponents.",
      hint: "Induct on $c$. Base: $a^{b+0}$ is $a^b$, and <i>Times one</i> run backwards turns that into $a^b \\cdot S(0)$. Step: <i>Adding a successor</i> in the exponent, then <i>Power of a successor</i>, the induction hypothesis and associativity of $\\cdot$.",
      proof: [induct("c"),
        refl("b", "a^(b+0)"), rw("b", [1, 1], "add0"), rw("b", [1], "t1", "rl"), rw("b", [1, 1], "pow0", "rl", { a: "a" }),
        refl("s", "a^(b+S(c))"), rw("s", [1, 1], "addS"), rw("s", [1], "powS"), rw("s", [1, 0], "h0"), rw("s", [1], "massoc"), rw("s", [1, 1], "powS", "rl")],
    },
    {
      id: "ppow", world: "pow", name: "Power of a power", pay: 5, goal: "(a^b)^c=a^(b*c)",
      intro: "The last one for powers: a power of a power multiplies the exponents.",
      hint: "Induct on $c$. The step ends with <i>Adding exponents</i> run backwards, then <i>Times a successor</i> run backwards in the exponent.",
      proof: [induct("c"),
        refl("b", "(a^b)^0"), rw("b", [1], "pow0"), rw("b", [1], "pow0", "rl", { a: "a" }), rw("b", [1, 1], "mul0", "rl", { a: "b" }),
        refl("s", "(a^b)^S(c)"), rw("s", [1], "powS"), rw("s", [1, 0], "h0"), rw("s", [1], "padd", "rl"), rw("s", [1, 1], "mulS", "rl")],
    },

    /* ---- divisibility (#33): a ∣ b is a definition like ≤, ∃c. a·c = b, so Witness and Take a witness work on it.
       Everything about multiplication is here, and Times one from Powers. ---- */
    {
      id: "dself", world: "div", after: ["t1", "qo"], name: "Divides itself", pay: 3, goal: "a divides a", guide: true,
      intro: "Number theory starts with one definition. $a \\mid b$, \"$a$ divides $b$\", is short for $\\exists c.\\ a \\cdot c = b$: some number times $a$ is $b$. Type it as <code>a divides b</code>. Witness and Take a witness read it as that $\\exists$, just as they do $\\le$.",
      hint: "Witness: which number times $a$ is $a$?",
      proof: [witness("", "1"), refl("w", "a*1"), rw("w", [1], "t1")],
    },
    {
      id: "done", world: "div", name: "One divides everything", pay: 3, goal: "1 divides a",
      intro: "$1$ divides every number.",
      hint: "Witness $a$. <i>Times one</i> has the $1$ on the other side.",
      proof: [witness("", "a"), refl("w", "1*a"), rw("w", [1], "mcomm"), rw("w", [1], "t1")],
      short: { pin: true, hint: "stamping <i>Commutativity of ·</i>", proof: [witness("", "a"), make("w", "mcomm", { a: "1", b: "a" }), rw("w", [1], "t1")] },
    },
    {
      id: "dzero", world: "div", name: "Everything divides zero", pay: 3, goal: "a divides 0",
      intro: "And every number divides $0$.",
      hint: "Witness $0$.",
      proof: [witness("", "0"), refl("w", "a*0"), rw("w", [1], "mul0")],
    },
    {
      id: "dzr", world: "div", name: "Zero divides only zero", pay: 4, goal: "0 divides a -> a=0",
      intro: "Using a $\\mid$ you hold: Take a witness gives the number it speaks of a name.",
      hint: "Assume and take a witness: you hold $0 \\cdot c = a$. <i>Zero times</i> turns $0 \\cdot c$ into $0$.",
      proof: [assume(""), obtain("a", 0), refl("ao", "a"), { ...rw("ao", [1], "h1", "rl"), b: 1 }, { ...rw("ao", [1], "mz"), b: 1 }],
      short: { pin: true, hint: "changing what you hold instead of the goal", proof: [assume(""), obtain("a", 0), rw("ao", [0], "mz"), rule("ao", 0, "sym")] },
    },
    {
      id: "dmul", takes: 1, world: "div", name: "Divides a multiple", pay: 5, goal: "a divides b -> a divides b*c",
      intro: "If $a$ divides $b$, it divides every multiple of $b$.",
      hint: "Assume and take a witness: $a \\cdot d = b$. What should $a$ be multiplied by to give $b \\cdot c$? Brackets move with <i>Associativity of ·</i>.",
      proof: [assume(""), obtain("a", 0), witness("ao", "d*c"), refl("aow", "a*(d*c)"), { ...rw("aow", [1], "massoc", "rl"), b: 1 }, { ...rw("aow", [1, 0], "h1"), b: 1 }],
    },
    {
      id: "dsum", takes: 2, world: "div", name: "Divides a sum", pay: 5, goal: "a divides b -> (a divides c -> a divides b+c)",
      intro: "If $a$ divides two numbers, it divides their sum.",
      hint: "Assume twice and take a witness from each. <i>Distributivity</i> splits $a \\cdot (d + e)$.",
      proof: [assume(""), assume("a"), obtain("aa", 0), obtain("aao", 0), witness("aaoo", "d+e"), refl("aaoow", "a*(d+e)"), ...[[[1], "mdist"], [[1, 0], "h2"], [[1, 1], "h3"]].map(([p, m]) => ({ ...rw("aaoow", p, m), b: 2 }))],
      short: { pin: true, hint: "stamping <i>Distributivity</i>", proof: [assume(""), assume("a"), obtain("aa", 0), obtain("aao", 0), witness("aaoo", "d+e"), make("aaoow", "mdist", { a: "a", b: "d", c: "e" }), { ...rw("aaoow", [1, 0], "b0"), b: 2 }, { ...rw("aaoow", [1, 1], "b1"), b: 2 }] },
    },
    {
      id: "dtrans", takes: 2, world: "div", name: "Divisors chain", pay: 6, goal: "a divides b -> (b divides c -> a divides c)",
      intro: "Divisibility is transitive, like $\\le$: a divisor of a divisor is a divisor.",
      hint: "Assume twice and take a witness from each: $a \\cdot d = b$ and $b \\cdot e = c$. Multiply the witnesses, move the brackets, and use the first equation on the goal: what is left is the second.",
      pin: true, proof: [assume(""), assume("a"), obtain("aa", 0), obtain("aao", 0), witness("aaoo", "d*e"), rwg("aaoow", [0], "massoc", "rl"), rwg("aaoow", [0, 0], "b0")],
    },
    /* ---- divisibility 2 (airetho, #33): what divisibility owes to order and to the successor axioms. Cancelling a
       factor leans on Order (one of the two numbers is at most the other), and so does a ∣ b ∣ a. ---- */
    {
      id: "d2zp", takes: 1, world: "div2", after: ["dtrans", "otri"], name: "Zero product property", pay: 5, goal: "a*b=0 -> a=0|b=0", pin: true,
      intro: "A product is $0$ only if one of its factors is. This world uses everything you know about numbers: addition, multiplication, order and divisibility.",
      hint: "Induct on $b$. Base: the right side of the $\\lor$ reads $0 = 0$. Step: $a \\cdot S(b)$ is $a \\cdot b + a$, and <i>Nothing adds up to zero</i> says what that makes $a$.",
      proof: [induct("b"), assume("b"), applyR("ba", "lre"), reflg("ba1"), assume("s"), { ...rw("sa", [0], "mulS"), b: 1 }, rule("sa", 1, "szsum"), applyR("sa", "le")],
    },
    {
      id: "d2cl", takes: 2, world: "div2", name: "Cancelling, in order", pay: 7, goal: "b<=c -> (S(a)*b=S(a)*c -> b=c)", pin: true,
      intro: "Cancelling a factor from both sides is division, and nothing here divides. Writing the factor $S(a)$ makes sure it isn't $0$. This quest does it when $b \\le c$, the next one in general.",
      hint: "Assume twice and take a witness: $b + d = c$. Put $b + d$ for $c$ in the other equation and multiply out: $S(a) \\cdot b$ plus something is $S(a) \\cdot b$ again. <i>Adding nothing</i>, then <i>Zero product property</i>.",
      proof: [assume(""), assume("a"), obtain("aa", 0), rw("aao", [1, 1], "b1", "rl"), rw("aao", [1], "mdist"), rule("aao", 0, "sym"), rule("aao", 0, "onil"), rule("aao", 0, "d2zp"), cases("aao", 0),
        rule("aaop", 1, "szero"), rule("aaop", 1, "lefq", [], { P: "b=c" }), rw("aaoq", [0, 1], "b1"), rw("aaoq", [0], "add0")],
    },
    {
      id: "d2can", takes: 1, world: "div2", name: "Cancelling a factor", pay: 5, goal: "S(a)*b=S(a)*c -> b=c", pin: true,
      intro: "Now for any $b$ and $c$.",
      hint: "Stamp <i>One way or the other</i> for $b$ and $c$, and take it apart with Cases. One case is the last quest; the other is the last quest with the equation turned round.",
      proof: [assume(""), make("a", "ototal", { a: "b", b: "c" }), cases("a", 1), rule("ap", 1, "d2cl", [0]), rule("aq", 0, "sym"), rule("aq", 1, "d2cl", [0]), rule("aq", 0, "sym")],
    },
    {
      id: "d2len", takes: 1, world: "div2", name: "Zero or no bigger", pay: 7, goal: "a divides b -> b=0|a<=b", pin: true,
      intro: "A divisor is no bigger than what it divides, unless that is $0$, which everything divides.",
      hint: "Assume and take a witness: $a \\cdot c = b$. Is $c$ zero or a successor? Stamp <i>Zero or a successor</i> for $c$ and use Cases. If $c = S(d)$, then $b$ is $a \\cdot d + a$, and that shows the gap from $a$ to $b$.",
      proof: [assume(""), obtain("a", 0), make("ao", "qzs", { a: "c" }), cases("ao", 1),
        rw("aop", [0, 1], "b1"), rw("aop", [0], "mul0"), rule("aop", 0, "sym"), applyR("aop", "le"),
        obtain("aoq", 1), rw("aoqo", [0, 1], "b1"), rw("aoqo", [0], "mulS"), rw("aoqo", [0], "comm"), applyR("aoqo", "lre"), witness("aoqo1", "a*d")],
    },
    {
      id: "d2le", takes: 1, world: "div2", name: "Divisors are no bigger", pay: 4, goal: "a divides S(b) -> a<=S(b)", pin: true,
      intro: "So a successor has only finitely many divisors: all of them are among the numbers up to it.",
      hint: "The last quest gives two cases, and one of them is impossible.",
      proof: [assume(""), rule("a", 0, "d2len"), cases("a", 0), rule("ap", 0, "szero"), rule("ap", 0, "lefq", [], { P: "a<=S(b)" })],
    },
    {
      id: "d2anti", takes: 2, world: "div2", name: "Dividing each other", pay: 8, goal: "a divides b -> (b divides a -> a=b)", pin: true,
      intro: "Two numbers that divide each other are equal, just as with $\\le$ and $\\subseteq$.",
      hint: "Assume twice and pin both. Use <i>Zero or no bigger</i> on each and take the results apart with Cases. If one of the numbers is $0$, <i>Zero divides only zero</i> settles it. Otherwise each is no bigger than the other: <i>Antisymmetry of Order</i>.",
      proof: [assume(""), assume("a"), { op: "pin", at: "aa", b: 0 }, { op: "pin", at: "aa", b: 1 }, rule("aa", 0, "d2len"), cases("aa", 1),
        { ...rw("aap", [0], "b2"), b: 1 }, rule("aap", 2, "dzr"), rwg("aap", [1], "b3"),
        rule("aaq", 1, "d2len"), cases("aaq", 2),
        rw("aaqp", [0], "b3"), rule("aaqp", 1, "dzr"), rwg("aaqp", [1], "b1"),   // b = 0 on the goal leaves a = 0, which is held (airetho)
        rule("aaqq", 2, "oanti", [3])],
    },
    {
      id: "d2one", takes: 1, world: "div2", name: "Only one divides one", pay: 4, goal: "a divides 1 -> a=1", pin: true,
      intro: "The only divisor of $1$ is $1$.",
      hint: "$1$ divides everything, so here $a$ and $1$ divide each other.",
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
  for (const q of QUESTS) {
    const at = PRESSED[q.id];
    if (!at || q.short) continue;
    const proof = q.proof.slice();
    for (const [w, fill] of at) {
      const k = proof.findIndex((st, i) => st.op === "refl" && st.at === w && proof[i + 1] && proof[i + 1].op === "rw" && proof[i + 1].at === w);
      proof.splice(k, 2, make(w, proof[k + 1].m, fill));
    }
    q.short = { hint: "stamping with the Block press", proof };
  }

  /* First hints (airetho, #33): a nudge that says where to look, not what to tap. The written `hint` is the second
     one ("more"), and "what do I do next?" the third. A quest without an entry here has a hint that is a nudge already. */
  const NUDGE = {
    zz: "Change the goal until both of its sides read the same.",
    sym: "An equation on your bench is a machine. What could it rewrite?",
    trans: "You hold two equations. One of them can rewrite the other.",
    zadd: "No machine fits while $a$ could be any number. Which machine is for that?",
    sadd: "There are two letters to induct on, and only one of them works. Machines also run backwards.",
    comm: "Induction, and the two theorems you have just crafted.",
    assoc: "Induct on the letter the axioms can reach: the one on the far right.",
    pk: "An implication inside an implication: assume more than once.",
    pchain: "Assume everything you can, then walk from $P$ to $R$.",
    pswap: "Assume until the goal is $R$. You then hold all you need.",
    d2zp: "Induction. A sum that is $0$ came up in Successors.",
    d2cl: "Take the witness for the gap, and show that the gap is $0$.",
    d2can: "Any two numbers compare one way or the other.",
    d2len: "Take the witness. What you multiply by is either $0$ or comes after some number.",
    d2le: "You have just proved almost this.",
    d2anti: "You know a theorem like this about $\\le$. What stands in the way is $0$.",
    d2one: "What else do you know about $1$ and $a$?",
    pdist: "Assume until the goal is $R$. One of the things you hold is needed twice.",
    lnn: "Remember what $\\lnot$ is short for. The goal is two implications deep.",
    lefq: "You need $P$ from nothing useful. The only way to conjure a statement is the new axiom, so aim for $\\lnot\\lnot P$.",
    lcp: "Assume twice and look at what you hold: it is two links of a chain.",
    le: "Unfold the $\\lor$ in your head. After assuming, what you hold contradicts itself.",
    lre: "Unfold the $\\lor$ in your head. Is there anything left to do after assuming?",
    landi: "Unfold the $\\land$ in your head: it is a $\\lnot$, so assume once more than you expect.",
    landl: "There is no direct way out of an $\\land$ yet. Work backwards from the goal instead.",
    landr: "The same route as the last quest, for the other side.",
    lore: "Suppose $R$ were false, and work backwards from the contradiction.",
    la: "Take the $\\land$ apart and put it together the other way.",
    lc: "Assume until the goal is $R$, then build what the first assumption wants.",
    lu: "Assume until the goal is $R$, then take apart what you hold.",
    lo: "An $\\lor$ you hold splits the work in two.",
    lt: "You need a block that says $\\top$. What is $\\top$ short for?",
    lk: "Take the $\\land$ apart. The goal is an implication in disguise.",
    lpeirce: "Suppose $P$ were false. Then what you hold lets you ask for something much easier.",
    idn: "A $\\leftrightarrow$ is two implications. You have both.",
    iac: "A $\\leftrightarrow$ is two implications, and one theorem gives you both.",
    isym: "A $\\leftrightarrow$ is two implications, and one theorem gives you both.",
    icur: "A $\\leftrightarrow$ is two implications. You have crafted both.",
    iaa: "Prove each direction by taking everything apart and rebuilding it.",
    ioa: "Start from a block that is equivalent to itself and change one side. Unfolding shows what the two sides share.",
    idist: "Prove each direction separately. Wherever you hold an $\\lor$, split into cases.",
    qa: "The goal starts with $\\forall$. There is a new machine for exactly that.",
    qs: "A $\\forall$ you hold can be asked about any number. Which number makes the $a$ disappear?",
    qsw: "Fix what the goal quantifies over, then ask the assumption about those same numbers.",
    qand: "Prove the two halves separately. In each, fix a number and ask the assumption about it.",
    qex: "Remember what $\\exists$ is short for, and find one number that works.",
    qw: "Which number comes after $a$? Name it.",
    qzs: "Fix, then induct. In each case, decide which side of the $\\lor$ is the true one.",
    qo: "The number that does it for the assumption does it for the goal.",
    qdm: "Write both sides out with their definitions. How do they differ?",
    sref: "Every element of $A$ is in $A$. Fix one.",
    finj: "Follow $x$ and $y$ back out through $g$, then through $f$.",
    fsurj: "Fix an element of $Z$ and find where it comes from, one function at a time.",
    finner: "Work backwards from what you hold about $g \\circ f$.",
    fouter: "What $g \\circ f$ sends to $y$, $f$ sends to something $g$ sends to $y$.",
    fundo: "Apply $g$ to both sides of what you hold.",
    fundo2: "Which input does $g$ send to $y$?",
    finv: "No Function extensionality: write $g$ as $g \\circ \\mathrm{id}$ and keep rewriting.",
    fcl: "Two functions agree when they agree at every $x$. At one $x$, the assumption about $f$ does the work.",
    fcr: "Two functions agree when they agree at every $x$, and every $x$ is an output of $f$.",
    sunl: "After Fix and Assume: which side of the union is $x$ in?",
    sinl: "Fix and Assume. What you hold is an $\\land$ in disguise.",
    sempty: "Fix and Assume. What does $x \\in \\emptyset$ say?",
    strans: "Fix an element of $A$ and follow it into $B$, then into $C$.",
    sucomm: "Work backwards from the goal with the new axiom. The rest is a law of logic you have.",
    sidem: "After Extensionality, prove the two directions separately.",
    sdist: "After Extensionality, look for this law among the laws of logic.",
    sdm: "After Extensionality, rewrite both sides of the goal until they read the same.",
    snone: "After Extensionality, compare $x \\in A$ with $x \\in \\emptyset$, both ways.",
    santi: "After Extensionality, each direction of the $\\leftrightarrow$ is something you hold.",
    sn10: "What is $1$ short for?",
    sn01: "The axiom wants the successor on the other side.",
    sn21: "Write the numerals out. One layer of $S$ can go.",
    snself: "Induction. The step needs both new axioms' worth of ideas: cancel, then use what you hold.",
    scancel: "Induct on the letter being cancelled.",
    szsum: "Induct on $b$. In the step, what you assume is impossible.",
    ole: "We need to take a witness $c$ such that $a + c = a$.",
    ozero: "We need to take a witness $c$ such that $0 + c = a$.",
    osucc: "We need to take a witness $c$ such that $a + c = S(a)$.",
    otrans: "Start with two assumptions, and take a witness from each one. Then choose the right witness for the goal.",
    oadd: "After assuming and taking a witness, the same witness can be used for the goal. From there, it's a matter of some manipulation with brackets and order.",
    oz: "Take the witness. You have a theorem about sums that are $0$, but it speaks about the other number.",
    onil: "You want to cancel $a$ from both sides, but the right side has nothing left over. Give it something.",
    oanti: "Take both witnesses. Together the two gaps add up to nothing: show that one of them is $0$, and use that.",
    ostep: "Take the witness. The gap is either $0$ or it comes after some number: treat the two cases separately.",
    ototal: "Induct on $a$. In the step, what the induction hypothesis says splits into cases.",
    olt1: "Write the goal out with its definition. It is a theorem you have, about a different number.",
    oltle: "Take the witness for the strict step. The gap you need is one bigger.",
    oirr: "Take the witness. You end up adding something to $a$ without changing it, and that something can't be $0$.",
    oltt: "Unfold the $\\lt$: this is a quest you have already done.",
    otri: "Any two numbers compare one way or the other, and each way is either equal or a step below.",
    mz: "Induction, as with <i>Zero on the left</i>.",
    ms: "Induct on the letter the axioms can reach. Both sides can be pushed to the same shape.",
    mdist: "Induct on $c$. Either side of the goal can be the one you rewrite.",
    mcomm: "Induction, with the two theorems before this one for the two cases.",
    massoc: "Induct on $c$. The step needs the distributive law.",
    t1: "Write the $1$ out and let the axioms eat it.",
    pone: "Write the $1$ out. The power axioms take it from there.",
    p1: "Induct on the exponent.",
    padd: "Induct on $c$, the letter the axioms can reach.",
    ppow: "Induct on $c$. The step is the last quest backwards.",
  };
  for (const q of QUESTS) if (NUDGE[q.id]) q.nudge = NUDGE[q.id];

  /* optional theorems that pay once; they use every quest finished so far */
  const BOUNTIES = [
    { id: "b11", home: "add", name: "One plus one", goal: "1+1=2", pay: 1,
      proof: [refl("", "1+1"), rw("", [1], "addS"), rw("", [1, 0], "add0")] },
    { id: "b22", home: "add", name: "Two plus two", goal: "2+2=4", pay: 2,
      proof: [refl("", "2+2"), rw("", [1], "addS"), rw("", [1, 0], "addS"), rw("", [1, 0, 0], "add0")] },
    { id: "bss", home: "add", name: "Two successors", goal: "S(a)+S(b)=S(S(a+b))", pay: 2,
      proof: [refl("", "S(a)+S(b)"), rw("", [1], "addS"), rw("", [1, 0], "sadd")] },
    { id: "bswap", home: "add", name: "Swap the front", goal: "a+(b+c)=b+(a+c)", pay: 3,
      proof: [refl("", "a+(b+c)"), rw("", [1], "assoc", "rl"), rw("", [1, 0], "comm"), rw("", [1], "assoc")] },
    { id: "bmid", home: "add", name: "Middle four", goal: "(a+b)+(c+d)=(a+c)+(b+d)", pay: 5,
      proof: [refl("", "(a+b)+(c+d)"), rw("", [1], "assoc"), rw("", [1, 1], "assoc", "rl"), rw("", [1, 1, 0], "comm"), rw("", [1, 1], "assoc"), rw("", [1], "assoc", "rl")] },
    { id: "ln", home: "prop", name: "Triple negation", goal: "(((P->false)->false)->false)->(P->false)", pay: 4, worlds: ["prop"],
      intro: "$\\lnot\\lnot\\lnot P \\to \\lnot P$, with implication only: no Double negation axiom and nothing from logic.",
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
      intro: "$\\lor$ distributes over $\\land$ too. No cases needed: it is <i>Distributivity</i> seen through De Morgan's laws.",
      proof: [make("", "ir", { P: "P|(Q&R)" }), rw("", [1], "idn", "rl"), rw("", [1, 0], "idm"), rw("", [1, 0, 1], "idm2"), rw("", [1, 0], "idist"),
        rw("", [1, 0, 0], "idm", "rl"), rw("", [1, 0, 1], "idm", "rl"), rw("", [1, 0], "idm2", "rl"), rw("", [1], "idn")] },
    { id: "babs", home: "iff", name: "Absorption", goal: "P&(P|Q)<->P", pay: 3,
      proof: [applyR("", "landi"), assume("1"), cases("1a", 0), assume("2"), applyR("2a", "landi"), rule("2a2", 0, "le", [], { Q: "Q" })] },
    { id: "bnil", home: "set", name: "Nothing, built", goal: "{x | false} = empty", pay: 2, pin: true,
      proof: [applyR("", "ext"), fix("1"), make("1f", "ir", { P: "false" })] },
    { id: "bdab", home: "div", name: "A divisor of its multiples", goal: "a divides a*b", pay: 2,
      proof: [witness("", "b"), refl("w", "a*b")] },
    { id: "bdsq", home: "div", name: "A divisor of its square", goal: "a divides a^2", pay: 3,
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
  const SHOP = [
    { id: "add0", gate: true, price: 0, after: ["refl0"] },
    { id: "addS", gate: true, price: 0, after: ["zz"] },
    { id: "induct", gate: true, price: 0, after: ["zz"] },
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
    { id: "autofill", name: "Autofill", price: 3, text: "The Block press of refl offers the two sides of the goal, and Induction offers the letters, so you type less." },
    { id: "quick", name: "Goal buttons", price: 4, text: "When the goal reads t = t (or P ↔ P), a refl button on it closes it. When the goal is an implication or a ¬, an assume button runs Assume; when it is a ∀, a fix button runs Fix. One tap instead of opening the machine." },
    { id: "scanner", name: "Scanner", price: 6, text: "Tap a part of a block or of the goal with no machine open to list every machine that fits it, and see where the open machine fits." },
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
  const bountyOpen = (b, done, owned) => b.tools.every(id => (gate(id) ? owned.has(id) : id in done));
  /* does a world work with numbers (so refl belongs on its floor)? */
  const numeric = w => QUESTS.some(q => q.world === w && q.goal.includes("="));
  /* a shop item is on sale once the quests it comes after are finished */
  const onSale = (id, done) => { const it = SHOP.find(x => x.id === id); return !!it && all(it.after, done); };
  /* quests taken out of the game (airetho: Using an implication was modus ponens stamped): finished ones keep paying */
  const RETIRED = { pmp: { pay: 3, par: 3 }, beq: { pay: 2, par: -1 } };   // beq: the bounty that the Symmetry ↔ quest replaced (no par bonus)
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
    return [...mine(owned, w).filter(m => !later(m)), ...QUESTS.slice(0, i).filter(q => done.has(q.id) && sees(w, q.world)).map(L.questMachine)];
  }
  /* machines for bounties and the playground: the shop machines owned and every finished quest */
  function playMachines(done, owned, worlds) {
    const ok = w => !worlds || w === "any" || worlds.includes(w);
    return [...mine(owned).filter(m => ok(m.w)), ...QUESTS.filter(q => done.has(q.id) && ok(q.world)).map(L.questMachine)];
  }

  root.MathcraftQuests = { GATES, WORLDS, SEES, sees, TACTICS, QUESTS, BOUNTIES, SHOP, PAR_BONUS, SUPERSEDES, RETIRED, PIN, PIN_ALL, gate, machinesFor, playMachines, par, price, isOpen, bountyOpen, numeric, onSale, missing, earned, balance, canBuy };
})(typeof window !== "undefined" ? window : globalThis);
