// Amog Space Program — physics, progression and economy regression tests.
// Run: node --test tools/amog-space-program/asp.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
// Node 22+ has an experimental localStorage that warns when touched; the
// game only needs a plain key/value store.
const store = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k) } });
const { runBot, seeded } = await import('./bot.mjs');
const require = createRequire(import.meta.url);
const P = require('../../public/amog-space-program/js/physics.js');
const D = require('../../public/amog-space-program/js/data.js');
const G = require('../../public/amog-space-program/js/game.js');

function stage(id, n, tanks, dryFrac = D.TANK.dryFrac, vac = false) {
  const e0 = D.ENGINES[id];
  const e = vac && e0.vac ? { ...e0, ve: e0.ve * e0.vac } : e0;
  return { engine: e, engineCount: n, tanks, tankFuel: D.TANK.fuel, tankDry: D.TANK.fuel * dryFrac * (e0.dryMult || 1) };
}
function fly(stages, opts = {}) {
  const f = new P.Flight({
    stages, payload: opts.payload ?? D.PAYLOAD_MASS,
    cdA: opts.cdA ?? D.BASE_CDA,
    turnStart: opts.turnStart ?? 0, turnEnd: opts.turnEnd ?? 0
  });
  while (f.status === 'flying' && f.t < 7200) f.advance(120);
  return f;
}
// a clean game for each test
function fresh() {
  G.state = G.freshState();
  G.flight = null; G.flightMeta = null; G.log = []; G.ledger = {}; G._autoT = 0;
  G.missionHold = false; G.listeners = {}; G.warp = 1;
  G.rng = seeded(7);
  // the autopilot stands in for the pilot, and the (switched off) mission automation stays covered
  G.scripted = true; D.AUTO_MISSIONS = true;
  return G.state;
}
function researchAll(pred) {
  for (const r of D.RESEARCH) if (pred(r)) G.state.research[r.id] = true;
}
const phase1 = (r) => !r.requiresOrbit && !r.requiresMission && !r.requiresStar;

// ---- Physics ----------------------------------------------------------------

test('rocket equation is exact', () => {
  assert.ok(Math.abs(P.tsiolkovsky(3600, 4, 1) - 3600 * Math.log(4)) < 1e-9);
  const c = P.C.C_LIGHT;
  const dv = P.tsiolkovskyRel(1e8, 20, 1);
  assert.ok(Math.abs(dv - c * Math.tanh((1e8 / c) * Math.log(20))) < 1e-6);
  assert.ok(dv < c);
});

test('air density is exponential and cuts off', () => {
  assert.ok(Math.abs(P.airDensity(0) - 1.225) < 1e-9);
  assert.ok(Math.abs(P.airDensity(8500) - 1.225 / Math.E) < 1e-3);
  assert.equal(P.airDensity(200e3), 0);
});

test('starter rocket flies about a kilometer and crashes', () => {
  const f = fly([stage('fizz', 1, 1)]);
  assert.equal(f.status, 'crashed');
  assert.ok(f.maxAlt > 300 && f.maxAlt < 3000, `apogee ${f.maxAlt}`);
});

test('TWR<1 stack holds on the pad, then staggers off once light enough', () => {
  const f = fly([stage('fizz', 1, 3)]);
  assert.notEqual(f.status, 'flying');
  assert.ok(f.maxAlt > 0, 'should eventually lift off');
  assert.ok(f.maxAlt < 20e3, `weak late liftoff only, got ${f.maxAlt}`);
});

test('flagship chemical config achieves orbit (progression gate)', () => {
  const m3 = 0.055, a3 = D.BASE_CDA * 0.4;
  const f = fly(
    [stage('raptor', 1, 28, m3), stage('merlin', 1, 14, m3, true), stage('kestrel', 1, 5, m3, true)],
    { cdA: a3, turnStart: 1000, turnEnd: 30000 });
  assert.equal(f.status, 'orbit');
  assert.ok(f.periapsis > P.C.ORBIT_MIN);
  assert.ok(f.remainingDv() > 300, 'with a little to spare');
});

test('under-powered guided build does NOT reach orbit', () => {
  const m2 = 0.07, a3 = D.BASE_CDA * 0.4;
  const f = fly(
    [stage('merlin', 1, 20, m2), stage('kestrel', 1, 8, m2)],
    { cdA: a3, turnStart: 500, turnEnd: 25000 });
  assert.notEqual(f.status, 'orbit');
});

test('every guided flight terminates (no hangs)', () => {
  const combos = [
    [[stage('kestrel', 1, 7)], { cdA: D.BASE_CDA * 0.55 }],
    [[stage('merlin', 1, 14)], { cdA: D.BASE_CDA * 0.55, turnStart: 500, turnEnd: 20000 }],
    [[stage('raptor', 1, 24, 0.05), stage('merlin', 1, 12, 0.05, true)],
      { cdA: D.BASE_CDA * 0.4, turnStart: 500, turnEnd: 60000 }],
  ];
  for (const [stages, opts] of combos) {
    const f = fly(stages, opts);
    assert.notEqual(f.status, 'flying', `hung: ${JSON.stringify(opts)}`);
  }
});

test('NERVA is an upgrade over hydrolox, not a cliff', () => {
  // same stack, swap only the top stage engine: a real gain, but bounded
  const lower = (dry) => [stage('raptor', 3, 60, dry), stage('raptor', 1, 60, dry, true), stage('raptor', 1, 40, dry, true)];
  const opts = { cdA: D.BASE_CDA * 0.4, turnStart: 1000, turnEnd: 30000, payload: 300 };
  const h = fly([...lower(0.045), stage('hydra', 1, 30, 0.045)], opts);
  const n = fly([...lower(0.045), stage('nerva', 1, 30, 0.045)], opts);
  assert.equal(h.status, 'orbit'); assert.equal(n.status, 'orbit');
  const gain = n.remainingDv() / h.remainingDv();
  assert.ok(gain > 1.1 && gain < 1.6, `NERVA/hydra budget ratio ${gain.toFixed(2)}`);
});

// ---- Data consistency -------------------------------------------------------

