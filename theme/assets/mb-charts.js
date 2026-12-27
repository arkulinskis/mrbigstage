/* mb-charts.js: the SVG drawings the pages show (the Python pages put the returned markup into a Components/Chart).
   MB.heroArt()            the landing page's theatre (spotlight, red circle, speaker, rows of faces)
   MB.mixBar(parts)        the landing page's weight strip of the eleven skills
   MB.trendChart(trend)    Progress: Stage Confidence over time (points link to their report)
   MB.nervesChart(list)    Progress: nerves before / after
   MB.calendar(days)       Progress: the 12-week practice calendar
   MB.mountTape(box, id, timeline, onDeleted)  Report: the recording kept in this browser, with the timeline cursor */
(function () {
  'use strict';
  var MB = window.MB = window.MB || {};
  var esc = UI.esc;

  function fmtDate(iso, opts) {
    if (!iso) return '';
    var d = iso.length <= 10 ? new Date(iso + 'T12:00:00') : new Date(iso);
    return d.toLocaleDateString([], opts || { day: 'numeric', month: 'short', year: 'numeric' });
  }
  MB.fmtDate = fmtDate;
  MB.fmtDateTime = function (iso) {
    return iso ? new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  };

  MB.heroArt = function () {
    var rows = '';
    for (var r = 0; r < 6; r++) {
      var y = 318 + r * 36, n = 13 + r * 2, w = 470 + r * 26, x0 = 300 - w / 2;
      for (var k = 0; k < n; k++) {
        var x = x0 + (k + 0.5) * (w / n), hue = (k * 37 + r * 53) % 7, u = (x - 300) / (w / 2), yy = y - u * u * (40 + r * 4);
        var col = ['#2b2f3a', '#7a1f1f', '#1f3d5a', '#3d3d3d', '#5a3d6b', '#22543d', '#8a6d3b'][hue];
        var tone = ['#f1c9a8', '#d9a27c', '#a86b47', '#6b3f26', '#eac0a2'][(k + r * 3) % 5];
        var s = 0.8 + r * 0.12;
        rows += '<g transform="translate(' + x.toFixed(1) + ' ' + yy.toFixed(1) + ') scale(' + s.toFixed(2) + ')"><path d="M-11 22 Q-11 6 0 6 Q11 6 11 22Z" fill="' + col + '"/><circle cy="-1" r="7" fill="' + tone + '"/>' +
          ((k + r) % 9 === 4 ? '<rect x="-4" y="9" width="8" height="11" rx="1.5" fill="#cfe4ff" opacity=".9"/>' : '') + '</g>';
      }
    }
    return '<div class="lp-art" aria-hidden="true"><svg viewBox="0 0 600 520"><defs>' +
      '<linearGradient id="lpSpot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb547" stop-opacity=".55"/><stop offset="1" stop-color="#ffb547" stop-opacity="0"/></linearGradient>' +
      '<radialGradient id="lpDot" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ff4a3d"/><stop offset="1" stop-color="#c41e14"/></radialGradient></defs>' +
      '<rect x="40" y="40" width="250" height="140" rx="4" fill="#141417" stroke="#26262c"/><text x="64" y="104" fill="#f3efe8" font-family="Archivo, Arial Black" font-weight="900" font-size="30">Courage is</text><text x="64" y="140" fill="#f3efe8" font-family="Archivo, Arial Black" font-weight="900" font-size="30">a muscle.</text><circle cx="62" cy="64" r="6" fill="#e62b1e"/>' +
      '<text x="360" y="92" fill="#e62b1e" font-family="Archivo, Arial Black" font-weight="900" font-size="40" letter-spacing="-1">BIG STAGE</text>' +
      '<path d="M268 0h64l90 255H178z" fill="url(#lpSpot)"/>' +
      '<ellipse cx="300" cy="250" rx="130" ry="30" fill="url(#lpDot)"/>' +
      '<g transform="translate(300 140)"><circle cy="0" r="16" fill="#f1c9a8"/><path d="M-8 -12 Q0 -22 10 -12 Q14 -4 13 0 Q4 -8 -12 -3Z" fill="#2b1d14"/><path d="M-22 108 L-19 30 Q-17 18 -4 18 H4 Q17 18 19 30 L22 108Z" fill="#f3efe8"/>' +
      '<path d="M19 34 L40 18" stroke="#f3efe8" stroke-width="9" stroke-linecap="round"/><path d="M-19 36 L-30 62" stroke="#f3efe8" stroke-width="9" stroke-linecap="round"/><rect x="-27" y="60" width="16" height="11" rx="2" fill="#fbf7ef" transform="rotate(-20 -19 65)"/></g>' +
      rows + '</svg>' +
      '<div class="lp-score">' + MB.ring(84, 62) + '<div><b>Compelling</b><span>Pace 92 · Pauses 88</span></div></div>' +
      '<div class="lp-nudge">Nice pause ✓</div></div>';
  };

  MB.mixBar = function (parts) {
    var cols = ['#e62b1e', '#ff6a5c', '#ffb547', '#c27400', '#2ee59d', '#18845a', '#5b8def', '#b46bdf', '#8a847c', '#3d3d3d'];
    return '<div class="lp-mix" aria-hidden="true">' + (parts || []).map(function (p, i) {
      return '<i style="width:' + p.weight + '%;background:' + cols[i % cols.length] + '" title="' + esc(p.label + ' ' + p.weight + '%') + '"></i>';
    }).join('') + '</div>';
  };

  MB.trendChart = function (trend) {
    trend = trend || [];
    if (trend.length < 2) return '<p class="muted">Two sessions and your line appears here.</p>';
    var W = 640, H = 200, pad = 28, n = trend.length;
    var X = function (i) { return pad + i / (n - 1) * (W - pad - 10); }, Y = function (v) { return H - 22 - v / 100 * (H - 40); };
    var o = '<svg class="pg-chart" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="Stage Confidence over time">';
    [25, 50, 75, 100].forEach(function (g) { o += '<line x1="' + pad + '" x2="' + (W - 10) + '" y1="' + Y(g) + '" y2="' + Y(g) + '" stroke="var(--c-line)"/><text x="0" y="' + (Y(g) + 3) + '">' + g + '</text>'; });
    o += '<rect x="' + pad + '" y="' + Y(100) + '" width="' + (W - pad - 10) + '" height="' + (Y(78) - Y(100)) + '" fill="var(--c-good)" opacity=".07"/>';
    var d = trend.map(function (t, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(t.c).toFixed(1); }).join('');
    o += '<path d="' + d + ' L' + X(n - 1) + ' ' + Y(0) + ' L' + X(0) + ' ' + Y(0) + 'Z" fill="var(--c-brand)" opacity=".08"/><path d="' + d + '" fill="none" stroke="var(--c-brand)" stroke-width="2.5" stroke-linejoin="round"/>';
    trend.forEach(function (t, i) {
      o += '<a href="#report/' + encodeURIComponent(t.id) + '"><circle cx="' + X(i).toFixed(1) + '" cy="' + Y(t.c).toFixed(1) + '" r="4.5" fill="var(--c-surface)" stroke="var(--c-brand)" stroke-width="2"><title>' +
        esc(t.title) + ': ' + t.c + ' (' + fmtDate(t.when) + ')</title></circle></a>';
    });
    o += '<text x="' + pad + '" y="' + H + '">' + esc(fmtDate(trend[0].when, { day: 'numeric', month: 'short' })) + '</text><text x="' + (W - 10) + '" y="' + H + '" text-anchor="end">' + esc(fmtDate(trend[n - 1].when, { day: 'numeric', month: 'short' })) + '</text>';
    return o + '</svg>';
  };

  MB.nervesChart = function (list) {
    list = list || [];
    if (list.length < 2) return '<p class="muted">Rate your nerves before and after a few sessions to see the trend.</p>';
    var W = 360, H = 150, n = list.length, X = function (i) { return 30 + i / (n - 1) * (W - 40); }, Y = function (v) { return 14 + (v - 1) / 4 * (H - 40); };
    var line = function (k, col) { var pts = list.map(function (x, i) { return x[k] ? X(i).toFixed(1) + ',' + Y(x[k]).toFixed(1) : null; }).filter(Boolean); return pts.length > 1 ? '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + col + '" stroke-width="2.5" stroke-linejoin="round"/>' : ''; };
    var o = '<svg class="pg-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Nerves before and after each session">';
    [1, 3, 5].forEach(function (v) { o += '<text x="0" y="' + (Y(v) + 3) + '">' + ['', '😌', '', '😬', '', '😱'][v] + '</text>'; });
    o += line('before', 'var(--c-faint)') + line('after', 'var(--c-good)') + '</svg>';
    var b = list.filter(function (x) { return x.before; }).map(function (x) { return x.before; }), a = list.filter(function (x) { return x.after; }).map(function (x) { return x.after; });
    var note = '';
    if (b.length && a.length) {
      var mb = MB.mean(b), ma = MB.mean(a);
      note = '<p class="muted small">On a scale of 1 (calm) to 5 (terrified): ' + mb.toFixed(1) + ' before, ' + ma.toFixed(1) + ' after.' + (mb - ma >= 0.3 ? ' The stage calms you down.' : '') + '</p>';
    }
    return o + '<div class="mb-legend"><span><i style="background:var(--c-faint)"></i>Before</span><span><i style="background:var(--c-good)"></i>After</span></div>' + note;
  };

  MB.calendar = function (days) {
    days = days || [];
    if (!days.length) return '';
    var maxN = Math.max(1, Math.max.apply(null, days.map(function (x) { return x.n; })));
    var firstDow = new Date(days[0].day + 'T12:00:00').getDay();
    return '<div class="pg-cal">' + new Array(firstDow + 1).join('<i style="visibility:hidden"></i>') + days.map(function (x) {
      var l = x.n === 0 ? '' : x.n / maxN > 0.66 ? 'l3' : x.n / maxN > 0.33 ? 'l2' : 'l1';
      return '<i class="' + l + '" title="' + esc(fmtDate(x.day)) + ': ' + UI.plural(x.n, 'session') + '"></i>';
    }).join('') + '</div>';
  };

  MB.download = function (blob, name) {
    var ext = /mp4/.test(blob.type) ? 'mp4' : /ogg/.test(blob.type) ? 'ogg' : /png/.test(blob.type) ? 'png' : 'webm';
    var a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = String(name || 'mrbigstage').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) + '.' + ext;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 20000);
  };

  /* Plays a stretch of a recording. source = Blob or address; el = an <audio>/<video> to use (else a hidden one).
     play(from, to) · toggle() · stop() · seek(t) · time() · on(fn(time, playing)). Browser recordings carry no length
     and can't be searched until it is found once: ready does that. */
  MB.Player = function (source, el) {
    var url = typeof source === 'string' ? source : source ? URL.createObjectURL(source) : null, own = typeof source !== 'string' && url;
    var a = el || new Audio(), until = null, subs = [], raf = 0, dead = false;
    a.preload = 'auto'; if (url) a.src = url;
    var ready = new Promise(function (res) {
      function done() { a.removeEventListener('durationchange', find); a.currentTime = 0; res(true); }
      function find() { if (isFinite(a.duration)) done(); }
      a.addEventListener('error', function () { res(false); }, { once: true });
      a.addEventListener('loadedmetadata', function () {
        if (isFinite(a.duration)) return res(true);
        a.addEventListener('durationchange', find); try { a.currentTime = 1e7; } catch (e) { res(true); }
        setTimeout(function () { res(true); }, 4000);
      }, { once: true });
      if (a.readyState >= 1) a.dispatchEvent(new Event('loadedmetadata'));
    });
    function tell() { subs.forEach(function (f) { f(a.currentTime, !a.paused); }); }
    function loop() {
      raf = 0; if (dead) return;
      if (until != null && a.currentTime >= until) { until = null; a.pause(); }
      tell(); if (!a.paused) raf = requestAnimationFrame(loop);
    }
    a.addEventListener('play', function () { if (!raf) loop(); });
    ['pause', 'seeked', 'ended'].forEach(function (k) { a.addEventListener(k, tell); });
    var P = {
      el: a, ready: ready,
      play: function (from, to) {
        return ready.then(function (ok) {
          if (dead || !ok) { UI.toast('This recording can\'t be played in this browser.', 'error'); return; }
          if (from != null) a.currentTime = Math.max(0, from);
          until = to == null ? null : to;
          return a.play().catch(function (e) { if (e.name !== 'AbortError') UI.toast('The browser did not start the sound: ' + e.message, 'error'); });
        });
      },
      toggle: function () { if (a.paused) P.play(null, null); else a.pause(); },
      seek: function (t) { ready.then(function () { until = null; a.currentTime = Math.max(0, t); tell(); }); },
      time: function () { return a.currentTime; }, playing: function () { return !a.paused; },
      on: function (f) { subs.push(f); },
      stop: function () { dead = true; try { a.pause(); } catch (e) {} if (own) { a.removeAttribute('src'); a.load(); URL.revokeObjectURL(url); } }
    };
    return P;
  };

  /* The picture of a run (1080 x 1350), drawn on this device. box shows it; saveCard downloads or hands it to the phone. */
  MB.canShare = function () { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.png', { type: 'image/png' })] })); } catch (e) { return false; } };
  MB.shareCard = function (box, d) {
    var fonts = document.fonts && document.fonts.load ? Promise.all([document.fonts.load('900 60px Archivo'), document.fonts.load('600 30px Inter')]).catch(function () {}) : Promise.resolve();
    return fonts.then(function () {
      var c = document.createElement('canvas'), W = c.width = 1080, H = c.height = 1350, x = c.getContext('2d'), D = MB.walkData(d.timeline);
      x.fillStyle = '#0b0b0d'; x.fillRect(0, 0, W, H);
      x.fillStyle = '#7d1713'; for (var i = 0; i < 27; i++) { x.fillStyle = i % 2 ? '#6b1411' : '#821a15'; x.fillRect(i * 40, 0, 40, 540); }
      x.fillStyle = '#171315'; x.fillRect(0, 540, W, H);
      x.fillStyle = '#d4241a'; x.beginPath(); x.ellipse(W / 2, 640, 440, 78, 0, 0, 7); x.fill();
      x.textAlign = 'center'; x.fillStyle = '#ffffff'; x.font = '900 360px Archivo, Arial Black, sans-serif'; x.fillText(String(d.score), W / 2, 500);
      x.font = '900 64px Archivo, Arial Black, sans-serif'; x.fillText(d.band || '', W / 2, 662);
      x.fillStyle = '#f3efe8'; x.font = '900 54px Archivo, Arial Black, sans-serif';
      MB.wrapText(x, d.title || 'I rehearsed on a big stage', W - 160).slice(0, 2).forEach(function (l, k) { x.fillText(l, W / 2, 806 + k * 62); });
      x.fillStyle = '#c9c3ba'; x.font = '600 32px Inter, Arial, sans-serif'; x.fillText(d.room + ', ' + MB.fmtSecs(d.secs), W / 2, 936);
      if (D.bins && D.secs > 3) D.bins.forEach(function (b) {   // the run itself: loudness, coloured by pace
        var h = b.said < 0.35 ? 5 : 16 + Math.min(1, b.vol / 42) * 130, px = 90 + (b.x + 6.4) / 12.8 * 900;
        x.fillStyle = b.said < 0.35 ? '#5a5550' : b.wpm > 185 ? '#ff6a4d' : b.wpm && b.wpm < 110 ? '#6ea2ff' : '#2ee59d';
        x.fillRect(px - 900 / D.bins.length / 2, 1150 - h, Math.max(2, 900 / D.bins.length - 1), h);
      });
      if ((d.strengths || []).length) { x.fillStyle = '#f3efe8'; x.font = '700 32px Inter, Arial, sans-serif'; x.fillText('Strongest: ' + d.strengths.slice(0, 2).join(' and ').toLowerCase(), W / 2, 1215); }
      x.fillStyle = '#ff6a5c'; x.font = '800 32px Inter, Arial, sans-serif'; x.fillText('mrbigstage.yourupskill.com', W / 2, 1290);
      c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Picture of this run: Stage Confidence ' + d.score);
      box.innerHTML = ''; box.appendChild(c); box.__name = d.title || 'my-run';
    });
  };
  MB.saveCard = function (box, share) {
    var c = box.querySelector('canvas'); if (!c) return;
    c.toBlob(function (b) {
      if (!b) return UI.toast('The picture could not be made in this browser.', 'error');
      if (!share) return MB.download(b, box.__name);
      navigator.share({ files: [new File([b], 'mrbigstage.png', { type: 'image/png' })] }).catch(function (e) { if (e.name !== 'AbortError') MB.download(b, box.__name); });
    }, 'image/png');
  };

  /* A run that was never saved (closed tab, lost connection, or made before signing up): offer it again.
     Draws into box, stays empty when there is nothing. onSaved(id) after a member saved it. */
  MB.recoverBox = function (box, me, btn, onSaved) {
    if (!box) return Promise.resolve(0);
    var who = me ? String(me.id || me.email || 'me') : 'guest', cls = btn || 'ui-btn';
    return MB.Drafts.waiting(who).then(function (list) {
      if (!me) return list.filter(function (x) { return !x.shown; });
      return MB.Drafts.waiting('guest').then(function (g) { return list.concat(g.filter(function (x) { return Date.now() - x.at < 14 * 864e5; })); });
    }).then(function (list) {
      var d = list[0];
      if (!d || !box.isConnected) { box.innerHTML = ''; return 0; }
      var mins = MB.fmtSecs(d.payload.metrics.secs), when = MB.fmtDateTime(new Date(d.at).toISOString());
      if (!me) {   // a visitor's run needs no saving, only its report back
        box.innerHTML = '<div class="mb-recover"><div><b>Your last run is still here</b><span>' + esc(d.title || 'A run') + ', ' + mins + ', ' + esc(when) + '. On this device only.</span></div><button type="button" class="' + cls + '" data-rec-ok>See its report</button><button type="button" class="' + cls + ' ghost" data-rec-no>Remove</button></div>';
      } else box.innerHTML = '<div class="mb-recover"><div><b>' + (d.who === 'guest' ? 'Keep the run you did before signing in?' : 'You have a run that was not saved') + '</b><span>' + esc(d.title || 'A run') + ', ' + mins + ', ' + esc(when) + '. On this device only.</span></div><button type="button" class="' + cls + ' primary" data-rec-ok>Save it</button><button type="button" class="' + cls + ' ghost" data-rec-no>Remove</button></div>';
      box.querySelector('[data-rec-no]').onclick = function () { MB.Drafts.drop(d.id).then(function () { MB.recoverBox(box, me, btn, onSaved); }); };
      box.querySelector('[data-rec-ok]').onclick = function () {
        var b = this; b.disabled = true;
        var p = Object.assign({}, d.payload, { run: d.id });
        if (me && d.who === 'guest' && p.talk_id) p.talk_id = null;
        MB.Drafts.sound(d.id, d.type).then(function (blob) {
          return UI.api(me ? 'save_session' : 'score_preview', p).then(function (res) {
            var id = res.id || 'guest';
            if (!me) sessionStorage.setItem('mb.guestReport', JSON.stringify({ score: res.score, timeline: res.timeline, moments: res.moments, answers: res.answers, went: res.went, cards: res.cards, payload: p }));
            var tape = blob ? MB.Tapes.put(id, blob, { title: p.title, when: d.at, run: d.id }, d.words) : d.who === 'guest' && me ?
              MB.Tapes.get('guest').then(function (r) { return r && r.meta && r.meta.run === d.id ? MB.Tapes.put(id, r.blob, r.meta, r.words) : { ok: true }; }) : Promise.resolve({ ok: true });
            return Promise.resolve(tape).then(function (r) {
              if (r && !r.ok) { UI.toast('Your scores are saved. The recording did not fit in this browser\'s storage.', 'error'); return; }
              return me ? MB.Drafts.drop(d.id) : MB.Drafts.save(Object.assign(d, { shown: true, payload: p }));
            }).then(function () { if (onSaved) onSaved(id); UI.go('report', id); });
          });
        }).catch(function (e) { b.disabled = false; UI.toast('Not saved yet: ' + (e && e.message || 'please try again') + ' It is still on this device.', 'error'); });
      };
      return list.length;
    }).catch(function (e) { console.warn('recoverBox', e); return 0; });
  };
})();
