/* Amog Space Program — physics core.
 * Real formulas, 2D. Shared between the browser and the node balance harness.
 *
 *   gravity   g(r) = mu / r^2                       (inverse square)
 *   drag      F = 1/2 * rho * v^2 * Cd * A          (rho = rho0 * e^(-h/H))
 *   rocket eq dv = v_e * ln(m0 / m1)                (Tsiolkovsky)
 */
(function (root) {
  'use strict';

  var C = {
    G0: 9.80665,            // m/s^2, standard gravity (TWR reference)
    R_EARTH: 6.371e6,       // m
    MU_EARTH: 3.986004418e14, // m^3/s^2
    RHO0: 1.225,            // kg/m^3 sea level
    SCALE_H: 8500,          // m, atmospheric scale height
    ATMO_TOP: 140e3,        // m, above this drag = 0
    ORBIT_MIN: 140e3,       // m, periapsis above this = stable orbit
    FINE_DT_TOP: 220e3,     // m, keep the integrator fine through the orbit-decision band
    C_LIGHT: 299792458      // m/s
  };

  // ---- Rocket equation ------------------------------------------------------

  function tsiolkovsky(ve, m0, m1) {
    if (m1 <= 0 || m0 <= m1) return 0;
    return ve * Math.log(m0 / m1);
  }

  // Relativistic form, for the interstellar endgame (ve as fraction of c
  // matters): dv = c * tanh( (ve/c) * ln(m0/m1) )
  function tsiolkovskyRel(ve, m0, m1) {
    if (m1 <= 0 || m0 <= m1) return 0;
    var x = (ve / C.C_LIGHT) * Math.log(m0 / m1);
    return C.C_LIGHT * Math.tanh(x);
  }

  function airDensity(h) {
    if (h > C.ATMO_TOP) return 0;
    if (h < 0) h = 0;
    return C.RHO0 * Math.exp(-h / C.SCALE_H);
  }

  // ---- Stage/vehicle math ---------------------------------------------------
  // A "stage spec" (resolved from the builder + research):
  //   { engine: {ve, thrust, mass}, engineCount, tanks, tankFuel, tankDry, payloadAbove }
  // tanks: count; tankFuel/tankDry: per-tank masses (kg) after materials research.

  function stageMasses(stage) {
    var engines = stage.engine.mass * stage.engineCount;
    var fuel = stage.tanks * stage.tankFuel;
    var dry = engines + stage.tanks * stage.tankDry;
    return { fuel: fuel, dry: dry, wet: fuel + dry };
  }

  // Full-vehicle summary: per-stage dv (stages listed bottom-first), total dv,
  // liftoff TWR. `payload` rides on top of everything.
  function vehicleStats(stages, payload) {
    var i, ms = [], totalWet = payload;
    for (i = 0; i < stages.length; i++) ms.push(stageMasses(stages[i]));
    for (i = 0; i < stages.length; i++) totalWet += ms[i].wet;

    var above = totalWet, perStage = [], totalDv = 0;
    for (i = 0; i < stages.length; i++) {
      var m0 = above;                 // everything from this stage up
      var m1 = above - ms[i].fuel;    // after burning this stage's fuel
      var dv = tsiolkovsky(stages[i].engine.ve, m0, m1);
      var thrust = stages[i].engine.thrust * stages[i].engineCount;
      perStage.push({
        m0: m0, m1: m1, dv: dv,
        thrust: thrust,
        twr: thrust / (m0 * C.G0),
        burnTime: stages[i].engine.ve > 0 ? ms[i].fuel * stages[i].engine.ve / Math.max(thrust, 1e-9) : 0
      });
      above = m1 - ms[i].dry;         // jettison stage dry mass
      totalDv += dv;
    }
    return {
      perStage: perStage,
      totalDv: totalDv,
      liftoffMass: totalWet,
      liftoffTwr: perStage.length ? perStage[0].twr : 0
    };
  }

  // ---- Flight simulation ----------------------------------------------------
  // 2D Cartesian, Earth center at origin. Launch site at (0, R). East = +x.
  // Pitch program: angle from local vertical ramps 0 -> 90 deg between
  // turnStart and turnEnd altitudes (0/0 means "straight up forever").

  function Flight(cfg) {
    // cfg: { stages: [...], payload, cdA, turnStart, turnEnd }
    this.cfg = cfg;
    this.t = 0;
    this.x = 0; this.y = C.R_EARTH;
    this.vx = 0; this.vy = 0;
    this.stageIndex = 0;
    this.stageFuel = cfg.stages.length ? stageMasses(cfg.stages[0]).fuel : 0;
    this.mass = vehicleStats(cfg.stages, cfg.payload).liftoffMass;
    this.maxAlt = 0; this.maxSpeed = 0;
    this.dvSpent = 0;
    this.status = 'flying';   // flying | orbit | escape | crashed | landed
    this.events = [];         // {t, type, ...} staging, burnout, apoapsis...
    this.thrusting = false;
    this.wasRising = true;
    this.apoapsis = 0; this.periapsis = 0; this.ecc = 1;
    // Guidance autopilot: ascent -> coast (to apoapsis) -> circ (burn)
    this.guided = cfg.turnEnd > cfg.turnStart;
    this.apMode = 'ascent';
    this.targetAp = cfg.targetAp || 180e3;
    // Hand flying: the pilot sets throttle and heading (radians from local vertical, + = east, so it
    // stays put against the horizon as you go round) and stages by hand. hold = keep the nose prograde.
    this.manual = !!cfg.manual;
    this.throttle = 1;
    this.heading = 0;
    this.hold = false;
    this.caught = false;      // the held nose is now following the path
    this.lifted = false;      // has left the pad
    this.held = false;        // sitting on the pad (engines off, or too heavy to move)
  }

  // Drop the current stage, fuel left in it and all, and light the next one.
  Flight.prototype._dropStage = function () {
    var cfg = this.cfg, sm = stageMasses(cfg.stages[this.stageIndex]);
    this.mass -= sm.dry + Math.max(0, this.stageFuel);
    this.events.push({ t: this.t, type: this.stageIndex + 1 < cfg.stages.length ? 'staging' : 'burnout' });
    this.stageIndex++;
    this.stageFuel = this.stageIndex < cfg.stages.length ? stageMasses(cfg.stages[this.stageIndex]).fuel : 0;
  };
  // The pilot's stage button. The last stage can't be dropped: there would be nothing left to light.
  Flight.prototype.stage = function () {
    if (this.status !== 'flying' || this.stageIndex + 1 >= this.cfg.stages.length) return false;
    this._dropStage();
    return true;
  };
  // No propellant left in this stage or any above it
  Flight.prototype.outOfFuel = function () {
    if (this.stageFuel > 1e-9) return false;
    for (var i = this.stageIndex + 1; i < this.cfg.stages.length; i++) if (stageMasses(this.cfg.stages[i]).fuel > 0) return false;
    return true;
  };
  // Autopilot -> hand: keep doing what it was doing
  Flight.prototype.takeOver = function () {
    if (this.manual) return;
    this.manual = true;
    this.hold = false;
    this.throttle = this.apMode === 'coast' ? 0 : 1;
  };
  // Hand -> autopilot (needs a pitch program)
  Flight.prototype.engage = function () {
    if (!this.guided) return false;
    this.manual = false;
    this.hold = false;
    this.apMode = 'ascent';
    this.circAlt = undefined;
    return true;
  };
  // Seconds until the next apoapsis on the current orbit (Kepler, ignoring drag); Infinity if escaping
  Flight.prototype.timeToApo = function () {
    var el = this._orbitElements();
    if (el.eps >= 0) return Infinity;
    if (el.e < 1e-9) return 0;
    var r = Math.sqrt(this.x * this.x + this.y * this.y);
    var sinE = (this.x * this.vx + this.y * this.vy) / (el.e * Math.sqrt(C.MU_EARTH * el.a));
    var E = Math.atan2(sinE, (1 - r / el.a) / el.e);
    var n = Math.sqrt(C.MU_EARTH / (el.a * el.a * el.a));
    return (Math.PI - (E - el.e * Math.sin(E))) / n;
  };

  Flight.prototype.alt = function () {
    return Math.sqrt(this.x * this.x + this.y * this.y) - C.R_EARTH;
  };
  Flight.prototype.speed = function () {
    return Math.sqrt(this.vx * this.vx + this.vy * this.vy);
  };

  Flight.prototype._orbitElements = function () {
    var r = Math.sqrt(this.x * this.x + this.y * this.y);
    var v2 = this.vx * this.vx + this.vy * this.vy;
    var eps = v2 / 2 - C.MU_EARTH / r;            // specific orbital energy
    var hAng = this.x * this.vy - this.y * this.vx; // specific angular momentum (z)
    var a = -C.MU_EARTH / (2 * eps);              // semi-major axis (neg if hyperbolic)
    var e2 = 1 + 2 * eps * hAng * hAng / (C.MU_EARTH * C.MU_EARTH);
    var e = Math.sqrt(Math.max(0, e2));
    this.ecc = e;
    // rp = h^2/mu/(1+e) is valid for every conic (no NaN at eps == 0)
    this.periapsis = hAng * hAng / C.MU_EARTH / (1 + e) - C.R_EARTH;
    this.apoapsis = eps >= 0 ? Infinity : a * (1 + e) - C.R_EARTH;
    return { eps: eps, a: a, e: e };
  };

  // Advance the sim by `seconds` of flight time. Returns the flight.
  Flight.prototype.advance = function (seconds) {
    var cfg = this.cfg, remaining = seconds;
    var steps = 0, MAX_STEPS = 400000; // hard cap per call, spiral-of-death guard
    while (remaining > 0 && this.status === 'flying' && steps++ < MAX_STEPS) {
      var r = Math.sqrt(this.x * this.x + this.y * this.y);
      var h = r - C.R_EARTH;
      var hand = this.manual;
      var stage = cfg.stages[this.stageIndex];
      // the autopilot never sits on an empty stage (the pilot may have left it one)
      if (!hand && stage && this.stageFuel <= 1e-9 && this.stageIndex + 1 < cfg.stages.length) { this._dropStage(); continue; }
      var haveFuel = !!stage && this.stageFuel > 1e-9;

      // Guidance phases above the thick atmosphere:
      //   insertion (closed-loop burn) -> coast (to apoapsis) -> circ (burn)
      if (!hand && this.guided && haveFuel && h > 40e3) {
        var elG = this._orbitElements();
        var vrG = (this.x * this.vx + this.y * this.vy) / r;
        if (this.apMode === 'ascent') this.apMode = 'insertion';
        if (this.apMode === 'insertion' && elG.eps < 0 && isFinite(this.apoapsis) &&
            this.apoapsis >= this.targetAp && vrG > 0) {
          this.apMode = 'coast';
          this.events.push({ t: this.t, type: 'coast' });
        }
        if (this.apMode === 'coast') {
          if (h < 50e3) this.apMode = 'insertion';         // sagging — power back on
          else if ((C.R_EARTH + this.apoapsis) - r < 15e3 || vrG < 25) {
            this.apMode = 'circ';
            this.events.push({ t: this.t, type: 'circburn' });
          }
        }
      }
      var burning = haveFuel && (hand ? this.throttle > 0 : this.apMode !== 'coast');
      var padHeld = false;

      // adaptive dt: fine while thrusting and through the orbit-decision band
      // (a dt switch exactly at the orbit threshold lets integrator drift
      // fabricate orbits — keep it fine well past ORBIT_MIN)
      var dt;
      if (burning || h < C.FINE_DT_TOP) dt = 0.05;
      else if (h < 1000e3) dt = 0.5;
      else dt = 4;
      if (dt > remaining) dt = remaining;

      // gravity
      var invR = 1 / r;
      var gMag = C.MU_EARTH * invR * invR;
      var ax = -gMag * this.x * invR;
      var ay = -gMag * this.y * invR;

      var upx = this.x * invR, upy = this.y * invR;       // local vertical
      var eastx = upy, easty = -upx;                       // local east: at (0,R), up=(0,1) so east=(1,0)
      // Prograde hold. Low down, a nose already tipped further over than the path stays put until the
      // path swings round to meet it (that's how you start a gravity turn); otherwise it snaps on.
      if (!hand || !this.hold) this.caught = false;
      else if (this.lifted) {
        var vu = this.vx * upx + this.vy * upy, vh0 = this.vx * eastx + this.vy * easty;
        if (vu * vu + vh0 * vh0 > 25) {
          var va = Math.atan2(vh0, vu), lead = this.heading - va;
          if (!this.caught && h < 40e3 && lead * this.heading > 0 && Math.abs(lead) > 0.01 && Math.abs(lead) < 1.2) {
            // not there yet
          } else { this.caught = true; this.heading = va; }
        }
      }

      // thrust along the pilot's heading, or the pitch program
      this.thrusting = false;
      if (burning) {
        var thrust = stage.engine.thrust * stage.engineCount * (hand ? this.throttle : 1);
        // pitch: 0 (radial out) -> pi/2 (prograde-east) between turn altitudes
        var pitch = hand ? this.heading : 0;
        if (!hand && cfg.turnEnd > cfg.turnStart) {
          var f = (h - cfg.turnStart) / (cfg.turnEnd - cfg.turnStart);
          f = f < 0 ? 0 : (f > 1 ? 1 : f);
          pitch = f * f * (3 - 2 * f) * (Math.PI / 2); // smoothstep
        }
        var tx = upx * Math.cos(pitch) + eastx * Math.sin(pitch);
        var ty = upy * Math.cos(pitch) + easty * Math.sin(pitch);
        // Above the thick atmosphere the guidance computer flies closed-loop:
        // burn mostly horizontal (that's what orbit IS — going sideways fast),
        // with a radial correction that steers apoapsis toward the target and
        // damps vertical speed. This is how real upper-stage guidance behaves.
        var aT = thrust / this.mass;
        if (!hand && this.guided && h > 40e3 && (this.apMode === 'insertion' || this.apMode === 'circ')) {
          var vr = (this.x * this.vx + this.y * this.vy) / r;
          var edir = (this.vx * eastx + this.vy * easty) >= 0 ? 1 : -1;
          var vh = Math.abs(this.vx * eastx + this.vy * easty);
          // what gravity takes per second once sideways speed has paid its share (0 in orbit)
          var gNet = gMag - vh * vh * invR;
          var sinP;
          if (this.apMode === 'insertion') {
            var apo = isFinite(this.apoapsis) ? this.apoapsis : this.targetAp * 2;
            var u = 1.5 * (1 - apo / this.targetAp) - vr / 1500;
            if (u > 1.2) u = 1.2; else if (u < -0.35) u = -0.35;
            sinP = u / Math.sqrt(1 + u * u);
            // a weak upper stage mustn't sink back into the air: once it's falling, lift enough to stop it
            if (vr < -50) sinP = Math.max(sinP, (gNet + (-vr - 50) / 20) / aT);
          } else {
            // Circularization at apoapsis: burn sideways and hold the altitude it started at, so a low-thrust
            // stage (NERVA, Hydra) gains speed instead of falling while it does (pure prograde lets it sink)
            if (this.circAlt === undefined) this.circAlt = Math.max(h, C.ORBIT_MIN + 20e3);
            var vrWant = Math.max(-50, Math.min(200, (this.circAlt - h) / 50));
            sinP = (gNet + (vrWant - vr) / 20) / aT;
          }
          if (sinP > 1) sinP = 1; else if (sinP < -0.35) sinP = -0.35;
          var cosP = Math.sqrt(1 - sinP * sinP);
          tx = eastx * edir * cosP + upx * sinP; ty = easty * edir * cosP + upy * sinP;
        }
        if (!hand) this.heading = Math.atan2(tx * eastx + ty * easty, tx * upx + ty * upy);
        // don't lift off until TWR > 1 (clamped to the pad)
        if (h <= 0.5 && !(hand && this.lifted) && aT * (tx * upx + ty * upy) <= gMag) {
          // engines on, going nowhere — burn fuel in place
          ax = 0; ay = 0;
          padHeld = true;
        } else {
          ax += aT * tx; ay += aT * ty;
          this.thrusting = true;
        }
        var mdot = thrust / stage.engine.ve;
        var burned = Math.min(this.stageFuel, mdot * dt);
        this.stageFuel -= burned;
        this.mass -= burned;
        this.dvSpent += (thrust / this.mass) * dt * (this.thrusting ? 1 : 0);
        if (this.stageFuel <= 1e-9) {
          // burnout: the autopilot jettisons the stage, a pilot presses the button (the last stage goes
          // by itself either way: the payload coasts on alone)
          if (hand && this.stageIndex + 1 < cfg.stages.length) { this.stageFuel = 0; this.events.push({ t: this.t, type: 'dry' }); }
          else this._dropStage();
        }
      } else if (hand && !this.lifted && h <= 0.5) {
        // engines off on the pad: wait, unless there is nothing left to light
        if (this.outOfFuel()) { this.status = 'landed'; break; }
        ax = 0; ay = 0;
        padHeld = true;
      }
      this.held = padHeld;

      // drag
      var v = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
      var rho = airDensity(h);
      if (rho > 0 && v > 0.1) {
        var fd = 0.5 * rho * v * v * cfg.cdA;
        var aD = fd / this.mass;
        ax -= aD * this.vx / v;
        ay -= aD * this.vy / v;
        this.lastDrag = fd;
      } else this.lastDrag = 0;

      // semi-implicit Euler
      this.vx += ax * dt; this.vy += ay * dt;
      this.x += this.vx * dt; this.y += this.vy * dt;
      this.t += dt; remaining -= dt;

      var r2 = Math.sqrt(this.x * this.x + this.y * this.y);
      var h2 = r2 - C.R_EARTH;
      var v2 = this.speed();
      if (h2 > 1) this.lifted = true;
      if (h2 > this.maxAlt) this.maxAlt = h2;
      if (v2 > this.maxSpeed) this.maxSpeed = v2;

      // apoapsis event (for flavor)
      var rising = (this.x * this.vx + this.y * this.vy) > 0;
      if (this.wasRising && !rising && h2 > 100) {
        this.events.push({ t: this.t, type: 'apoapsis', alt: h2 });
      }
      this.wasRising = rising;

      // terminal states (a vehicle held on the pad by TWR<=1 is not "landed" —
      // it is still burning; it lands when the fuel runs out)
      if (h2 <= 0 && !padHeld) {
        this.x *= C.R_EARTH / r2; this.y *= C.R_EARTH / r2;
        this.status = v2 > 8 ? 'crashed' : 'landed';
        this.vx = 0; this.vy = 0;
        break;
      }
      if (h2 > C.ATMO_TOP) {
        var el = this._orbitElements();
        // 2 km hysteresis so residual integrator noise can't fabricate orbits
        if (el.eps < 0 && this.periapsis > C.ORBIT_MIN + 2e3) { this.status = 'orbit'; break; }
        if (el.eps >= 0 && !burning && h2 > 400e3) { this.status = 'escape'; break; }
      }
    }
    return this;
  };

  // Remaining dv in the vehicle right now (current stage partial fuel + upper stages)
  Flight.prototype.remainingDv = function () {
    var cfg = this.cfg, dv = 0, above = this.mass, i;
    for (i = this.stageIndex; i < cfg.stages.length; i++) {
      var sm = stageMasses(cfg.stages[i]);
      var fuel = (i === this.stageIndex) ? this.stageFuel : sm.fuel;
      var m1 = above - fuel;
      dv += tsiolkovsky(cfg.stages[i].engine.ve, above, m1);
      above = m1 - sm.dry;
    }
    return dv;
  };

  var P = {
    C: C,
    tsiolkovsky: tsiolkovsky,
    tsiolkovskyRel: tsiolkovskyRel,
    airDensity: airDensity,
    stageMasses: stageMasses,
    vehicleStats: vehicleStats,
    Flight: Flight
  };

  root.ASP = root.ASP || {};
  root.ASP.physics = P;
  if (typeof module !== 'undefined' && module.exports) module.exports = P;
})(typeof window !== 'undefined' ? window : globalThis);