test('mission data is consistent', () => {
  const ids = new Set(D.MISSIONS.map(m => m.id));
  assert.equal(ids.size, D.MISSIONS.length, 'duplicate mission ids');
  for (const m of D.MISSIONS) {
    if (m.requires) assert.ok(ids.has(m.requires), `${m.id} requires unknown ${m.requires}`);
    if (m.assistDv) assert.ok(m.assistDv < m.dv, `${m.id} assist should discount`);
    if (m.aeroDv) assert.ok(m.aeroDv < m.dv, `${m.id} aerobraking should discount`);
    assert.ok(m.dv > 0 && m.funds > 0 && m.sci > 0 && m.time > 0 && m.payload > 0);
    assert.ok(m.cost > 0 && m.cost < m.funds, `${m.id} must be net-positive`);
    if (m.window) assert.ok(m.window > 30);
  }
});

test('research prerequisites and gates all exist; every engine has its research', () => {
  const ids = new Set(D.RESEARCH.map(r => r.id));
  const missions = new Set(D.MISSIONS.map(m => m.id));
  const stars = new Set(D.STARS.map(s => s.id));
  assert.equal(ids.size, D.RESEARCH.length, 'duplicate research ids');
  for (const r of D.RESEARCH) {
    for (const req of r.requires || []) assert.ok(ids.has(req), `${r.id} requires unknown ${req}`);
    if (r.requiresMission) assert.ok(missions.has(r.requiresMission), `${r.id}: unknown mission`);
    if (r.requiresStar) assert.ok(stars.has(r.requiresStar), `${r.id}: unknown star`);
    assert.ok(r.cost && (r.cost.funds > 0 || r.cost.sci > 0), `${r.id} must cost something`);
  }
  for (const e of Object.values(D.ENGINES)) {
    if (e.research) assert.ok(ids.has(e.research), `${e.id}: research ${e.research} missing`);
  }
  for (const w of D.WARPS) if (w.research) assert.ok(ids.has(w.research));
});

test('economy sanity', () => {
  assert.equal(D.launchScience(4000), 0);
  assert.ok(D.launchScience(100e3) > 0);
  assert.ok(D.launchScience(30000e3) < 3 * D.launchScience(200e3));
  const lofted = D.launchPayout(2000e3, 6000, false, 1);
  const orbital = D.launchPayout(180e3, 7800, true, 1);
  assert.ok(orbital > lofted, `orbital ${orbital} vs lofted ${lofted}`);
  assert.equal(D.fmt(1234567).endsWith('M'), true);
  // tank factory stays affordable past the heavy-lift caps (no 1.5^60 blowup)
  const t = D.STRUCTURE.tanks;
  assert.ok(D.structureCost(t, 77) < 1e8, `tank #80 costs ${D.structureCost(t, 77)}`);
  assert.ok(D.structureCost(t, 5) < D.structureCost(t, 6));
});

// ---- Research → engine (no second purchase) -----------------------------------

test('researching an engine is all it takes to fly it', () => {
  const st = fresh();
  st.bestAlt = 6e3; st.funds = 1e6; st.sci = 1e4;
  assert.equal(G.engineAllowed('kestrel', 0), false);
  const r = G.researchById('engKestrel');
  const f0 = st.funds, s0 = st.sci;
  assert.ok(G.buyResearch('engKestrel'));
  assert.equal(st.funds, f0 - r.cost.funds);
  assert.equal(st.sci, s0 - r.cost.sci);
  assert.equal(G.engineAllowed('kestrel', 0), true);
  assert.ok(G.setStageEngine(0, 'kestrel'));
  assert.equal(G.launchBlocker(), '');
  // there is no separate engine shop any more
  assert.equal(G.buyEngine, undefined);
});

test('research gates: altitude, prerequisites, missions', () => {
  const st = fresh();
  st.funds = 1e9; st.sci = 1e9;
  assert.equal(G.buyResearch('engKestrel'), false, 'needs 5 km first');
  st.bestAlt = 5e3;
  assert.equal(G.buyResearch('engMerlin'), false, 'needs Kestrel first');
  assert.ok(G.buyResearch('engKestrel'));
  assert.equal(G.buyResearch('engHydra'), false, 'needs the MEO mission');
  st.gotOrbit = true; st.missionsDone.meo = 1;
  assert.ok(G.buyResearch('engHydra'));
});

test('vacuum engines and ion drives cannot be stage 1', () => {
  const st = fresh();
  st.research.engHydra = st.research.engIon = st.research.stage2 = true;
  assert.equal(G.engineAllowed('hydra', 0), false);
  assert.equal(G.engineAllowed('ion', 0), false);
  assert.equal(G.engineAllowed('hydra', 1), true);
  assert.equal(G.setStageEngine(0, 'hydra'), false);
  st.design.stages = [{ engine: 'hydra', count: 1, tanks: 2 }];
  assert.ok(G.resolveDesign().invalid);
  assert.ok(G.launchBlocker());
});

// ---- Max buttons -------------------------------------------------------------

test('max / min / clamping for stage engines and tanks', () => {
  const st = fresh();
  st.structure.tanks = 5; st.structure.engines = 2;
  assert.equal(G.setStageField(0, 'tanks', 'max'), G.maxTanks());
  assert.equal(st.design.stages[0].tanks, 7);
  assert.equal(G.setStageField(0, 'count', 'max'), 3);
  assert.equal(G.setStageField(0, 'tanks', 'min'), 0);
  assert.equal(G.setStageField(0, 'count', 'min'), 1);
  assert.equal(G.setStageField(0, 'tanks', 999), 7, 'clamped to cap');
  assert.equal(G.setStageField(0, 'count', -4), 1, 'at least one engine');
  assert.equal(G.setStageField(0, 'tanks', 'banana'), null);
  assert.equal(G.setStageField(5, 'tanks', 1), null, 'no such stage');
});

test('buy-max buys exactly what you can afford', () => {
  const st = fresh();
  const spec = D.STRUCTURE.tanks;
  let total = 0, n = 0;
  while (n < 6) total += D.structureCost(spec, n++);
  st.funds = total + D.structureCost(spec, 6) - 1;   // one short of the 7th
  assert.equal(G.buyStructureMax('tanks'), 6);
  assert.equal(st.structure.tanks, 6);
  assert.ok(st.funds < D.structureCost(spec, 6));
  // respects the tank cap (30 before heavy-lift)
  st.funds = 1e12;
  G.buyStructureMax('tanks');
  assert.equal(G.maxTanks(), 30);
  st.research.heavy1 = true;
  G.buyStructureMax('tanks');
  assert.equal(G.maxTanks(), 45);
});

