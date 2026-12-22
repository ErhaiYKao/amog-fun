/* Amog Space Program — canvas renderer.
 * In flight: a camera that follows the rocket, with the whole-planet map in a corner (or full screen, M).
 * On the pad: the planet with your satellites.
 */
(function (root) {
  'use strict';
  var P = root.ASP.physics, G = root.ASP.game, C = P.C;

  var canvas, ctx, W = 0, H = 0, DPR = 1;
  var stars = [], clouds = [];
  var trail = [], lastTrailT = -1;

  function rand(seed) { // deterministic-ish tiny PRNG
    var s = seed;
    return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  }

  function init(cv) {
    canvas = cv; ctx = cv.getContext('2d');
    var r = rand(42);
    for (var i = 0; i < 260; i++) {
      stars.push({ x: r(), y: r(), s: r() * 1.6 + 0.4, tw: r() });
    }
    var r2 = rand(7);
    for (var j = 0; j < 40; j++) {
      clouds.push({
        dr: (r2() - 0.5) * 60000,          // downrange, m
        alt: 1500 + r2() * 9000,           // m
        w: 300 + r2() * 900, o: 0.2 + r2() * 0.35
      });
    }
    resize();
    window.addEventListener('resize', resize);
    // layout changes that don't fire window.resize (mobile panel growth etc.)
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(resize).observe(canvas);
    }
  }

  function resize() {
    if (!canvas) return;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    var rect = canvas.getBoundingClientRect();
    W = Math.max(rect.width, 1); H = Math.max(rect.height, 1);
    canvas.width = W * DPR; canvas.height = H * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function skyColor(h) {
    // deep blue at ground -> black in space
    var f = Math.min(1, h / 90e3);
    var rr = Math.round(90 * (1 - f) * (1 - f));
    var gg = Math.round(150 * (1 - f) * (1 - f));
    var bb = Math.round(235 * (1 - f));
    return 'rgb(' + rr + ',' + gg + ',' + bb + ')';
  }

  function drawStars(alpha, t) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#fff';
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var tw = 0.55 + 0.45 * Math.sin(t * 0.001 + s.tw * 40);
      ctx.globalAlpha = alpha * tw * 0.9;
      ctx.fillRect(s.x * W, s.y * H, s.s, s.s);
    }
    ctx.restore();
  }

  // ---- Flight camera --------------------------------------------------------
  // Keeps the rocket in view with the ground under it at every altitude, and a dial around it showing
  // where the nose points and where the rocket is actually going.

  // the part of the canvas the HUD and the flight controls don't cover
  function freeArea() {
    var hud = document.getElementById('hud'), dock = document.getElementById('flightdock');
    var top = hud ? hud.offsetHeight + 12 : 0, bot = H - (dock ? dock.offsetHeight + 14 : 0);
    if (bot - top < 120) { top = 0; bot = H; }
    return { top: top, bot: bot };
  }

  function drawFlight(f, t, area) {
    var h = Math.max(0, f.alt());
    var ang = Math.atan2(f.x, f.y);              // angle from launch site
    var downrange = ang * C.R_EARTH;             // m east
    var size = 28;
    // the rocket climbs from the pad to mid-screen, then the view zooms out to keep the ground in sight
    var base = area.bot - 40, mid = area.top + (area.bot - area.top) * 0.45;
    var scale = H / 260, ry = base - h * scale;
    if (ry < mid) { ry = mid; scale = (base - mid) / h; }
    function sy(a) { return ry + (h - a) * scale; }
    function sx(dr) { return W * 0.5 + (dr - downrange) * scale; }

    ctx.save();
    ctx.fillStyle = skyColor(h);
    ctx.fillRect(0, 0, W, H);
    drawStars(Math.max(0, Math.min(1, (h - 25e3) / 50e3)), t);

    // ground: flat up close, visibly round from higher up
    var gy = sy(0), Rs = C.R_EARTH * scale;
    ctx.fillStyle = '#2c4a2e';
    ctx.strokeStyle = '#5a7d52';
    if (Rs > 6e4) {
      ctx.fillRect(0, gy, W, Math.max(0, H - gy) + 200);
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(W * 0.5, gy + Rs, Rs, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    // launch pad
    var px = Rs > 6e4 ? sx(0) : W * 0.5 - Math.sin(ang) * Rs;
    var py = Rs > 6e4 ? gy : gy + Rs - Math.cos(ang) * Rs;
    if (px > -80 && px < W + 80) {
      ctx.fillStyle = '#888';
      ctx.fillRect(px - 18 * Math.min(scale, 1) - 2, py - 6, 36 * Math.min(scale, 1) + 4, 6);
      ctx.fillStyle = '#666';
      ctx.fillRect(px + 14, py - 34, 4, 34); // tower
    }

    // clouds
    ctx.fillStyle = '#fff';
    for (var i = 0; i < clouds.length; i++) {
      var cl = clouds[i];
      var cx = sx(cl.dr), cy = sy(cl.alt), cw = cl.w * scale;
      if (cw < 3 || cw > W * 0.45 || cx < -cw || cx > W + cw || cy < -60 || cy > H + 60) continue;
      ctx.globalAlpha = cl.o;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, cw * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    var x = W * 0.5, y = ry - size * 0.75;
    var throttle = f.thrusting ? (f.manual ? f.throttle : 1) : 0;
    drawDial(f, x, y, Math.min(62, W * 0.17));
    drawRocket(x, y, f.heading, throttle, size);
    ctx.restore();
  }

  function drawDial(f, x, y, r) {
    var rr = Math.sqrt(f.x * f.x + f.y * f.y), ux = f.x / rr, uy = f.y / rr;
    var up = f.vx * ux + f.vy * uy, east = f.vx * uy - f.vy * ux;
    // angles run clockwise from straight up, so east is on the right
    function at(a, d) { return [x + Math.sin(a) * d, y - Math.cos(a) * d]; }
    function line(p, q) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    for (var d = 0; d < 360; d += 15) line(at(d * Math.PI / 180, r), at(d * Math.PI / 180, r - (d % 90 ? 3 : 8)));
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '10px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('E', x + r + 9, y); ctx.fillText('W', x - r - 9, y);

    if (up * up + east * east > 9) {
      var v = Math.atan2(east, up), p = at(v, r), q = at(v + Math.PI, r);
      ctx.strokeStyle = '#6fe3a1'; ctx.lineWidth = 2;           // prograde
      ctx.beginPath(); ctx.arc(p[0], p[1], 6, 0, Math.PI * 2); ctx.stroke();
      line([p[0] - 11, p[1]], [p[0] - 6, p[1]]); line([p[0] + 6, p[1]], [p[0] + 11, p[1]]); line([p[0], p[1] - 11], [p[0], p[1] - 6]);
      ctx.strokeStyle = 'rgba(111,227,161,0.55)';               // retrograde
      line([q[0] - 4, q[1] - 4], [q[0] + 4, q[1] + 4]); line([q[0] - 4, q[1] + 4], [q[0] + 4, q[1] - 4]);
    }
    var a = f.heading, tip = at(a, r - 2), l = at(a - 0.1, r + 11), m = at(a + 0.1, r + 11);
    ctx.fillStyle = '#ffb454';
    ctx.beginPath(); ctx.moveTo(tip[0], tip[1]); ctx.lineTo(l[0], l[1]); ctx.lineTo(m[0], m[1]); ctx.closePath(); ctx.fill();
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
  }

  // (x, y) is the middle of the rocket, `flame` the throttle (0 = none)
  function drawRocket(x, y, angle, flame, size) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.translate(0, size * 0.25);
    // body
    ctx.fillStyle = '#e8e4da';
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size * 0.32, size * 0.5);
    ctx.lineTo(-size * 0.32, size * 0.5);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c33';
    ctx.fillRect(-size * 0.32, size * 0.34, size * 0.64, size * 0.16);
    if (flame) {
      var fl = size * (1.1 + Math.random() * 0.5) * (0.3 + 0.7 * flame);
      var grd = ctx.createLinearGradient(0, size * 0.5, 0, size * 0.5 + fl);
      grd.addColorStop(0, 'rgba(255,240,160,0.95)');
      grd.addColorStop(0.5, 'rgba(255,140,40,0.8)');
      grd.addColorStop(1, 'rgba(255,60,20,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(-size * 0.2, size * 0.5);
      ctx.lineTo(size * 0.2, size * 0.5);
      ctx.lineTo(0, size * 0.5 + fl);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // ---- Orbital camera -------------------------------------------------------

  // At true scale, low orbit hugs the planet's rim (200 km on a 6371 km ball
  // is sub-pixel) and the rocket looks like it's INSIDE the planet. Exaggerate
  // altitude radially near the surface, tapering to true scale by a few
  // thousand km. Purely cosmetic — physics is untouched.
  function exagRadius(r) {
    var h = r - C.R_EARTH;
    if (h <= 0) return r;
    return C.R_EARTH + h * (1 + 5 * Math.exp(-h / 6e5));
  }
  function dispXY(wx, wy) {
    var r = Math.sqrt(wx * wx + wy * wy);
    if (r < 1) return [wx, wy];
    var k = exagRadius(r) / r;
    return [wx * k, wy * k];
  }

  // The path the rocket is on if the engines stay off (drag aside), with its highest and lowest points
  function drawPath(f, sX, sY) {
    var r = Math.sqrt(f.x * f.x + f.y * f.y), mu = C.MU_EARTH;
    var hz = f.x * f.vy - f.y * f.vx, p = hz * hz / mu;
    var ex = f.vy * hz / mu - f.x / r, ey = -f.vx * hz / mu - f.y / r;
    var e = Math.sqrt(ex * ex + ey * ey), w = Math.atan2(ey, ex);
    function pt(nu) {
      var den = 1 + e * Math.cos(nu);
      var rad = den > 0.02 ? p / den : Infinity;
      if (!(rad >= C.R_EARTH && rad < 6e7)) return null;
      var d = dispXY(rad * Math.cos(w + nu), rad * Math.sin(w + nu));
      return [sX(d[0]), sY(d[1])];
    }
    ctx.strokeStyle = 'rgba(255,215,110,0.85)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    var down = false;
    for (var i = 0; i <= 720; i++) {
      var q = pt(i * Math.PI / 360);
      if (!q) { down = false; continue; }
      if (down) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]);
      down = true;
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '10px system-ui, sans-serif';
    [[Math.PI, 'Ap'], [0, 'Pe']].forEach(function (m) {
      var q = pt(m[0]);
      if (!q) return;
      ctx.fillStyle = '#ffd76e';
      ctx.beginPath(); ctx.arc(q[0], q[1], 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillText(m[1], q[0] + 5, q[1] - 4);
    });
  }

  // the planet, in the box (bx, by, bw, bh)
  function drawOrbital(f, t, idle, bx, by, bw, bh) {
    ctx.save();
    ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.clip();
    ctx.fillStyle = '#04060f';
    ctx.fillRect(bx, by, bw, bh);
    if (bw >= W) drawStars(1, t);

    var rTrue = idle ? C.R_EARTH + 600e3 : Math.sqrt(f.x * f.x + f.y * f.y);
    var rDisp = exagRadius(rTrue);
    var fit = Math.max(rDisp * 1.15, C.R_EARTH * 1.45);
    if (!idle && isFinite(f.apoapsis) && f.apoapsis > 0) {
      fit = Math.max(fit, exagRadius(C.R_EARTH + Math.min(f.apoapsis, 60000e3)) * 1.05);
    }
    var scale = Math.min(bw, bh) / (2 * fit);
    var cx = bx + bw / 2, cy = by + bh / 2;
    function sX(wx) { return cx + wx * scale; }
    function sY(wy) { return cy - wy * scale; }

    // atmosphere glow, hugging the planet out to the (display-mapped) 140 km line
    var aR = exagRadius(C.R_EARTH + C.ATMO_TOP) * scale;
    var glow = ctx.createRadialGradient(cx, cy, C.R_EARTH * scale * 0.98, cx, cy, aR);
    glow.addColorStop(0, 'rgba(110,170,255,0.5)');
    glow.addColorStop(1, 'rgba(110,170,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, aR, 0, Math.PI * 2); ctx.fill();

    // Earth
    var eg = ctx.createRadialGradient(cx - C.R_EARTH * scale * 0.35, cy - C.R_EARTH * scale * 0.35,
      C.R_EARTH * scale * 0.2, cx, cy, C.R_EARTH * scale);
    eg.addColorStop(0, '#4d9fe0');
    eg.addColorStop(0.55, '#2b6cb0');
    eg.addColorStop(0.8, '#28825a');
    eg.addColorStop(1, '#14324e');
    ctx.fillStyle = eg;
    ctx.beginPath(); ctx.arc(cx, cy, C.R_EARTH * scale, 0, Math.PI * 2); ctx.fill();

    // Moon, if it fits
    var moonD = 384.4e6;
    if (moonD * scale < Math.min(bw, bh) * 0.7) {
      var mx = sX(moonD * 0.7071), my = sY(moonD * 0.7071);
      ctx.fillStyle = '#c9c9c9';
      ctx.beginPath(); ctx.arc(mx, my, Math.max(2, 1.737e6 * scale), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '10px system-ui, sans-serif';
      ctx.fillText('Moon', mx + 6, my - 6);
    }

    if (idle) {
      // satellites of your constellation
      var n = Math.min(G.state.sats, 30);
      for (var i = 0; i < n; i++) {
        var oa = t * 0.00012 + i * (Math.PI * 2 / Math.max(n, 1));
        var orad = exagRadius(C.R_EARTH + 500e3 + (i % 5) * 260e3) * scale;
        ctx.fillStyle = '#ffd76e';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(oa) * orad, cy + Math.sin(oa) * orad, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      if (G.state.research.station) {
        var sa = t * 0.00009;
        var sr = exagRadius(C.R_EARTH + 420e3) * scale;
        ctx.fillStyle = '#9fe0ff';
        ctx.fillRect(cx + Math.cos(sa) * sr - 3, cy + Math.sin(sa) * sr - 1.5, 6, 3);
      }
      ctx.restore();
      return;
    }

    // where it has been
    if (trail.length > 1) {
      ctx.strokeStyle = 'rgba(140,200,255,0.65)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      var p0 = dispXY(trail[0][0], trail[0][1]);
      ctx.moveTo(sX(p0[0]), sY(p0[1]));
      for (var k = 1; k < trail.length; k++) {
        var pk = dispXY(trail[k][0], trail[k][1]);
        ctx.lineTo(sX(pk[0]), sY(pk[1]));
      }
      ctx.stroke();
    }
    // and where it is going
    if (f.speed() > 500) drawPath(f, sX, sY);

    // rocket, with a stub showing where the nose points
    var rp = dispXY(f.x, f.y);
    var rxp = sX(rp[0]), ryp = sY(rp[1]);
    var a = Math.atan2(f.x, f.y) + f.heading;   // clockwise from screen-up
    ctx.strokeStyle = f.thrusting ? 'rgba(255,170,60,0.95)' : 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(rxp, ryp); ctx.lineTo(rxp + Math.sin(a) * 11, ryp - Math.cos(a) * 11); ctx.stroke();
    ctx.fillStyle = f.thrusting ? '#ffdf80' : '#fff';
    ctx.beginPath(); ctx.arc(rxp, ryp, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // ---- Main draw ------------------------------------------------------------

  var trailOf = null;
  function draw(tMs) {
    if (!ctx) return;
    var f = G.flight;
    if (f !== trailOf) { trail.length = 0; lastTrailT = -1; trailOf = f; }
    if (!f) { drawOrbital(null, tMs, true, 0, 0, W, H); return; }
    // record trail
    if (f.t - lastTrailT > 0.5) {
      trail.push([f.x, f.y]);
      lastTrailT = f.t;
      if (trail.length > 5000) trail.splice(0, 1000);
    }
    var area = freeArea();
    if (root.ASP.fly.view.map) {
      ctx.fillStyle = '#04060f'; ctx.fillRect(0, 0, W, H);
      drawStars(1, tMs);
      drawOrbital(f, tMs, false, 0, area.top, W, area.bot - area.top);
      return;
    }
    drawFlight(f, tMs, area);
    // the map in the corner
    var side = Math.min(190, W * 0.3, (area.bot - area.top) * 0.5);
    if (side < 80 || (f.alt() < 2e3 && f.speed() < 300)) return;
    var mx = W - side - 8, my = area.top;
    drawOrbital(f, tMs, false, mx, my, side, side);
    ctx.strokeStyle = '#24304e'; ctx.lineWidth = 1;
    ctx.strokeRect(mx, my, side, side);
  }

  root.ASP.render = { init: init, draw: draw, resize: resize };
})(typeof window !== 'undefined' ? window : globalThis);
