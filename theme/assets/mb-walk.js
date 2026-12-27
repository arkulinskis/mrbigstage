/* mb-walk.js: New Dawn scenes, drawn with the app's own three.js (MB.three) inside ND.stage (nd-stage.js).
   MB.Walk(host, {timeline, moments, onTime}) -> {seek(t, playing), second(timeline), dispose()}
       a finished run as a path across the stage, first word on the left, last word on the right:
         colour = pace · height = how loud · nearer the front edge = eyes on the audience · lit discs = pauses ·
         red pebbles = hesitation sounds · numbered markers = moments. A click on the path gives that second.
   MB.Review(root, {id | src, timeline, moments, text, fillers}) : the path + player + recording; Components/TalkWalk
   MB.FrontOfHouse(host) -> {room(key), mood(key), applaud(), wrong(), slide()} : the real stage on the landing page, to look around in */
(function () {
  'use strict';
  var MB = window.MB = window.MB || {};
  var WPM = 60 / 1.45, OK_LO = 110, OK_HI = 185;
  var COL = { ok: '#2ee59d', slow: '#6ea2ff', fast: '#ff6a4d', still: '#5a5550', red: '#ff3b2e', amber: '#ffb547', ink: '#f3efe8' };

  /* the timeline -> at most 220 slices: {t, x, z, wpm, vol, quiet} in stage units (x -6.4..6.4, z -1.2..1.5) */
  MB.walkData = function (tl) {
    tl = tl || {};
    var step = tl.step || 1, vol = tl.vol || [], rate = tl.rate || [], gaze = tl.gaze || [], secs = vol.length * step;
    var n = Math.max(2, Math.min(220, vol.length)), per = vol.length / n, out = [], z = 0.1, eyes = gaze.length > 0;
    for (var i = 0; i < n; i++) {
      var a = Math.floor(i * per), b = Math.max(a + 1, Math.floor((i + 1) * per)), v = 0, said = 0, r = 0, k, on = 0;
      for (k = a; k < b; k++) { if (vol[k] > 0) { v += vol[k]; said++; } if (gaze[k] >= 1 && gaze[k] <= 3) on++; }
      var half = Math.max(1, Math.round(2.5 / step)), mid = (a + b) >> 1, cnt = 0, talk = 0;
      for (k = Math.max(0, mid - half); k < Math.min(rate.length, mid + half); k++) { cnt++; if (vol[k] > 0) { r += rate[k] || 0; talk++; } }
      var want = eyes ? (on / (b - a) - 0.45) * 2.9 : 0.15 + Math.sin(i / n * Math.PI) * 0.5;
      z += (Math.max(-1.25, Math.min(1.5, want)) - z) * (eyes ? Math.min(0.5, 14 / n) : 1);
      out.push({ t: (i + 0.5) / n * secs, x: -6.4 + 12.8 * (i + 0.5) / n, z: z, vol: said ? v / said : 0, wpm: talk ? r / talk * WPM : 0, said: said / (b - a) });
    }
    return { secs: secs, bins: out, eyes: eyes, step: step, events: tl.events || [], gaze: gaze };
  };
  function paceCol(b) { return b.said < 0.35 ? COL.still : b.wpm > OK_HI ? COL.fast : b.wpm && b.wpm < OK_LO ? COL.slow : COL.ok; }

  /* the still version (no WebGL, reduced data, print): the same path from above */
  MB.walkStill = function (tl, moments) {
    var D = MB.walkData(tl), o = '<svg class="nd-still mw-still" viewBox="-7.2 -2.4 14.4 5.4" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><rect x="-7" y="-1.9" width="14" height="4.1" rx=".5" fill="#1a1719"/><rect x="-7" y="2" width="14" height=".22" rx=".1" fill="#e62b1e"/>';
    for (var i = 1; i < D.bins.length; i++) { var a = D.bins[i - 1], b = D.bins[i]; o += '<line x1="' + a.x.toFixed(2) + '" y1="' + a.z.toFixed(2) + '" x2="' + b.x.toFixed(2) + '" y2="' + b.z.toFixed(2) + '" stroke="' + paceCol(b) + '" stroke-width="' + (0.08 + Math.min(1, b.vol / 40) * 0.2).toFixed(2) + '" stroke-linecap="round"/>'; }
    var sx = -99;
    (moments || []).forEach(function (m, k) { var p = at(D, m.t); p.x = Math.max(p.x, sx + 0.65); sx = p.x; o += '<circle cx="' + p.x.toFixed(2) + '" cy="' + (p.z - 0.75).toFixed(2) + '" r=".3" fill="' + (m.good ? COL.ok : COL.amber) + '"/><text x="' + p.x.toFixed(2) + '" y="' + (p.z - 0.62).toFixed(2) + '" font-size=".38" font-weight="800" text-anchor="middle" fill="#121212">' + (k + 1) + '</text>'; });
    return o + '</svg>';
  };
  function at(D, t) {
    var f = Math.max(0, Math.min(D.bins.length - 1, t / D.secs * D.bins.length - 0.5)), i = Math.floor(f), a = D.bins[i], b = D.bins[Math.min(D.bins.length - 1, i + 1)], u = f - i;
    return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, vol: a.vol + (b.vol - a.vol) * u, said: a.said, i: i };
  }

  /* a rounded plate */
  function plate(T, w, d, h, r) {
    var s = new T.Shape(), x = -w / 2, y = -d / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
    s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    var g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 10 });
    g.rotateX(-Math.PI / 2); return g;
  }
  function label(T, text, bg, fg) {
    var c = document.createElement('canvas'); c.width = c.height = 128; var x = c.getContext('2d');
    x.fillStyle = bg; x.beginPath(); x.arc(64, 64, 58, 0, 7); x.fill(); x.lineWidth = 7; x.strokeStyle = 'rgba(0,0,0,.35)'; x.stroke();
    x.fillStyle = fg; x.font = '900 70px Archivo, Arial Black, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 64, 69);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }

  MB.Walk = function (host, opt) {
    opt = opt || {};
    var D = MB.walkData(opt.timeline), moments = opt.moments || [], cur = 0, playing = false, handle = null, second = null, gone = false;
    if (!host || D.secs < 3) return { seek: function () {}, second: function () {}, dispose: function () {} };
    host.insertAdjacentHTML('afterbegin', MB.walkStill(opt.timeline, moments));

    function build(ctx) {
      var T = ctx.THREE, scene = ctx.scene, cam = ctx.camera, still = ctx.still;
      var std = function (c, r, m) { return new T.MeshStandardMaterial({ color: c, roughness: r == null ? 0.7 : r, metalness: m || 0 }); };
      scene.add(new T.HemisphereLight('#fff3e2', '#2a1a1c', 0.9));
      var key = new T.DirectionalLight('#ffe3bd', 2.3); key.position.set(-4, 9, 7); scene.add(key);
      var rim = new T.DirectionalLight('#9db8ff', 1.1); rim.position.set(5, 5, -6); scene.add(rim);
      // stage: boards, lit front edge, steps, curtain
      var deck = new T.Mesh(plate(T, 14.4, 4.6, 0.5, 0.5), std('#2a2321', 0.55)); deck.position.set(0, -0.55, 0.1); scene.add(deck);
      var g = [], i, k;
      for (i = -8; i <= 8; i++) g.push(-7 + (i + 8) * 0.875, 0.056, -2.05, -7 + (i + 8) * 0.875, 0.056, 2.25);
      var lines = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(g, 3)), new T.LineBasicMaterial({ color: '#463a36' })); scene.add(lines);
      var lip = new T.Mesh(new T.BoxGeometry(13.6, 0.07, 0.05), new T.MeshBasicMaterial({ color: '#e62b1e' })); lip.position.set(0, -0.1, 2.46); scene.add(lip);
      var cg = new T.PlaneGeometry(30, 7, 360, 1), cp = cg.attributes.position;
      for (i = 0; i < cp.count; i++) { var cx = cp.getX(i); cp.setZ(i, Math.sin(cx * 5.2) * 0.14 + Math.sin(cx * 11.3 + 1) * 0.045); }
      cg.computeVertexNormals();
      var curtain = new T.Mesh(cg, std('#7d1713', 0.85)); curtain.position.set(0, 2.9, -2.9); scene.add(curtain);
      var floor = new T.Mesh(new T.CircleGeometry(15, 48), std('#100e10', 0.95)); floor.rotation.x = -Math.PI / 2; floor.position.set(0, -0.62, 2); scene.add(floor);

      function ribbon(D2, dim, zOff) {
        var pos = [], col = [], idx = [], c = new T.Color(), n = D2.bins.length, w = dim ? 0.1 : 0.17;
        D2.bins.forEach(function (b, q) {
          var h = 0.075 + (b.said < 0.35 ? 0 : 0.1 + Math.min(1, b.vol / 42) * 0.55) * (dim ? 0.5 : 1), z = b.z + (zOff || 0);
          c.set(dim ? '#8d857c' : paceCol(b)); var d = 0.55;
          [[z - w, 0.06, d], [z - w, h, 1], [z + w, h, 1], [z + w, 0.06, d]].forEach(function (v) { pos.push(b.x, v[1], v[0]); col.push(c.r * v[2], c.g * v[2], c.b * v[2]); });
          if (q < n - 1) { var o = q * 4; for (var e = 0; e < 3; e++) idx.push(o + e, o + e + 1, o + e + 4, o + e + 1, o + e + 5, o + e + 4); }
        });
        var last = (n - 1) * 4; idx.push(0, 2, 1, 0, 3, 2, last, last + 1, last + 2, last, last + 2, last + 3);
        var geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new T.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
        return new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, side: T.DoubleSide, transparent: !!dim, opacity: dim ? 0.75 : 1 }));
      }
      var path = ribbon(D); path.userData.path = true; scene.add(path); ctx.pickables.push(path);
      var hit = new T.Mesh(new T.BoxGeometry(13.2, 0.05, 3.6), new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); hit.position.set(0, 0.08, 0.1); hit.userData.path = true; scene.add(hit); ctx.pickables.push(hit);

      // pauses, hesitations
      var disc = new T.CylinderGeometry(0.2, 0.2, 0.04, 28), pMat = new T.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffdca0', emissiveIntensity: 0.55, roughness: 0.5 }), peb = new T.IcosahedronGeometry(0.13, 2), rMat = std(COL.red, 0.35);
      var pz = D.events.filter(function (e) { return e[1] === 'pause'; }), fz = D.events.filter(function (e) { return e[1] === 'filler'; });
      var pi = new T.InstancedMesh(disc, pMat, Math.max(1, pz.length)), fi = new T.InstancedMesh(peb, rMat, Math.max(1, fz.length)), M = new T.Matrix4(), Q = new T.Quaternion();
      pi.count = pz.length; fi.count = fz.length;
      pz.forEach(function (e, q) { var d = Math.min(4, e[2] || 0.5), p = at(D, e[0] + d / 2), s = 0.55 + d * 0.38; M.compose(new T.Vector3(p.x, 0.09, p.z), Q, new T.Vector3(s, 1, s)); pi.setMatrixAt(q, M); });
      fz.forEach(function (e, q) { var p = at(D, e[0] + 0.3); M.compose(new T.Vector3(p.x, 0.32 + Math.min(1, p.vol / 42) * 0.55, p.z), Q, new T.Vector3(1.15, 0.9, 1.15)); fi.setMatrixAt(q, M); });
      scene.add(pi, fi);

      // numbered markers
      var lastX = -99;
      moments.forEach(function (m, q) {
        var p = at(D, m.t), grp = new T.Group(), hh = 1.35 + (q % 2) * 0.42;
        var pole = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, hh, 8), std('#d9d3ca', 0.4)); pole.position.y = hh / 2 + 0.06;
        var sp = new T.Sprite(new T.SpriteMaterial({ map: label(T, String(q + 1), m.good ? COL.ok : COL.amber, '#121212'), depthTest: false })); sp.position.y = hh + 0.22; sp.scale.setScalar(0.52); sp.userData.moment = q; sp.renderOrder = 3;
        grp.add(pole, sp); p.x = Math.max(p.x, lastX + 0.5); lastX = p.x; grp.position.set(p.x, 0, p.z - 0.2); scene.add(grp); ctx.pickables.push(sp);
      });

      // the speaker
      var man = new T.Group(), suit = std('#f3efe8', 0.75), skin = std('#d9a27c', 0.6), dark = std('#2b1d14', 0.8);
      var prof = [[0.001, 0.62], [0.17, 0.63], [0.185, 0.8], [0.15, 0.98], [0.2, 1.24], [0.17, 1.36], [0.06, 1.42], [0.001, 1.43]].map(function (a) { return new T.Vector2(a[0], a[1]); });
      var body = new T.Mesh(new T.LatheGeometry(prof, 24), suit); body.scale.z = 0.72; man.add(body);
      var head = new T.Mesh(new T.SphereGeometry(0.135, 24, 18), skin); head.position.y = 1.6; head.scale.set(0.92, 1.1, 1); man.add(head);
      var hair = new T.Mesh(new T.SphereGeometry(0.143, 24, 14, 0, 7, 0, 1.45), dark); hair.position.set(0, 1.63, -0.022); hair.rotation.x = -0.35; man.add(hair);
      function limb(r, len, m, x, y) { var piv = new T.Group(), o = new T.Mesh(new T.CapsuleGeometry(r, len, 6, 12), m); o.position.y = -len / 2 - r * 0.4; piv.add(o); piv.position.set(x, y, 0); man.add(piv); return piv; }
      var lL = limb(0.075, 0.52, suit, -0.09, 0.7), lR = limb(0.075, 0.52, suit, 0.09, 0.7), aL = limb(0.05, 0.42, suit, -0.215, 1.29), aR = limb(0.05, 0.42, suit, 0.215, 1.29);
      [lL, lR].forEach(function (l) { var sh = new T.Mesh(new T.SphereGeometry(0.085, 14, 10), dark); sh.scale.set(0.9, 0.55, 1.5); sh.position.set(0, -0.63, 0.045); l.add(sh); });
      [aL, aR].forEach(function (l) { var ha = new T.Mesh(new T.SphereGeometry(0.052, 12, 10), skin); ha.position.y = -0.52; l.add(ha); });
      man.scale.setScalar(1.12); scene.add(man);
      var sc = document.createElement('canvas'); sc.width = sc.height = 64; var sx = sc.getContext('2d'), sg = sx.createRadialGradient(32, 32, 2, 32, 32, 31); sg.addColorStop(0, 'rgba(0,0,0,.65)'); sg.addColorStop(1, 'rgba(0,0,0,0)'); sx.fillStyle = sg; sx.fillRect(0, 0, 64, 64);
      var blob = new T.Mesh(new T.PlaneGeometry(1.1, 0.8), new T.MeshBasicMaterial({ map: new T.CanvasTexture(sc), transparent: true, depthWrite: false })); blob.rotation.x = -Math.PI / 2; blob.position.y = 0.062; scene.add(blob);
      var spot = new T.SpotLight('#ffe2b0', 55, 14, 0.2, 0.6, 1.3); spot.position.set(0, 7.5, 5); scene.add(spot, spot.target);

      // the audience, seen from behind: the section you looked at lights up
      var seat = new T.BoxGeometry(0.46, 0.5, 0.1), tor = new T.CapsuleGeometry(0.155, 0.22, 5, 12), hd = new T.SphereGeometry(0.115, 14, 10), spots = [], sL = { 1: [], 2: [], 3: [] };
      for (i = 0; i < 2; i++) for (k = 0; k < 21 + i * 2; k++) { var th = (k - (20 + i * 2) / 2) * 0.62; if (Math.abs(Math.abs(th) - 2.2) < 0.3) continue; spots.push([th, 4.35 + i * 0.85 - th * th * 0.012]); }
      var N = spots.length, seats = new T.InstancedMesh(seat, std('#6e1512', 0.8), N), tors = new T.InstancedMesh(tor, std('#ffffff', 0.85), N), heads = new T.InstancedMesh(hd, std('#ffffff', 0.7), N), hairs = new T.InstancedMesh(new T.SphereGeometry(0.125, 14, 10), std('#ffffff', 0.9), N);
      var CL = ['#2b2f3a', '#1f3d5a', '#3d3d3d', '#8f8168', '#5a3d6b', '#22543d', '#7a6233', '#3b5c8c', '#8c4030'], HA = ['#1b1512', '#2b1d14', '#4a3020', '#6d4a2b', '#8c8c8c', '#a87a46'], tc = new T.Color(), base = [];
      spots.forEach(function (p, q) {
        var j = (q * 37 % 11) / 11 - 0.5, y = -0.42;
        M.makeTranslation(p[0], y + 0.18, p[1] + 0.22); seats.setMatrixAt(q, M);
        M.makeTranslation(p[0] + j * 0.05, y + 0.42, p[1]); tors.setMatrixAt(q, M);
        M.makeTranslation(p[0] + j * 0.08, y + 0.83 + j * 0.04, p[1] - 0.02); heads.setMatrixAt(q, M);
        M.compose(new T.Vector3(p[0] + j * 0.08, y + 0.855 + j * 0.04, p[1] + 0.022), Q, new T.Vector3(1, 1, 0.95)); hairs.setMatrixAt(q, M);
        base.push(new T.Color(CL[(q * 5 + (q >> 2)) % CL.length])); tors.setColorAt(q, base[q]);
        heads.setColorAt(q, tc.set(['#eac0a2', '#c68863', '#8a5434', '#6b3f26', '#f1c9a8'][(q * 7) % 5])); hairs.setColorAt(q, tc.set(HA[(q * 11) % HA.length]));
        sL[p[0] > 2.2 ? 1 : p[0] < -2.2 ? 3 : 2].push(q);   // seen from the seats, the speaker's left is on the right
      });
      scene.add(seats, tors, heads, hairs);
      var lit = 0;
      function light(sec) {
        if (sec === lit) return; lit = sec;
        for (var q = 0; q < N; q++) tors.setColorAt(q, base[q]);
        (sL[sec] || []).forEach(function (q) { tors.setColorAt(q, tc.copy(base[q]).lerp(new T.Color('#ffcf7a'), 0.62)); });
        tors.instanceColor.needsUpdate = true;
      }

      if (second) scene.add(ribbon(second, true, 0));   // the earlier take, in grey

      var view = { x: 0, w: 1, h: 1, narrow: false }, px = null, step = 0;
      function place(dt) {
        var p = at(D, cur), sec = D.gaze[Math.min(D.gaze.length - 1, Math.floor(cur / D.step))] || 0;
        var moved = px == null ? 0 : p.x - px; px = p.x;
        var y = 0.06;
        man.position.set(p.x, y, p.z + 0.5); blob.position.set(p.x, 0.063, p.z + 0.5);
        spot.target.position.set(p.x, 0.4, p.z + 0.4); spot.position.x = p.x;
        step += playing ? dt * 7 : Math.min(0.6, Math.abs(moved) * 5);
        var sw = (playing || Math.abs(moved) > 0.002) && p.said >= 0.35 ? 0.42 : 0;
        lL.rotation.x = Math.sin(step) * sw; lR.rotation.x = -Math.sin(step) * sw;
        var talk = p.said >= 0.35 ? 1 : 0.15;
        aL.rotation.set(-0.35 * talk - Math.sin(step * 0.7) * 0.3 * sw, 0, -0.16 - 0.25 * talk); aR.rotation.set(-0.9 * talk + Math.sin(step * 0.5) * 0.5 * sw, 0, 0.16 + 0.22 * talk);
        var ty = sec === 1 ? 0.7 : sec === 3 ? -0.7 : 0; man.rotation.y += (ty - man.rotation.y) * (still ? 1 : Math.min(1, dt * 5 || 1)); head.rotation.x = sec === 4 ? 0.5 : 0;
        light(sec);
        var span = view.narrow ? 4.3 : 0, tx = view.narrow ? Math.max(-7 + span, Math.min(7 - span, p.x)) : 0;
        view.x += (tx - view.x) * (still || view.x === 0 && !playing ? 1 : Math.min(1, dt * 4));
        cam.position.x = view.x; cam.lookAt(view.x, 0.55, 0.2);
      }
      return {
        resize: function (w, h) {
          var asp = w / h; view.narrow = asp < 1.5;
          var half = view.narrow ? 4.5 : 7.5, vf = 32 * Math.PI / 180, d = Math.min(24, Math.max(9.5, half / (Math.tan(vf / 2) * asp)));
          cam.fov = 32; cam.position.set(view.x, 1.6 + d * 0.34, d + 0.6); cam.updateProjectionMatrix(); place(0);
        },
        frame: function (t, dt) { place(dt); },
        pick: function (o, h) {
          if (o.userData.moment != null) return opt.onMoment && opt.onMoment(o.userData.moment);
          if (o.userData.path && opt.onTime) opt.onTime(Math.max(0, Math.min(D.secs, (h.point.x + 6.4) / 12.8 * D.secs)));
        }
      };
    }
    MB.three().then(function () {
      if (gone || !host.isConnected || !window.ND) return;
      handle = ND.stage(host, { fov: 32, camera: [0, 6, 16], look: [0, 0.5, 0.2], build: build });
    }).catch(function (e) { console.warn('MB.Walk: flat version kept (' + e.message + ')'); });
    return {
      data: D,
      seek: function (t, on) { cur = Math.max(0, Math.min(D.secs, t || 0)); playing = !!on; if (handle) handle.redraw(); },
      second: function (tl) { second = MB.walkData(tl); },
      dispose: function () { gone = true; if (handle) handle.dispose(); host.innerHTML = ''; }
    };
  };

  /* ------------------------------------------------------------------ the run, with its player
     root holds: [data-host] scene, [data-bar] controls, [data-tape] recording, [data-words] transcript (HTML in Components/TalkWalk) */
  MB.Review = function (root, opt) {
    var q = function (s) { return root.querySelector(s); }, tl = opt.timeline || {}, P = null, walk, simT = 0, simOn = false, simRaf = 0, dead = false, wordsOf = null;
    var secs = (tl.vol || []).length * (tl.step || 1), bar = q('[data-bar]'), marks = opt.moments || [];
    var now = function () { return P ? P.time() : simT; }, on = function () { return P ? P.playing() : simOn; };
    walk = MB.Walk(q('[data-host]'), { timeline: tl, moments: marks, onTime: function (t) { go(t); }, onMoment: function (i) { go(marks[i].t - 0.6, marks[i].end + 0.6, i); } });
    if (opt.second) walk.second(opt.second);
    if (secs < 3) { root.hidden = true; return { play: function () {}, dispose: function () {} }; }
    bar.innerHTML = '<button type="button" class="ui-btn primary mw-play" data-pp>' + UI.icon('play') + '<span>Play</span></button><input type="range" class="mw-range" min="0" max="' + secs + '" step="0.1" value="0" aria-label="Second of the run"><span class="mw-time" data-time></span>';
    var range = q('.mw-range'), pp = q('[data-pp]');
    function show() {
      if (dead) return;
      var t = Math.min(secs, now()), playing = on();
      walk.seek(t, playing);
      if (document.activeElement !== range || playing) range.value = t;
      range.style.setProperty('--p', (t / secs * 100).toFixed(1) + '%');
      range.setAttribute('aria-valuetext', MB.fmtSecs(t));
      q('[data-time]').textContent = MB.fmtSecs(t) + ' / ' + MB.fmtSecs(secs);
      if (pp.dataset.on !== String(playing)) { pp.dataset.on = String(playing); pp.innerHTML = UI.icon(playing ? 'pause' : 'play') + '<span>' + (playing ? 'Pause' : 'Play') + '</span>'; }
      var c = (root.closest('[data-report]') || document).querySelector('.mb-tl-cursor');
      if (c) { var x = 34 + t / secs * (1000 - 44); c.setAttribute('x1', x); c.setAttribute('x2', x); }
      if (wordsOf) wordsOf.forEach(function (w) { w.el.classList.toggle('on', t >= w.a && t < w.b); });
      if (opt.onTime) opt.onTime(t, playing);
    }
    var until = null, last = 0;
    function sim(ts) {   // no recording: the figure walks the path in silence
      simRaf = 0; if (dead || !simOn) return;
      simT += Math.min(0.1, (ts - (last || ts)) / 1000); last = ts;
      if (simT >= secs || (until != null && simT >= until)) { simOn = false; until = null; if (simT >= secs) simT = secs; }
      show(); if (simOn) simRaf = requestAnimationFrame(sim);
    }
    function go(from, to) {
      if (P) { P.play(from, to); return; }
      if (from != null) simT = Math.max(0, from); else if (simT >= secs) simT = 0;
      until = to == null ? null : to; last = 0; simOn = true; if (!simRaf) simRaf = requestAnimationFrame(sim);
    }
    pp.onclick = function () { if (on()) { if (P) P.toggle(); else { simOn = false; show(); } } else go(P && P.time() >= secs - 0.2 ? 0 : null, null); };
    range.oninput = function () { var t = +range.value; if (P) P.seek(t); else { simT = t; show(); } };
    function usePlayer(source, el) { P = MB.Player(source, el); P.on(show); if (opt.onSound) opt.onSound(true); }

    function transcript(list) {
      var box = q('[data-words]'); if (!box || !list || !list.length) return;
      var n = 0, own = 0;
      box.innerHTML = '<h3>What you said</h3><p class="fine-print">Written down by the speech service of your browser, kept on this device only, and often wrong, more often with some accents than others. That says nothing about how you speak and never touches a score. Tap a line to hear it.</p><div class="mw-words"></div>';
      var into = box.querySelector('.mw-words');
      wordsOf = list.map(function (p) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'mw-line';
        var tm = document.createElement('i'); tm.textContent = MB.fmtSecs(p[0]); b.appendChild(tm);
        var s = document.createElement('span'); MB.Prep.ownWords(p[2], opt.own || '').forEach(function (o) {   // the speaker's own names and terms go back in first, with what was heard
          if (o[1]) { var w = document.createElement('b'); w.textContent = o[0]; s.appendChild(w); if (o[1].toLowerCase() !== o[0].toLowerCase()) { var h = document.createElement('small'); h.textContent = ' (heard as "' + o[1] + '")'; s.appendChild(h); } own++; return; }
          MB.markFillers(o[0], opt.fillers).forEach(function (x) { if (x[1]) { var m = document.createElement('mark'); m.textContent = x[0]; s.appendChild(m); n++; } else s.appendChild(document.createTextNode(x[0])); });
        });
        b.appendChild(s); b.onclick = function () { go(p[0] - 0.3, p[1] + 0.3); }; into.appendChild(b);
        return { a: p[0], b: p[1], el: b };
      });
      var c = document.createElement('p'); c.className = 'fine-print'; c.textContent = n ? n + ' marked as filler words from your own list (Profile). "Like" and "actually" can be real words: you decide.' : 'No words from your filler list were heard. Speech services often leave out "um" and "uh", so check the hesitation sounds above too.';
      if (!own) c.textContent += ' Names or terms written wrong? Add them to your own words (Profile) and they are put right here.';
      box.appendChild(c); box.hidden = false;
    }
    var tapeBox = q('[data-tape]');
    if (opt.src) usePlayer(opt.src);
    else if (opt.id) MB.Tapes.get(opt.id).then(function (rec) {
      if (dead) return;
      if (rec && rec.words) transcript(rec.words);
      if (!rec || !rec.blob) { tapeBox.innerHTML = '<p class="fine-print">No recording of this run in this browser, so the figure walks in silence. Recordings stay on the device that made them (the newest 12, and the first take of each talk). Turn on "Record me" before a run to hear it here.</p>'; if (opt.onSound) opt.onSound(false); return; }
      var video = /^video\//.test(rec.blob.type || ''), el = null;
      tapeBox.innerHTML = (video ? '<video class="mb-tape-video" playsinline data-aud aria-label="Your recording"></video>' : '') + '<div class="ui-row mw-tape"><span class="fine-print">Your recording is only in this browser. It keeps the newest 12 and the first take of each talk, so download the ones that matter.</span><button type="button" class="ui-btn sm" data-dl>' + UI.icon('down') + 'Download</button><button type="button" class="ui-btn ghost sm" data-deltape>' + UI.icon('trash') + 'Delete recording</button></div>';
      if (video) el = tapeBox.querySelector('video');
      usePlayer(rec.blob, el);
      tapeBox.querySelector('[data-dl]').onclick = function () { MB.download(rec.blob, opt.title || 'recording'); };
      tapeBox.querySelector('[data-deltape]').onclick = function () {
        if (!confirm('Delete this recording from this browser? The scores stay.')) return;
        MB.Tapes.put(opt.id, null, rec.meta, rec.words).then(function (r) { if (!r.ok) return UI.toast('The recording was not deleted.', 'error'); P.stop(); P = null; tapeBox.innerHTML = '<p class="fine-print">Recording deleted.</p>'; show(); });
      };
    });
    show();
    return {
      stop: function () { if (P) { if (P.playing()) P.toggle(); } else { simOn = false; show(); } },
      play: function (from, to) { go(Math.max(0, from), to); },
      second: function (t2) { walk.second(t2); },
      dispose: function () { dead = true; simOn = false; if (P) P.stop(); walk.dispose(); }
    };
  };

  /* ------------------------------------------------------------------ the landing page's stage: the real room */
  MB.FrontOfHouse = function (host, opt) {
    opt = opt || {};
    var T, ctx, venue = null, S = { room: opt.room || 'redcircle', mood: 'neutral' }, look = { yaw: 0, pitch: 0, tx: 0, tp: 0, used: 0 }, handle = null, clapT = 0, gone = false, drag = null, onLook = opt.onLook, sect = 0, wrongs = 0, darkT = 0, back = false, told = 0;
    function make() {
      if (venue) { ctx.scene.remove(venue.group); venue.dispose(); }
      var info = MB.C && MB.C.venueBy[S.room], max = info ? info.max : 200;
      venue = MB.Venue(T, { key: S.room, crowd: ctx.small ? Math.min(max, 420) : Math.min(max, 1500), mood: S.mood, houseLights: S.room === 'redcircle' || S.room === 'arena', title: 'Mr Big Stage' });
      venue.crowd.state = 'talk';
      venue.setSlideImage(sampleSlide()); darkT = 0;
      ctx.scene.add(venue.group); ctx.scene.background = new T.Color(venue.look.bg);
      var c = venue.monitor.tex.ctx; c.fillStyle = '#0b0b0d'; c.fillRect(0, 0, 1024, 576); c.fillStyle = '#e62b1e'; c.beginPath(); c.arc(62, 70, 16, 0, 7); c.fill();
      c.fillStyle = '#f3efe8'; c.textAlign = 'left'; c.textBaseline = 'top'; c.font = '900 96px Archivo, Arial Black, sans-serif';
      ['Your first line', 'goes here.'].forEach(function (l, i) { c.fillText(l, 46, 170 + i * 112); });
      venue.monitor.tex.tex.needsUpdate = true;
      look.pitch = look.tp = venue.flatCam.pitch - 0.1;
    }
    var pic = null;
    function sampleSlide() {   // a slide like the ones people really show, drawn here
      if (pic) return pic;
      pic = document.createElement('canvas'); pic.width = 1600; pic.height = 900; var x = pic.getContext('2d');
      x.fillStyle = '#f6f1e7'; x.fillRect(0, 0, 1600, 900); x.fillStyle = '#15130f'; x.textBaseline = 'top'; x.font = '900 104px Archivo, Arial Black, sans-serif'; x.fillText('Your slide,', 90, 90); x.fillText('sharp to the back.', 90, 204);
      [180, 250, 230, 330, 420].forEach(function (h, i) { x.fillStyle = i === 4 ? '#d9261a' : '#b9b0a0'; x.fillRect(96 + i * 150, 820 - h, 108, h); });
      x.fillStyle = '#4a443b'; x.font = '500 40px Inter, sans-serif'; ['Load a PDF. It stays', 'in your browser.', 'Your notes go on the', 'monitor at your feet.'].forEach(function (l, i) { x.fillText(l, 960, 470 + i * 58); });
      return pic;
    }
    function slideAt() { return venue.screenAt.yaw - (host.clientWidth > 1000 ? 0.42 : 0); }   // beside the headline on a wide screen, not behind it
    function turnTo(y) { look.used = 1; look.tx = y; }
    function build(cx) {
      ctx = cx; T = cx.THREE; make();
      var el = cx.el;
      el.addEventListener('pointerdown', function (e) { if (e.target.closest('button,a')) return; if (back) { back = false; turnTo(0); if (opt.onSlide) opt.onSlide(false); } drag = { x: e.clientX, y: e.clientY, yaw: look.tx, p: look.tp }; });
      el.addEventListener('pointermove', function (e) {
        if (drag) { look.used = 1; look.tx = Math.max(-1.5, Math.min(1.5, drag.yaw - (e.clientX - drag.x) * 0.0042)); if (e.pointerType === 'mouse') look.tp = Math.max(-0.75, Math.min(0.5, drag.p + (e.clientY - drag.y) * 0.003)); if (cx.still) handle.redraw(); }
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (k) { el.addEventListener(k, function () { drag = null; }); });
      return {
        resize: function (w, h) { cx.camera.fov = w < h * 1.15 ? 74 : 60; cx.camera.near = 0.05; cx.camera.updateProjectionMatrix(); },
        frame: function (t, dt) {
          if (!look.used && !cx.still) look.tx = Math.sin(t * 0.16) * 0.3;
          var k = cx.still ? 1 : 1 - Math.exp(-dt * 7);
          look.yaw += (look.tx - look.yaw) * k; look.pitch += (look.tp - look.pitch) * k;
          cx.camera.position.set(0, venue.flatCam.y, 0); cx.camera.rotation.set(look.pitch, -look.yaw, 0, 'YXZ');
          var g = venue.gazeOf(cx.camera.getWorldDirection(new T.Vector3())), sec = g >= 1 && g <= 3 ? g : 0;
          if (darkT && t > darkT) { darkT = 0; venue.projector(true); }
          if (clapT && t > clapT) { clapT = 0; venue.crowd.calm(); }
          venue.update(dt, t, { gaze: sec, q: S.mood === 'warm' ? 0.8 : S.mood === 'tough' ? 0.42 : 0.62, silence: 0, t: 60 });
          if (sec !== sect) { sect = sec; if (onLook && !back && performance.now() > told) onLook(sec); }
        },
        dispose: function () { if (venue) venue.dispose(); }
      };
    }
    Promise.all([MB.three(), MB.content()]).then(function () { if (!gone && host.isConnected && window.ND) handle = ND.stage(host, { fov: 60, camera: [0, 1.68, 0], look: [0, 1.6, -5], build: build }); })
      .catch(function (e) { console.warn('landing stage: drawing kept (' + e.message + ')'); });
    return {
      room: function (k) { S.room = k; back = false; look.tx = 0; if (opt.onSlide) opt.onSlide(false); if (ctx) { make(); handle.redraw(); } },
      mood: function (m) { S.mood = m; if (ctx) { make(); handle.redraw(); } },
      turn: function (by) { if (back) { back = false; look.tx = 0; if (opt.onSlide) opt.onSlide(false); } look.used = 1; look.tx = Math.max(-1.5, Math.min(1.5, look.tx + by)); if (handle) handle.redraw(); },
      /* one mishap after another, without a sound; answers with what happened, for the caption */
      wrong: function () {
        if (!venue) return '';
        told = performance.now() + 6000;   // the caption about it stays up; where you look can wait
        var k = ['phone', 'leave', 'projector', 'late'][wrongs++ % 4];
        if (k === 'phone') { venue.crowd.fuss(6); return 'A phone lights up and the row looks at it. Finish your sentence, wait, go on.'; }
        if (k === 'projector') { venue.projector(false); darkT = performance.now() / 1000 + 6; turnTo(slideAt()); look.tp = venue.screenAt.pitch; back = true; if (opt.onSlide) opt.onSlide(true); if (handle) handle.redraw(); return 'The projector goes dark. You know your talk without it.'; }
        if (back) { back = false; turnTo(0); look.tp = venue.flatCam.pitch - 0.1; if (opt.onSlide) opt.onSlide(false); }
        if (!venue.crowd.walk(k === 'leave')) { venue.crowd.fuss(6); return 'Another phone lights up. Same answer: wait, then go on.'; }
        if (handle) handle.redraw();
        return k === 'leave' ? 'Somebody gets up and leaves. It is almost never about you.' : 'Somebody comes in late. A small nod, and on you go.';
      },
      slide: function () {
        if (!venue) return false;
        back = !back; turnTo(back ? slideAt() : 0); look.tp = back ? venue.screenAt.pitch : venue.flatCam.pitch - 0.1; if (handle) handle.redraw(); return back;
      },
      applaud: function () { if (!venue) return; venue.crowd.applaud(1, true); clapT = performance.now() / 1000 + 4.5; },
      dispose: function () { gone = true; if (handle) handle.dispose(); }
    };
  };
})();