// ---- Sim speed ----------------------------------------------------------------

test('sim speed: 16x from the start, faster speeds are research', () => {
  const st = fresh();
  assert.deepEqual(G.warpOptions(), [1, 2, 4, 8, 16]);
  assert.equal(G.maxWarp(), 16);
  assert.equal(G.setWarp(64), false);
  assert.ok(G.setWarp(16));
  st.research.warp1 = true;
  assert.equal(G.maxWarp(), 64);
  assert.ok(G.setWarp(32));
  st.research.warp2 = true; st.research.warp3 = true;
  assert.equal(G.maxWarp(), 1024);
});

// ---- Launch costs, crew ------------------------------------------------------

test('hardware comes out of the earnings, capped at half: launch while broke, every flight keeps half its payout', () => {
  const st = fresh();
  assert.equal(G.launchCost(), 0);
  st.research.engSundancer = true; st.research.engKestrel = true;
  // broke, with an expensive rocket: you can still launch
  G.setStageEngine(0, 'kestrel');
  st.funds = 0;
  assert.ok(G.launchCost() > 0);
  assert.equal(G.launchBlocker(), '');
  // a flop earns less than its hardware and still keeps half its payout
  assert.ok(G.launch(true));
  G.flight.status = 'aborted';
  const flop = G.endFlight();
  assert.ok(flop.funds < flop.cost);
  assert.ok(Math.abs(flop.net - flop.funds / 2) < 1e-9);
  assert.ok(Math.abs(st.funds - flop.net) < 1e-6);
  // a good flight nets earnings minus hardware
  G.setStageEngine(0, 'sundancer');
  st.design.stages[0].tanks = Math.min(2, G.maxTanks());
  const fly = () => { assert.ok(G.launch(true)); while (G.flight.status === 'flying') G.flight.advance(60); return G.endFlight(); };
  fly(); // the first one also claims one-time altitude milestones
  const before = st.funds, r = fly();
  assert.ok(r.funds > r.cost);
  assert.ok(Math.abs(r.net - G.flightNet(r.funds, r.cost)) < 1e-9);
  assert.ok(r.net >= r.funds / 2);
  assert.ok(Math.abs(st.funds - before - r.net) < 1e-6, `gained ${st.funds - before}, net ${r.net}`);
});

test('every newly researched first-stage engine has a profitable single-stage design', () => {
  // the "research an engine, slap it on, go broke" trap from airetho's playtest
  const P = createRequire(import.meta.url)('../../public/amog-space-program/js/physics.js');
  for (const [id, cd] of [['sundancer', 1], ['kestrel', 1], ['merlin', 0.55], ['raptor', 0.55]]) {
    const e = D.ENGINES[id];
    let best = -Infinity;
    for (let t = 2; t <= 20; t += 2) {
      const f = new P.Flight({ stages: [{ engine: e, engineCount: 1, tanks: t, tankFuel: D.TANK.fuel, tankDry: D.TANK.fuel * D.TANK.dryFrac * (e.dryMult || 1) }],
        payload: D.PAYLOAD_MASS, cdA: D.BASE_CDA * cd, turnStart: 0, turnEnd: 0 });
      while (f.status === 'flying' && f.t < 3600) f.advance(60);
      best = Math.max(best, D.launchPayout(f.maxAlt, f.maxSpeed, f.status === 'orbit', 1) - (e.unit + e.tank * t));
    }
    assert.ok(best > 0, `${id}: best single-stage profit ${best}`);
  }
});

test('ground crew re-flies the last free flight on credit, never stalls', () => {
  const st = fresh();
  st.research.crew1 = true; st.autolaunch = true;
  st.lastYield = { funds: 500, sci: 1, orbit: false, cost: 100, t: 60, name: 'x' };
  st.funds = 0;
  G.tick(G.autoInterval() * 10 + 0.01);
  assert.ok(Math.abs(st.funds - 4000) < 1e-6, `funds ${st.funds}`);
  // a job whose hardware outweighs its payout still keeps half the payout
  st.lastYield.funds = 50; st.funds = 0;
  G.tick(G.autoInterval() * 3 + 0.01);
  assert.ok(Math.abs(st.funds - 75) < 1e-6, `funds ${st.funds}`);
});

// ---- Contracts ----------------------------------------------------------------

test('contracts: board is bounded, they expire, and pay exactly once', () => {
  const st = fresh();
  st.bestAlt = 20e3; st.bestSpeed = 600;
  for (let i = 0; i < 200; i++) G.tick(10);       // 2000 s
  assert.ok(st.contracts.length <= D.CONTRACTS.board);
  assert.ok(st.contractSeq <= Math.ceil(2000 / D.CONTRACTS.every) + 1, 'rate-limited offers');
  // complete one by flying something that meets it
  const c = st.contracts.find((x) => x.kind === 'alt');
  if (c) {
    st.objective = { kind: 'contract', id: c.id };
    st.research.engSundancer = st.research.engKestrel = true;
    st.structure.tanks = 10; st.structure.engines = 3;
    st.design.stages = [{ engine: 'kestrel', count: 2, tanks: 8 }];
    st.funds = 1e6;
    const f0 = st.funds;
    assert.ok(G.launch(true));
    while (G.flight.status === 'flying') G.flight.advance(200);
    const res = G.endFlight();
    if (res.maxAlt >= c.target) {
      assert.equal(res.contract.id, c.id);
      assert.ok(!st.contracts.includes(c));
      assert.ok(st.funds > f0);
    }
  }
  // expiry
  st.contracts.forEach((x) => { x.expires = st.clock - 1; });
  G.tick(0.1);
  assert.equal(st.contracts.filter((x) => x.expires < st.clock).length, 0);
});

// ---- Missions -----------------------------------------------------------------

function orbitalState() {
  const st = fresh();
  researchAll(phase1);
  st.gotOrbit = true; st.bestAlt = 1e6; st.funds = 1e9; st.sci = 1e9;
  return st;
}

