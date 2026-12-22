/* Amog Space Program — DOM UI. */
(function (root) {
  'use strict';
  var P = root.ASP.physics, D = root.ASP.data, G = root.ASP.game, F;
  var $ = function (id) { return document.getElementById(id); };

  var currentTab = 'rocket';

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  function txt(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function costText(c) {
    var parts = [];
    if (c.funds) parts.push('$' + D.fmt(c.funds));
    if (c.sci) parts.push(D.fmt(c.sci) + '⚗');
    return parts.join(' + ') || 'free';
  }
  function clock(s) {
    s = Math.max(0, Math.ceil(s));
    var m = Math.floor(s / 60), r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  // ---- Tabs -----------------------------------------------------------------

  function switchTab(name) {
    currentTab = name;
    document.querySelectorAll('#tabs .tab').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === name);
    });
    document.querySelectorAll('.panel').forEach(function (p) {
      p.classList.toggle('active', p.id === 'panel-' + name);
    });
    refresh();
  }

  // Advice and flavour sit behind a "tips" toggle so the panels stay short. Panels re-render every
  // second, so which toggles are open is remembered here by key.
  var tipsOpen = {};
  function tips(key, html) {
    if (!html) return '';
    return '<details class="tips" data-tips="' + key + '"' + (tipsOpen[key] ? ' open' : '') + '><summary>tips</summary>' + html + '</details>';
  }
  document.addEventListener('toggle', function (e) {
    var k = e.target.dataset && e.target.dataset.tips;
    if (k) tipsOpen[k] = e.target.open;
  }, true);

  // ---- Rocket builder -------------------------------------------------------

  function objectiveInfo() {
    var st = G.state, o = st.objective;
    if (o && o.kind === 'contract') {
      var c = st.contracts.filter(function (x) { return x.id === o.id; })[0];
      if (c) return { label: 'Contract: ' + G.contractText(c), payload: c.payload, contract: c };
    }
    if (o && o.kind === 'mission') {
      var m = G.missionById(o.id);
      if (m) return { label: 'Mission: ' + m.name + (o.traj === 'assist' ? ' (gravity assist)' : ''),
        payload: m.payload, mission: m, traj: o.traj };
    }
    return { label: 'Free flight', payload: D.PAYLOAD_MASS };
  }

  function renderObjective() {
    var st = G.state, box = $('objective');
    var o = st.objective;
    var html = '<label class="objlabel">Flight objective</label><select id="obj-select">';
    html += '<option value="">Free flight — ' + D.PAYLOAD_MASS + ' kg sounding probe' +
      (G.autoTurnaround() ? ' (the crew’s job)' : '') + '</option>';
    st.contracts.forEach(function (c) {
      html += '<option value="c:' + c.id + '"' + (o && o.kind === 'contract' && o.id === c.id ? ' selected' : '') + '>' +
        'Contract: ' + txt(G.contractText(c)) + ' — $' + D.fmt(c.funds * G.globalMult()) + '</option>';
    });
    if (st.gotOrbit) {
      D.MISSIONS.forEach(function (m) {
        if (!G.missionVisible(m)) return;
        var trajs = G.canAssist(m) ? ['direct', 'assist'] : ['direct'];
        trajs.forEach(function (tr) {
          var sel = o && o.kind === 'mission' && o.id === m.id && (o.traj || 'direct') === tr;
          html += '<option value="m:' + m.id + ':' + tr + '"' + (sel ? ' selected' : '') + '>' +
            'Mission: ' + txt(m.name) + (tr === 'assist' ? ' (assist)' : '') + ' — ' + m.payload + ' kg, ' +
            D.fmtSpeed(G.missionNeed(m, tr)) + (st.missionsDone[m.id] ? ' ✓' : '') + '</option>';
        });
      });
    }
    html += '</select>';
    var info = objectiveInfo();
    if (info.contract) {
      var c = info.contract;
      html += '<div class="hint">' + txt(c.client) + ' wants: <b>' + txt(G.contractText(c)) + '</b>. ' +
        'Expires in ' + clock(c.expires - st.clock) + '.</div>';
    } else if (info.mission) {
      var m = info.mission, w = G.missionWindow(m);
      html += '<div class="hint">Fly it to orbit with <b>' + m.payload + ' kg</b> and <b>≥ ' +
        D.fmtSpeed(G.missionNeed(m, info.traj)) + '</b> of Δv left. ' + windowText(m, w) +
        (st.missions.length >= G.missionSlots() ? ' <span class="bad">All mission slots busy.</span>' : '') + '</div>' +
        tips('obj', '<p>Make orbit with that much Δv to spare and the probe departs on its own.' + ionText(m) + '</p>' +
          (m.note ? '<p>' + txt(m.note) + '</p>' : ''));
    } else if (st.gotOrbit) {
      html += tips('obj', '<p>Pick a mission or contract to set the payload. Free flights that reach orbit deploy a satellite.</p>');
    }
    box.innerHTML = html;
    $('obj-select').onchange = function () {
      var v = this.value;
      if (!v) G.setObjective(null);
      else if (v.indexOf('c:') === 0) G.setObjective({ kind: 'contract', id: v.slice(2) });
      else {
        var parts = v.split(':');
        G.setObjective({ kind: 'mission', id: parts[1], traj: parts[2] });
      }
      refresh();
    };
  }

  // what an ion tug is worth on mission m, as a sentence ('' before ion research)
  function ionText(m) {
    if (!G.state.research.engIon) return '';
    var r = G.ionRate(m);
    if (!r) return ' Ion tugs can’t help a landing.';
    if (r === 1) return ' Ion-friendly: every m/s of ion tug counts.';
    return ' Ion tug Δv counts at ' + Math.round(r * 100) + '% here (spiralling out is wasteful), and ion legs are slow.';
  }
  function ionShort(m) {
    var r = G.ionRate(m);
    return !r ? 'no ion' : r === 1 ? 'ion ×1' : 'ion ×' + r;
  }

  function windowText(m, w) {
    w = w || G.missionWindow(m);
    if (w.always) return '';
    return w.open
      ? '<span class="win open">window open · lift off within ' + clock(w.left) + '</span>'
      : '<span class="win shut">window opens in ' + clock(w.left) + ' (now ×' + D.WINDOW.offPenalty + ' Δv)</span>';
  }

  function renderStages() {
    var box = $('stages');
    box.innerHTML = '';
    var st = G.state, design = st.design;
    var maxE = G.maxEngines(), maxT = G.maxTanks();

    design.stages.forEach(function (s, i) {
      var e = D.ENGINES[s.engine];
      var card = el('div', 'stage-card');
      var chip = e.planner ? ' <span class="chip">orbital tug</span>' : e.upper ? ' <span class="chip">vacuum</span>' : '';
      var head = el('div', 'stage-head', '<b>Stage ' + (i + 1) + '</b>' + chip +
        ' <span class="hint">$' + D.fmt(e.unit * s.count + e.tank * s.tanks) + '/launch</span>');
      if (design.stages.length > 1) {
        var rm = el('button', 'ghost tiny', '✕');
        rm.title = 'Remove stage';
        rm.onclick = function () { G.removeStage(i); refresh(); };
        head.appendChild(rm);
      }
      card.appendChild(head);

      var sel = document.createElement('select');
      Object.keys(D.ENGINES).forEach(function (id) {
        if (!G.engineAllowed(id, i)) return;
        var en = D.ENGINES[id];
        var o = document.createElement('option');
        o.value = id;
        o.textContent = en.name + '  (ve ' + D.fmtSpeed(G.engineVe(id)) + ', ' + D.fmt(en.thrust / 1000) + ' kN)';
        if (id === s.engine) o.selected = true;
        sel.appendChild(o);
      });
      sel.onchange = function () { G.setStageEngine(i, sel.value); refresh(); };
      card.appendChild(sel);

      card.appendChild(stepper('engines ×', s.count, 1, maxE, function (v) { G.setStageField(i, 'count', v); refresh(); }));
      card.appendChild(stepper('fuel tanks', s.tanks, 0, maxT, function (v) { G.setStageField(i, 'tanks', v); refresh(); }));
      box.appendChild(card);
    });

    var add = $('add-stage');
    add.classList.toggle('hidden', design.stages.length >= G.maxStages());
  }

  // [min] [−] n/max [+] [max] — shift-click ±5
  function stepper(label, val, min, max, onset) {
    var w = el('div', 'stepper');
    w.appendChild(el('span', 'steplabel', txt(label)));
    var mn = el('button', 'ghost tiny maxbtn', 'min');
    mn.title = 'Set to the minimum (' + min + ')';
    mn.onclick = function () { onset('min'); };
    var minus = el('button', 'ghost tiny', '−');
    var num = el('b', '', val + '<span class="stepmax">/' + max + '</span>');
    var plus = el('button', 'ghost tiny', '+');
    var mx = el('button', 'ghost tiny maxbtn', 'max');
    minus.title = 'shift-click: −5';
    plus.title = 'shift-click: +5';
    mx.title = 'Set to the maximum (' + max + ')';
    minus.disabled = mn.disabled = val <= min;
    plus.disabled = mx.disabled = val >= max;
    minus.onclick = function (ev) { onset(Math.max(min, val - (ev.shiftKey ? 5 : 1))); };
    plus.onclick = function (ev) { onset(Math.min(max, val + (ev.shiftKey ? 5 : 1))); };
    mx.onclick = function () { onset('max'); };
    w.appendChild(mn); w.appendChild(minus); w.appendChild(num); w.appendChild(plus); w.appendChild(mx);
    return w;
  }

  function renderDesignStats() {
    var box = $('design-stats');
    var r = G.resolveDesign();
    var st = G.state;
    var html = '', tip = '';
    if (r.ascent.length && !r.invalid) {
      html += '<table><tr><th></th><th>Δv</th><th>TWR</th><th>burn</th></tr>';
      r.stats.perStage.forEach(function (ps, i) {
        html += '<tr><td>S' + (i + 1) + '</td><td>' + D.fmtSpeed(ps.dv) + '</td><td class="' +
          ((i === 0 && ps.twr < 1.05) || (i > 0 && ps.twr < 0.5) ? 'bad' : '') + '">' + ps.twr.toFixed(2) + '</td><td>' +
          ps.burnTime.toFixed(0) + 's</td></tr>';
      });
      html += '</table>';
      html += '<div class="total">Total ascent Δv: <b>' + D.fmtSpeed(r.stats.totalDv) + '</b>';
      if (st.gotOrbit || st.bestAlt > 100e3) html += ' <span class="hint">(orbit ≈ ' + D.fmtSpeed(D.LEO_DV) + ')</span>';
      html += '</div>';
      if (r.spaceDv > 0) html += '<div class="good">Ion tug: ' + D.fmtSpeed(r.spaceDv) + '</div>';
      html += '<div class="hint">' + r.probe + ' kg payload · ' + (r.stats.liftoffMass / 1000).toFixed(2) +
        ' t · hardware <b>$' + D.fmt(G.launchCost()) + '</b>/launch' + (st.research.reuse ? ' (stage 1 recovered)' : '') + '</div>';
      if (r.stats.liftoffTwr < 1.02) {
        html += '<div class="bad">TWR &lt; 1 — this will sit on the pad and burn until it’s light enough.</div>';
      } else if (r.stats.liftoffTwr > 2.6) {
        tip += '<p>Liftoff TWR ' + r.stats.liftoffTwr.toFixed(1) + (st.bestAlt < 200e3
          ? ': thick air punishes speed (drag ∝ v²). Fewer engines or more tanks usually flies higher.</p>'
          : ': every extra engine is dead weight once you’re off the pad. Fewer engines and more tanks usually leaves more Δv in orbit.</p>');
      }
      if (r.stats.perStage.some(function (ps, i) { return i > 0 && ps.twr < 0.5; })) {
        tip += '<p>A stage with TWR under 0.5 that lights before orbit spends much of its Δv holding itself up. ' +
          'Let the stages below it reach orbit, or give it more engines.</p>';
      }
      if (r.spaceDv > 0) {
        tip += '<p>The ion tug only burns once you’re in orbit. It counts in full on ion-friendly missions, at half on other ' +
          'missions (spiralling out on paper-thin thrust wastes the rest), and not at all on landings. Ion legs make trips slower.</p>';
      }
      tip += '<p>Hardware is paid out of the flight’s earnings and never takes more than half of them, so a launch can’t lose money.</p>';
      html += tips('design', tip);
    } else {
      html = '<div class="bad">' + txt(r.invalid || 'No atmosphere-capable engines.') + '</div>';
    }
    box.innerHTML = html;
    var pb = $('predict'), ph = r.ascent.length && !r.invalid ? predictionHtml() : '';
    pb.innerHTML = ph;
    pb.classList.toggle('hidden', !ph);
  }

  // The builder's flight, flown ahead of time (once guidance exists, i.e. once orbit is the goal).
  // Shown in the launch dock, which stays on screen while you scroll the stages.
  function predictionHtml() {
    var st = G.state;
    if (!st.research.guidance) return '';
    // what the autopilot would do with this rocket, whether or not it is the one flying
    var p = G.predict(Object.assign({}, st.design, { guidanceOn: true }));
    if (!p) return '';
    var html = G.autopilotAllowed() && st.design.guidanceOn ? 'Predicted: ' : 'The autopilot would get: ';
    if (p.status === 'orbit' || p.status === 'escape') {
      html += (p.status === 'orbit' ? '<b class="good">orbit</b>' : '<b class="good">escapes Earth</b>') +
        ', <b>' + D.fmtSpeed(p.budget) + '</b> left' + (p.ionDv ? ' + ' + D.fmtSpeed(p.ionDv) + ' ion' : '') + '.';
      var o = st.objective, m = o && o.kind === 'mission' ? G.missionById(o.id) : null;
      if (m) {
        var need = G.missionNeed(m, o.traj), have = p.budget + G.ionHelp(m, p.ionDv);
        html += have >= need ? ' <span class="good">Enough for ' + txt(m.name) + '.</span>'
          : ' <span class="bad">Short by ' + D.fmtSpeed(need - have) + ' (need ' + D.fmtSpeed(need) + ').</span>';
      }
    } else {
      html += '<b class="bad">no orbit</b>, tops out at ' + D.fmtDist(p.maxAlt) + ', ' + D.fmtSpeed(p.maxSpeed) + '.' +
        ' Try auto-tune or more Δv low down.';
    }
    return html;
  }

  function renderLaunchButton() {
    var b = $('launch-btn');
    var why = G.launchBlocker();
    var cost = G.launchCost();
    b.disabled = !!why;
    b.textContent = G.flight ? 'IN FLIGHT…' : 'LAUNCH 🚀' + (cost ? ' — $' + D.fmt(cost) : '');
    $('launch-why').textContent = G.flight ? '' : why;
    $('launch-why').classList.toggle('hidden', !why || !!G.flight);
  }

  function renderCrew() {
    var st = G.state, box = $('crew-box');
    var ta = G.autoTurnaround();
    box.classList.toggle('hidden', !ta);
    if (!ta) return;
    var y = st.lastYield;
    var html = '<label class="toggle"><input type="checkbox" id="auto-launch"' + (st.autolaunch ? ' checked' : '') +
      '> <b>Ground crew</b> <span class="hint">launches every ' + ta + ' s</span></label>';
    if (y) {
      var n = G.autoNet();
      html += '<div class="hint">Crew job: <b>' + txt(y.name || 'last free flight') + '</b> — ' +
        (y.maxAlt ? D.fmtDist(y.maxAlt) + (y.orbit ? ', orbit' : '') + ' · ' : '') +
        'net <b class="' + (n.funds >= 0 ? 'good' : 'bad') + '">' + (n.funds >= 0 ? '+$' : '−$') + D.fmt(Math.abs(n.funds)) +
        '</b>/launch (≈ $' + D.fmt(Math.max(0, n.funds) / ta) + '/s)</div>' +
        '<label class="toggle hint"><input type="checkbox" id="crew-lock"' + (st.crewLock ? ' checked' : '') +
        '> 📌 pin this job (test flights won’t replace it)</label>';
    } else {
      html += '<div class="hint">Fly a free flight and the crew will keep re-flying it.</div>';
    }
    box.innerHTML = html;
    $('auto-launch').onchange = function () { st.autolaunch = this.checked; refresh(); };
    var lk = $('crew-lock');
    if (lk) lk.onchange = function () { st.crewLock = this.checked; };
  }

  function renderStructureShop() {
    var box = $('structure-shop');
    box.innerHTML = '';
    Object.keys(D.STRUCTURE).forEach(function (key) {
      if (key === 'constellation' && !G.state.gotOrbit) return;
      var spec = D.STRUCTURE[key];
      var owned = G.state.structure[key];
      var cur = key === 'constellation' ? G.satCap() : key === 'tanks' ? G.maxTanks() : spec.start + owned;
      var maxed = G.structureMaxed(key);
      var cost = D.structureCost(spec, owned);
      var row = el('div', 'shoprow');
      var b = el('button', 'shopitem' + (maxed || G.state.funds < cost ? ' locked' : ''));
      var capNote = key === 'tanks' && maxed && G.tankCap() < D.HEAVY_TANKS.heavy3 ? ' — heavy-lift research raises the cap' : '';
      b.innerHTML = '<b>' + txt(spec.name) + '</b> <span>' + txt(spec.desc) + '</span>' +
        '<em>' + (maxed ? 'MAX (' + cur + ')' + capNote : 'now ' + cur + ' — $' + D.fmt(cost)) + '</em>';
      b.disabled = maxed;
      b.onclick = function () { if (G.buyStructure(key)) refresh(); };
      row.appendChild(b);
      var mb = el('button', 'ghost tiny maxbtn', 'max');
      mb.title = 'Buy as many as you can afford';
      mb.disabled = maxed || G.state.funds < cost;
      mb.onclick = function () { var n = G.buyStructureMax(key); if (n) { toast('Bought ' + n + '× ' + spec.name + '.', 'good'); refresh(); } };
      row.appendChild(mb);
      box.appendChild(row);
    });
    // where engines come from now
    var next = D.RESEARCH.filter(function (r) {
      return /^eng/.test(r.id) && !G.state.research[r.id] && G.researchPrereqsMet(r);
    })[0];
    $('engine-hint').innerHTML = next
      ? 'Next engine: <b>' + txt(next.name) + '</b> — in R&amp;D (' + costText(G.researchCost(next)) + ')' +
        (G.researchGate(next) ? ', after you ' + txt(G.researchGate(next)) : '') + '.'
      : '';
  }

  function renderLastFlight() {
    var box = $('last-flight');
    var res = G.lastResult;
    if (!res) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    var s = STATUS_LINE[res.status] || ['Flight over', ''];
    var extra = res.mission ? ' · 🛰 departed for ' + txt(G.missionById(res.mission.id).name)
      : res.contract ? ' · ✓ contract' : res.satDeployed ? ' · 🛰 satellite deployed' : '';
    box.innerHTML = '<b>Last flight: ' + txt(s[0]) + extra + '</b>' +
      '<span>' + D.fmtDist(res.maxAlt) + ' · ' + D.fmtSpeed(res.maxSpeed) + ' · ' + D.fmtTime(res.t) +
      ' · payload ' + res.payload + ' kg</span>' +
      '<em>+$' + D.fmt(res.net) + (res.cost ? ' (earned $' + D.fmt(res.funds) + ' − hardware $' + D.fmt(res.cost) + (res.covered ? '; you keep half, the sponsor covered $' + D.fmt(res.covered) : '') + ')' : '') +
      (res.sci >= 1 ? ' · +' + D.fmt(res.sci) + '⚗' : '') +
      (res.budget ? ' · Δv left in orbit ' + D.fmtSpeed(res.budget) : '') + '</em>' +
      (res.missionWhy ? '<span class="bad">' + txt(res.missionWhy) + '</span>' : '');
  }

  // ---- R&D ------------------------------------------------------------------

  function renderResearch() {
    var box = $('research-list');
    box.innerHTML = '';
    var st = G.state;
    // funds -> science, so money stays relevant while research is the wall
    if (st.bestAlt >= 5e3 || st.sci > 0) {
      var n = st.outsourced;
      var oc = D.outsourceCost(n), os = Math.round(D.outsourceSci(n) * G.globalMult());
      var ob = el('button', 'shopitem' + (st.funds < oc ? ' locked' : ''));
      ob.innerHTML = '<b>Outsource a study</b>' +
        '<span>Pay a university to do the science for you. Repeatable; each one costs more.</span>' +
        '<em>−$' + D.fmt(oc) + ' → +' + D.fmt(os) + '⚗</em>';
      ob.onclick = function () { if (G.buyOutsource()) refresh(); };
      box.appendChild(ob);
    }
    var shown = 0;
    // open research first, locked goals after (data order within each group)
    var list = D.RESEARCH.slice().sort(function (a, b) {
      return (G.researchGate(a) ? 1 : 0) - (G.researchGate(b) ? 1 : 0);
    });
    list.forEach(function (r) {
      if (st.research[r.id] || G.researchOff(r)) return;
      if (r.requiresOrbit && !st.gotOrbit && st.bestAlt < 100e3) return;
      // hide entries whose research prerequisites are unmet (keeps the tree
      // tidy); altitude/orbit/mission gates show as visible locks with goals
      if (!G.researchPrereqsMet(r)) return;
      var gate = G.researchGate(r);
      // far-future gates stay hidden until you're in the right phase
      if (r.requiresStar && G.phase() < 3) return;
      if (r.requiresMission && !st.gotOrbit) return;
      var c = G.researchCost(r);
      var lic = gate && G.licensable(r) ? G.licenseCost(r) : null;
      var pay = lic || c;
      var afford = st.funds >= pay.funds && st.sci >= pay.sci;
      var b = el('button', 'shopitem' + ((gate && !lic) || !afford ? ' locked' : ''));
      b.innerHTML = '<b>' + (gate ? '🔒 ' : '') + txt(r.name) + '</b> <span>' + txt(r.desc) + '</span>' +
        '<em>' + (gate ? 'to unlock: ' + txt(gate) + ' · ' : '') + costText(c) +
        (lic ? ' · or license it now: ' + costText(lic) + ' (' + D.LICENSE.mult + '× the money)' : '') + '</em>';
      b.disabled = !!gate && !lic;
      b.onclick = function () {
        if (lic ? G.buyLicense(r.id) : G.buyResearch(r.id)) {
          var e = Object.keys(D.ENGINES).filter(function (k) { return D.ENGINES[k].research === r.id; })[0];
          var hint = { stage2: ' Use “+ add stage” in the Rocket tab.',
                       stage3: ' Use “+ add stage” in the Rocket tab.',
                       stage4: ' Use “+ add stage” in the Rocket tab.',
                       guidance: ' Tick “autopilot” in the Rocket tab.',
                       crew1: ' The crew re-flies your latest free flight — see under LAUNCH.',
                       dispatch: ' Tick “auto” on a mission in the Missions tab.',
                       warp1: ' Faster sim speeds are on the warp bar during flights.' }[r.id] ||
                     (e ? ' Pick it in a stage’s engine list.' : '');
          if (e && G.state.design.stages.length === 1 && G.engineAllowed(e, 0)) {
            G.state.design.stages[0].engine = e;
            hint = ' Fitted to Stage 1.';
          }
          toast('Researched: ' + r.name + '.' + hint, 'good');
          refresh();
        }
      };
      box.appendChild(b);
      shown++;
    });
    if (!shown) box.appendChild(el('p', 'hint', 'Nothing left to research right now. Amog salutes you.'));
  }

  // ---- Contracts --------------------------------------------------------------

  function renderContracts() {
    var st = G.state, box = $('contract-list');
    box.innerHTML = '';
    $('contract-next').textContent = (st.contracts.length >= D.CONTRACTS.board
      ? 'Board full: finish or decline one to make room.'
      : 'Next offer in ' + clock(st.nextContractAt - st.clock) + '.') + ' Accepting one makes it your flight objective.';
    if (!st.contracts.length) {
      box.appendChild(el('p', 'hint', 'No offers right now. Clients call every minute or so.'));
      return;
    }
    st.contracts.forEach(function (c) {
      var active = st.objective && st.objective.kind === 'contract' && st.objective.id === c.id;
      var card = el('div', 'card' + (active ? ' active' : ''));
      var mult = G.globalMult();
      card.innerHTML = '<b>' + (c.stretch ? '⭐ ' : '') + txt(G.contractText(c)) + '</b>' +
        '<span class="hint">for ' + txt(c.client) + ' · expires in ' + clock(c.expires - st.clock) +
        (c.stretch ? ' · a stretch goal' : '') + '</span>' +
        '<em>+$' + D.fmt(c.funds * mult) + (c.sci ? ' +' + D.fmt(c.sci * mult) + '⚗' : '') + '</em>';
      var row = el('div', 'btnrow');
      var go = el('button', 'tiny', active ? 'selected ✓' : 'Accept → set as objective');
      go.disabled = active;
      go.onclick = function () { G.setObjective({ kind: 'contract', id: c.id }); switchTab('rocket'); };
      var no = el('button', 'ghost tiny', 'Decline');
      no.onclick = function () { G.declineContract(c.id); refresh(); };
      row.appendChild(go); row.appendChild(no);
      card.appendChild(row);
      box.appendChild(card);
    });
  }

  // ---- Missions -------------------------------------------------------------

  function renderMissions() {
    var st = G.state;
    var slots = G.missionSlots();
    $('budget-box').innerHTML =
      '<div class="budget">Mission slots: <b>' + st.missions.length + ' / ' + slots + '</b> in flight' +
      ' · public interest <b class="good">×' + G.fameMult().toFixed(2) + '</b></div>' +
      tips('missions', '<p><b>Fly it</b> makes the mission your flight objective. Then fly a rocket to orbit with enough Δv left.</p>' +
        (D.AUTO_MISSIONS ? '<p><b>Dispatch</b> re-flies a proven vehicle (any design that reached orbit with that payload) without watching.</p>' : '') +
        '<p>Each mission unlocks the next. Every new one adds +' + Math.round(D.FAME_PER_MISSION * 100) +
        '% to all income; repeats pay less but keep the lights on.</p>' +
        (st.research.engIon ? '<p>Ion tugs: ×1 = every m/s counts, ×0.5 = half counts (and the trip is slower), none on landings.</p>' : '') +
        (st.research.slingshot ? '<p>Gravity assists: less Δv, 60% longer trip. Toggle with direct ⇄.</p>' : '') +
        (st.research.aerobrake ? '<p>Aerobraking is already counted in the Δv shown.</p>' : ''));

    var box = $('active-mission');
    box.innerHTML = '';
    st.missions.forEach(function (am) {
      var m = G.missionById(am.id);
      var elapsed = st.clock - am.t0;
      var f = Math.max(0, Math.min(1, elapsed / am.dur));
      var row = el('div', 'mission-active');
      row.innerHTML = '<b>' + txt(m ? m.name : am.id) + '</b>' + (am.traj === 'assist' ? ' <span class="chip">assist</span>' : '') +
        (am.ion ? ' <span class="chip">ion</span>' : '') +
        ' <span class="hint">' + D.fmtTime(Math.max(0, am.dur - elapsed)) + ' to go</span>' +
        '<div class="bar"><i style="width:' + (f * 100).toFixed(1) + '%"></i></div>';
      box.appendChild(row);
    });

    var list = $('mission-list');
    list.innerHTML = '';
    D.MISSIONS.forEach(function (m) {
      if (!G.missionVisible(m)) return;
      var done = st.missionsDone[m.id] || 0;
      var auto = st.autoMissions[m.id];
      var traj = auto || (G.canAssist(m) ? 'assist' : 'direct');
      if (missionTraj[m.id]) traj = missionTraj[m.id];
      if (traj === 'assist' && !G.canAssist(m)) traj = 'direct';
      var need = G.missionNeed(m, traj);
      var rw = G.missionReward(m);
      var mult = G.globalMult();
      var plan = D.AUTO_MISSIONS ? G.dispatchPlan(m, traj) : null;
      var card = el('div', 'card mission' + (done ? ' done' : ''));
      var more = (m.note ? '<p>' + txt(m.note) + '</p>' : '') +
        (m.descent ? '<p>🕹 You fly the landing yourself: a soft touchdown pays ×1.5, a crater ×0.5.</p>' : '') +
        (m.assistDv && !G.canAssist(m) ? '<p>With gravity assists (research): ' + D.fmtSpeed(m.assistDv) + '.</p>' : '') +
        (m.aeroDv && !st.research.aerobrake ? '<p>Aerobraking (research) would cut it to ' + D.fmtSpeed(m.aeroDv) + '.</p>' : '') +
        (st.research.engIon ? '<p>' + ionText(m).trim() + '</p>' : '');
      card.innerHTML = '<b>' + txt(m.name) + (done ? ' ✓' + (done > 1 ? '×' + done : '') : '') + '</b>' +
        '<span>Δv <b>' + D.fmtSpeed(need) + '</b> · <b>' + m.payload + ' kg</b> · ~' +
        D.fmtTime(m.time * (traj === 'assist' ? 1.6 : 1)) + (m.descent ? ' · 🕹 landing' : '') +
        (st.research.engIon ? ' · ' + ionShort(m) : '') + '</span>' +
        (m.window ? '<span>' + windowText(m) + '</span>' : '') +
        '<em>' + (rw.first ? 'first: ' : 'repeat: ') + '+$' + D.fmt(rw.funds * mult) + ' +' + D.fmt(rw.sci * mult) + '⚗' +
        (G.missionOps(m) ? ' · ops −$' + D.fmt(G.missionOps(m)) : '') + '</em>';
      var row = el('div', 'btnrow');
      var planB = el('button', D.AUTO_MISSIONS ? 'ghost tiny' : 'tiny', D.AUTO_MISSIONS ? 'Plan flight' : 'Fly it');
      planB.title = 'Set as the flight objective and go to the Rocket tab';
      planB.onclick = function () { G.setObjective({ kind: 'mission', id: m.id, traj: traj }); switchTab('rocket'); };
      row.appendChild(planB);
      if (plan) {
        var disp = el('button', 'tiny', plan.vehicle ? 'Dispatch — $' + D.fmt(plan.cost) : 'Dispatch');
        disp.disabled = !plan.vehicle || !!plan.why;
        disp.title = plan.vehicle ? 'Re-fly “' + plan.vehicle.name + '” (' + plan.vehicle.payload + ' kg, ' +
          D.fmtSpeed(plan.vehicle.budget) + ' in orbit)' : '';
        disp.onclick = function () {
          var am = G.dispatch(m.id, traj, true);
          if (am) { toast('Dispatched: ' + m.name + ' — ETA ' + D.fmtTime(am.dur), 'good'); refresh(); }
        };
        row.appendChild(disp);
      }
      if (G.canAssist(m)) {
        var tb = el('button', 'ghost tiny', traj === 'assist' ? 'via assist ⇄' : 'direct ⇄');
        tb.title = 'Toggle trajectory: direct (more Δv, faster) or gravity assist (less Δv, 60% longer)';
        tb.onclick = function () {
          missionTraj[m.id] = traj === 'assist' ? 'direct' : 'assist';
          if (st.autoMissions[m.id]) G.setAutoMission(m.id, true, missionTraj[m.id]);
          refresh();
        };
        row.appendChild(tb);
      }
      if (st.research.dispatch) {
        var lab = el('label', 'toggle tiny', '<input type="checkbox"' + (auto ? ' checked' : '') + '> auto');
        lab.title = 'Re-dispatch automatically when a slot is free, the window is open and you can pay';
        lab.querySelector('input').onchange = function () { G.setAutoMission(m.id, this.checked, traj); refresh(); };
        row.appendChild(lab);
      }
      card.appendChild(row);
      if (plan && plan.why) card.appendChild(el('span', 'hint why', txt(plan.why)));
      if (more) card.insertAdjacentHTML('beforeend', tips('m:' + m.id, more));
      list.appendChild(card);
    });

    // fleet
    var fl = $('fleet-list');
    fl.innerHTML = '';
    if (!st.vehicles.length) {
      fl.appendChild(el('p', 'hint', 'Nothing yet. Any rocket that reaches orbit is recorded here with its payload and leftover Δv.'));
    }
    st.vehicles.forEach(function (v) {
      var row = el('div', 'fleetrow');
      row.innerHTML = '<span><b>' + txt(v.name) + '</b><br><span class="hint">' + v.payload + ' kg · ' +
        D.fmtSpeed(v.budget) + ' left in orbit' + (v.ionDv ? ' + ' + D.fmtSpeed(v.ionDv) + ' ion' : '') +
        ' · $' + D.fmt(G.designCost(v)) + '/launch</span></span>';
      var load = el('button', 'ghost tiny', 'load');
      load.title = 'Load this design into the builder';
      load.onclick = function () {
        G.state.design = { stages: JSON.parse(JSON.stringify(v.stages)), guidanceOn: v.guidanceOn,
          turnStart: v.turnStart || 1000, turnEnd: v.turnEnd || 30000 };
        G.clampDesign();
        switchTab('rocket');
      };
      var rm = el('button', 'ghost tiny', '✕');
      rm.title = 'Scrap this vehicle';
      rm.onclick = function () { G.removeVehicle(v.key); };
      var btns = el('span', 'btnrow'); btns.appendChild(load); btns.appendChild(rm);
      row.appendChild(btns);
      fl.appendChild(row);
    });
  }
  var missionTraj = {};

  // ---- Manual descent minigame ----------------------------------------------
  // The suicide burn, playable: gravity pulls you down, you have one engine,
  // limited Δv, and the optimal strategy is to brake as late as you dare.

  var descentActive = false;

  function offerDescent(m, uid) {
    G.missionHold = true;
    queueModal(
      '<h2>🕹 MANUAL DESCENT — ' + txt(m.descent.body) + '</h2>' +
      '<p>The transfer stage has done its job. The last few kilometers are yours: ' +
      'gravity pulls at ' + m.descent.g.toFixed(2) + ' m/s², and the most efficient landing ' +
      'is a <b>suicide burn</b> — brake as late as you dare.</p>' +
      '<p class="hint">Touch down under 5 m/s → rewards ×1.5. Under 15 m/s → ×1. ' +
      'Faster than that → the probe becomes a crater (×0.5).</p>' +
      '<button id="descent-fly">Fly it yourself 🕹</button> ' +
      '<button id="descent-skip" class="ghost">Auto-land (×1)</button>', function () {
        $('descent-fly').onclick = function () { runDescent(m, uid); };
        $('descent-skip').onclick = function () { G.missionHold = false; closeModal(); };
      });
  }

  function runDescent(m, uid) {
    var g = m.descent.g;
    // every approach is a little different — keeps repeat landings a skill
    var alt0 = 1000 + Math.random() * 600;
    var alt = alt0, vel = 50 + Math.random() * 40; // m, m/s downward
    var burnA = 3.2 * g;                          // engine acceleration
    var ideal = Math.sqrt(vel * vel + 2 * g * alt) * Math.sqrt(burnA / (burnA - g));
    var fuel = ideal * 1.35;                      // Δv budget with 35% margin
    var burning = false, over = false;
    descentActive = true;

    openModal(
      '<h2>Descending to ' + txt(m.descent.body) + '</h2>' +
      '<div id="descent-hud" class="hudrow" style="margin-bottom:6px"></div>' +
      '<canvas id="descent-canvas" width="380" height="240" style="width:100%;border:1px solid var(--edge);border-radius:8px;background:#05070d"></canvas>' +
      '<button id="descent-burn" style="width:100%;margin-top:10px;touch-action:none;user-select:none;-webkit-user-select:none">🔥 BURN (hold — or hold SPACE)</button>');
    var cv = $('descent-canvas'), c2 = cv.getContext('2d');
    var burnBtn = $('descent-burn');
    burnBtn.onpointerdown = function (e) { e.preventDefault(); burning = true; };
    burnBtn.onpointerup = burnBtn.onpointerleave = function () { burning = false; };
    function keydn(e) { if (e.code === 'Space') { e.preventDefault(); burning = true; } }
    function keyup(e) { if (e.code === 'Space') burning = false; }
    document.addEventListener('keydown', keydn);
    document.addEventListener('keyup', keyup);

    var last = performance.now();
    var timer = setInterval(function () { frame(performance.now()); }, 33);
    function frame(now) {
      if (over) return;
      var dt = Math.min((now - last) / 1000, 0.1) * 1.5; // gentle time scale
      last = now;
      var thrust = burning && fuel > 0;
      if (thrust) {
        vel -= burnA * dt;
        fuel -= burnA * dt;
      }
      vel += g * dt;
      alt -= vel * dt;
      if (alt > 2200) { finish(1, 'You flew away. The autopilot sighs and takes over.'); return; }
      if (alt <= 0) {
        var v = Math.abs(vel);
        if (v <= 5) finish(1.5, 'FLAWLESS LANDING — ' + v.toFixed(1) + ' m/s. NASA is taking notes. Rewards ×1.5!');
        else if (v <= 15) finish(1, 'Landed at ' + v.toFixed(1) + ' m/s. Firm, but everything beeps. Rewards ×1.');
        else finish(0.5, 'Impact at ' + v.toFixed(0) + ' m/s. The probe is now geology. Rewards ×0.5.');
        return;
      }
      // draw
      c2.clearRect(0, 0, 380, 240);
      c2.fillStyle = '#05070d'; c2.fillRect(0, 0, 380, 240);
      c2.fillStyle = '#fff';
      for (var i = 0; i < 24; i++) c2.fillRect((i * 73) % 380, (i * 37) % 200, 1.5, 1.5);
      c2.fillStyle = '#6b6b5f'; c2.fillRect(0, 222, 380, 18);
      var y = 210 - (alt / alt0) * 195;
      c2.fillStyle = '#e8e4da';
      c2.beginPath(); c2.moveTo(190, y); c2.lineTo(198, y + 14); c2.lineTo(182, y + 14); c2.closePath(); c2.fill();
      if (thrust) {
        c2.fillStyle = 'rgba(255,160,60,0.9)';
        c2.beginPath(); c2.moveTo(186, y + 15); c2.lineTo(194, y + 15); c2.lineTo(190, y + 25 + Math.random() * 6); c2.closePath(); c2.fill();
      }
      $('descent-hud').innerHTML =
        '<span>ALT <b>' + Math.max(0, alt).toFixed(0) + ' m</b></span>' +
        '<span>VEL <b class="' + (vel > 15 ? 'bad' : '') + '">' + vel.toFixed(1) + ' m/s</b></span>' +
        '<span>Δv <b class="' + (fuel < ideal * 0.2 ? 'bad' : '') + '">' + Math.max(0, fuel).toFixed(0) + ' m/s</b></span>';
    }
    function finish(mult, text) {
      over = true; burning = false; descentActive = false;
      clearInterval(timer);
      document.removeEventListener('keydown', keydn);
      document.removeEventListener('keyup', keyup);
      G.setDescentResult(uid, mult);
      G.missionHold = false;
      openModal('<h2>' + (mult > 1 ? '🏆 ' : mult < 1 ? '💥 ' : '') + 'Touchdown report</h2>' +
        '<p>' + txt(text) + '</p><button id="modal-close">Continue</button>');
    }
  }

  // ---- Stars ----------------------------------------------------------------

  var shipSel = { engine: 'sail', ratio: 20, mode: 'flyby', star: 'heliopause' };

  var shipTargetPicked = false;
  function renderStars() {
    var st = G.state;
    // default to the nearest place we haven't been
    if (!shipTargetPicked && G.starVisited(shipSel.star)) {
      var next = D.STARS.filter(function (x) { return !G.starVisited(x.id) && G.starUnlocked(x); })[0];
      if (next) shipSel.star = next.id;
    }
    // never leave a locked engine selected
    if (!G.shipEngineUnlocked(shipSel.engine)) {
      var firstUnlocked = Object.keys(D.STAR_ENGINES).filter(G.shipEngineUnlocked)[0];
      if (firstUnlocked) shipSel.engine = firstUnlocked;
    }
    $('warp-box').innerHTML =
      '<div class="budget">Deep-time warp: <b>' + D.fmt(G.warpRate()) + ' years/s</b> ' +
      '<button class="ghost tiny" id="warp-up"' + (st.sci < G.warpUpCost() || st.warpLevel >= 14 ? ' disabled' : '') + '>' +
      (st.warpLevel >= 14 ? 'MAX' : 'upgrade — ' + D.fmt(G.warpUpCost()) + '⚗') + '</button>' +
      '<div class="hint">Interstellar travel takes decades to megayears. Time is a resource; warp it.</div></div>';
    var wu = $('warp-up');
    if (wu) wu.onclick = function () { if (G.buyWarp()) refresh(); };

    // builder
    var b = $('ship-builder');
    var html = '<div class="ship-engines">';
    Object.keys(D.STAR_ENGINES).forEach(function (id) {
      var e = D.STAR_ENGINES[id];
      var unlocked = G.shipEngineUnlocked(id);
      html += '<label class="' + (unlocked ? '' : 'locked') + '"><input type="radio" name="seng" value="' + id + '"' +
        (shipSel.engine === id ? ' checked' : '') + (unlocked ? '' : ' disabled') + '> <b>' + txt(e.name) + '</b>' +
        '<span class="hint"> ' + txt(e.blurb) + '</span></label>';
    });
    html += '</div>';
    var isSail = shipSel.engine === 'sail';
    if (!isSail) {
      html += '<label>mass ratio m₀/m₁ = <b id="ratio-val">' + shipSel.ratio + '</b>' +
        '<input type="range" id="ship-ratio" min="0" max="100" value="' +
        Math.round(Math.log(shipSel.ratio / 2) / Math.log(500) * 100) + '"></label>';
    }
    html += '<div class="modes"><label><input type="radio" name="smode" value="flyby"' +
      (shipSel.mode === 'flyby' ? ' checked' : '') + '> flyby</label>' +
      '<label><input type="radio" name="smode" value="colonize"' +
      (shipSel.mode === 'colonize' ? ' checked' : '') + '> colonize <span class="hint">(burn half the Δv slowing down; 3× the cost)</span></label></div>';
    html += '<select id="ship-star">';
    D.STARS.forEach(function (s) {
      if (s.intergalactic && !G.colonyCount()) return;
      var visits = st.flybys[s.id] || 0;
      var locked = !G.starUnlocked(s);
      html += '<option value="' + s.id + '"' + (shipSel.star === s.id ? ' selected' : '') + (locked ? ' disabled' : '') + '>' +
        txt(s.name) + ' — ' + (s.ly >= 1000 ? D.fmt(s.ly) : s.ly < 0.1 ? (s.ly * 63241).toFixed(0) + ' AU' : s.ly) +
        (s.ly < 0.1 ? '' : ' ly') +
        (st.colonies[s.id] ? ' (colonized)' : visits ? ' (visited' + (visits > 1 ? ' ×' + visits : '') + ')' :
          locked ? ' — 🔒 needs nav data' : '') + '</option>';
    });
    html += '</select>';

    var cruise = G.shipCruise(shipSel.engine, shipSel.ratio, shipSel.mode);
    var star = G.starById(shipSel.star);
    var cost = G.shipCost(shipSel.engine, shipSel.ratio, shipSel.mode, shipSel.star);
    if (star && cruise > 0) {
      var years = star.ly / cruise;
      var gamma = 1 / Math.sqrt(1 - cruise * cruise);
      html += '<div class="total">cruise <b>' + cruise.toFixed(3) + 'c</b> → ' + txt(star.name) + ' in <b>' +
        D.fmtYears(years) + '</b> <span class="hint">(' + D.fmtTime(years / G.warpRate()) + ' real time)</span>' +
        (gamma > 1.05 ? ' <span class="hint">(crew experiences ' + D.fmtYears(years / gamma) + ' — relativity!)</span>' : '') +
        '</div>';
      var rw = G.starReward(star, shipSel.mode);
      html += '<div class="hint">On arrival: ' + (rw.colony ? '<b class="good">COLONY</b> (all income ×2) + ' : '') +
        (rw.funds ? '$' + D.fmt(rw.funds) + ' + ' : '<span class="bad">no funds (already photographed)</span> + ') +
        D.fmt(rw.sci) + '⚗' + (star.note ? ' — ' + txt(star.note) : '') + '</div>';
    }
    var why = G.shipBlocker(shipSel.engine, shipSel.ratio, shipSel.mode, shipSel.star);
    if (why) html += '<div class="bad">' + txt(why) + '</div>';
    html += '<button id="ship-launch"' + (why ? ' disabled' : '') + '>Launch starship — $' + D.fmt(cost) + '</button>';
    b.innerHTML = html;

    b.querySelectorAll('input[name="seng"]').forEach(function (r) {
      r.onchange = function () { shipSel.engine = r.value; renderStars(); };
    });
    b.querySelectorAll('input[name="smode"]').forEach(function (r) {
      r.onchange = function () { shipSel.mode = r.value; renderStars(); };
    });
    var rs = $('ship-ratio');
    if (rs) {
      // live label while dragging; full re-render only on release
      rs.oninput = function () {
        shipSel.ratio = Math.round(2 * Math.pow(500, rs.value / 100));
        var rv = $('ratio-val');
        if (rv) rv.textContent = shipSel.ratio;
      };
      rs.onchange = function () { renderStars(); };
    }
    var ss = $('ship-star');
    if (ss) ss.onchange = function () { shipSel.star = ss.value; shipTargetPicked = true; renderStars(); };
    var lb = $('ship-launch');
    if (lb) lb.onclick = function () {
      if (G.launchShip(shipSel.engine, shipSel.ratio, shipSel.mode, shipSel.star)) refresh();
    };

    // in flight
    $('ships-head').textContent = 'In flight (' + st.ships.length + ' / ' + G.shipSlots() + ' shipyard slots)';
    var sl = $('ship-list');
    sl.innerHTML = st.ships.length ? '' : '<p class="hint">No ships in flight.</p>';
    st.ships.forEach(function (s) {
      var star2 = G.starById(s.star);
      if (!star2) return;
      var f = Math.min(1, s.progressLy / star2.ly);
      var left = (star2.ly - s.progressLy) / s.cruiseC / G.warpRate();
      var row = el('div', 'mission-active');
      row.innerHTML = '<b>' + txt(s.name) + ' → ' + txt(star2.name) + '</b> <span class="hint">' +
        (s.mode === 'colonize' ? 'colony ship' : 'flyby probe') + ', ' + s.cruiseC.toFixed(3) + 'c — ' +
        D.fmtTime(Math.max(0, left)) + ' real time left</span>' +
        '<div class="bar"><i style="width:' + (f * 100).toFixed(2) + '%"></i></div>';
      sl.appendChild(row);
    });

    // colonies
    var cl = $('colony-list');
    var names = D.STARS.filter(function (s) { return st.colonies[s.id]; }).map(function (s) { return s.name; });
    cl.innerHTML = names.length
      ? '<p>' + names.map(txt).join(' · ') + '</p><p class="hint">Each colony doubles all income and sends home $' +
        D.fmt(D.COLONY.fundsRate) + '/s and ' + D.fmt(D.COLONY.sciRate) + '⚗/s (before the doubling). Income multiplier now ×' +
        D.fmt(G.globalMult()) + '.</p>'
      : '<p class="hint">None yet. A colony ship must be able to slow down and carries settlers (' +
        Math.round(D.COLONY.settlers * 100) + '% of the star’s value; the colony repays ' + Math.round(D.COLONY.payback * 100) +
        '% on arrival — and doubles all income forever). Flybys bring home science; repeat flybys only a little.</p>';
  }

  // ---- Log ------------------------------------------------------------------

  function renderLog() {
    var box = $('log-list');
    box.innerHTML = '';
    G.log.slice().reverse().forEach(function (l) {
      box.appendChild(el('div', 'logline ' + l.kind, txt(l.text)));
    });
    var st = G.state;
    $('stats-line').textContent =
      'Launches: ' + st.totalLaunches + ' · Best altitude: ' + D.fmtDist(st.bestAlt) +
      ' · Best speed: ' + D.fmtSpeed(st.bestSpeed) + ' · Played: ' + D.fmtTime(st.timePlayed) +
      ' · Colonies: ' + G.colonyCount();
  }

  // ---- HUD ------------------------------------------------------------------

  var warpSig = '';
  function renderWarpButtons() {
    var opts = G.warpOptions();
    var sig = opts.join(',');
    if (sig === warpSig) return;
    warpSig = sig;
    var box = $('warp-buttons');
    box.innerHTML = '';
    opts.forEach(function (x) {
      var b = el('button', '', x + '×');
      b.dataset.warp = x;
      b.onclick = function () { G.setWarp(x); G.warpTouched = true; };
      box.appendChild(b);
    });
    var next = D.WARPS.filter(function (w) { return w.research && !G.state.research[w.research]; })[0];
    $('warp-more').classList.toggle('hidden', !next);
    if (next) $('warp-more').title = 'Faster sim speeds come from Flight computer research';
  }

  function updateHud() {
    var f = G.flight;
    var flying = !!f;
    $('hud').classList.toggle('hidden', !flying);
    $('warpbar').classList.toggle('hidden', !flying);
    $('idle-hint').classList.toggle('hidden', flying || G.state.totalLaunches > 0);
    document.body.classList.toggle('flying', flying);
    F.update();
    if (flying) renderWarpButtons();
    document.querySelectorAll('#warpbar button[data-warp]').forEach(function (b) {
      b.classList.toggle('active', +b.dataset.warp === G.warp);
    });
    if (!f) return;
    $('hud-alt').textContent = D.fmtDist(Math.max(0, f.alt()));
    $('hud-spd').textContent = D.fmtSpeed(f.speed());
    $('hud-dv').textContent = D.fmtSpeed(f.remainingDv());
    var rr = Math.sqrt(f.x * f.x + f.y * f.y);
    var vert = (f.x * f.vx + f.y * f.vy) / rr;
    $('hud-vert').textContent = (vert < -0.5 ? '−' : '') + D.fmtSpeed(Math.abs(vert));
    var tilt = Math.round(f.heading * 180 / Math.PI);
    $('hud-tilt').textContent = Math.abs(tilt) + '°' + (tilt ? (tilt > 0 ? ' E' : ' W') : '');
    $('hud-stage').textContent = Math.min(f.stageIndex + 1, f.cfg.stages.length) + '/' + f.cfg.stages.length +
      (f.stageIndex < f.cfg.stages.length ? ' · ' + Math.round(100 * f.stageFuel / (P.stageMasses(f.cfg.stages[f.stageIndex]).fuel || 1)) + '% fuel' : '');
    var r2 = Math.sqrt(f.x * f.x + f.y * f.y);
    var g = P.C.MU_EARTH / (r2 * r2);
    var stage = f.cfg.stages[f.stageIndex];
    var twr = stage && f.stageFuel > 0
      ? (stage.engine.thrust * stage.engineCount * (f.manual ? f.throttle : 1)) / (f.mass * g) : 0;
    $('hud-twr').textContent = twr ? twr.toFixed(2) : '—';
    $('hud-drag').textContent = f.lastDrag > 1 ? D.fmt(f.lastDrag / 1000) + ' kN' : '0';
    var o = '';
    f._orbitElements();
    if (f.alt() > 20e3 && f.ecc < 1) {
      var tta = f.timeToApo();
      o = 'apoapsis ' + D.fmtDist(Math.max(0, f.apoapsis)) + (vert > 0 && f.alt() > 50e3 ? ' in ' + clock(tta) : '') +
        ' · periapsis ' + (f.periapsis > 0 ? D.fmtDist(f.periapsis) : 'underground');
    }
    $('hud-orbit').textContent = o;
    $('hud-mode').textContent = f.manual ? '' :
      f.apMode === 'insertion' ? 'autopilot: closed-loop insertion' :
      f.apMode === 'coast' && f.stageFuel > 0 ? 'autopilot: coasting to apoapsis' :
      f.apMode === 'circ' ? 'autopilot: circularization burn' : 'autopilot';
    $('hud-coach').textContent = F.coach(f, G.flightMeta);
    var meta = G.flightMeta, obj = '';
    if (meta && meta.objective) {
      if (meta.objective.kind === 'mission') {
        var m = G.missionById(meta.objective.id);
        if (m) obj = '🎯 ' + m.name + ': need ' + D.fmtSpeed(G.missionNeed(m, meta.objective.traj, meta.t0)) + ' left in orbit';
      } else {
        var c = G.state.contracts.filter(function (x) { return x.id === meta.objective.id; })[0];
        if (c) obj = '🎯 ' + G.contractText(c);
      }
    }
    $('hud-obj').textContent = obj;
  }

  // ---- Results --------------------------------------------------------------

  var STATUS_LINE = {
    crashed: ['Lithobraking detected', 'That was not a landing. Data recovered from the crater.'],
    landed: ['Soft landing?!', 'Somehow it came down gently. The interns are cheering.'],
    orbit: ['STABLE ORBIT', 'Periapsis clear of the atmosphere. You’re going sideways so fast you keep missing the ground.'],
    escape: ['EARTH ESCAPE', 'This one belongs to the Sun now.'],
    aborted: ['Flight aborted', 'Range safety pressed the big red button. Scored as flown so far.']
  };

  function showResults(res) {
    var s = STATUS_LINE[res.status] || ['Flight over', ''];
    var html = '<h2>' + s[0] + '</h2><p class="hint">' + s[1] + '</p>';
    html += '<table class="results">' +
      '<tr><td>Max altitude</td><td>' + D.fmtDist(res.maxAlt) + '</td></tr>' +
      '<tr><td>Max speed</td><td>' + D.fmtSpeed(res.maxSpeed) + '</td></tr>' +
      '<tr><td>Flight time</td><td>' + D.fmtTime(res.t) + '</td></tr>' +
      '<tr><td>Payout</td><td>+$' + D.fmt(res.funds) + (res.sci >= 1 ? ' · +' + D.fmt(res.sci) + '⚗' : '') + '</td></tr>' +
      (res.cost ? '<tr><td>Hardware</td><td>−$' + D.fmt(res.cost - res.covered) + (res.covered ? ' <span class="hint">(the sponsor covered the other $' + D.fmt(res.covered) + ')</span>' : '') + '</td></tr>' +
        '<tr><td>Net</td><td>+$' + D.fmt(res.net) + '</td></tr>' : '') +
      (res.budget ? '<tr><td>Δv left in orbit</td><td>' + D.fmtSpeed(res.budget) + '</td></tr>' : '') +
      '</table>';
    if (res.satDeployed) html += '<p class="good">🛰 Satellite deployed — passive income increased.</p>';
    res.milestones.forEach(function (m) {
      html += '<div class="milestone"><b>' + txt(m.name) + '</b> — ' + txt(m.note || '') +
        ' <em>+$' + D.fmt(m.funds * G.globalMult()) + (m.sci ? ' +' + D.fmt(m.sci * G.globalMult()) + '⚗' : '') + '</em></div>';
    });
    html += '<button id="modal-close">Back to the pad</button>';
    queueModal(html);
  }

  function showWin() {
    if (G.state.wonShown) return;
    G.state.wonShown = true;
    queueModal(
      '<h2>🌌 AMOG INTERGALACTIC</h2>' +
      '<p>A colony ship has arrived in <b>Andromeda</b>. From a soda-bottle rocket that barely cleared ' +
      'the treeline, to a civilization spanning two galaxies.</p>' +
      '<p class="hint">Amog would be proud. The rocket equation was with you the whole way: ' +
      'Δv = vₑ · ln(m₀/m₁).</p>' +
      '<p class="hint">You can keep playing — there are always more stars.</p>' +
      '<button id="modal-close">Keep going</button>');
  }

  function showMigration() {
    var st = G.state;
    if (!st.migratedFrom || st.migrationShown) return;
    st.migrationShown = true;
    G.save();
    queueModal(
      '<h2>🛠 Amog Space Program 2.0</h2>' +
      '<p>The space program got an overhaul, and your save came along. What changed:</p>' +
      '<ul class="changes">' +
      '<li><b>Research unlocks engines directly</b> — no second purchase. Engines you owned are researched.</li>' +
      '<li><b>Hardware comes out of each flight’s earnings</b>, but never more than half: every flight pays you at least 50% of what it earns. The <b>ground crew</b> re-flies your latest free flight back to back.</li>' +
      '<li><b>Contracts</b>: rotating jobs with their own payloads and targets.</li>' +
      '<li><b>Missions are flown</b>: set one as the flight objective and reach orbit with enough Δv to spare. ' +
      'Several at once (Deep Space Network), launch windows, gravity assists, aerobraking.</li>' +
      '<li><b>Sim speed</b> up to 16× from the start; faster speeds are research.</li>' +
      '<li><b>Interstellar</b>: shipyard slots, precursor targets, and repeat flybys no longer print money.</li>' +
      '</ul>' +
      '<p class="hint">Missions you finished stay finished. Some numbers moved, so your old rocket may need a rethink — that’s the fun part.</p>' +
      '<button id="modal-close">Let’s fly</button>');
  }

  var modalQueue = [];
  function openModal(html, after) {
    $('modal').innerHTML = html;
    $('modal-back').classList.remove('hidden');
    var c = $('modal-close');
    if (c) c.onclick = closeModal;
    if (after) after();
  }
  // async modals (flight results, win screen) wait instead of clobbering
  // whatever dialog the player has open
  function queueModal(html, after) {
    if (!$('modal-back').classList.contains('hidden')) { modalQueue.push([html, after]); return; }
    openModal(html, after);
  }
  function closeModal() {
    if (modalQueue.length) { var q = modalQueue.shift(); openModal(q[0], q[1]); return; }
    $('modal-back').classList.add('hidden');
    refresh();
  }

  function toast(text, kind) {
    var t = el('div', 'toast ' + (kind || ''), txt(text));
    $('toasts').appendChild(t);
    while ($('toasts').children.length > 5) $('toasts').firstChild.remove();
    setTimeout(function () { t.classList.add('show'); }, 30);
    setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { t.remove(); }, 500);
    }, 4200);
  }

  // Feedback goes to GitHub issues with the player's game state attached —
  // "too grindy" means nothing without knowing where in the curve they are.
  // Everything is visible and editable before the player submits.
  function feedbackUrl() {
    var st = G.state;
    var research = Object.keys(st.research);
    var missions = Object.keys(st.missionsDone).map(function (id) {
      return id + (st.missionsDone[id] > 1 ? '×' + st.missionsDone[id] : '');
    });
    var design = st.design.stages.map(function (s, i) {
      var e = D.ENGINES[s.engine];
      return 'S' + (i + 1) + ' ' + (e ? e.name : s.engine) + '×' + s.count + ' + ' + s.tanks + ' tanks';
    }).join('; ');
    var ledger = Object.keys(G.ledger).map(function (k) {
      return k + ' $' + D.fmt(G.ledger[k].funds) + '/' + D.fmt(G.ledger[k].sci) + '⚗';
    }).join(', ');
    var body = [
      '**What felt off?** (too grindy / too easy / confusing / a bug — anything!)',
      '',
      '…write here…',
      '',
      '---',
      '_Auto-attached game state (edit or delete freely):_',
      '- v' + G.SAVE_VERSION + (st.migratedFrom ? ' (migrated from v' + st.migratedFrom + ')' : '') +
        ' · Phase ' + G.phase() + ' · ' + D.fmtTime(st.timePlayed) + ' played · ' + st.totalLaunches + ' launches',
      '- Best altitude ' + D.fmtDist(st.bestAlt) + ' · best speed ' + D.fmtSpeed(st.bestSpeed) +
        ' · $' + D.fmt(st.funds) + ' · ' + D.fmt(st.sci) + '⚗ · sats ' + st.sats + '/' + G.satCap(),
      '- Caps: ' + G.maxTanks() + ' tanks, ' + G.maxEngines() + ' engines, ' + G.maxStages() + ' stages, ' +
        G.maxWarp() + '× sim · income $' + D.fmt(G.incomeRates().funds) + '/s',
      '- Research (' + research.length + '): ' + (research.join(', ') || 'none'),
      '- Missions: ' + (missions.join(', ') || 'none') + ' · fleet ' + st.vehicles.length + ' vehicles',
      '- Colonies: ' + (Object.keys(st.colonies).join(', ') || 'none'),
      '- Design: ' + design + ' · guidance ' + (st.design.guidanceOn
        ? 'on (' + D.fmtDist(st.design.turnStart) + '→' + D.fmtDist(st.design.turnEnd) + ')' : 'off'),
      '- This session: ' + (ledger || 'nothing yet')
    ].join('\n');
    var title = 'Balance feedback: phase ' + G.phase() + ', ' + st.totalLaunches + ' launches';
    return 'https://github.com/ErhaiYKao/amog-fun/issues/new?labels=feedback&title=' +
      encodeURIComponent(title) + '&body=' + encodeURIComponent(body);
  }
  function openFeedback() { window.open(feedbackUrl(), '_blank', 'noopener'); }

  // One-time announcements (seen-flags live outside the save so a game reset
  // doesn't re-summon the gods)
  function announce(id, html) {
    var key = 'asp-notice-' + id;
    try { if (localStorage.getItem(key)) return; } catch (e) { /* show anyway */ }
    queueModal(html);
    try { localStorage.setItem(key, '1'); } catch (e) { /* fine */ }
  }

  // ---- Top-level refresh ----------------------------------------------------

  function refresh() {
    var st = G.state;
    var sciHidden = st.sci < 1 && !Object.keys(st.research).some(function (k) {
      var r = G.researchById(k); return r && r.cost && r.cost.sci;
    }) && st.bestAlt < 5e3;
    $('funds').textContent = D.fmt(st.funds);
    $('sci').textContent = D.fmt(st.sci);
    $('sats').textContent = st.sats + '/' + G.satCap();
    $('cur-sci').classList.toggle('hidden', sciHidden);
    $('cur-sats').classList.toggle('hidden', !st.gotOrbit);
    // mirror in the left panel, right where the spending happens
    $('funds-l').textContent = D.fmt(st.funds);
    $('sci-l').textContent = D.fmt(st.sci);
    $('sats-l').textContent = st.sats + '/' + G.satCap();
    $('cur-sci-l').classList.toggle('hidden', sciHidden);
    $('cur-sats-l').classList.toggle('hidden', !st.gotOrbit);
    // income per second, so the idle part of the game is visible
    var rates = G.incomeRates();
    [['funds-rate', rates.funds, '+$'], ['funds-rate-l', rates.funds, '+$'],
     ['sci-rate', rates.sci, '+'], ['sci-rate-l', rates.sci, '+']].forEach(function (r) {
      var e2 = $(r[0]);
      e2.classList.toggle('hidden', r[1] < 0.01);
      if (r[1] >= 0.01) e2.textContent = r[2] + D.fmt(r[1]) + (r[0].indexOf('sci') === 0 ? '⚗' : '') + '/s';
    });

    var phase = G.phase();
    $('phase-label').textContent =
      phase === 1 ? 'Phase 1 — GO UP' :
      phase === 2 ? 'Phase 2 — GO SIDEWAYS (orbit & the planets)' :
      phase === 3 ? 'Phase 3 — GO TO THE STARS' :
      'Phase ∞ — INTERGALACTIC';

    $('tab-rnd').classList.toggle('hidden', st.totalLaunches < 1);
    $('tab-contracts').classList.toggle('hidden', !st.contracts.length && st.contractSeq < 1);
    $('tab-contracts').textContent = 'Jobs' + (st.contracts.length ? ' (' + st.contracts.length + ')' : '');
    $('tab-missions').classList.toggle('hidden', !st.gotOrbit);
    $('tab-missions').textContent = 'Missions' + (st.missions.length ? ' (' + st.missions.length + ')' : '');
    $('tab-stars').classList.toggle('hidden', phase < 3);

    // guidance sliders
    var gd = $('guidance');
    gd.classList.toggle('hidden', !st.research.guidance);
    if (st.research.guidance) {
      var canAuto = G.autopilotAllowed();
      $('guidance-on').checked = canAuto && st.design.guidanceOn === true;
      $('guidance-on').disabled = !canAuto;
      $('guidance-why').classList.toggle('hidden', canAuto);
      $('turn-start').value = st.design.turnStart;
      $('turn-end').value = st.design.turnEnd;
      $('ts-val').textContent = D.fmtDist(st.design.turnStart);
      $('te-val').textContent = D.fmtDist(st.design.turnEnd);
    }
    renderLaunchButton();

    if (currentTab === 'rocket') {
      renderObjective(); renderStages(); renderDesignStats(); renderCrew();
      renderStructureShop(); renderLastFlight();
    } else if (currentTab === 'rnd') renderResearch();
    else if (currentTab === 'contracts') renderContracts();
    else if (currentTab === 'missions') renderMissions();
    else if (currentTab === 'stars') renderStars();
    else if (currentTab === 'log') renderLog();
  }

  // ---- Init -----------------------------------------------------------------

  function abortFlight() {
    var f = G.flight;
    if (!f) return;
    // abort = stop NOW, score only what has actually been flown
    if (f.status === 'flying') f.status = 'aborted';
    G.endFlight();
  }

  function stepWarp(dir) {
    var o = G.warpOptions(), i = o.indexOf(G.warp);
    if (i < 0) i = 0;
    i = Math.max(0, Math.min(o.length - 1, i + dir));
    G.setWarp(o[i]); G.warpTouched = true;
  }

  function init() {
    document.querySelectorAll('#tabs .tab').forEach(function (b) {
      b.onclick = function () { switchTab(b.dataset.tab); };
    });
    $('launch-btn').onclick = function () {
      if (G.launch(true)) refresh();
    };
    $('add-stage').onclick = function () {
      if (G.addStage()) refresh();
    };
    $('guidance-on').onchange = function () {
      G.state.design.guidanceOn = $('guidance-on').checked;
      refresh();
    };
    // keyboard: Space/Enter = launch (or dismiss modal), E = abort, , . = warp; in flight the rest is fly.js
    F = root.ASP.fly;
    document.addEventListener('keyup', function (ev) { if (G.flight) F.key(ev, false); });
    document.addEventListener('keydown', function (ev) {
      if (descentActive) return; // the minigame owns the keyboard
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      var t = ev.target;
      var typing = t && (t.tagName === 'TEXTAREA' || t.isContentEditable || (t.tagName === 'INPUT' && t.type === 'text'));
      if (typing || (!G.flight && t && (t.tagName === 'INPUT' || t.tagName === 'SELECT'))) return;
      if (G.flight && $('modal-back').classList.contains('hidden') && F.key(ev, true)) { ev.preventDefault(); return; }
      if (ev.code === 'Space' || ev.code === 'Enter') {
        if (ev.repeat) { ev.preventDefault(); return; }
        ev.preventDefault();
        if (!$('modal-back').classList.contains('hidden')) {
          var c = $('modal-close');
          if (c) c.click();
          return;
        }
        if (!G.flight && G.launch(true)) refresh();
      } else if (ev.key === 'e' || ev.key === 'E') {
        abortFlight();
      } else if (ev.key === '.' || ev.key === '>') {
        if (G.flight) stepWarp(1);
      } else if (ev.key === ',' || ev.key === '<') {
        if (G.flight) stepWarp(-1);
      }
    });
    $('turn-start').oninput = function () {
      G.state.design.turnStart = +this.value;
      $('ts-val').textContent = D.fmtDist(+this.value);
    };
    $('turn-end').oninput = function () {
      G.state.design.turnEnd = +this.value;
      $('te-val').textContent = D.fmtDist(+this.value);
    };
    $('turn-start').onchange = $('turn-end').onchange = function () { refresh(); };
    $('tune-pitch').onclick = function () {
      var t = G.tunePitch();
      toast('Guidance tuned: pitch over at ' + D.fmtDist(t.turnStart) + ', sideways by ' + D.fmtDist(t.turnEnd) + '.', 'good');
      refresh();
    };
    $('end-flight').onclick = abortFlight;
    $('feedback-top').onclick = openFeedback;
    $('feedback-log').onclick = openFeedback;
    $('save-export').onclick = function () {
      var s = G.exportSave();
      openModal('<h2>Export save</h2><textarea id="save-text" readonly>' + s + '</textarea>' +
        '<p class="hint">Copy this somewhere safe.</p><button id="modal-close">Done</button>');
      var ta = $('save-text'); ta.focus(); ta.select();
    };
    $('save-import').onclick = function () {
      openModal('<h2>Import save</h2><textarea id="save-text" placeholder="paste save here"></textarea>' +
        '<button id="save-do">Import</button> <button id="modal-close" class="ghost">Cancel</button>');
      $('save-do').onclick = function () {
        if (G.importSave($('save-text').value)) { closeModal(); toast('Save imported.', 'good'); showMigration(); }
        else toast('That save didn’t parse.', 'warn');
      };
    };
    $('save-reset').onclick = function () {
      openModal('<h2>Reset everything?</h2><p>Your entire space program will be erased. Forever.</p>' +
        '<button id="reset-do" class="danger">Yes, erase it</button> <button id="modal-close" class="ghost">No</button>');
      $('reset-do').onclick = function () { G.hardReset(); closeModal(); };
    };

    G.on('flightEnd', function (res) {
      // the full-screen ceremony is reserved for flights that hit a milestone;
      // routine flights get a toast + the last-flight card, and the pad is
      // immediately ready again — no click-through loop
      if (res.manual && res.milestones.length) showResults(res);
      else if (res.manual) {
        var s = STATUS_LINE[res.status] || ['Flight over', ''];
        toast(s[0] + ' — ' + D.fmtDist(res.maxAlt) + ' · +$' + D.fmt(res.funds), '');
      } else if (res.milestones.length) {
        res.milestones.forEach(function (m) { toast(m.name, 'good'); });
      }
      if (res.contract) toast('Contract complete: ' + G.contractText(res.contract), 'good');
      if (res.mission) {
        var mm = G.missionById(res.mission.id);
        toast('🛰 ' + (mm ? mm.name : 'Mission') + ' — probe departed! ETA ' + D.fmtTime(res.mission.dur), 'good');
      }
      if (res.missionWhy) {
        toast(res.missionWhy + (res.status === 'orbit' ? ' The payload stays in orbit' +
          (res.satDeployed ? ' as a satellite.' : '.') : ''), 'warn');
      }
      refresh();
    });
    G.on('missionStart', function (e) {
      if (e.active.manual && e.mission.descent) offerDescent(e.mission, e.active.uid);
    });
    G.on('change', function () { if (!document.hidden) refresh(); });
    G.on('log', function () { if (currentTab === 'log') renderLog(); });
    G.on('won', showWin);
    G.on('missionDone', function (e) { toast((e.first ? 'MISSION COMPLETE: ' : 'Repeat mission done: ') + e.mission.name, 'good'); });
    G.on('contract', function (c) { if (G.state.contracts.length === 1 && G.state.contractSeq <= 1) toast('New job offer! See the Jobs tab.', 'good'); });

    refresh();
    showMigration();
  }

  root.ASP.ui = { init: init, refresh: refresh, updateHud: updateHud, toast: toast, showWin: showWin, announce: announce };
})(typeof window !== 'undefined' ? window : globalThis);
