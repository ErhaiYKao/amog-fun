/* Amog Space Program — boot & main loop.
 * Logic runs off wall-clock time from BOTH requestAnimationFrame and a
 * setInterval fallback, so the game keeps running in throttled/background
 * tabs (it's an incremental — time must pass). rAF only adds smoothness.
 */
(function () {
  'use strict';
  var G = window.ASP.game, R = window.ASP.render, UI = window.ASP.ui, F = window.ASP.fly;

  function boot() {
    G.load();
    R.init(document.getElementById('view'));
    UI.init();
    F.init();
    G.addLog('Welcome to Amog Space Program. Rockets go up. Eventually, sideways.', 'info');
    if (G.offlineSummary) UI.toast(G.offlineSummary, 'good');
    if (G.state.totalLaunches > 0) UI.announce('fly-1',
      '<h2>🕹 YOU FLY IT NOW</h2>' +
      '<p>Turn, throttle and stage your rockets yourself: <b>← →</b> turn, <b>↑ ↓</b> throttle, <b>space</b> drops a stage. Phones get buttons.</p>' +
      '<p>Missions are flown by hand for now, so Dispatch is gone (Mission Control, if you bought it, is refunded). ' +
      'The autopilot still flies free flights and jobs when its box is ticked, and the ground crew still works.</p>' +
      '<button id="modal-close">Give me the stick</button>');
    if (G.state.won && !G.state.wonShown) UI.showWin(); // won while away
    UI.announce('aqua-1',
      '<h2>💧 A DIVINE MESSAGE</h2>' +
      '<p style="font-size:16px;line-height:1.6"><em>“Salutations, great Amog. Rejoice, for the great Aqua has heard your prayers.”</em></p>' +
      '<button id="modal-close">🙏 Rejoice</button>');

    var lastLogic = performance.now();
    var uiTimer = 0, saveTimer = 0;

    function logicTick() {
      var now = performance.now();
      var dt = Math.max((now - lastLogic) / 1000, 0);
      lastLogic = now;
      if (dt <= 0) return;

      var f = G.flight;
      // a hand flight waits for its pilot: no flying on while the tab is hidden
      if (f && f.status === 'flying' && !(f.manual && document.hidden)) {
        // nothing left to burn -> nothing left to decide: bump the warp ONCE
        // at burnout (and again for high vacuum coasts). It's a suggestion,
        // not a floor — and the moment the player touches a warp button this
        // flight, the autopilot keeps its hands off the throttle entirely.
        var spent = f.outOfFuel();
        if (spent && !G.warpTouched) {
          if (!f._warpBump1) { f._warpBump1 = true; if (G.warp < 16) G.setWarp(16); }
          if (!f._warpBump2 && f.alt() > 150e3) {
            f._warpBump2 = true;
            var w = Math.min(64, G.maxWarp());
            if (G.warp < w) G.setWarp(w);
          }
        }
        f.advance(F.step(f.manual ? Math.min(dt, 1) : dt));
        if (f.status !== 'flying') G.endFlight();
      }
      G.tick(dt);

      uiTimer += dt;
      if (uiTimer >= 1) {
        uiTimer = 0;
        // don't rebuild the panels out from under an open dropdown
        var ae = document.activeElement;
        var interacting = ae && (ae.tagName === 'SELECT' || ae.tagName === 'TEXTAREA' ||
          (ae.tagName === 'INPUT' && ae.type === 'range'));
        if (!document.hidden && !interacting) UI.refresh();
      }
      saveTimer += dt;
      if (saveTimer >= 10) { saveTimer = 0; G.save(); achieve(); }
    }

    // sitewide achievements (/assets/ach.js), checked with each autosave
    function achieve() {
      var A = window.AmogAch, s = G.state;
      if (!A) return;
      if (s.gotOrbit) A.unlock('asp.orbit');
      if (s.missionsDone.moonLanding) A.unlock('asp.moon');
      if (s.missionsDone.voyager) A.unlock('asp.voyager');
      if (G.starVisited('andromeda')) A.unlock('asp.andromeda');
    }
    achieve();

    function frame(now) {
      logicTick();
      R.draw(now);
      UI.updateHud();
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    setInterval(function () {
      logicTick();
      // keep the view moving even where rAF is throttled
      R.draw(performance.now());
      UI.updateHud();
    }, 250);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) G.save();
      else { logicTick(); UI.refresh(); }
    });
    window.addEventListener('beforeunload', function () { G.save(); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else boot();
})();