test('missions need a proven vehicle with enough payload and Δv; slots limit concurrency', () => {
  const st = orbitalState();
  const m = G.missionById('weather');
  assert.equal(G.dispatch('weather'), null, 'no vehicle yet');
  st.vehicles.push({ key: 'a', name: 'A', payload: 100, budget: 5000, ionDv: 0, stages: [{ engine: 'merlin', count: 1, tanks: 10 }] });
  assert.equal(G.dispatch('weather'), null, 'payload too light');
  st.vehicles.push({ key: 'b', name: 'B', payload: 300, budget: 400, ionDv: 0, stages: [{ engine: 'merlin', count: 1, tanks: 10 }] });
  const am = G.dispatch('weather', 'direct', true);
  assert.ok(am);
  assert.equal(G.missionSlots(), 1);
  assert.equal(G.dispatch('weather'), null, 'slot busy');
  st.research.dsn1 = true;
  assert.ok(G.dispatch('weather'));
  // completion pays, repeats pay less
  G.tick(m.time + 1);
  assert.equal(st.missions.length, 0);
  assert.equal(st.missionsDone.weather, 2);
  const r1 = G.missionReward(m, 1), r5 = G.missionReward(m, 5), r50 = G.missionReward(m, 50);
  assert.ok(r1.funds < m.funds && r5.funds < r1.funds);
  assert.ok(r50.funds >= m.funds * D.REPEAT.fundsFloor - 1e-9);
  assert.ok(r50.sci < 1e-6 * m.sci + 1, 'repeat science dries up');
});

test('launch windows: off-window needs more Δv; auto-dispatch waits for the window', () => {
  const st = orbitalState();
  st.missionsDone = { weather: 1, meo: 1, moonFlyby: 1, moonOrbit: 1 };
  const m = G.missionById('marsFlyby');
  let tOpen = -1, tShut = -1;
  for (let t = 0; t < m.window * 2; t++) {
    if (G.missionWindow(m, t).open && tOpen < 0) tOpen = t;
    if (!G.missionWindow(m, t).open && tShut < 0) tShut = t;
  }
  assert.ok(tOpen >= 0 && tShut >= 0);
  assert.equal(G.missionNeed(m, 'direct', tShut), Math.round(m.dv * D.WINDOW.offPenalty));
  assert.equal(G.missionNeed(m, 'direct', tOpen), m.dv);
  // auto-dispatch: only inside the window
  st.research.dispatch = true;
  st.vehicles.push({ key: 'v', name: 'V', payload: 500, budget: m.dv * 2, ionDv: 0, stages: [{ engine: 'merlin', count: 1, tanks: 10 }] });
  st.clock = tShut;
  G.setAutoMission('marsFlyby', true);
  G.tick(0.01);
  assert.equal(st.missions.length, 0, 'waits for the window');
  st.clock = tOpen + (tOpen < tShut ? 0 : m.window);
  while (!G.missionWindow(m).open) st.clock += 1;
  G.tick(0.01);
  assert.equal(st.missions.length, 1);
});

test('flying a mission objective to orbit sends the probe and records the vehicle', () => {
  const st = orbitalState();
  st.missionsDone = {};
  st.structure.tanks = 28; st.structure.engines = 8;
  st.design = { stages: [{ engine: 'raptor', count: 3, tanks: 30 }, { engine: 'raptor', count: 1, tanks: 30 },
    { engine: 'kestrel', count: 1, tanks: 8 }], guidanceOn: true, turnStart: 1000, turnEnd: 30000 };
  assert.ok(G.setObjective({ kind: 'mission', id: 'weather' }));
  assert.equal(G.resolveDesign().probe, 300);
  assert.ok(G.launch(true));
  while (G.flight.status === 'flying') G.flight.advance(200);
  const res = G.endFlight();
  assert.equal(res.status, 'orbit');
  assert.ok(res.mission, res.missionWhy);
  assert.equal(st.vehicles.length, 1);
  assert.equal(st.vehicles[0].payload, 300);
  assert.equal(res.satDeployed, false, 'the payload left for its mission');
});

// ---- Phase 3: no unlimited-money probes ---------------------------------------

function phase3State() {
  const st = orbitalState();
  researchAll(() => true);
  D.MISSIONS.forEach((m) => { st.missionsDone[m.id] = 1; });
  st.funds = 1e12;
  return st;
}

test('repeat flybys pay no funds and a vanishing amount of science', () => {
  const st = phase3State();
  const star = G.starById('alphacen');
  const first = G.starReward(star, 'flyby');
  assert.ok(first.funds > 0);
  st.flybys.alphacen = 1;
  let totalSci = 0;
  for (let k = 1; k < 60; k++) {
    st.flybys.alphacen = k;
    const r = G.starReward(star, 'flyby');
    assert.equal(r.funds, 0);
    totalSci += r.sci;
  }
  // geometric series: all repeats together are worth less than the first visit
  assert.ok(totalSci < first.sci, `repeat science ${totalSci} vs first ${first.sci}`);
});

test('spamming cheap probes cannot farm money (shipyard slots + no repeat funds)', () => {
  const st = phase3State();
  st.colonies = {};
  st.research.yard2 = st.research.yard3 = st.research.yard4 = false;
  assert.equal(G.shipSlots(), 1);
  const firstVisit = G.starReward(G.starById('heliopause'), 'flyby').funds;
  assert.ok(G.launchShip('sail', 1, 'flyby', 'heliopause'));
  assert.equal(G.launchShip('sail', 1, 'flyby', 'heliopause'), false, 'one slot');
  // fly the same cheap target over and over for a long time
  const f0 = st.funds;
  let spent = 0;
  for (let i = 0; i < 400; i++) {
    G.tick(5);
    if (!st.ships.length) {
      spent += G.shipCost('sail', 1, 'flyby', 'heliopause');
      G.launchShip('sail', 1, 'flyby', 'heliopause');
    }
  }
  assert.ok(st.flybys.heliopause > 10, 'it really did fly many times');
  // net funds gained is at most the first-visit payout
  assert.ok(st.funds - f0 <= firstVisit + 1, `net ${st.funds - f0} vs first ${firstVisit}`);
});

