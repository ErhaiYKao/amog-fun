/* Amog Space Program — flying by hand: keys, on-screen buttons, coasting and the coach line.
 * The controls themselves (throttle, heading, staging) live on P.Flight; this only drives them.
 */
(function (root) {
  'use strict';
  var P = root.ASP.physics, G = root.ASP.game;
  var $ = function (id) { return document.getElementById(id); };

  var DEG = Math.PI / 180;
  var TAP = 1 * DEG;          // a tap turns this much...
  var TURN_DELAY = 0.2;       // ...and holding starts turning after this long (s)
  var TURN_RATE = 30 * DEG;   // per real second, whatever the sim speed
  var THROTTLE_RATE = 0.6;    // per real second
  var COAST_LEAD = 40;        // stop coasting this long before apoapsis (s)
  var NEED_ORBIT_DV = 8800;   // a rocket with less than this isn't going to orbit, so don't coach it there

  var held = { left: 0, right: 0, up: 0, down: 0 };   // seconds held, 0 = not held
  var coasting = false;
  var view = { map: false };

  var KEYS = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    Space: 'stage', KeyZ: 'full', KeyX: 'cut', KeyP: 'prograde', KeyH: 'flat',
    KeyC: 'coast', KeyM: 'map', KeyT: 'auto'
  };

  function flying() { return G.flight && G.flight.status === 'flying' ? G.flight : null; }
  // any stick or throttle input takes the rocket back from the autopilot
  function pilot(f) { coasting = false; if (!f.manual) G.setAutopilot(false); }

  function press(ctl) {
    var f = flying();
    if (!f) return;
    if (ctl === 'map') { view.map = !view.map; return; }
    if (ctl === 'auto') {
      coasting = false;
      G.setAutopilot(f.manual);
      return;
    }
    if (ctl === 'coast') {
      if (coasting) { coasting = false; G.setWarp(1); return; }
      if (!canCoast(f)) return;
      pilot(f);
      f.throttle = 0;
      coasting = true;
      return;
    }
    pilot(f);
    if (ctl === 'left' || ctl === 'right') {
      f.hold = false;
      turn(f, ctl === 'left' ? -TAP : TAP);
      held[ctl] = 1e-9;
    } else if (ctl === 'up' || ctl === 'down') {
      held[ctl] = 1e-9;
      f.throttle = clamp01(f.throttle + (ctl === 'up' ? 0.05 : -0.05));
    } else if (ctl === 'stage') f.stage();
    else if (ctl === 'full') f.throttle = 1;
    else if (ctl === 'cut') f.throttle = 0;
    else if (ctl === 'prograde') f.hold = !f.hold;
    else if (ctl === 'flat') { f.hold = false; f.heading = 90 * DEG; }
  }
  function release(ctl) { if (held[ctl] !== undefined) held[ctl] = 0; }
  function releaseAll() { held.left = held.right = held.up = held.down = 0; }

  function clamp01(x) { return Math.max(0, Math.min(1, Math.round(x * 1000) / 1000)); }
  function turn(f, by) {
    var a = f.heading + by;
    while (a > Math.PI) a -= 2 * Math.PI;
    while (a < -Math.PI) a += 2 * Math.PI;
    f.heading = a;
  }

  // Returns true if the key was ours (the caller then swallows the event)
  function key(ev, down) {
    var ctl = KEYS[ev.code];
    if (!ctl) return false;
    if (!down) { release(ctl); return true; }
    if (!ev.repeat) press(ctl);
    return true;
  }

  function canCoast(f) {
    if (f.alt() < 50e3 || f.x * f.vx + f.y * f.vy <= 0) return false;
    var t = f.timeToApo();
    return isFinite(t) && t > COAST_LEAD + 5;
  }

  // Apply held controls and say how many sim seconds this tick of `dt` real seconds should advance
  function step(dt) {
    var f = G.flight;
    ['left', 'right', 'up', 'down'].forEach(function (c) {
      if (!held[c]) return;
      var before = held[c];
      held[c] += dt;
      if (before < TURN_DELAY) return;
      if (c === 'left') turn(f, -TURN_RATE * dt);
      else if (c === 'right') turn(f, TURN_RATE * dt);
      else f.throttle = clamp01(f.throttle + (c === 'up' ? 1 : -1) * THROTTLE_RATE * dt);
    });
    if (coasting) {
      var left = f.manual && f.throttle === 0 ? f.timeToApo() - COAST_LEAD : 0;
      // (just past apoapsis the next one is an orbit away: stop, don't chase it)
      if (!(left > 0.5) || !isFinite(left) || f.x * f.vx + f.y * f.vy <= 0) { coasting = false; G.setWarp(1); }
      else {
        var opts = G.warpOptions(), w = opts[0];
        opts.forEach(function (x) { if (x <= left / 2) w = x; });
        G.warp = w;
        return Math.min(dt * w, left);
      }
    }
    return dt * G.warp;
  }

  // One line of what to do next
  function coach(f, meta) {
    if (!f.manual) return 'Autopilot flying. Any control takes over.';
    var more = f.stageIndex + 1 < f.cfg.stages.length;
    if (f.stageFuel <= 0 && more) return '⚠ Stage empty: press STAGE (space).';
    if (f.outOfFuel()) return 'Out of fuel. Ride it out, or end the flight (E).';
    if (G.state.handOrbit) return '';
    if (f.held) return f.throttle > 0 ? 'Too heavy to move yet: burning off fuel.' : 'Engines off. Full throttle: Z.';
    if (meta.dv < NEED_ORBIT_DV) return f.alt() < 2e3 ? '← → turn, ↑ ↓ throttle. Straight up goes highest; leaning over goes faster.' : '';
    var alt = f.alt(), up = f.x * f.vx + f.y * f.vy > 0;
    f._orbitElements();
    var apo = f.apoapsis;
    if (alt < 800) return 'Going to orbit: climb first. (. speeds up time)';
    if (!f.hold && alt < 15e3 && Math.abs(f.heading) < 20 * DEG) return 'Lean east (→) to about 30°, then press P: the nose waits for your path to swing over to it.';
    if (apo < 170e3) return f.throttle > 0 ? 'Cut the engine (X) when apoapsis reads about 180 km.' : 'Apoapsis is low: burn more (Z).';
    if (up && f.timeToApo() > COAST_LEAD + 5) return f.throttle > 0 ? 'Apoapsis is high enough: cut the engine (X).' : 'Coast to apoapsis (C).';
    return 'Point flat (H) and burn until periapsis clears 142 km. Sinking? Lift the nose a little.';
  }

  // Button states, once a frame
  function update() {
    var f = G.flight, pad = $('flightpad');
    pad.classList.toggle('hidden', !f);
    if (!f) { coasting = false; view.map = false; releaseAll(); return; }
    var more = f.stageIndex + 1 < f.cfg.stages.length;
    $('thr-read').textContent = (f.manual ? Math.round(f.throttle * 100) : (f.thrusting ? 100 : 0)) + '%';
    $('stage-btn').disabled = !more;
    $('stage-btn').classList.toggle('urgent', f.manual && more && f.stageFuel <= 0);
    var on = { prograde: f.manual && f.hold, map: view.map, auto: !f.manual, coast: coasting };
    Object.keys(on).forEach(function (k) {
      pad.querySelector('[data-ctl="' + k + '"]').classList.toggle('active', on[k]);
    });
    pad.querySelector('[data-ctl="coast"]').disabled = !coasting && !canCoast(f);
    pad.querySelector('[data-ctl="auto"]').classList.toggle('hidden', !G.autopilotAllowed(G.flightMeta.objective) || !f.guided);
  }

  function init() {
    document.querySelectorAll('#flightpad button[data-ctl]').forEach(function (b) {
      var ctl = b.dataset.ctl, holds = ctl in held;
      b.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        if (holds && b.setPointerCapture) { try { b.setPointerCapture(e.pointerId); } catch (err) { /* fine */ } }
        press(ctl);
      });
      if (holds) ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) {
        b.addEventListener(n, function () { release(ctl); });
      });
      // keyboard activation of a focused button (the pointer path is above)
      b.addEventListener('click', function (e) { if (e.detail === 0) { press(ctl); release(ctl); } });
      b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    });
    window.addEventListener('blur', releaseAll);
    G.on('launch', function () {
      releaseAll(); coasting = false; view.map = false;
      // so that space stages the rocket instead of pressing LAUNCH or changing a dropdown again
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    });
  }

  root.ASP.fly = { init: init, key: key, step: step, update: update, coach: coach, view: view, press: press };
})(typeof window !== 'undefined' ? window : globalThis);
