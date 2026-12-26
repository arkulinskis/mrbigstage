/* mb-retake.js: "Say it again" on one moment of a report. Thirty seconds at most, measured the same way as the run,
   shown next to the first time. Nothing is saved or sent: the sound is gone when the box closes.
   MB.Retake(box, {kind, t, end, timeline, onThen, onStart, onClose}) -> {dispose()}   (Items/MomentRow)
   MB.retakeMeasure(kind, timeline, from, to) -> the one number that matters for this kind of moment, or null */
(function () {
  'use strict';
  var MB = window.MB = window.MB || {}, MAX = 30, HUSH = 1200;
  var KIND = {   // text(value), good(now), what to say when it worked / when it did not yet. The limits are those of Moments.py
    fast: { name: 'Pace', text: function (v) { return Math.round(v / 5) * 5 + ' words a minute'; }, good: function (v) { return v <= 185 && v >= 100; },
      yes: 'That is a pace people can follow.', no: function (v) { return v < 100 ? 'Now it is very slow. Somewhere between the two is easier to listen to.' : 'Still quick. Put a full breath after the most important word.'; } },
    filler: { name: 'Hesitation sounds', text: function (v) { return v + (v === 1 ? ' hesitation sound' : ' hesitation sounds'); }, good: function (v) { return v === 0; },
      yes: 'None heard. The silence did the work.', no: function () { return 'Still there. Say the sentence in your head first, then out loud.'; } },
    freeze: { name: 'Longest silence', text: function (v) { return v.toFixed(1) + ' s'; }, good: function (v) { return v < 3; },
      yes: 'Under three seconds: it sounds like a choice.', no: function () { return 'Still over three seconds. Start with only the first word of the next line.'; } },
    flat: { name: 'Pitch movement', text: function (v) { return v.toFixed(1) + ' semitones'; }, good: function (v) { return v >= 0.8; },
      yes: 'Your voice moves now.', no: function () { return 'Still close to one note. Pick one word and say it clearly higher.'; } },
    quiet: { name: 'Above the room noise', text: function (v) { return Math.round(v) + ' dB'; }, good: function (v) { return v >= 12; },
      yes: 'That reaches the back row.', no: function () { return 'Still low. Say it to somebody at the far wall.'; } }
  };
  MB.retakeKinds = Object.keys(KIND);
  MB.retakeMeasure = function (kind, tl, from, to) {
    var step = tl.step || 1, i = Math.max(0, Math.floor(from / step)), j = Math.min((tl.vol || []).length, Math.ceil(to / step));
    var cut = function (a) { return (a || []).slice(i, j); }, vol = cut(tl.vol), said = vol.filter(function (v) { return v > 0; });
    var ev = (tl.events || []).filter(function (e) { return e[0] >= from - 0.3 && e[0] <= to + 0.3; });
    if (kind === 'filler') return ev.filter(function (e) { return e[1] === 'filler'; }).length;
    if (kind === 'freeze') return ev.reduce(function (m, e) { return e[1] === 'pause' ? Math.max(m, e[2] || 0) : m; }, 0);
    if (!said.length) return null;
    if (kind === 'fast') return cut(tl.rate).reduce(function (a, b) { return a + b; }, 0) * step / 1.45 / ((j - i) * step / 60);
    if (kind === 'quiet') return MB.mean(said);
    var p = cut(tl.pitch).filter(function (x) { return x > 0; }), med = p.length ? MB.median(p) : 0;
    p = p.filter(function (x) { return x > med / 1.9 && x < med * 1.9; }).map(function (x) { return 12 * Math.log2(x / med); });
    return p.length >= 4 ? MB.std(p) : null;
  };
  /* the part of a take between its first and last spoken half second */
  function spoken(tl) {
    var a = -1, b = -1; tl.vol.forEach(function (v, i) { if (v > 0) { if (a < 0) a = i; b = i; } });
    return a < 0 ? null : [a * tl.step, (b + 1) * tl.step];
  }

  MB.Retake = function (box, opt) {
    var K = KIND[opt.kind], stream = null, voice = null, rec = null, bits = [], timer = 0, raf = 0, player = null, gone = false, t0 = 0;
    var then = MB.retakeMeasure(opt.kind, opt.timeline, opt.t, opt.end);
    function free() {
      clearTimeout(timer); cancelAnimationFrame(raf);
      if (voice) { voice.stop(); voice = null; }
      if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    }
    function quiet() { if (player) { player.stop(); player = null; } }
    function draw(html) { box.innerHTML = '<div class="rt" role="group" aria-label="Say it again">' + html + '</div>'; }
    function on(sel, fn) { var b = box.querySelector(sel); if (b) b.onclick = fn; return b; }
    function close() { gone = true; free(); quiet(); box.innerHTML = ''; if (opt.onClose) opt.onClose(); }

    function start() {
      free(); quiet(); bits = [];
      if (opt.onStart) opt.onStart();
      draw('<p class="rt-say" aria-live="polite">Waiting for your microphone…</p>');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return fail('This browser has no microphone access.');
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false, channelCount: 1 } }).then(function (s) {
        if (gone) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
        stream = s; voice = MB.Voice({}); voice.start(s);
        s.getAudioTracks()[0].addEventListener('ended', function () { if (stream === s && !gone) { free(); fail('The microphone went away.'); } });
        draw('<p class="rt-say" aria-live="polite">One second of silence, so we can hear the room…</p>');
        timer = setTimeout(listen, HUSH);
      }).catch(function (e) { if (!gone) { free(); fail(e.name === 'NotAllowedError' ? 'Your browser blocked the microphone. Allow it for this site, then try again.' : e.name === 'NotFoundError' ? 'No microphone found.' : 'The microphone did not start (' + e.message + ').'); } });
    }
    function listen() {
      voice.calibrate(); voice.reset();
      try { rec = new MediaRecorder(voice.tape ? voice.tape.stream : stream); rec.ondataavailable = function (e) { if (e.data.size) bits.push(e.data); }; rec.start(); } catch (e) { rec = null; console.warn('Retake: no recording (' + e.message + ')'); }
      t0 = performance.now();
      draw('<p class="rt-say"><b>Now say that part again.</b> Up to ' + MAX + ' seconds.</p><div class="rt-meter"><i></i></div><div class="ui-row"><button type="button" class="ui-btn primary" data-done>' + UI.icon('check') + 'Done <span data-left></span></button></div>');
      on('[data-done]', done).focus();
      var bar = box.querySelector('.rt-meter i'), left = box.querySelector('[data-left]');
      (function tick() {
        if (gone || !voice) return;
        bar.style.transform = 'scaleX(' + Math.max(0.02, Math.min(1, voice.live.level)).toFixed(3) + ')';
        var s = (performance.now() - t0) / 1000; left.textContent = MB.fmtSecs(s);
        if (s >= MAX) return done();
        raf = requestAnimationFrame(tick);
      })();
    }
    function done() {
      if (!voice) return;
      var tl = voice.timeline(), part = spoken(tl);
      var sound = rec && rec.state !== 'inactive' ? new Promise(function (res) { rec.onstop = function () { res(new Blob(bits, { type: rec.mimeType })); }; rec.stop(); }) : Promise.resolve(null);
      sound.then(function (blob) {
        free(); if (gone) return;
        if (!part || part[1] - part[0] < 2) return fail('We heard less than two seconds of speech. Nothing to compare yet.');
        show(tl, part, blob);
      });
    }
    function show(tl, part, blob) {
      var now = MB.retakeMeasure(opt.kind, tl, part[0], part[1]), ok = now != null && K.good(now);
      draw('<dl class="rt-two"><div><dt>First time</dt><dd>' + (then == null ? 'not measured' : K.text(then)) + '</dd></div><div class="' + (ok ? 'ok' : 'no') + '"><dt>Just now</dt><dd>' + (now == null ? 'not measured' : K.text(now)) + '</dd></div></dl>' +
        '<p class="rt-say" role="status">' + (now == null ? 'Too short to measure this one. Say a full sentence or two.' : ok ? K.yes : K.no(now)) + '</p>' +
        '<div class="ui-row"><button type="button" class="ui-btn" data-then>' + UI.icon('play') + 'First time</button>' + (blob ? '<button type="button" class="ui-btn" data-now>' + UI.icon('play') + 'Just now</button>' : '') +
        '<button type="button" class="ui-btn primary" data-more>' + UI.icon('mic') + 'Once more</button><button type="button" class="ui-btn ghost" data-close>Close</button></div>' +
        '<p class="fine-print">Practice only: your score does not change, and this sound is gone when you close it.</p>');
      on('[data-then]', function () { quiet(); opt.onThen(); });
      on('[data-now]', function () { quiet(); if (opt.onStart) opt.onStart(); player = MB.Player(blob); player.play(); });
      on('[data-more]', start); on('[data-close]', close);
    }
    function fail(text) {
      draw('<p class="rt-say" role="alert">' + UI.esc(text) + '</p><div class="ui-row"><button type="button" class="ui-btn primary" data-more>Try again</button><button type="button" class="ui-btn ghost" data-close>Close</button></div>');
      on('[data-more]', start); on('[data-close]', close);
    }
    start();
    return { dispose: function () { gone = true; free(); quiet(); } };
  };
})();