test('precursor targets cannot be colonized; colonies need a brake; stars unlock in order', () => {
  const st = phase3State();
  assert.match(G.shipBlocker('orion', 20, 'colonize', 'heliopause'), /flyby only/);
  // a cheap sail can't skip ahead to the far, valuable stars
  assert.match(G.shipBlocker('sail', 1, 'flyby', 'kepler'), /nav data/);
  for (const s of D.STARS) if (s.id !== 'kepler' && D.STARS.indexOf(s) < D.STARS.findIndex((x) => x.id === 'kepler')) st.flybys[s.id] = 1;
  assert.equal(G.shipBlocker('sail', 1, 'flyby', 'kepler'), '');
  st.research.magsail = false;
  assert.match(G.shipBlocker('sail', 1, 'colonize', 'alphacen'), /brake/);
  // colony ships carry settlers: they cost a share of the star's value
  const ac = G.starById('alphacen');
  assert.ok(G.shipCost('orion', 20, 'colonize', 'alphacen') >= ac.funds * D.COLONY.settlers);
  const rw = G.starReward(ac, 'colonize');
  assert.ok(rw.colony && rw.funds > 0 && rw.funds < G.shipCost('sail', 1, 'colonize', 'alphacen'),
    'a colony repays part of its settlers; the ×2 income is the real prize');
  // and star rewards ignore income multipliers (that was the old runaway)
  st.colonies = { barnard: true, sirius: true };
  assert.equal(G.starReward(ac, 'colonize').funds, rw.funds);
});

test('long idle with every automation on stays linear (no runaway loop)', () => {
  const st = phase3State();
  st.colonies = {};
  st.sats = G.satCap();
  st.autolaunch = true;
  st.lastYield = { funds: 20000, sci: 30, orbit: true, cost: 5000, t: 600, name: 'x' };
  st.vehicles.push({ key: 'v', name: 'V', payload: 1000, budget: 20000, ionDv: 0, stages: [{ engine: 'raptor', count: 1, tanks: 10 }] });
  D.MISSIONS.forEach((m) => G.setAutoMission(m.id, true));
  const f0 = st.funds;
  G.fastForward(3600);
  const h1 = st.funds - f0;
  G.fastForward(3600);
  const h2 = st.funds - f0 - h1;
  assert.ok(h1 > 0);
  // second hour earns about the same as the first (repeats decay to a floor)
  assert.ok(h2 < h1 * 1.2, `hour 1 ${h1}, hour 2 ${h2}`);
});

// ---- Saves ----------------------------------------------------------------------

function v1Save() {
  return {
    funds: 123456, sci: 789, bestAlt: 250000, bestSpeed: 7900, gotOrbit: true, bestBudget: 2500,
    milestones: { alt300: true, alt1000: true, orbit: true },
    research: { aero1: true, mc1: true, mc2: true, engKestrel: true, dsn: true, guidance: true, stage2: true },
    engines: { fizz: true, sundancer: true, kestrel: true, merlin: true },
    structure: { tanks: 10, engines: 3, constellation: 1 },
    design: { stages: [{ engine: 'merlin', count: 2, tanks: 20 }, { engine: 'kestrel', count: 1, tanks: 8 }],
      turnStart: 500, turnEnd: 30000, guidanceOn: true },
    sats: 6, missionsDone: { moonFlyby: 2 },
    activeMission: { id: 'moonOrbit', t0: Date.now() / 1000 - 10, dur: 30, mult: 1.5 },
    autolaunch: true, lastYield: { funds: 5000, sci: 20, orbit: true },
    ships: [], colonies: {}, flybys: { alphacen: true },
    warpLevel: 2, outsourced: 3, totalLaunches: 200, timePlayed: 5000,
    won: false, wonShown: false, lastSave: Date.now() - 1000
  };
}

test('v1 saves migrate: engines become research, nothing earned is lost, no windfall', () => {
  fresh();
  const s = G.sanitizeState(v1Save());
  assert.equal(s.v, G.SAVE_VERSION);
  assert.equal(s.migratedFrom, 1);
  assert.equal(s.migrationShown, false, 'the player gets a what-changed notice');
  assert.equal(s.funds, 123456); assert.equal(s.sci, 789);
  // owned engines -> researched
  for (const id of ['engSundancer', 'engKestrel', 'engMerlin']) assert.ok(s.research[id], id);
  // renamed research
  assert.ok(s.research.crew1 && s.research.crew2 && s.research.dsn1);
  assert.equal(s.research.mc1, undefined);
  // 256x used to be free: veterans keep it
  assert.ok(s.research.warp1 && s.research.warp2);
  // active mission moved onto the game clock, keeps its landing bonus
  assert.equal(s.missions.length, 1);
  assert.equal(s.missions[0].id, 'moonOrbit');
  assert.ok(s.missions[0].dur > 0 && s.missions[0].dur <= 30);
  assert.equal(s.missions[0].mult, 1.5);
  assert.equal(s.activeMission, undefined);
  // new intro missions credited so nothing already open gets re-locked
  assert.ok(s.missionsDone.weather && s.missionsDone.meo && s.missionsDone.moonFlyby === 2);
  assert.equal(s.flybys.alphacen, 1);
  assert.equal(s.engines, undefined); assert.equal(s.bestBudget, undefined);
  // milestones already flown past are claimed without paying
  assert.ok(s.milestones.alt100000 && s.milestones.alt200000 && s.milestones.spd7800);
  assert.equal(s.milestones.alt1000000, undefined);
  // the crew needs a fresh flight under the new economy
  assert.equal(s.lastYield, null);
  // design survived and is valid
  G.state = s;
  G.clampDesign();
  assert.equal(G.resolveDesign().invalid, '');
  assert.equal(s.design.stages[0].engine, 'merlin');
});

test('migration via import, export/import round-trip, junk and future saves rejected', () => {
  fresh();
  const enc = (o) => Buffer.from(unescape(encodeURIComponent(JSON.stringify(o))), 'binary').toString('base64');
  globalThis.atob = (b) => Buffer.from(b, 'base64').toString('binary');
  globalThis.btoa = (b) => Buffer.from(b, 'binary').toString('base64');
  assert.ok(G.importSave(enc(v1Save())));
  assert.equal(G.state.v, G.SAVE_VERSION);
  G.state.funds = 42;
  const out = G.exportSave();
  fresh();
  assert.ok(G.importSave(out));
  assert.equal(G.state.funds, 42);
  assert.equal(G.importSave('not base64 at all %%%'), false);
  assert.equal(G.importSave(enc({ v: 99, funds: 1 })), false);
  // garbage fields are repaired, not fatal
  const junk = G.sanitizeState({ v: 2, funds: -5, sci: 'lots', design: { stages: [{ engine: 'warpdrive' }] },
    missions: [{ id: 'nope' }], vehicles: [null, { payload: 'x' }], contracts: 7, ships: [{ engine: 'sail' }] });
  assert.equal(junk.funds, 0); assert.equal(junk.sci, 0);
  assert.equal(junk.design.stages[0].engine, 'fizz');
  assert.deepEqual(junk.missions, []); assert.deepEqual(junk.vehicles, []);
  assert.deepEqual(junk.contracts, []); assert.deepEqual(junk.ships, []);
});

