/* mb-lab.js: three small tools that work on sound and picture in this browser, and the list of what is kept here.
     MB.OpeningLab(box) -> {dispose()}       five first lines, recorded and compared by ear, without knowing which is which
     MB.Clip(box, {take}) -> {dispose()}     ten seconds of the first and the last rehearsal of one talk, as one video
     MB.ClubLight(box, {who, green, amber, red, key, onStop(seconds)}) -> {dispose()}   the timing light of a club evening
     MB.Kept.list() / .wipe(key) / .wipeAll()     everything this app keeps in this browser, counted and really deleted
   Nothing in this file calls a server. */
(function () {
  'use strict';
  var MB = window.MB = window.MB || {}, esc = function (s) { return UI.esc(s); };
  function store(name, table) {   // one small IndexedDB with one table
    var dbP = null;
    function db() {
      if (!dbP) dbP = new Promise(function (res, rej) {
        try {
          var r = indexedDB.open(name, 1);
          r.onupgradeneeded = function () { r.result.createObjectStore(table, { keyPath: 'id' }); };
          r.onsuccess = function () { res(r.result); }; r.onerror = function () { dbP = null; rej(r.error); };
        } catch (e) { dbP = null; rej(e); }
      });
      return dbP;
    }
    function tx(mode, fn) {
      return db().then(function (d) {
        return new Promise(function (res, rej) {
          var t = d.transaction(table, mode), out = fn(t.objectStore(table));
          t.oncomplete = function () { res(out && 'result' in out ? out.result : null); };
          t.onerror = t.onabort = function () { rej(t.error || new Error('This browser could not store it.')); };
        });
      });
    }
    return {
      put: function (o) { return tx('readwrite', function (s) { return s.put(o); }); }, del: function (id) { return tx('readwrite', function (s) { s.delete(id); }); },
      all: function () { return tx('readonly', function (s) { return s.getAll(); }); }, clear: function () { return tx('readwrite', function (s) { s.clear(); }); },
      count: function () { return tx('readonly', function (s) { return s.count(); }); }
    };
  }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function micError(e) { return e.name === 'NotAllowedError' ? 'Your browser blocked the microphone. Allow it for this site, then try again.' : e.name === 'NotFoundError' ? 'No microphone found.' : 'The microphone did not start (' + e.message + ').'; }

  /* ------------------------------------------------------------------ five openings */
  MB.Openings = store('mrbigstage-openings', 'takes');
  MB.OpeningLab = function (box) {
    var MAX = 20, MOST = 5, takes = [], stream = null, voice = null, rec = null, bits = [], raf = 0, timer = 0, player = null, playing = null, dead = false, t0 = 0, blind = null, note = '';
    function free() { clearTimeout(timer); cancelAnimationFrame(raf); if (voice) { voice.stop(); voice = null; } if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; } }
    function hush() { if (player) { player.stop(); player = null; } playing = null; }
    function load() { return MB.Openings.all().then(function (l) { takes = (l || []).sort(function (a, b) { return a.at - b.at; }); }, function () { takes = []; note = 'This browser does not let us keep recordings (a private window, perhaps). The lab needs that.'; }); }
    function rows() {
      return takes.map(function (t, i) {
        return '<li class="ol-take' + (t.pick ? ' pick' : '') + '"><b>Take ' + (i + 1) + '</b><span>' + t.secs.toFixed(0) + ' s' + (t.pick ? ', your pick' : '') + '</span><span class="ol-do"><button type="button" class="ui-btn sm" data-play="' + t.id + '">' + UI.icon('play') + 'Listen</button>' +
          '<button type="button" class="ui-btn ghost sm" data-dl="' + t.id + '">' + UI.icon('down') + 'Download</button><button type="button" class="ui-btn ghost sm" data-del="' + t.id + '" aria-label="Delete take ' + (i + 1) + '">' + UI.icon('trash') + '</button></span></li>';
      }).join('');
    }
    function draw() {
      if (dead) return;
      if (blind) return drawBlind();
      var n = takes.length, full = n >= MOST, pick = takes.filter(function (t) { return t.pick; })[0];
      box.innerHTML = '<div class="ol">' + (note ? '<p class="ol-note" role="alert">' + esc(note) + '</p>' : '') +
        '<div class="ol-now"><p class="ol-big">' + (n === 0 ? 'Say your first line. Up to twenty seconds.' : full ? 'Five takes. Now use your ears.' : 'Take ' + (n + 1) + ' of 5: ' + ['', 'start with a question this time.', 'start in the middle of a story.', 'say it slower, with a pause after the first sentence.', 'say it to one person you like.'][n]) + '</p><div class="ui-row">' +
        (full ? '' : '<button type="button" class="ui-btn lg' + (n < 2 ? ' primary' : '') + '" data-rec>' + UI.icon('mic') + (n ? 'Record the next one' : 'Record') + '</button>') +
        (n >= 2 ? '<button type="button" class="ui-btn lg' + (full || n >= 2 ? ' primary' : '') + '" data-blind>' + UI.icon('eye') + 'Compare without knowing which is which</button>' : '') + '</div></div>' +
        (n ? '<ol class="ol-list">' + rows() + '</ol><p class="fine-print">Kept in this browser only. <button type="button" class="ol-link" data-clear>Delete all ' + n + (n === 1 ? ' take' : ' takes') + '</button></p>' : '') +
        (pick ? '<div class="ol-write"><label class="ui-field"><span>Write your pick down word for word, so you can say it again on the day</span><textarea data-words rows="3" maxlength="600">' + esc(pick.words || '') + '</textarea></label><button type="button" class="ui-btn sm" data-copy>' + UI.icon('copy') + 'Copy it for your first card</button></div>' : '') + '</div>';
    }
    function drawBlind() {
      var B = blind, all = B.order.every(function (id) { return B.heard[id]; });
      box.innerHTML = '<div class="ol"><p class="ol-big">Listen to all of them. Which one would make you put your phone down?</p><ul class="ol-blind">' + B.order.map(function (id, i) {
        var L = 'ABCDE'[i];
        return '<li' + (B.heard[id] ? ' class="heard"' : '') + '><button type="button" class="ol-letter" data-play="' + id + '" aria-label="Listen to ' + L + (B.heard[id] ? ', heard' : '') + '">' + L + '</button><button type="button" class="ui-btn sm" data-choose="' + id + '"' + (all ? '' : ' disabled') + '>This one</button></li>';
      }).join('') + '</ul><p class="fine-print" role="status">' + (all ? 'Pick the one you would keep listening to.' : 'Heard ' + Object.keys(B.heard).length + ' of ' + B.order.length + '. You can choose once you have heard them all.') + '</p><button type="button" class="ui-btn ghost" data-unblind>Back to the list</button></div>';
    }
    function record() {
      hush(); free(); note = ''; bits = [];
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { note = 'This browser cannot record.'; return draw(); }
      box.innerHTML = '<div class="ol"><p class="ol-big" aria-live="polite">Waiting for your microphone…</p></div>';
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false, channelCount: 1 } }).then(function (s) {
        if (dead) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
        stream = s; voice = MB.Voice({}); voice.start(s);
        try { rec = new MediaRecorder(voice.tape ? voice.tape.stream : s); } catch (e) { free(); note = 'This browser cannot record (' + e.message + ').'; return draw(); }
        rec.ondataavailable = function (e) { if (e.data.size) bits.push(e.data); }; rec.start(); t0 = performance.now();
        s.getAudioTracks()[0].addEventListener('ended', function () { if (stream === s) { note = 'The microphone went away.'; stop(true); } });
        box.innerHTML = '<div class="ol"><p class="ol-big">Speak now.</p><div class="rt-meter"><i></i></div><button type="button" class="ui-btn primary lg" data-stop>' + UI.icon('check') + 'Done <span data-left></span></button></div>';
        box.querySelector('[data-stop]').focus();
        var bar = box.querySelector('.rt-meter i'), left = box.querySelector('[data-left]');
        (function tick() {
          if (dead || !voice) return;
          var sec = (performance.now() - t0) / 1000; bar.style.transform = 'scaleX(' + Math.max(0.02, Math.min(1, voice.live.level)).toFixed(3) + ')'; left.textContent = MB.fmtSecs(MAX - sec) + ' left';
          if (sec >= MAX) return stop();
          raf = requestAnimationFrame(tick);
        })();
      }).catch(function (e) { free(); note = micError(e); draw(); });
    }
    function stop(lost) {
      if (!rec || rec.state === 'inactive') { free(); return draw(); }
      var secs = (performance.now() - t0) / 1000, r = rec; rec = null;
      r.onstop = function () {
        free(); if (dead) return;
        if (secs < 1.5) { note = lost ? note : 'That was very short. Nothing was kept.'; return draw(); }
        var blob = new Blob(bits, { type: r.mimeType });
        MB.Openings.put({ id: 'o' + Date.now().toString(36), at: Date.now(), secs: secs, blob: blob }).then(load, function () { note = 'This browser could not keep the take (its storage may be full).'; }).then(draw);
      };
      r.stop();
    }
    function get(id) { return takes.filter(function (t) { return t.id === id; })[0]; }
    function save(t) { return MB.Openings.put(t).catch(function () { UI.toast('This browser could not keep that.', 'error'); }); }
    box.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.matches('[data-rec]')) return record();
      if (b.matches('[data-stop]')) return stop();
      if (b.matches('[data-play]')) {
        var id = b.getAttribute('data-play'), same = playing === id; hush(); if (same) return draw();
        playing = id; player = MB.Player(get(id).blob); player.play(0, null);
        if (blind) { blind.heard[id] = true; draw(); var again = box.querySelector('[data-play="' + id + '"]'); if (again) { again.focus(); again.classList.add('on'); } }
        return;
      }
      if (b.matches('[data-dl]')) return MB.download(get(b.getAttribute('data-dl')).blob, 'opening-take');
      if (b.matches('[data-del]')) { hush(); return MB.Openings.del(b.getAttribute('data-del')).then(load, function () { note = 'It was not deleted. Please try again.'; }).then(draw); }
      if (b.matches('[data-clear]')) { if (!confirm('Delete every opening take in this browser?')) return; hush(); return MB.Openings.clear().then(load, function () { note = 'They were not deleted. Please try again.'; }).then(draw); }
      if (b.matches('[data-blind]')) { hush(); blind = { order: shuffle(takes.map(function (t) { return t.id; })), heard: {} }; draw(); var f = box.querySelector('.ol-letter'); if (f) f.focus(); return; }
      if (b.matches('[data-unblind]')) { hush(); blind = null; return draw(); }
      if (b.matches('[data-choose]')) {
        hush(); var pick = b.getAttribute('data-choose'); blind = null;
        Promise.all(takes.map(function (t) { var was = !!t.pick; t.pick = t.id === pick; return was !== t.pick ? save(t) : null; })).then(function () { draw(); UI.toast('You picked take ' + (takes.indexOf(get(pick)) + 1) + '.'); });
        return;
      }
      if (b.matches('[data-copy]')) {
        var w = box.querySelector('[data-words]').value.trim(); if (!w) return UI.toast('Write it down first.');
        if (!navigator.clipboard) return UI.toast('This browser does not copy by itself. Select the text and copy it.', 'error');
        navigator.clipboard.writeText(w).then(function () { UI.toast('Copied. Paste it on your first card.', 'ok'); }, function () { UI.toast('The browser did not allow copying. Select the text and copy it.', 'error'); });
      }
    };
    box.oninput = function (e) { if (!e.target.matches('[data-words]')) return; var t = takes.filter(function (x) { return x.pick; })[0]; if (t) { t.words = e.target.value; clearTimeout(timer); timer = setTimeout(function () { save(t); }, 500); } };
    load().then(draw);
    return { dispose: function () { dead = true; free(); hush(); } };
  };

  /* ------------------------------------------------------------------ before and after, as one clip
     Both recordings play once, unheard, into a canvas and a sound track that are recorded together: the picture on the
     canvas is the frame the browser shows with that sound, so they stay as close as they were in the recording. */
  var PART = 10, W = 1280, H = 720;
  function clipType() {
    var l = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    return window.MediaRecorder && HTMLCanvasElement.prototype.captureStream ? l.filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0] : null;
  }
  MB.Clip = function (box, opt) {
    opt = opt || {};
    var sets = [], cur = 0, at = [0, 0], dead = false, job = null, out = null, outUrl = null, prev = null, withTitle = false;
    function hush() { if (prev) { prev.stop(); prev = null; } }
    function drop() { if (outUrl) URL.revokeObjectURL(outUrl); outUrl = null; out = null; }
    function when(t) { return MB.fmtDate(new Date(t.meta && t.meta.when || t.at).toISOString()); }
    function load() {
      return MB.Tapes.list().then(function (l) {
        var by = {}; l.forEach(function (t) { var k = t.meta && (t.meta.set || t.meta.title); if (k) (by[k] = by[k] || []).push(t); });
        sets = Object.keys(by).filter(function (k) { return by[k].length > 1; }).map(function (k) { var a = by[k]; return { key: k, first: a[0], last: a[a.length - 1], n: a.length, title: a[a.length - 1].meta.title || 'Talk' }; }).sort(function (a, b) { return b.last.at - a.last.at; });
        var mine = l.filter(function (t) { return t.id === opt.take; })[0], want = sets.map(function (s) { return s.key; }).indexOf(mine && mine.meta ? mine.meta.set || mine.meta.title : null); cur = Math.max(0, want);
        return lengths();
      });
    }
    function lengths() {
      var s = sets[cur]; at = [0, 0]; if (!s) return Promise.resolve();
      return Promise.all([s.first, s.last].map(function (t, i) {
        var P = MB.Player(t.blob); return Promise.race([P.ready, new Promise(function (r) { setTimeout(r, 5000); })]).then(function () { t.secs = isFinite(P.el.duration) ? P.el.duration : 60; at[i] = Math.min(2, Math.max(0, t.secs - PART)); P.stop(); });
      }));
    }
    function draw(err) {
      if (dead) return;
      if (!sets.length) {
        box.innerHTML = '<div class="cl"><h2>Before and after</h2><p>Ten seconds of your first rehearsal, then ten of your last, as one short video to keep. It needs two recordings of the same talk in this browser: turn on “Record me” when you set up the stage. The first take of a talk is kept for this.</p></div>'; return;
      }
      var s = sets[cur], ok = clipType();
      box.innerHTML = '<div class="cl"><h2>Before and after</h2>' + (out ? '' : '<p>Ten seconds of your first rehearsal, then ten of your last, as one video. It is made in this browser and goes nowhere unless you send it.</p>') + (err ? '<p class="ol-note" role="alert">' + esc(err) + '</p>' : '') +
        (out ? '<video class="cl-out" controls playsinline src="' + outUrl + '" aria-label="Your before and after clip"></video><div class="ui-row"><button type="button" class="ui-btn primary" data-save>' + UI.icon('down') + 'Download</button>' + (canShare() ? '<button type="button" class="ui-btn" data-share>' + UI.icon('external') + 'Send it yourself</button>' : '') + '<button type="button" class="ui-btn ghost" data-again>Pick other seconds</button></div><p class="fine-print">Not kept: download it, or it is gone when you leave this page. ' + (out.size / 1048576).toFixed(1) + ' MB.</p>' :
          (sets.length > 1 ? '<label class="ui-field cl-pick"><span>Talk</span><select data-set>' + sets.map(function (x, i) { return '<option value="' + i + '"' + (i === cur ? ' selected' : '') + '>' + esc(x.title) + ' (' + x.n + ' recordings)</option>'; }).join('') + '</select></label>' : '<p><b>' + esc(s.title) + '</b></p>') +
          '<div class="cl-two">' + [s.first, s.last].map(function (t, i) {
            return '<div><b>' + (i ? 'Last' : 'First') + ' rehearsal, ' + esc(when(t)) + '</b><label class="cl-from"><span>Start at <output data-o="' + i + '">' + MB.fmtSecs(at[i]) + '</output></span><input type="range" min="0" max="' + Math.max(0, t.secs - 3).toFixed(1) + '" step="0.5" value="' + at[i] + '" data-at="' + i + '"></label><button type="button" class="ui-btn sm" data-hear="' + i + '">' + UI.icon('play') + 'Hear these ten seconds</button></div>';
          }).join('') + '</div><label class="cl-title"><input type="checkbox" data-title' + (withTitle ? ' checked' : '') + '> Show the name of the talk</label>' +
          (ok ? '<button type="button" class="ui-btn primary" data-make>' + UI.icon('sparkle') + 'Make the clip</button><p class="fine-print">It takes about twenty seconds. Leave this tab open in front.</p>' : '<p class="ol-note">This browser cannot make videos. A recent Chrome, Edge, Firefox or Safari can.</p>')) + '</div>';
    }
    function file() { return new File([out], 'before-and-after.' + (/mp4/.test(out.type) ? 'mp4' : 'webm'), { type: out.type.split(';')[0] }); }
    function canShare() { try { return !!(navigator.canShare && navigator.canShare({ files: [file()] })); } catch (e) { return false; } }
    function peaks(ac, blob) {   // sound only: the wave of the whole take, 40 bars a second
      return blob.arrayBuffer().then(function (b) { return ac.decodeAudioData(b); }).then(function (d) {
        var x = d.getChannelData(0), n = Math.floor(d.sampleRate / 40), o = []; for (var i = 0; i < x.length; i += n) { var m = 0; for (var k = i; k < i + n && k < x.length; k += 4) m = Math.max(m, Math.abs(x[k])); o.push(m); }
        var top = MB.pct(o, 0.98) || 1; return o.map(function (v) { return Math.min(1, v / top); });
      }, function () { return null; });
    }
    function make() {
      hush(); drop();
      var s = sets[cur], two = [s.first, s.last], ac = new (window.AudioContext || window.webkitAudioContext)(), dest = ac.createMediaStreamDestination(), late = ac.createDelay(0.2), type = clipType();
      var cv = document.createElement('canvas'); cv.width = W; cv.height = H; var x = cv.getContext('2d'), J = job = { off: false };
      box.innerHTML = '<div class="cl"><h2>Making your clip</h2><p role="status" data-say>Getting both recordings ready…</p><div class="cl-view"></div><button type="button" class="ui-btn ghost" data-stopclip>Stop</button></div>';
      late.delayTime.value = 0.03; late.connect(dest);   // drawing a frame takes about this long: measured with a flash and a beep, the picture came 16 to 64 ms after its sound
      cv.className = 'cl-out'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'The clip while it is made'); box.querySelector('.cl-view').appendChild(cv);
      var say = box.querySelector('[data-say]'), els = [], rec = null, bits = [];
      function bye() { document.removeEventListener('visibilitychange', hid); els.forEach(function (e) { try { e.pause(); URL.revokeObjectURL(e.src); e.removeAttribute('src'); e.load(); } catch (er) {} }); if (ac.state !== 'closed') ac.close(); if (job === J) job = null; }
      function hid() { if (document.hidden) J.fail('The tab went to the background, so the picture stopped. Please make it again with this tab in front.'); }
      J.fail = function (msg) { if (J.off) return; J.off = true; if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop(); } bye(); draw(msg); };
      function frame(i, t, p, wave) {
        var el = els[i], vw = el.videoWidth, vh = el.videoHeight;
        x.fillStyle = '#0b0b0d'; x.fillRect(0, 0, W, H);
        if (vw) { var k = Math.max(W / vw, H / vh), dw = vw * k, dh = vh * k; x.save(); x.translate(W, 0); x.scale(-1, 1); x.drawImage(el, (W - dw) / 2, (H - dh) / 2, dw, dh); x.restore(); }
        else if (wave) {
          for (var b = 0; b < 120; b++) { var q = Math.round((el.currentTime - 1.5) * 40) + b, v = q >= 0 && q < wave.length ? wave[q] : 0, h = 8 + v * 300; x.fillStyle = b < 60 ? (i ? '#2ee59d' : '#ffb547') : '#4a4744'; x.fillRect(40 + b * 10, 330 - h / 2, 6, h); }
          x.fillStyle = '#f3efe8'; x.fillRect(639, 150, 3, 360);
        }
        x.fillStyle = '#0b0b0d'; x.fillRect(0, H - 116, W, 116); x.fillStyle = i ? '#2ee59d' : '#ffb547'; x.fillRect(0, H - 116, W * Math.min(1, (i + p) / 2), 6);
        x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillStyle = '#f3efe8'; x.font = '900 44px Archivo, Arial Black, sans-serif'; x.fillText(i ? 'Last rehearsal' : 'First rehearsal', 40, H - 54);
        x.textAlign = 'right'; x.font = '600 28px Inter, sans-serif'; x.fillStyle = '#c9c3ba'; x.fillText((withTitle ? s.title.slice(0, 34) + ', ' : '') + when(two[i]), W - 40, H - 54);
      }
      Promise.all(two.map(function (t, i) {
        var el = document.createElement(/^video\//.test(t.blob.type) ? 'video' : 'audio'); el.playsInline = true; el.preload = 'auto'; el.src = URL.createObjectURL(t.blob); els[i] = el;
        ac.createMediaElementSource(el).connect(late);
        var P = MB.Player(null, el);   // finds the length of recordings that carry none
        return P.ready.then(function (ok) { if (!ok) throw new Error('One of the recordings cannot be played in this browser.'); return new Promise(function (r) { el.addEventListener('seeked', r, { once: true }); el.currentTime = at[i]; setTimeout(r, 4000); }); })
          .then(function () { return el.tagName === 'VIDEO' && el.videoWidth ? null : peaks(ac, t.blob); });
      })).then(function (waves) {
        if (J.off) return;
        document.addEventListener('visibilitychange', hid);
        return ac.resume().then(function () {
          var out2 = cv.captureStream(30); dest.stream.getAudioTracks().forEach(function (t) { out2.addTrack(t); });
          rec = new MediaRecorder(out2, { mimeType: type, videoBitsPerSecond: 4e6, audioBitsPerSecond: 128000 }); rec.ondataavailable = function (e) { if (e.data.size) bits.push(e.data); };
          frame(0, 0, 0, waves[0]); rec.start(1000);
          function part(i) {
            say.textContent = i ? 'Your last rehearsal…' : 'Your first rehearsal…';
            return els[i].play().then(function () {
              return new Promise(function (res) {
                var from = els[i].currentTime, t0 = performance.now();
                (function tick() {
                  if (J.off) return;
                  var p = (els[i].currentTime - from) / PART; frame(i, 0, p, waves[i]);
                  if (p >= 1 || els[i].ended || performance.now() - t0 > PART * 1600) { els[i].pause(); return res(); }
                  requestAnimationFrame(tick);
                })();
              });
            });
          }
          return part(0).then(function () { return part(1); }).then(function () { return new Promise(function (res) { rec.onstop = res; rec.stop(); }); });
        });
      }).then(function () {
        if (J.off || dead) return; J.off = true; bye();
        out = new Blob(bits, { type: type }); if (out.size < 5000) return draw('The clip came out empty. Please try again.');
        outUrl = URL.createObjectURL(out); draw(); var b = box.querySelector('[data-save]'); if (b) b.focus();
      }).catch(function (e) { J.fail(e.message || 'The clip could not be made.'); });
    }
    box.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.matches('[data-make]')) make();
      else if (b.matches('[data-stopclip]')) { if (job) job.fail('Stopped. Nothing was kept.'); }
      else if (b.matches('[data-hear]')) { var i = +b.getAttribute('data-hear'), t = i ? sets[cur].last : sets[cur].first; hush(); prev = MB.Player(t.blob); prev.play(at[i], at[i] + PART); }
      else if (b.matches('[data-save]')) MB.download(out, 'before-and-after');
      else if (b.matches('[data-share]')) navigator.share({ files: [file()] }).catch(function (er) { if (er.name !== 'AbortError') UI.toast('Your device did not share it. Download it instead.', 'error'); });
      else if (b.matches('[data-again]')) { drop(); draw(); }
    };
    box.oninput = function (e) { var i = e.target.getAttribute('data-at'); if (i !== null) { at[+i] = +e.target.value; box.querySelector('[data-o="' + i + '"]').textContent = MB.fmtSecs(at[+i]); } };
    box.onchange = function (e) { if (e.target.matches('[data-title]')) withTitle = e.target.checked; if (e.target.matches('[data-set]')) { hush(); cur = +e.target.value; lengths().then(function () { draw(); }); } };
    load().then(function () { draw(); });
    return { dispose: function () { dead = true; hush(); if (job) { job.off = true; job = null; } drop(); } };
  };

  /* ------------------------------------------------------------------ the timing light
     A word and a shape with every colour, slow changes, no flashing. It goes by the clock, so a phone that slept or a
     reload in the middle of a speech still shows the right time. */
  MB.ClubLight = function (box, opt) {
    var KEY = 'mb.light', started = 0, timer = 0, lock = null, dead = false, last = '';
    try { var was = JSON.parse(localStorage.getItem(KEY) || 'null'); if (was && was.key === opt.key && Date.now() - was.at < 7200000) started = was.at; } catch (e) {}
    box.innerHTML = '<div class="lt" data-s="wait"><div class="lt-shape" aria-hidden="true"></div><p class="lt-word" role="status"></p><p class="lt-time"></p><p class="lt-who"></p><p class="lt-marks">Green ' + MB.fmtSecs(opt.green) + ' · amber ' + MB.fmtSecs(opt.amber) + ' · red ' + MB.fmtSecs(opt.red) + '</p><div class="lt-do"><button type="button" class="ui-btn primary lg" data-go></button><button type="button" class="ui-btn" data-big>Fill the screen</button><button type="button" class="ui-btn ghost" data-shut>Close</button></div></div>';
    var root = box.firstChild, go = box.querySelector('[data-go]'), word = box.querySelector('.lt-word'), clock = box.querySelector('.lt-time');
    box.querySelector('.lt-who').textContent = opt.who;
    function awake(on) { try { if (on && navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { if (dead || !started) l.release(); else lock = l; }, function () {}); else if (lock) { lock.release(); lock = null; } } catch (e) {} }
    function secs() { return started ? (Date.now() - started) / 1000 : 0; }
    function show() {
      var s = secs(), k = !started ? 'wait' : s >= opt.red ? 'red' : s >= opt.amber ? 'amber' : s >= opt.green ? 'green' : 'go';
      if (k !== last) { last = k; root.setAttribute('data-s', k); word.textContent = { wait: 'Ready', go: 'Speaking', green: 'Green: long enough', amber: 'Amber: start your ending', red: 'Red: time to stop' }[k]; go.textContent = started ? 'Stop the clock' : 'Start the clock'; }
      clock.textContent = MB.fmtSecs(s);
    }
    function run() { clearInterval(timer); timer = setInterval(show, 250); awake(true); show(); }
    go.onclick = function () {
      if (!started) { started = Date.now(); try { localStorage.setItem(KEY, JSON.stringify({ key: opt.key, at: started })); } catch (e) {} last = ''; run(); }
      else { var s = secs(); clearInterval(timer); started = 0; localStorage.removeItem(KEY); awake(false); opt.onStop(Math.round(s * 10) / 10); }
    };
    box.querySelector('[data-big]').onclick = function () { if (document.fullscreenElement) document.exitFullscreen(); else if (root.requestFullscreen) root.requestFullscreen().catch(function () { UI.toast('This browser does not fill the screen.'); }); };
    box.querySelector('[data-shut]').onclick = function () { if (started && !confirm('The clock is running. Close it without keeping the time?')) return; localStorage.removeItem(KEY); started = 0; opt.onStop(null); };
    if (started) run(); else show();
    return { dispose: function () { dead = true; clearInterval(timer); awake(false); box.innerHTML = ''; } };
  };

  /* ------------------------------------------------------------------ what this browser keeps, and really deleting it */
  var WHAT = [
    ['tapes', 'Recordings of rehearsals', 'With the words your browser wrote down, if the transcript was on.', function () { return MB.Tapes.count(); }, function () { return MB.Tapes.clear(); }],
    ['drafts', 'A run that was never saved', 'The copy made while you speak, for when a tab closes.', function () { return MB.Drafts.count(); }, function () { return MB.Drafts.clear(); }],
    ['openings', 'Opening lines', 'From the opening line lab.', function () { return MB.Openings.count(); }, function () { return MB.Openings.clear(); }],
    ['decks', 'Slides', 'Your PDFs and the notes you wrote for them.', function () { return MB.Deck.count(); }, function () { return MB.Deck.clear(); }],
    ['defence', 'Thesis questions', 'The questions taken from your abstract.', function () { return MB.Prep.defence.load() ? 1 : 0; }, function () { MB.Prep.defence.clear(); }],
    ['guest', 'A report made without an account', 'Gone anyway when you close the tab.', function () { return sessionStorage.getItem('mb.guestReport') ? 1 : 0; }, function () { sessionStorage.removeItem('mb.guestReport'); }],
    ['clubs', 'Keys to your club feedback', 'Without the key nobody can read that feedback, you included.', function () { return Object.keys(MB.ClubKeys.all()).length; }, function () { localStorage.removeItem('mb.clubkeys'); }]
  ];
  MB.ClubKeys = {   // {speech id: {key, code, who, until}}: the speaker's own keys, on the phone that made them
    all: function () { var o = {}; try { o = JSON.parse(localStorage.getItem('mb.clubkeys') || '{}') || {}; } catch (e) {} var today = new Date().toISOString().slice(0, 10); Object.keys(o).forEach(function (k) { if (!o[k] || o[k].until < today) delete o[k]; }); return o; },
    get: function (id) { var k = MB.ClubKeys.all()[id]; return k ? k.key : null; },
    put: function (id, key, code, until) { var o = MB.ClubKeys.all(); o[id] = { key: key, code: code, until: until }; try { localStorage.setItem('mb.clubkeys', JSON.stringify(o)); return true; } catch (e) { return false; } }
  };
  function count(w) { return Promise.resolve().then(w[3]).catch(function () { return -1; }).then(function (n) { return { key: w[0], name: w[1], what: w[2], n: n }; }); }
  MB.Kept = {
    list: function () { return Promise.all(WHAT.map(count)); },   // n = -1: this browser refused to look
    wipe: function (key) { var w = WHAT.filter(function (x) { return x[0] === key; })[0]; return Promise.resolve().then(w[4]).then(function () { return count(w); }); },
    wipeAll: function () { return Promise.all(WHAT.map(function (w) { return Promise.resolve().then(w[4]).catch(function () {}); })).then(MB.Kept.list); },
    /* the page: a counted list with a button for each and one for all; every number is counted again after a delete */
    mount: function (box) {
      var dead = false;
      function draw(l, said) {
        if (dead) return;
        var some = l.filter(function (x) { return x.n !== 0; });
        box.innerHTML = '<ul class="kp">' + l.map(function (x) { return '<li' + (x.n ? '' : ' class="none"') + '><div><b>' + x.name + '</b><span>' + x.what + '</span></div><strong>' + (x.n < 0 ? 'blocked' : x.n) + '</strong>' + (x.n ? '<button type="button" class="ui-btn sm" data-wipe="' + x.key + '" aria-label="Delete: ' + x.name + '">Delete</button>' : '<span class="kp-ok">nothing</span>') + '</li>'; }).join('') + '</ul>' +
          (some.length ? '<button type="button" class="ui-btn danger lg" data-all>' + UI.icon('trash') + 'Delete everything in this list</button>' : '') + '<p class="kp-say" role="status">' + (said || (some.length ? '' : 'Nothing is kept in this browser.')) + '</p>';
      }
      function after(l, one) { var left = l.filter(function (x) { return x.n !== 0 && (!one || x.key === one); }); draw(l, left.length ? 'Not everything went: ' + left.map(function (x) { return x.name.toLowerCase(); }).join(', ') + '. Close other tabs of this app and try again.' : one ? 'Deleted, and counted again.' : 'All deleted, and counted again.'); }
      box.onclick = function (e) {
        var b = e.target.closest('button'); if (!b) return; var k = b.getAttribute('data-wipe');
        if (!confirm(k ? 'Delete this from this browser? It cannot be undone.' : 'Delete all of it from this browser? It cannot be undone.')) return;
        (k ? MB.Kept.wipe(k).catch(function () {}).then(MB.Kept.list) : MB.Kept.wipeAll()).then(function (l) { after(l, k); });
      };
      MB.Kept.list().then(function (l) { draw(l); });
      return { dispose: function () { dead = true; } };
    }
  };
})();