test('offline progress advances missions and the crew on the game clock', () => {
  const st = orbitalState();
  st.research.crew1 = true; st.autolaunch = true;
  st.lastYield = { funds: 1000, sci: 0, orbit: false, cost: 0, t: 30, name: 'x' };
  st.missions.push({ uid: 1, id: 'weather', t0: 0, dur: 100, traj: 'direct', mult: 1, ion: false });
  const f0 = st.funds;
  G.fastForward(600);
  assert.equal(st.missions.length, 0);
  assert.equal(st.missionsDone.weather, 1);
  assert.ok(st.funds > f0 + 600 / G.autoInterval() * 1000 * 0.9);
});

// ---- Flying by hand (#41) -------------------------------------------------------

const DEG = Math.PI / 180;
const flagship = () => [stage('raptor', 1, 28, 0.055), stage('merlin', 1, 14, 0.055, true), stage('kestrel', 1, 5, 0.055, true)];
function handFlight(stages, cdA = D.BASE_CDA) {
  return new P.Flight({ stages, payload: D.PAYLOAD_MASS, cdA, turnStart: 0, turnEnd: 0, manual: true });
}
// A pilot using nothing but the buttons: kick over at 800 m and press prograde, cut at a 180 km apoapsis,
// coast, burn flat (lifting the nose while sinking)
function pilot(f, kick) {
  let phase = 'up';
  while (f.status === 'flying' && f.t < 3000) {
    if (f.stageFuel <= 0) f.stage();
    f._orbitElements();
    const vert = (f.x * f.vx + f.y * f.vy) / Math.hypot(f.x, f.y);
    if (phase === 'up' && f.alt() > 800) { f.heading = kick * DEG; f.hold = true; phase = 'turn'; }
    else if (phase === 'turn' && f.apoapsis > 180e3) { f.throttle = 0; f.hold = false; phase = 'coast'; }
    else if (phase === 'coast' && f.alt() > 100e3 && (f.timeToApo() < 80 || vert < 0)) { f.throttle = 1; phase = 'burn'; }
    if (phase === 'burn') f.heading = (vert < -30 ? 70 : vert < 0 ? 82 : 90) * DEG;
    f.advance(1);
  }
  return f;
}

test('hand flying: the buttons alone reach orbit, and a good pilot can beat the autopilot', () => {
  const cdA = D.BASE_CDA * 0.4;
  const auto = fly(flagship(), { cdA, turnStart: 1000, turnEnd: 30000 });
  const rough = pilot(handFlight(flagship(), cdA), 25);
  const good = pilot(handFlight(flagship(), cdA), 45);
  assert.equal(rough.status, 'orbit'); assert.equal(good.status, 'orbit');
  assert.ok(rough.remainingDv() < auto.remainingDv(), 'a rough ascent costs Δv');
  assert.ok(good.remainingDv() > auto.remainingDv(), 'a good one beats the autopilot');
});

test('hand flying: waits on the pad, stages only when told, never drops the last stage', () => {
  const f = handFlight([stage('fizz', 1, 1), stage('fizz', 1, 1)]);
  f.throttle = 0; f.advance(30);
  assert.equal(f.status, 'flying'); assert.ok(f.held); assert.equal(f.alt(), 0);
  f.throttle = 1;
  while (f.stageFuel > 0) f.advance(1);
  const m = f.mass;
  f.advance(1);
  assert.equal(f.stageIndex, 0, 'an empty stage stays on until staged');
  assert.equal(f.mass, m);
  assert.equal(f.outOfFuel(), false);
  assert.ok(f.stage());
  assert.ok(f.mass < m);
  assert.equal(f.stage(), false, 'nothing to light after the last one');
  while (f.status === 'flying' && f.t < 600) f.advance(10);
  assert.equal(f.status, 'crashed');
  // throttle scales the burn
  const half = handFlight([stage('kestrel', 1, 8)]), full = handFlight([stage('kestrel', 1, 8)]);
  half.throttle = 0.5; half.advance(5); full.advance(5);
  const used = (x) => P.stageMasses(x.cfg.stages[0]).fuel - x.stageFuel;
  assert.ok(Math.abs(used(half) / used(full) - 0.5) < 1e-6);
});

test('hand flying: straight up at full throttle is the flight the game always had', () => {
  const a = fly([stage('kestrel', 1, 8)]), h = handFlight([stage('kestrel', 1, 8)]);
  while (h.status === 'flying' && h.t < 7200) h.advance(120);
  assert.ok(Math.abs(a.maxAlt - h.maxAlt) < 1, `${a.maxAlt} vs ${h.maxAlt}`);
});

test('prograde waits for the path when you tip over, and snaps on otherwise', () => {
  const f = handFlight(flagship(), D.BASE_CDA * 0.4);
  const path = () => Math.atan2(f.vx * f.y - f.vy * f.x, f.vx * f.x + f.vy * f.y);
  while (f.alt() < 800) f.advance(1);
  f.heading = 30 * DEG; f.hold = true;
  f.advance(1);
  assert.equal(f.heading, 30 * DEG, 'held while the path is still steeper');
  assert.ok(path() > 0 && path() < 30 * DEG);
  while (!f.caught) f.advance(1);
  f.advance(5);
  assert.ok(Math.abs(f.heading - path()) < 0.5 * DEG, 'now following');
  // nose pulled back up: pressing prograde goes straight to the path
  f.hold = false; f.advance(0.1); f.heading = 0; f.hold = true; f.advance(0.1);
  assert.ok(Math.abs(f.heading - path()) < 0.5 * DEG);
});

test('time to apoapsis is right, so coasting stops in the right place', () => {
  const f = handFlight(flagship(), D.BASE_CDA * 0.4);
  pilotUntilCoast(f);
  const t = f.timeToApo();
  assert.ok(t > 60 && t < 1500, `${t}`);
  f.advance(t);
  const vert = (f.x * f.vx + f.y * f.vy) / Math.hypot(f.x, f.y);
  assert.ok(Math.abs(vert) < 5, `vertical speed at apoapsis ${vert}`);
});
function pilotUntilCoast(f) {
  f.heading = 0;
  while (f.alt() < 800) f.advance(1);
  f.heading = 30 * DEG; f.hold = true;
  while (f.apoapsis < 180e3) { if (f.stageFuel <= 0) f.stage(); f.advance(1); f._orbitElements(); }
  f.throttle = 0;
  while (f.alt() < 145e3) f.advance(1);
}

test('the autopilot and the pilot can swap mid-flight', () => {
  const st = fresh();
  researchAll(phase1);
  G.scripted = false; D.AUTO_MISSIONS = false;
  st.structure.tanks = 28; st.structure.engines = 8;
  st.design = { stages: [{ engine: 'raptor', count: 3, tanks: 30 }, { engine: 'raptor', count: 1, tanks: 30 },
    { engine: 'kestrel', count: 1, tanks: 8 }], guidanceOn: false, turnStart: 1000, turnEnd: 30000 };
  assert.ok(G.launch(true));
  const f = G.flight;
  assert.equal(f.manual, true);
  f.advance(20);
  assert.ok(G.setAutopilot(true));
  f.advance(40);
  assert.equal(f.manual, false);
  assert.ok(f.heading > 0, 'the nose has started over');
  G.setAutopilot(false);
  assert.equal(f.manual, true);
  G.setAutopilot(true);
  while (f.status === 'flying') f.advance(120);
  assert.equal(f.status, 'orbit');
});

test('missions are flown by hand: no autopilot on them, no dispatch, Mission Control refunded', () => {
  const st = orbitalState();
  G.scripted = false; D.AUTO_MISSIONS = false;
  st.design = { stages: [{ engine: 'raptor', count: 1, tanks: 20 }], guidanceOn: true, turnStart: 1000, turnEnd: 30000 };
  assert.ok(G.launch(true));
  assert.equal(G.flight.manual, false, 'free flights may use the autopilot');
  G.flight.status = 'aborted'; G.endFlight();
  assert.ok(G.setObjective({ kind: 'mission', id: 'weather' }));
  assert.ok(G.launch(true));
  assert.equal(G.flight.manual, true);
  assert.equal(G.setAutopilot(true), false);
  G.flight.status = 'aborted'; G.endFlight();

  st.vehicles.push({ key: 'v', name: 'V', payload: 500, budget: 9000, ionDv: 0, stages: [{ engine: 'merlin', count: 1, tanks: 10 }] });
  assert.equal(G.dispatch('weather'), null);
  delete st.research.dispatch;
  st.missionsDone.weather = 1;
  assert.equal(G.canResearch('dispatch'), false);
  assert.equal(G.licensable(G.researchById('dispatch')), false);
  const r = G.researchById('dispatch');
  const s = G.sanitizeState({ v: 2, funds: 10, sci: 1, research: { dispatch: true }, autoMissions: { weather: 'direct' } });
  assert.equal(s.funds, 10 + r.cost.funds); assert.equal(s.sci, 1 + r.cost.sci);
  assert.equal(s.research.dispatch, undefined);
  assert.deepEqual(s.autoMissions, {});
  assert.equal(G.sanitizeState(s).funds, 10 + r.cost.funds, 'refunded once');
});

test('a mission keeps the launch window it lifted off in, and a job being flown does not expire', () => {
  const st = orbitalState();
  G.scripted = false; D.AUTO_MISSIONS = false;
  st.missionsDone = { weather: 1, meo: 1, moonFlyby: 1, moonOrbit: 1 };
  const m = G.missionById('marsFlyby');
  st.clock = 0;
  while (!G.missionWindow(m).open) st.clock += 1;
  assert.ok(G.setObjective({ kind: 'mission', id: 'marsFlyby' }));
  st.structure.tanks = 28;
  st.design.stages = [{ engine: 'raptor', count: 1, tanks: 20 }];
  assert.ok(G.launch(true));
  // a long climb: the window shuts on the way up
  st.clock += m.window * D.WINDOW.open + 1;
  assert.equal(G.missionWindow(m).open, false);
  G.flight.status = 'orbit';
  G.flight.remainingDv = () => m.dv + 10;
  assert.ok(G.endFlight().mission, 'departs on the lift-off window');

  st.missions = [];
  st.contracts = [{ id: 'c99', kind: 'alt', target: 1, payload: 25, funds: 10, sci: 0, expires: st.clock + 5 }];
  assert.ok(G.setObjective({ kind: 'contract', id: 'c99' }));
  assert.ok(G.launch(true));
  G.tick(60);
  assert.equal(st.contracts.filter((c) => c.id === 'c99').length, 1);
});

test('flying the same rocket worse does not downgrade the crew’s job', () => {
  const st = fresh();
  st.research.engKestrel = true;
  G.setStageEngine(0, 'kestrel');
  const go = (seconds) => { assert.ok(G.launch(true)); G.flight.advance(seconds); if (G.flight.status === 'flying') G.flight.status = 'aborted'; return G.endFlight(); };
  go(600);
  const best = st.lastYield.funds;
  go(2);
  assert.equal(st.lastYield.funds, best);
});

// ---- Pacing guard (the headless bot plays the real game) ----------------------

test('early game: rewarding first minutes, but no longer a sprint to space', () => {
  const r = runBot({ until: (s) => s.bestAlt >= 100e3, maxTime: 3 * 3600, seed: 3 });
  const m = r.marks;
  assert.ok(m.alt1000 !== undefined && m.alt1000 < 60, `1 km at ${m.alt1000}s`);
  assert.ok(m['r:engSundancer'] < 4 * 60, `first research at ${m['r:engSundancer']}s`);
  assert.ok(m.alt5000 < 8 * 60, `science by ${m.alt5000}s`);
  assert.ok(m.alt100000 > 6 * 60, `Kármán line already at ${m.alt100000}s`);
});

test('late-game hardware stays a minority of what a good orbital rocket earns', () => {
  // airetho's playtest: ~$440k of hardware per launch against ~$10k of reward
  const P = createRequire(import.meta.url)('../../public/amog-space-program/js/physics.js');
  const stg = (id, n, t) => ({ engine: D.ENGINES[id], engineCount: n, tanks: t, tankFuel: D.TANK.fuel, tankDry: D.TANK.fuel * 0.045 * (D.ENGINES[id].dryMult || 1) });
  for (const upper of ['hydra', 'nerva']) {
    const stages = [stg('raptor', 3, 60), stg('raptor', 1, 60), stg(upper, 1, 30)];
    const f = new P.Flight({ stages, payload: 300, cdA: D.BASE_CDA * 0.4, turnStart: 1000, turnEnd: 30000 });
    while (f.status === 'flying' && f.t < 7200) f.advance(60);
    const pay = D.launchPayout(f.maxAlt, f.maxSpeed, f.status === 'orbit', 1);
    const hw = stages.reduce((a, s) => a + s.engine.unit * s.engineCount + s.engine.tank * s.tanks, 0);
    assert.ok(hw < pay * 0.5, `${upper}: hardware ${hw} vs payout ${Math.round(pay)} (${f.status})`);
  }
});

// airetho's #28: heavy low-thrust upper stages crashed back down unless the pitch sliders were maxed out
test('guidance gets low-TWR upper stages (Hydra, NERVA) to orbit at any slider setting', () => {
  const st = fresh();
  researchAll((r) => !r.requiresStar && r.id !== 'nerva2');
  st.structure.tanks = 60; st.structure.engines = 8;
  const stages = [{ engine: 'raptor', count: 9, tanks: 80 }, { engine: 'raptor', count: 3, tanks: 60 },
    { engine: 'hydra', count: 2, tanks: 30 }, { engine: 'nerva', count: 1, tanks: 20 }];
  for (const [ts, te] of [[500, 12000], [1000, 30000], [2000, 50000], [5000, 80000]]) {
    const p = G.predict({ stages, guidanceOn: true, turnStart: ts, turnEnd: te }, 400);
    assert.equal(p.status, 'orbit', `pitch ${ts}/${te}`);
    assert.ok(p.budget > 3000, `pitch ${ts}/${te}: ${p.budget.toFixed(0)} m/s left`);
  }
});

test('auto-tune finds a pitch program at least as good as the current one, and predict matches a real flight', () => {
  const st = fresh();
  researchAll((r) => !r.requiresStar);
  st.structure.tanks = 60; st.structure.engines = 8;
  st.design = { stages: [{ engine: 'raptor', count: 9, tanks: 80 }, { engine: 'raptor', count: 3, tanks: 60 },
    { engine: 'hydra', count: 2, tanks: 30 }, { engine: 'nerva', count: 1, tanks: 20 }],
  guidanceOn: true, turnStart: 5000, turnEnd: 80000 };
  const before = G.predict();
  const t = G.tunePitch();
  const after = G.predict();
  assert.equal(st.design.turnStart, t.turnStart);
  assert.ok(after.status === 'orbit' && after.budget > before.budget + 1000, `${before.budget} -> ${after.budget}`);
  const f = G.simulate(st.design).flight;
  assert.equal(f.status, after.status);
  assert.ok(Math.abs(f.remainingDv() - after.budget) < 1);
});

test('ion tugs: one for one on ion-friendly missions, at the spiral rate elsewhere, none on landings', () => {
  const st = fresh();
  st.gotOrbit = true;
  const m = (id) => G.missionById(id);
  assert.equal(G.ionHelp(m('ceres'), 20000), 20000);
  assert.equal(G.ionHelp(m('moonLanding'), 20000), 0);
  assert.equal(G.ionHelp(m('venusLander'), 20000), 0);
  const v = m('voyager');
  assert.equal(G.ionHelp(v, 20000), Math.floor(20000 * D.ION.spiral));
  // airetho's 40 km/s tug flies solar escape on its own, slowly
  D.MISSIONS.forEach((x) => { if (x.id !== 'voyager') st.missionsDone[x.id] = 1; });
  st.funds = 1e9;
  const need = G.missionNeed(v, 'direct');
  st.vehicles = [{ key: 'a', name: 'A', payload: 400, budget: 0, ionDv: Math.ceil(need / D.ION.spiral) - 10, stages: [{ engine: 'raptor', count: 1, tanks: 10 }] }];
  assert.equal(G.dispatchPlan(v, 'direct').vehicle, null, 'just short');
  st.vehicles[0].ionDv = 40000;
  assert.ok(G.dispatchPlan(v, 'direct').vehicle);
  const am = G.dispatch('voyager', 'direct');
  assert.ok(am && am.ion, 'flies with an ion leg');
  assert.ok(Math.abs(am.dur - v.time * (1 + D.ION.slow)) < 1e-6, 'an all-ion trip is the slowest');
  // half chemical, half ion: in between
  st.missions = [];
  st.vehicles[0].budget = Math.round(need / 2);
  const am2 = G.dispatch('voyager', 'direct');
  assert.ok(am2.dur > v.time && am2.dur < v.time * (1 + D.ION.slow));
  // plenty of chemical Δv: the tug stays home
  st.missions = [];
  st.vehicles[0].budget = need;
  assert.equal(G.dispatch('voyager', 'direct').ion, false);
});

test('missions form one chain, and every mission-gated research points at a real mission', () => {
  D.MISSIONS.forEach((x, i) => {
    if (i === 0) assert.equal(x.requires, undefined);
    else assert.equal(x.requires, D.MISSIONS[i - 1].id, x.id + ' requires the one before');
  });
  D.RESEARCH.forEach((r) => { if (r.requiresMission) assert.ok(G.missionById(r.requiresMission), r.id); });
});

test('licensing: mission-gated research can be bought early for 5x the money, never the phase-3 tech', () => {
  const st = fresh();
  const nerva = G.researchById('engNerva');
  assert.equal(G.licensable(nerva), false, 'not before orbit');
  st.gotOrbit = true;
  assert.equal(G.licensable(nerva), true);
  assert.equal(G.licensable(G.researchById('nerva2')), false, 'needs NERVA first');
  assert.equal(G.licensable(G.researchById('sailTech')), false, 'Voyager stays earned');
  assert.equal(G.licensable(G.researchById('crew3')), false, 'not mission-gated');
  const c = G.licenseCost(nerva);
  assert.equal(c.funds, nerva.cost.funds * D.LICENSE.mult);
  st.funds = c.funds - 1; st.sci = c.sci;
  assert.equal(G.buyLicense('engNerva'), false);
  st.funds = c.funds;
  assert.equal(G.buyLicense('engNerva'), true);
  assert.ok(st.research.engNerva && st.funds === 0 && st.sci === 0);
  assert.equal(G.licensable(nerva), false, 'already owned');
});
