/* mb-stage.js: the stage (was web/pages/stage.html): setup, mic check + green room, walk on, the talk in VR or on
   this screen, Q&A, applause, score. Voice: mb.js MB.Voice. Rooms: mb-venue.js. Scores: server Scoring.py.
   Tests: window.MB_TEST = {fast: true} shortens the green room and walk-on; window.MB_STAGE exposes state. */
(function () {
  'use strict';
  var MB = window.MB;
  var esc = UI.esc;
  var NERVE_FACES = ['', '😌', '🙂', '😬', '😰', '😱'];

  /* MB.mountStage(view, {args, me}) -> {ready, destroy}: Pages/Stage calls it on show and destroy() on hide. */
  MB.mountStage = function (view, ctx) {
    var ref = ctx.args[0] || 'sample';
    var isPublic = ref === 'sample' || ref === 'free' || ref === 'defence' || ref.indexOf('drill:') === 0 || ref.indexOf('rung:') === 0;
    if (!isPublic && !ctx.me) { UI.after = '#stage/' + ref; UI.go('auth'); return Promise.resolve(); }
    var TEST = window.MB_TEST || null;

    view.innerHTML = '<div class="st" data-st><canvas class="st-cv" data-cv></canvas>' +
      '<div class="st-top" data-hud hidden><span class="st-live"><i></i>Live</span><span class="st-title" data-ttl></span>' +
      '<span class="st-clock" data-clock>0:00</span><button class="st-btn" data-calm hidden>' + UI.icon('shield') + '<span>Calm the room</span></button><button class="st-btn" data-hold>' + UI.icon('pause') + 'Pause</button><button class="st-btn red" data-end>' + UI.icon('check') + 'Finish</button></div>' +
      '<div class="st-coach" data-coach hidden></div><div class="st-nudge" data-nudge></div><div class="st-trouble" data-trouble role="status"></div><div class="st-center" data-center></div>' +
      '<div class="st-cue" data-cue hidden><button class="st-btn" data-prev aria-label="Previous card">' + UI.icon('back') + '</button>' +
      '<div class="st-cuecard" data-cuecard></div><button class="st-btn" data-next aria-label="Next card">' + UI.icon('arrow') + '</button></div>' +
      '<div class="st-look" data-look hidden>Drag to look around the room · ← → cards · P to pause · E to finish</div>' +
      '<div class="st-self" data-self hidden><video data-selfvid playsinline muted aria-label="You, from your camera"></video><span class="st-selftag" data-selftag></span>' +
      '<button class="st-selfx" data-selfhide aria-label="Hide my camera picture">' + UI.icon('x') + '</button></div>' +
      '<div class="st-panel" data-panel><div class="st-card"><div class="st-tag"><i></i>Loading the stage</div><h1>Setting up the room…</h1><p>Lights, seats, a crowd of people. One moment.</p></div></div></div>';
    var $ = function (s) { return view.querySelector(s); };
    var cv = $('[data-cv]'), panel = $('[data-panel]');

    var alive = true, T, C, info, S, talk, drill, cards = [], renderer, scene, camera, venue = null, audio = MB.CrowdAudio();
    var state = 'loading', mode = 'flat', session = null, xrOK = { vr: false, ar: false };
    var voice = null, stream = null, recorder = null, chunks = [], tape = null, transcript = null;
    var nervesBefore = null, nervesAfter = null, listeners = [];
    var look = { yaw: 0, pitch: 0, drag: null }, clock = { t0: 0, now: 0 };
    var R = null;   // the running talk
    var held = null;   // 'pause' | 'mic' | 'audio' while a run stands still
    var draft = null, unsaved = false, bitsLost = false, player = null;   // the copy kept on this device (MB.Drafts)
    var WHO = ctx.me ? String(ctx.me.id || ctx.me.email || 'me') : 'guest';
    var deck = null, deckBusy = null, slideNow = 0, DECK = WHO + '|' + ref, defence = null;   // your slides (mb-deck.js); the thesis panel (mb-prep.js)
    // the camera coach (mb-cam.js): video element, stream, MediaPipe tasks, the runner and the body-language analyser
    var cam = { video: null, stream: null, tasks: null, tick: null, body: null, phase: 0, t0: 0, steady: 0, err: null, hidden: false };
    function on(target, ev, fn, opt) { target.addEventListener(ev, fn, opt); listeners.push([target, ev, fn, opt]); }
    function onScreen() { return mode === 'flat' || mode === 'cam'; }

    /* ---------------------------------------------------------------- settings */
    function guestPrefs() { return UI.store.get('guestPrefs', {}); }
    function savePrefs() {
      if (info && info.preset) return;   // a ladder rung's room is its own, not the speaker's favourite
      var p = { venue: S.venue, mood: kind && S.mood === 'warm' ? 'neutral' : S.mood, prompter: S.prompter, coach: S.coach, fill: S.fill, distractions: S.distractions, trouble: S.trouble, qa: S.qa,
        record: S.record, transcript: S.transcript, house_lights: S.house_lights, applause: S.applause };
      if (ctx.me) UI.apiQuiet('save_prefs', p).catch(function () {}); else UI.store.set('guestPrefs', p);
    }
    /* a wedding toast is given to people who like you: a warm crowd, unless this speaker chose a mood */
    var kind = false;
    function kindRoom() { if (talk && talk.occasion === 'toast' && !info.preset && S.mood === 'neutral') { S.mood = 'warm'; kind = true; } }
    function venueInfo() { return C.venueBy[S.venue] || C.venues[0]; }
    function crowdCount() { var v = venueInfo(); return Math.max(v.min, Math.round(v.max * S.fill)); }

    /* ---------------------------------------------------------------- 3D */
    function init3D() {
      renderer = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.xr.enabled = true;
      renderer.xr.setReferenceSpaceType('local-floor');
      try { renderer.xr.setFoveation(1); } catch (e) {}
      scene = new T.Scene();
      camera = new T.PerspectiveCamera(66, 1, 0.05, 260);
      scene.add(camera);
      resize();
      on(window, 'resize', resize);
      renderer.setAnimationLoop(frame);
    }
    function buildVenue() {
      if (venue) { scene.remove(venue.group); venue.dispose(); }
      venue = MB.Venue(T, { key: S.venue, crowd: crowdCount(), mood: S.mood, houseLights: S.house_lights,
        title: drill ? drill.name : talk.title, subtitle: ctx.me ? ctx.me.name : '' });
      scene.add(venue.group);
      var bg = new T.Color(venue.look.bg);
      scene.background = mode === 'ar' ? null : bg;
      scene.fog = mode === 'ar' ? null : new T.Fog(bg, venue.look.fog[0], venue.look.fog[1]);
      renderer.setClearColor(0x000000, mode === 'ar' ? 0 : 1);
      venue.group.traverse(function (o) { if (mode === 'ar' && o.isMesh && !o.isInstancedMesh && o.geometry && o.geometry.type === 'BoxGeometry' && o.material.side === T.BackSide) o.visible = false; });
      look.pitch = venue.flatCam.pitch;
      if (deck) slideOn(slideNow);
      screenPower();
      drawMonitor(true);
    }

    /* ---------------------------------------------------------------- your slides (MB.Deck, a PDF kept on this device) */
    function slidesOk() { return !drill && !(info && info.ladder); }
    function ownCards() { return drill ? (drill.cards || []).slice() : deck ? MB.Deck.cards(deck, talk.cards) : (talk.cards || []).slice(); }
    function slideOn(i) {
      slideNow = i;
      if (!deck) return;
      deck.warm(i).then(function (img) { if (alive && deck && slideNow === i && img && venue) { venue.setSlideImage(img); drawThumbs(); mon.at = 0; } });
    }
    function screenPower() { if (venue) venue.projector(!(R && (R.blank || R.dark))); }
    function blank() { if (!R) return; R.blank = !R.blank; screenPower(); drawMonitor(true); UI.toast(R.blank ? 'Screen blank. Everybody looks at you. B brings it back.' : 'Screen back on.'); }
    function openDeck(quiet) {
      if (!slidesOk() || !MB.Deck) return Promise.resolve();
      deckBusy = 'Opening your slides…';
      return MB.Deck.open(DECK).then(function (d) {
        deckBusy = null;
        if (!alive) { if (d) d.close(); return; }
        if (deck) deck.close();
        deck = d; slideNow = 0;
        if (state === 'setup' || state === 'loading') { cards = ownCards(); if (deck) slideOn(0); drawSlidesBox(); setupFacts(); }
      }, function (e) { deckBusy = null; if (alive) { drawSlidesBox(e.message); if (!quiet) UI.toast(e.message, 'error'); } });
    }
    function drawSlidesBox(err) {
      var box = panel.querySelector('[data-slides]'); if (!box) return;
      var pick = '<label class="st-btn' + (deck ? ' ghost' : '') + '">' + UI.icon(deck ? 'refresh' : 'plus') + (deck ? 'Another PDF' : 'Add slides (PDF)') + '<input type="file" accept="application/pdf,.pdf" data-deckfile class="st-file"></label>';
      box.innerHTML = (err ? '<div class="st-error">' + esc(err) + '</div>' : '') + (deckBusy ? '<p class="st-hint" role="status">' + esc(deckBusy) + '</p>' : deck ?
        '<div class="st-deck"><canvas data-dthumb width="320" height="180" role="img" aria-label="First slide"></canvas><div><b>' + esc(deck.name) + '</b><span>' + UI.plural(deck.pages, 'slide') + ', kept in this browser only</span><div class="st-deckb">' +
        '<button class="st-btn" data-lookback>' + UI.icon('eye') + 'See it on the stage</button><button class="st-btn" data-decknotes>' + UI.icon('edit') + 'Notes for each slide</button>' + pick + '<button class="st-btn ghost" data-deckdel>' + UI.icon('trash') + 'Remove</button></div></div></div><div data-notesbox></div>' :
        pick + '<p class="st-hint">PowerPoint, Keynote or Google Slides: export or download as PDF there, then pick that PDF here. It stays in this browser and is never sent to us. A clicker works, and so do the arrow keys.</p>');
      if (deck) deck.page(0).then(function (img) { var c = box.querySelector('[data-dthumb]'); if (img && c) thumb(c, img); });
    }
    function thumb(c, img) {
      var x = c.getContext('2d'), k = Math.min(c.width / img.width, c.height / img.height), w = img.width * k, h = img.height * k;
      x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h);
    }
    function drawThumbs() {
      var a = $('[data-pnow]'), b = $('[data-pnext]'), i = slideNow; if (!deck || !a) return;
      deck.page(i).then(function (img) { if (img && a.isConnected && slideNow === i) thumb(a, img); });
      if (b) deck.page(i + 1).then(function (img) { if (img && b.isConnected && slideNow === i) thumb(b, img); });
    }
    function addDeck(file) {
      if (!file) return;
      deckBusy = 'Reading ' + file.name + '…'; drawSlidesBox();
      MB.Deck.add(DECK, file).then(function (r) {
        if (r.cut) UI.toast('That PDF has ' + r.cut + ' pages. The first ' + r.pages + ' are used.', 'error');
        return openDeck();
      }).catch(function (e) { deckBusy = null; if (alive) drawSlidesBox(e.message); });
    }
    function notesBox() {
      var box = panel.querySelector('[data-notesbox]'); if (!box || !deck) return;
      if (box.firstChild) { box.innerHTML = ''; return; }
      box.innerHTML = '<div class="st-notes">' + cards.map(function (c, i) { return '<label><canvas width="192" height="108" data-nt="' + i + '" aria-hidden="true"></canvas><span class="st-sr">Notes for slide ' + (i + 1) + '</span><textarea data-note="' + i + '" maxlength="1500" placeholder="Slide ' + (i + 1) + ': what you will say">' + esc(c.text) + '</textarea></label>'; }).join('') + '</div><p class="st-hint">Only you see these, on the cue card and the monitor. Saved in this browser as you type.</p>';
      var list = Array.prototype.slice.call(box.querySelectorAll('[data-nt]')), d = deck;
      (function next() { var c = list.shift(); if (!c || !alive || deck !== d || !c.isConnected) return; d.page(+c.getAttribute('data-nt')).then(function (img) { if (img) thumb(c, img); setTimeout(next, 0); }); })();
    }
    var noteT = null;
    function saveNotes() {
      clearTimeout(noteT);
      var ts = panel.querySelectorAll('[data-note]'); if (!ts.length || !deck) return;
      var out = Array.prototype.map.call(ts, function (t) { return t.value; });
      deck.notes = out; cards = ownCards(); scrollWords = null;
      MB.Deck.notes(DECK, out).catch(function (e) { UI.toast('Your slide notes were not saved: ' + (e && e.message || 'this browser said no'), 'error'); });
    }
    function setupFacts() { var p = panel.querySelector('[data-facts]'); if (p) p.innerHTML = factsHtml(); }
    function factsHtml() {
      var prev = info.previous, n = cards.length;
      return esc(drill ? drill.blurb : defence ? UI.plural(defence.questions.length, 'question') + ' from three examiners' + (talk.target_min ? ', after a talk of ' + talk.target_min + ' min' : ', straight away') + '.' : n ? UI.plural(n, deck ? 'slide' : 'card') + (talk.target_min ? ' · aim for ' + talk.target_min + ' min' : '') : 'No cards: just you, the room and the clock.') +
        (info.ladder ? ' ' + esc(info.ladder.why) : '') +
        (prev ? ' · Last time <b>' + (prev.last == null ? '–' : prev.last) + '</b>, best <b>' + (prev.best == null ? '–' : prev.best) + '</b>.' : '');
    }
    function resize() {
      if (!renderer || renderer.xr.isPresenting) return;
      var w = view.clientWidth || innerWidth, h = innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.fov = w < h ? 82 : 64; camera.updateProjectionMatrix();
    }
    var tmpV, tmpV2, headV, dirV, quat;
    function headPos() { return renderer.xr.isPresenting ? renderer.xr.getCamera().getWorldPosition(headV) : camera.getWorldPosition(headV); }
    function headDir() {
      var cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
      cam.getWorldQuaternion(quat);
      return dirV.set(0, 0, -1).applyQuaternion(quat);
    }

    /* ---------------------------------------------------------------- the main loop */
    var lastT = performance.now(), mon = { at: 0 };
    function frame() {
      if (!alive) return;
      var nowMs = performance.now(), dt = Math.min(0.1, (nowMs - lastT) / 1000); lastT = nowMs;
      var t = nowMs / 1000;
      if (mode === 'flat' || !renderer.xr.isPresenting) {
        if (state === 'setup' || state === 'mic' || state === 'loading') look.yaw = Math.sin(t * 0.12) * 0.32;
        var back = venue && (look.back || (look.preview && state === 'setup')) ? venue.screenAt : null;   // turned round to the screen (V, or "See it on the stage")
        look.turn = Math.max(0, Math.min(1, (look.turn || 0) + (back ? dt : -dt) / (ND.calm() ? 0.01 : 0.45)));
        if (back) look.to = back;
        var ez = look.turn * look.turn * (3 - 2 * look.turn);
        if (cam.tick && !held && (state === 'camcheck' || (mode === 'cam' && /^(intro|talk|qa|between|outro)$/.test(state)))) camFrame(nowMs);
        camera.position.set(0, venue ? venue.flatCam.y : 1.66, 0);
        camera.rotation.set(0, 0, 0, 'YXZ'); camera.rotation.order = 'YXZ';
        camera.rotation.y = -(look.yaw + (ez && look.to ? (look.to.yaw - look.yaw) * ez : 0)); camera.rotation.x = look.pitch + (ez && look.to ? (look.to.pitch - look.pitch) * ez : 0);
      }
      if (session) { waitForHead(); xrInput(dt); }
      if (held) { /* the run stands still */ }
      else if (state === 'talk' || state === 'qa') tickTalk(dt);
      else if (state === 'breathe') tickBreathe(dt);
      if (venue) venue.update(dt, t, R ? { gaze: R.gazeNow, q: R.q, silence: voice ? voice.live.silence : 0, t: R.t } : {});
      if (state === 'mic' && voice) micMeter();
      if (vrp.mesh) vrHover();
      if (venue && t - mon.at > 0.15) { mon.at = t; drawMonitor(); }
      renderer.render(scene, camera);
    }

    /* ---------------------------------------------------------------- house music
       Real tracks streamed by ArkMusic (web/pages/_arkmusic.html), only while you set up the room and on the
       results. It always stops before the mic check, so it never reaches the voice analysis. */
    function houseMusic(what) {
      if (!window.ArkMusic) return;
      if (!what || !UI.store.get('house_music', true)) { ArkMusic.stop(what ? 0.5 : 0.8); return; }
      ArkMusic.play(what === 'results' ? ['nailed-it', 'paving-a-way', 'game-time', 'bright-road'] : ['my-love-for-you', 'bright-road', 'a-boy-and-his-friends'], { volume: 0.35, fade: 1.5 });
    }

    /* ---------------------------------------------------------------- setup panel */
    function showSetup() {
      houseMusic('setup');
      state = 'setup';
      $('[data-hud]').hidden = true; $('[data-cue]').hidden = true; $('[data-coach]').hidden = true; $('[data-look]').hidden = true;
      var title = drill ? drill.name : talk.title;
      var sr = MB.Transcript.supported;
      var venueBtns = C.venues.map(function (v) {
        return '<button class="st-venue' + (v.key === S.venue ? ' on' : '') + '" data-venue="' + v.key + '"><span class="sw">' + v.colors.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') + '</span>' +
          '<b>' + esc(v.name) + '</b><small>' + MB.num(v.max) + ' seats</small></button>';
      }).join('');
      var seg = function (name, list, cur) { return '<div class="st-seg" data-seg="' + name + '">' + list.map(function (o) { return '<button data-v="' + o.key + '" class="' + (o.key === cur ? 'on' : '') + '" title="' + esc(o.blurb || '') + '">' + esc(o.name) + '</button>'; }).join('') + '</div>'; };
      var v = venueInfo(), cur = function (list, k) { return (list.filter(function (o) { return o.key === k; })[0] || {}).blurb || ''; };
      panel.hidden = false;
      if (S.trouble !== 'off' && !S.distractions.length) S.distractions = C.distractions.map(function (d) { return d.key; });
      panel.innerHTML = '<div class="st-card" data-setup><div class="st-tag"><i></i>' + (drill ? 'Drill' : info.ladder ? 'Stage-fright ladder · rung ' + info.ladder.n + ' of ' + C.ladder.length : ref === 'sample' ? 'Sample talk' : ref === 'free' ? 'Free talk' : defence ? 'Defence panel' : 'Your talk') + '</div>' +
        '<div data-recover></div>' +
        '<h1>' + esc(title) + '</h1>' +
        '<p data-facts>' + factsHtml() + '</p>' +
        (drill && drill.breathing ? '' :
        (info.ladder ? '<p class="st-hint st-ladder-hint">This rung’s room, crowd and mood are set for you. Keep the room and at least most of the crowd for the run to count as a climb.</p>' : '') +
        '<h3>The room</h3><div class="st-venues">' + venueBtns + '</div><p class="st-hint" data-vblurb>' + esc(v.blurb) + '</p>' +
        '<div class="st-grid2"><div><h3>Crowd size: <span data-crowdn>' + MB.num(crowdCount()) + '</span></h3><input class="st-range" type="range" min="0.2" max="1" step="0.05" value="' + S.fill + '" data-fill aria-label="Crowd size"></div>' +
        '<div><h3>The crowd is</h3>' + seg('mood', C.moods, S.mood) + '<p class="st-hint" data-hint-mood>' + esc(cur(C.moods, S.mood)) + '</p></div></div>' +
        (slidesOk() ? '<h3>Your slides</h3><div data-slides></div>' : '') +
        '<div class="st-grid2"><div><h3>Your notes</h3>' + seg('prompter', C.prompters, S.prompter) + '<p class="st-hint" data-hint-prompter>' + esc(cur(C.prompters, S.prompter)) + '</p></div>' +
        '<div><h3>Live coach</h3>' + seg('coach', C.coach, S.coach) + '<p class="st-hint" data-hint-coach>' + esc(cur(C.coach, S.coach)) + '</p></div></div>' +
        '<h3>Things go wrong</h3>' + seg('trouble', C.troubles, S.trouble) + '<p class="st-hint" data-hint-trouble>' + esc(cur(C.troubles, S.trouble)) + '</p>' +
        '<div class="st-dis" data-dislist' + (S.trouble === 'off' ? ' hidden' : '') + '>' + C.distractions.map(function (d) { return '<label class="st-check"><input type="checkbox" data-dis="' + d.key + '"' + (S.distractions.indexOf(d.key) >= 0 ? ' checked' : '') + '>' + esc(d.name) + '</label>'; }).join('') + '</div>' +
        '<h3>Extras</h3><div class="st-extras">' +
        '<div><label class="st-check"><input type="checkbox" data-opt="qa"' + (S.qa || defence || (drill && drill.qa) ? ' checked' : '') + (defence || drill && drill.qa ? ' disabled' : '') + '>Questions from the audience at the end' + (myQuestions().length ? ' <b>(your ' + UI.plural(myQuestions().length, 'question') + ' first)</b>' : '') + '</label>' +
        '<label class="st-check"><input type="checkbox" data-opt="applause"' + (S.applause ? ' checked' : '') + '>Applause when you walk on and off</label>' +
        '<label class="st-check"><input type="checkbox" data-opt="house_lights"' + (S.house_lights ? ' checked' : '') + '>House lights up (see faces better)</label>' +
        '<label class="st-check"><input type="checkbox" data-opt="record"' + (S.record ? ' checked' : '') + '>Record me to play back: voice, plus video with the camera (stays on this device)</label>' +
        (window.ArkMusic ? '<label class="st-check"><input type="checkbox" data-housemusic' + (UI.store.get('house_music', true) ? ' checked' : '') + '>House music while I set up (stops before the mic check)</label>' : '') +
        (sr ? '<label class="st-check"><input type="checkbox" data-opt="transcript"' + (S.transcript ? ' checked' : '') + '>Transcript with your filler words marked. While you talk, your browser sends the sound to its own maker\'s speech service (Google for Chrome, Apple for Safari). We never get the words: they stay on this device. Left off, nothing goes to them, and hesitation sounds are still counted here.</label>' : '') +
        '</div></div>') +
        '<div class="st-actions"><button class="st-btn ghost" data-leave>' + UI.icon('back') + 'Leave</button>' +
        '<button class="st-btn red big" data-tomic>' + (drill && drill.breathing ? 'Begin' : 'Next: mic check') + ' ' + UI.icon('arrow') + '</button></div></div>';
      MB.recoverBox(panel.querySelector('[data-recover]'), ctx.me, 'st-btn');
      drawSlidesBox();
    }
    function refreshHints() {
      ['mood', 'prompter', 'coach', 'trouble'].forEach(function (k) {
        var list = k === 'mood' ? C.moods : k === 'trouble' ? C.troubles : k === 'prompter' ? C.prompters : C.coach, el = panel.querySelector('[data-hint-' + k + ']');
        if (el) el.textContent = (list.filter(function (o) { return o.key === S[k]; })[0] || {}).blurb || '';
      });
    }
    var rebuildTimer = null;
    function rebuildSoon() { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(function () { if (alive) buildVenue(); }, 180); }

    /* ---------------------------------------------------------------- mic check + green room */
    var mic = { phase: 0, t0: 0, heard: 0, ok: false, err: null, lastDraw: 0 };
    function showMic() {
      state = 'mic';
      houseMusic(null);
      panel.hidden = false;
      panel.innerHTML = '<div class="st-card"><div class="st-tag"><i></i>Green room</div><h1>Mic check</h1>' +
        '<div data-micerr></div>' +
        '<div class="st-steps"><div class="st-step on" data-s1><b>1</b>Stay quiet for two seconds while we listen to the room.</div>' +
        '<div class="st-step" data-s2><b>2</b>Now say your first line out loud, like you mean it.</div></div>' +
        '<div class="st-meter"><i data-meter></i></div><p class="st-hint" data-micnote>Listening…</p>' +
        '<h3>How do you feel right now?</h3><div class="st-nerves" data-nerves="before">' + [1, 2, 3, 4, 5].map(function (n) {
          return '<button data-n="' + n + '" class="' + (nervesBefore === n ? 'on' : '') + '"><span>' + NERVE_FACES[n] + '</span>' + esc(C.nerves[n]) + '</button>';
        }).join('') + '</div>' +
        '<label class="st-check" style="margin-top:12px"><input type="checkbox" data-breathefirst>Breathe first: one minute of box breathing in the empty room</label>' +
        '<div class="st-actions"><button class="st-btn ghost" data-backsetup>' + UI.icon('back') + 'Back</button>' +
        (xrOK.ar ? '<button class="st-btn" data-go-ar disabled>' + UI.icon('globe') + 'Audience in my room</button>' : '') +
        (xrOK.vr ? '<button class="st-btn red big" data-go-vr disabled>' + UI.icon('eye') + 'Enter VR</button>' : '') +
        '<button class="st-btn" data-go-flat disabled>' + UI.icon('play') + (xrOK.vr ? 'Start on this screen' : 'Without camera') + '</button>' +
        '<button class="st-btn ' + (xrOK.vr ? '' : 'red big') + '" data-go-cam disabled>' + UI.icon('camera') + 'Start with my camera</button></div>' +
        (xrOK.vr ? '' : '<p class="st-hint" style="text-align:right">No headset? Your camera coaches your body language: eye contact, smile, hands and posture. The picture stays on this device. In a VR headset\'s browser (like Meta Quest) you can step onto the stage in VR.</p>') + '</div>';
      mic = { phase: 1, t0: performance.now(), heard: 0, ok: false, lastDraw: 0 };
      if (voice) { enableStart(); return; }
      getMic().then(function () {
        if (!alive) return;
        mic.t0 = performance.now();
      }, function (e) {
        mic.err = e;
        var box = panel.querySelector('[data-micerr]');
        if (box) box.innerHTML = '<div class="st-error"><b>We can\'t hear you.</b> ' + esc(micError(e)) + '<br><button class="st-btn" data-micagain style="margin-top:10px">' + UI.icon('refresh') + 'Try again</button></div>';
        var note = panel.querySelector('[data-micnote]'); if (note) note.textContent = 'No microphone.';
      });
    }
    function micError(e) {
      var n = e && e.name;
      if (n === 'NotAllowedError' || n === 'SecurityError') return 'Your browser blocked the microphone. Allow it for this site (the lock or camera icon in the address bar), then try again.';
      if (n === 'NotFoundError') return 'No microphone found. Plug one in or use your headset\'s built-in mic.';
      return 'The microphone didn\'t start (' + (e && e.message || 'unknown error') + ').';
    }
    function getMic() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('This browser has no microphone access.'));
      return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false, channelCount: 1 } }).then(function (s) {
        stream = s;
        voice = MB.Voice({ onEvent: onVoiceEvent });
        voice.start(stream);
        watchMic(s);
      });
    }
    /* ---------------------------------------------------------------- standing still: your own pause, a lost microphone */
    function running() { return R && (state === 'talk' || state === 'qa'); }
    function watchMic(s) {
      s.getAudioTracks().forEach(function (t) {
        t.addEventListener('ended', function () {
          if (!alive || stream !== s) return;
          if (running()) hold('mic');
          else if (state === 'mic') { voice.stop(); voice = null; stream = null; showMic(); }
        });
      });
      var ac = voice.context();   // a phone call or another app can stop the sound
      if (ac) ac.onstatechange = function () { if (alive && running() && !held && ac.state !== 'running' && ac.state !== 'closed') hold('audio'); };
    }
    function hold(why) {
      if (!running() || (held && why === 'pause')) return;
      held = why;
      if (voice) voice.paused = true;
      try { if (recorder && recorder.state === 'recording') recorder.pause(); } catch (e) {}
      if (transcript) transcript.hold(true);
      keepDraft(false);
      var lost = why === 'mic', t = MB.fmtSecs(R.t);
      if (session) {
        vrPanel(1.1, 0.62, function (c, w) {
          c.textAlign = 'left'; c.textBaseline = 'top'; c.fillStyle = '#f3efe8'; c.font = '900 60px Archivo, Arial Black, sans-serif'; c.fillText(lost ? 'Microphone lost' : 'Paused', 60, 70);
          c.fillStyle = '#c9c3ba'; c.font = '600 32px Inter, Arial, sans-serif';
          MB.wrapText(c, 'Your first ' + t + ' is safe.', w - 120).forEach(function (l, i) { c.fillText(l, 60, 170 + i * 42); });
        }, [{ x: 60, y: 440, w: 420, h: 110, label: lost ? 'TRY AGAIN' : 'GO ON', primary: true, action: goOn }, { x: 520, y: 440, w: 420, h: 110, label: 'FINISH', action: function () { release(); vrClear(); finishNow(); } }]);
      }
      panel.hidden = false;
      panel.innerHTML = '<div class="st-card st-held" role="alertdialog" aria-label="' + (lost ? 'Microphone lost' : 'Paused') + '"><h1>' + (lost ? 'We lost your microphone' : why === 'audio' ? 'The sound stopped' : 'Paused at ' + t) + '</h1>' +
        '<p>' + (lost ? 'It was unplugged or taken by another app. Your first ' + t + ' is safe. Plug it back in, or pick another one, then go on where you were.' :
          why === 'audio' ? 'A call or another app took the sound. Your first ' + t + ' is safe.' : 'The clock, the recording and the coach are all waiting. Take a breath.') + '</p><div data-micerr></div>' +
        '<div class="st-actions"><button class="st-btn" data-heldend>' + UI.icon('check') + 'Finish with what I have</button><button class="st-btn red big" data-goon>' + UI.icon(lost ? 'mic' : 'play') + (lost ? 'Try the microphone again' : 'Go on') + '</button></div></div>';
      var b = panel.querySelector('[data-goon]'); if (b) b.focus();
    }
    function release() {
      held = null; panel.hidden = true;
      if (voice) { voice.paused = false; var ac = voice.context(); if (ac && ac.state !== 'running') ac.resume(); }
      try { if (recorder && recorder.state === 'paused') recorder.resume(); } catch (e) {}
      if (transcript) transcript.hold(false);
    }
    function goOn() {
      if (!held) return;
      if (held !== 'mic') { release(); if (session) vrClear(); return; }
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false, channelCount: 1 } }).then(function (s) {
        if (!alive || !held) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
        stream = s; voice.swap(s); watchMic(s); release(); if (session) vrClear();
      }, function (e) {
        var box = panel.querySelector('[data-micerr]');
        if (box) box.innerHTML = '<div class="st-error">' + esc(micError(e)) + '</div>';
      });
    }
    function finishNow() { if (R && R.talkEnd == null && state === 'talk') R.talkEnd = R.t; finish(); }

    /* ---------------------------------------------------------------- the copy on this device (MB.Drafts) */
    function keepDraft(done) {
      if (!R || !draft || R.t < 5) return Promise.resolve(false);
      draft.payload = buildPayload(); draft.done = !!done; draft.secs = R.t; draft.type = recorder ? recorder.mimeType : (draft.type || '');
      draft.words = transcript ? transcript.parts : null;
      return MB.Drafts.save(draft).then(function () { return true; }, function (e) {
        if (!draft.warned) { draft.warned = true; console.warn('no copy of this run on the device: ' + (e && e.message)); }
        return false;
      });
    }
    on(window, 'beforeunload', function (e) {
      if (running() || unsaved || /^(between|outro|saving)$/.test(state)) { if (running()) keepDraft(true); e.preventDefault(); e.returnValue = ''; }
    });
    on(document, 'visibilitychange', function () { if (document.hidden && running()) keepDraft(false); });

    function micMeter() {
      var now = performance.now();
      if (now - mic.lastDraw < 60) return;
      mic.lastDraw = now;
      var m = panel.querySelector('[data-meter]'); if (!m) return;
      m.style.width = Math.round(voice.live.level * 100) + '%';
      var el = function (s) { return panel.querySelector(s); };
      if (mic.phase === 1 && now - mic.t0 > (TEST ? 600 : 2000)) {
        voice.calibrate(); mic.phase = 2;
        el('[data-s1]').className = 'st-step ok'; el('[data-s2]').className = 'st-step on';
        el('[data-micnote]').textContent = 'Room noise measured. Now speak.';
        if (TEST) { mic.phase = 3; mic.ok = true; enableStart(); }
      } else if (mic.phase === 2) {
        if (voice.live.speaking && voice.live.snr > 10) mic.heard += 60; else mic.heard = Math.max(0, mic.heard - 20);
        if (mic.heard > 700) {
          mic.phase = 3; mic.ok = true;
          el('[data-s2]').className = 'st-step ok';
          var f = voice.live.pitch, kind = f ? (f < 140 ? 'a low voice' : f < 210 ? 'a middle voice' : 'a high voice') : '';
          el('[data-micnote]').textContent = 'Sounds great' + (kind ? ': ' + kind + ', about ' + Math.round(f) + ' Hz' : '') + '. You\'re ready.';
          enableStart();
        }
      }
    }
    function enableStart() { ['[data-go-vr]', '[data-go-flat]', '[data-go-ar]', '[data-go-cam]'].forEach(function (s) { var b = panel.querySelector(s); if (b) b.disabled = false; }); }

    /* ---------------------------------------------------------------- camera check (mb-cam.js)
       1 load the models + open the camera, 2 find the face (and shoulders), 3 look into the lens for ~1.5 s = straight
       ahead, then Begin. Head turns drive the room like a headset would; the picture never leaves the browser. */
    function showCam() {
      state = 'camcheck';
      panel.hidden = false;
      panel.innerHTML = '<div class="st-card st-camcard"><div class="st-tag"><i></i>Green room</div><h1>Camera check</h1>' +
        '<div data-camerr></div>' +
        '<div class="st-camgrid"><div class="st-campic"><video data-camvid playsinline muted aria-label="Your camera"></video><span class="st-campic-empty" data-camempty>' + UI.icon('camera') + ' Starting the camera…</span></div>' +
        '<div><div class="st-steps"><div class="st-step on" data-c1><b>1</b>Load the coach\'s eyes (' + MB.Cam.size + '). The picture stays on this device.</div>' +
        '<div class="st-step" data-c2><b>2</b>Sit back or stand so your head, shoulders and hands fit in the picture.</div>' +
        '<div class="st-step" data-c3><b>3</b>Look straight into the camera for two seconds.</div></div>' +
        '<p class="st-hint" data-camnote>Asking for the camera…</p>' +
        '<p class="st-flip" data-camflip hidden><span>Turn to your left. Does the room\'s left side come into view?</span><button class="st-btn" data-flipok>Yes</button><button class="st-btn" data-flipno>No, turn it round</button></p>' +
        '<p class="st-hint">The camera is the audience\'s eyes: look into it to look at them. Turn your head to look at the left or right of the room, glance down for your notes.</p></div></div>' +
        '<div class="st-actions"><button class="st-btn ghost" data-backmic>' + UI.icon('back') + 'Back</button>' +
        '<button class="st-btn" data-go-flat>Start without camera</button>' +
        '<button class="st-btn red big" data-camgo disabled>' + UI.icon('play') + 'Begin</button></div></div>';
      var v = panel.querySelector('[data-camvid]');
      cam.phase = 1; cam.steady = 0; cam.err = null;
      if (cam.stream && cam.tasks) { attachCam(v); camReady(); return; }
      cam.body = cam.body || MB.Body();
      Promise.all([MB.Cam.load(), cam.stream ? Promise.resolve(cam.stream) : MB.Cam.open(camVideo())]).then(function (r) {
        if (!alive) { stopCam(); return; }
        cam.tasks = r[0]; cam.stream = r[1];
        r[1].getVideoTracks().forEach(function (t) { t.addEventListener('ended', function () {   // the camera was unplugged: the voice goes on
          if (!alive || cam.stream !== r[1]) return;
          cam.tick = null; cam.err = new Error('camera lost'); if (cam.body) { cam.body.live.face = false; cam.body.live.pose = false; }
          selfView(false); if (running()) UI.toast('Your camera stopped. Your voice is still recorded and coached.', 'error');
        }); });
        cam.tick = MB.Cam.runner(cam.tasks, camVideo(), cam.body);
        if (state !== 'camcheck') return;
        attachCam(panel.querySelector('[data-camvid]'));
        camReady();
      }, function (e) {
        cam.err = e;
        var box = panel.querySelector('[data-camerr]'), note = panel.querySelector('[data-camnote]');
        if (box) box.innerHTML = '<div class="st-error"><b>No camera coach this time.</b> ' + esc(MB.Cam.error(e)) + '</div>';
        if (note) note.textContent = 'You can still give the talk: press Start without camera.';
        var em = panel.querySelector('[data-camempty]'); if (em) em.textContent = 'No camera';
      });
    }
    /* the one hidden <video> the models read from; panels and the self view show the same stream */
    function camVideo() {
      if (!cam.video) { cam.video = document.createElement('video'); cam.video.className = 'st-camsrc'; cam.video.setAttribute('aria-hidden', 'true'); view.appendChild(cam.video); }
      return cam.video;
    }
    function attachCam(v) {
      if (!v || !cam.stream) return;
      v.muted = true; v.playsInline = true; v.srcObject = cam.stream;
      var p = v.play(); if (p && p.catch) p.catch(function () {});
      var em = panel.querySelector('[data-camempty]'); if (em) em.hidden = true;
    }
    function camReady() {
      var el = function (s) { return panel.querySelector(s); };
      if (el('[data-c1]')) el('[data-c1]').className = 'st-step ok';
      if (el('[data-c2]')) el('[data-c2]').className = 'st-step on';
      cam.phase = 2; cam.t0 = performance.now();
      if (el('[data-camnote]')) el('[data-camnote]').textContent = 'Looking for you…';
    }
    function camFrame(nowMs) {
      var err = cam.tick(nowMs);
      if (err && !cam.err) { cam.err = err; UI.toast('The camera coach stopped: ' + (err.message || err) + '. Your voice is still coached.', 'error'); }
      var L = cam.body.live;
      if (state === 'camcheck') return camCheck(nowMs, L);
      // the head drives the room: about 20 degrees of head turn sweeps a whole section
      if (state === 'talk' || state === 'qa' || state === 'intro' || state === 'between') {
        if (L.face) {
          look.yaw = Math.max(-2.2, Math.min(2.2, camTurn() * L.yaw));
          look.pitch = Math.max(-1.1, Math.min(0.6, (venue ? venue.flatCam.pitch : 0) - 1.6 * L.pitch));
          if (L.down) look.pitch = Math.min(look.pitch, -0.8);
        }
        selfTag(L);
      }
    }
    function camCheck(nowMs, L) {
      var el = function (s) { return panel.querySelector(s); }, note = el('[data-camnote]');
      if (!note || cam.phase < 2) return;
      if (nowMs - (cam.drawn || 0) < 120) return;
      var dt = (nowMs - (cam.drawn || nowMs)) / 1000; cam.drawn = nowMs;
      if (cam.phase === 2) {
        if (!L.face) { note.textContent = 'We can\'t see your face yet. Face the camera, with light in front of you rather than behind.'; cam.steady = 0; return; }
        note.textContent = L.pose ? 'Got you: face and shoulders.' : 'Got your face. Lean back a little so your shoulders show too (it can\'t see gestures otherwise).';
        cam.steady += dt;
        if (cam.steady > (TEST ? 0.2 : 1.2)) { cam.phase = 3; cam.steady = 0; el('[data-c2]').className = 'st-step ok'; el('[data-c3]').className = 'st-step on'; }
        return;
      }
      if (cam.phase === 3) {
        if (!L.face) { cam.steady = 0; note.textContent = 'Lost your face. Look back at the camera.'; return; }
        cam.steady += dt;
        note.textContent = 'Hold it… look right into the lens.';
        if (cam.steady >= (TEST ? 0.3 : 2) && cam.body.calibrate()) {
          cam.phase = 4; el('[data-c3]').className = 'st-step ok';
          note.textContent = 'Ready. Now turn your head a little: the room turns with you.' + (L.pose ? '' : ' (Shoulders not in the picture: gestures and posture won\'t be scored.)');
          var go = el('[data-camgo]'); if (go) go.disabled = false;
          var fl = el('[data-camflip]'); if (fl) fl.hidden = false;
        }
        return;
      }
      // phase 4: a live preview of the head steering the room
      look.yaw = Math.max(-2.2, Math.min(2.2, camTurn() * L.yaw));
      look.pitch = Math.max(-1.1, Math.min(0.6, (venue ? venue.flatCam.pitch : 0) - 1.6 * L.pitch));
    }
    /* cameras and mirror settings differ: the person can turn the direction round once, and this device remembers it */
    function camTurn() { return UI.store.get('cam_flip', false) ? 2.4 : -2.4; }
    function selfView(on) {
      var box = $('[data-self]');
      if (!box) return;
      box.hidden = !on || cam.hidden || !cam.stream;
      if (!box.hidden) attachCam(box.querySelector('[data-selfvid]'));
    }
    function selfTag(L) {
      var box = $('[data-self]'); if (!box || box.hidden) return;
      var on = L.face && !L.down && R && R.gazeNow;
      box.className = 'st-self ' + (!L.face ? 'lost' : on ? 'on' : 'off');
      var tag = $('[data-selftag]'), txt = !L.face ? 'Can\'t see you' : L.down ? 'Notes' : on ? 'With them' : 'Away';
      if (tag.textContent !== txt) tag.textContent = txt;
    }
    function stopCam() {
      try { if (cam.stream) cam.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      cam.stream = null; cam.tick = null;
    }

    /* ---------------------------------------------------------------- voice events -> crowd, coach, timeline */
    function onVoiceEvent(kind, t, val) {
      if (!R) return;
      if (kind === 'filler') {
        R.fillerTimes.push(t);
        if (S.coach !== 'off' || (drill && drill.live === 'fillers')) { if (drill && drill.key === 'zapper') audio.buzz(); }
        if (S.coach === 'full') nudge('Pause instead of um', false, 'filler');
      } else if (kind === 'pause') {
        if (val >= 0.9 && val <= 2.6 && R.q > 0.5 && Math.random() < 0.6) venue.crowd.nod(0.5);
        if (S.coach === 'full' && val >= 1 && val <= 2.6 && Math.random() < 0.35) nudge('Nice pause', true, 'pause');
      }
    }

    /* ---------------------------------------------------------------- starting */
    function begin(kind) {
      mode = kind;
      if (drill && drill.breathing) return startBreathe();
      if (kind === 'flat' || kind === 'cam') { panel.hidden = true; afterWalkOn(); }
    }
    var wantBreathe = false;
    function afterWalkOn() {
      if (wantBreathe) { wantBreathe = false; return startBreathe(true); }
      walkOn();
    }
    function walkOn() {
      state = 'intro';
      panel.hidden = true;
      audio.init();
      $('[data-look]').hidden = !onScreen(); $('[data-look]').textContent = mode === 'cam' ? 'Turn your head to look around the room · ' + keysHelp() : 'Drag to look around the room · ' + keysHelp();
      var center = $('[data-center]');
      venue.crowd.state = 'intro';
      if (S.applause) { audio.applause(0.55, 3.2); venue.crowd.applaud(0.6, false); voice && (voice.muted = true); }
      else audio.murmur(0.25, 1);
      center.innerHTML = '<div><div class="big">' + esc(drill ? drill.name : talk.title) + '</div><div class="sub">' + (S.applause ? 'They\'re welcoming you. Breathe, smile, find a friendly face.' : 'The room settles. Find a friendly face.') + '</div></div>';
      setTimeout(function () {
        if (!alive || state !== 'intro') return;
        venue.crowd.calm(); audio.murmur(0, 1.5);
        center.innerHTML = '<div><div class="big">Begin when ready</div><div class="sub">The clock starts now.</div></div>';
        setTimeout(function () { if (alive && state === 'intro') startTalk(); }, TEST ? 200 : 1300);
      }, TEST ? 300 : (S.applause ? 3600 : 1800));
    }
    function keysHelp() { return '← → ' + (deck ? 'slides · B blank · V see the screen' : 'cards') + (S.trouble !== 'off' ? ' · C calm the room' : '') + ' · P pause · E finish'; }
    function startTalk() {
      state = 'talk'; look.preview = false;
      if (voice) { voice.muted = false; voice.reset(); }
      if (mode === 'cam' && cam.body) cam.body.reset();
      var impromptu = drill && drill.impromptu;
      R = { t: 0, card: 0, gaze: [], gazeNow: 0, gazeCount: [0, 0, 0, 0, 0, 0], gazeSamples: 0, lastGazeAt: 0, hold: { dir: null, since: 0, counted: false }, holds: 0,
        hands: { active: 0, samples: 0 }, sway: { last: null, dist: 0, secs: 0 }, q: 0.65, qs: [], fillerTimes: [], nudgeAt: {}, coachAt: 0, scroll: 0,
        distractions: 0, recovered: 0, wrong: null, blank: false, dark: false, target: 0, topic: null, beacon: null, beacons: 0, beaconsHit: 0,
        qa: null, questions: 0, answerSecs: 0, talkEnd: null, draftAt: 0, chimed: false, endHold: 0, backSecs: 0 };
      if (impromptu) {
        R.topic = C.topics[Math.floor(Math.random() * C.topics.length)];
        cards = [{ text: 'Your topic: ' + R.topic + ' Point, reason, example, point.', slide: R.topic }];
      }
      held = null; bitsLost = false; unsaved = false;
      var d = draft = { id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), who: WHO, title: drill ? drill.name : talk.title, payload: null, done: false };
      R.target = drill ? drill.minutes * 60 : (talk.target_min || 0) * 60;
      if (drill && drill.qa) { cards = []; }
      R.wrong = { on: S.trouble !== 'off' && S.distractions.length > 0, next: firstWrong(), n: 0, ev: null, wait: null, last: '' };
      audio.setSoft(S.trouble === 'mild');
      $('[data-calm]').hidden = !R.wrong.on || !onScreen();
      if (deck) slideOn(0);
      screenPower();
      if (S.record && stream && window.MediaRecorder) {
        try {
          chunks = [];
          recorder = mode === 'cam' && cam.stream ? videoRecorder() : new MediaRecorder(voice && voice.tape ? voice.tape.stream : stream);
          recorder.ondataavailable = function (e) {
            if (!e.data || !e.data.size) return;
            chunks.push(e.data);
            if (d.id) MB.Drafts.bit(d.id, chunks.length, e.data).catch(function () { bitsLost = true; });
          };
          recorder.start(2000);
        } catch (e) { recorder = null; UI.toast('This run is not being recorded: ' + (e && e.message || 'the browser said no') + '. The coaching still works.', 'error'); }
      }
      if (S.transcript && MB.Transcript.supported) transcript = MB.Transcript.start(S.fillers_list || '', function () { return voice ? voice.now() : R ? R.t : 0; }, { own: S.my_words || '', lang: S.speech_lang || '' });
      $('[data-center]').innerHTML = '';
      $('[data-hud]').hidden = !onScreen(); $('[data-ttl]').textContent = drill ? drill.name : talk.title;
      $('[data-coach]').hidden = !onScreen() || (S.coach === 'off' && !(drill && drill.live));
      selfView(mode === 'cam');
      $('[data-cue]').hidden = !onScreen() || (S.prompter === 'none' && !deck) || (!cards.length && !impromptu);
      if (drill && drill.beacons) nextBeacon();
      showCard(0, true);
      audio.chime(false);
      if ((drill && drill.qa) || (defence && !talk.target_min)) startQA();
    }

    /* camera mode records you on video (voice + picture), kept in this browser like the voice recordings */
    function videoRecorder() {
      var both = new MediaStream((voice && voice.tape ? voice.tape.stream : stream).getAudioTracks().concat(cam.stream.getVideoTracks()));
      var type = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].filter(function (t) { return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t); })[0];
      var opt = { videoBitsPerSecond: 700000, audioBitsPerSecond: 64000 }; if (type) opt.mimeType = type;
      return new MediaRecorder(both, opt);
    }

    /* ---------------------------------------------------------------- cards */
    function cardText(c) { return (c && c.text) || ''; }
    function showCard(i, first) {
      if (!R) return;
      var n = cards.length;
      i = Math.max(0, Math.min(n, i));   // n = the "finish" card
      if (i === R.card && !first) return;
      var dir = i > R.card ? 'slide-l' : 'slide-r';
      R.card = i; R.cardAt = R.t;
      if (!first && voice) voice.mark('card', i);
      var c = cards[i];
      if (deck) { if (c) slideOn(c.page); }
      else if (c && c.slide) venue.setSlide(c.slide);
      else if (first) venue.setSlide(drill ? drill.name : talk.title, ctx.me ? ctx.me.name : '');
      if (R.topic && first) venue.setSlide(R.topic);
      // the cue card on this screen
      var box = $('[data-cuecard]');
      if (box) {
        box.className = 'st-cuecard' + (deck ? ' pv' : '') + (S.prompter === 'scroll' ? ' scroll' : '') + (first ? '' : ' ' + dir);
        if (S.prompter === 'scroll') drawScrollCue();
        else if (deck && i < n) {   // the presenter's side: this slide, the next one, your notes
          box.innerHTML = '<div class="n"><span><i></i>Slide ' + (i + 1) + ' of ' + n + '</span><span>' + (i + 1 < n ? 'Next' : 'Last slide') + '</span></div><div class="st-pv"><canvas data-pnow width="384" height="216" role="img" aria-label="Slide ' + (i + 1) + ', on the screen now"></canvas><div class="tx">' + (S.prompter === 'none' ? '<span class="st-off">Notes are off</span>' : cueHtml(cardText(c)) || '<span class="st-off">No notes for this slide</span>') + '</div>' +
            (i + 1 < n ? '<canvas data-pnext width="256" height="144" role="img" aria-label="The next slide"></canvas>' : '') + '</div>';
          drawThumbs();
        }
        else box.innerHTML = i < n
          ? '<div class="n"><span><i></i>Card ' + (i + 1) + ' of ' + n + '</span><span>' + (drill ? esc(drill.name) : '') + '</span></div><div class="tx">' + cueHtml(cardText(c)) + '</div>' +
            (cards[i + 1] ? '<div class="next">Next › ' + esc(cardText(cards[i + 1]).slice(0, 90)) + '</div>' : '<div class="next">Next › finish</div>')
          : '<div class="n"><span><i></i>The end</span></div><div class="tx">Land your last line, pause, smile. Press <b>→</b> again (or Finish) when you\'re done.</div>';
      }
      drawHandCard();
      drawMonitor(true);
    }
    function cueHtml(t) { return esc(t).replace(/ \/ /g, ' <span class="sl">●</span> ').replace(/\(([^)]{2,60})\)/g, '<mark>($1)</mark>'); }
    function nextCard() {
      if (!R) return;
      if (state === 'qa') return nextQuestion();
      if (R.card >= cards.length) return endTalk();
      showCard(R.card + 1);
    }
    function prevCard() { if (R && state === 'talk') showCard(R.card - 1); }
    var scrollWords = null;
    function scriptWords() {
      if (!scrollWords) { scrollWords = []; cards.forEach(function (c, ci) { cardText(c).split(/\s+/).forEach(function (w) { if (w) scrollWords.push([w, ci]); }); }); }
      return scrollWords;
    }
    function drawScrollCue() {
      var box = $('[data-cuecard]'); if (!box || !R) return;
      var W = scriptWords(), p = Math.floor(R.scroll), from = Math.max(0, p - 6), to = Math.min(W.length, p + 40);
      box.innerHTML = '<div class="n"><span><i></i>Teleprompter · follows your voice</span><span>' + Math.min(100, Math.round(p / Math.max(1, W.length) * 100)) + '%</span></div><div class="tx">' +
        W.slice(from, to).map(function (w, k) { var idx = from + k; return idx < p ? '<span style="color:#a8a199">' + esc(w[0]) + '</span>' : idx < p + 4 ? '<mark>' + esc(w[0]) + '</mark>' : esc(w[0]); }).join(' ') + '</div>';
    }

    /* ---------------------------------------------------------------- canvas: monitor + hand card */
    function drawMonitor(force) {
      if (!venue) return;
      var c = venue.monitor.tex.ctx, w = 1024, h = 576;
      c.fillStyle = '#0b0b0d'; c.fillRect(0, 0, w, h);
      c.textBaseline = 'top'; c.textAlign = 'left';
      var secs = R ? R.t : 0, target = R ? R.target : 0;
      // clock
      var shown = target ? target - secs : secs, over = target && secs > target;
      c.font = '900 92px Archivo, Arial Black, sans-serif'; c.textAlign = 'right';
      c.fillStyle = over ? '#ff3b2e' : target && target - secs < 60 ? '#ffb547' : '#f3efe8';
      c.fillText((over ? '+' : '') + MB.fmtSecs(Math.abs(shown)), w - 36, 26);
      c.textAlign = 'left';
      c.fillStyle = '#e62b1e'; c.beginPath(); c.arc(50, 64, 14, 0, 7); c.fill();
      c.font = '800 26px Inter, Arial, sans-serif'; c.fillStyle = '#a8a199';
      var label = state === 'qa' ? 'QUESTION ' + (R.qa.i + 1) + ' OF ' + R.qa.list.length : !R ? (S.venue === 'redcircle' ? 'STAND ON THE RED CIRCLE' : 'READY WHEN YOU ARE') : S.prompter === 'none' && !deck ? 'NO NOTES' : cards.length ? (R.card < cards.length ? (deck ? 'SLIDE ' : 'CARD ') + (R.card + 1) + ' / ' + cards.length : 'FINISH') : (drill ? drill.name.toUpperCase() : 'FREE TALK');
      var bad = R && R.wrong && R.wrong.say;   // what just went wrong, for people who can't hear it
      if (bad) { c.fillStyle = '#ffb547'; label = bad; }
      c.fillText(label, 80, 50);
      var text = '';
      if (state === 'qa') text = R.qa.list[R.qa.i];
      else if (R && S.prompter !== 'none' && (S.prompter === 'monitor' || S.prompter === 'scroll' || mode === 'flat' || !handCardShown())) {
        if (S.prompter === 'scroll') {
          var W = scriptWords(), p = Math.floor(R.scroll);
          text = W.slice(p, p + 28).map(function (x) { return x[0]; }).join(' ');
        } else text = R.card < cards.length ? cardText(cards[R.card]) : 'Land it. Pause. Press A to finish.';
      } else if (!R) text = drill ? drill.blurb : talk.title;
      if (R && R.topic && state === 'talk') text = 'Topic: ' + R.topic;
      if (R && R.beacon != null && state === 'talk') text = (text ? text + '  ' : '') + '👁 Find the glowing person.';
      var pic = deck && R && state === 'talk' && deck.ready(slideNow), top = 140;
      if (pic) {   // the slide on the screen behind you, small, so you never need to turn round
        var ph = text ? 190 : 330, pw = ph * pic.width / pic.height; c.fillStyle = '#000'; c.fillRect(38, 118, pw + 4, ph + 4); c.imageSmoothingQuality = 'high'; c.drawImage(pic, 40, 120, pw, ph);
        var nx = deck.ready(slideNow + 1); if (nx) { var nh = ph * 0.6, nw = nh * nx.width / nx.height; c.globalAlpha = 0.75; c.drawImage(nx, 60 + pw, 120, nw, nh); c.globalAlpha = 1; c.fillStyle = '#a8a199'; c.font = '700 22px Inter, Arial, sans-serif'; c.fillText('next', 60 + pw, 128 + nh); }
        if (R.blank || R.dark) { c.fillStyle = '#ffb547'; c.font = '800 24px Inter, Arial, sans-serif'; c.fillText('SCREEN IS DARK', 60 + pw, 162 + ph * 0.6); }
        top = 128 + ph;
      }
      c.fillStyle = '#f3efe8';
      var size = pic ? 38 : 50; c.font = '700 ' + size + 'px Inter, Arial, sans-serif';
      var lines = MB.wrapText(c, text, w - 80);
      while (lines.length > (pic ? 3 : 6) && size > (pic ? 28 : 30)) { size -= 4; c.font = '700 ' + size + 'px Inter, Arial, sans-serif'; lines = MB.wrapText(c, text, w - 80); }
      lines.slice(0, pic ? 4 : 7).forEach(function (l, i) { c.fillText(l, 40, top + i * size * 1.18); });
      // coach lights
      if (R && state === 'talk' && (S.coach !== 'off' || (drill && drill.live))) {
        var L = R.lights || {}, items = [['PACE', L.pace], ['VOLUME', L.vol], ['UM', L.fill], ['EYES', L.eyes]];
        items.forEach(function (it, i) {
          var x = 40 + i * 180, y = h - 66;
          c.fillStyle = it[1] === 'g' ? '#2ee59d' : it[1] === 'a' ? '#ffb547' : it[1] === 'r' ? '#ff3b2e' : '#3a3a40';
          c.beginPath(); c.arc(x + 12, y + 14, 12, 0, 7); c.fill();
          c.fillStyle = '#a8a199'; c.font = '800 24px Inter, Arial, sans-serif'; c.fillText(it[0], x + 32, y + 2);
        });
        if (R.nudgeText && performance.now() - R.nudgeAt0 < 3500) { c.textAlign = 'right'; c.fillStyle = '#ffb547'; c.font = '900 34px Archivo, Arial, sans-serif'; c.fillText(R.nudgeText, w - 36, h - 68); c.textAlign = 'left'; }
      }
      if (R && R.endHold > 0) { c.fillStyle = '#e62b1e'; c.fillRect(0, h - 10, w * Math.min(1, R.endHold / 1.5), 10); }
      venue.monitor.tex.tex.needsUpdate = true;
    }
    function handCardShown() { return !onScreen() && S.prompter === 'cards' && handGrip && handGrip.visible; }
    function drawHandCard() {
      if (!venue) return;
      var c = venue.card.tex.ctx, w = 768, h = 480;
      c.fillStyle = '#fbf7ef'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#e62b1e'; c.fillRect(0, 0, w, 10);
      c.textBaseline = 'top'; c.textAlign = 'left';
      c.font = '800 24px Inter, Arial, sans-serif'; c.fillStyle = '#9b958d';
      var n = cards.length, i = R ? R.card : 0;
      c.fillText(state === 'qa' ? 'QUESTION' : i < n ? (deck ? 'SLIDE ' : 'CARD ') + (i + 1) + ' / ' + n : 'FINISH', 30, 30);
      c.textAlign = 'right'; c.fillText('A / X next · B / Y back', w - 30, 30); c.textAlign = 'left';
      var text = state === 'qa' ? R.qa.list[R.qa.i] : i < n ? cardText(cards[i]) : 'Land it. Pause. Smile. Press A to finish.';
      c.fillStyle = '#121212';
      var size = 40; c.font = '700 ' + size + 'px Inter, Arial, sans-serif';
      var lines = MB.wrapText(c, text, w - 60);
      while (lines.length > 7 && size > 24) { size -= 3; c.font = '700 ' + size + 'px Inter, Arial, sans-serif'; lines = MB.wrapText(c, text, w - 60); }
      lines.slice(0, 8).forEach(function (l, k) { c.fillText(l, 30, 80 + k * size * 1.2); });
      venue.card.tex.tex.needsUpdate = true;
    }

    /* ---------------------------------------------------------------- while talking */
    function tickTalk(dt) {
      R.t = voice ? voice.now() : R.t + dt;
      var t = R.t, live = voice ? voice.live : { wpm: 0, snr: 0, speaking: false, silence: 0, pitchVar: 0 };
      // eyes: sample ten times a second
      if (t - R.lastGazeAt >= 0.1) {
        R.lastGazeAt = t;
        var d = headDir(), code = venue.gazeOf(d);
        if (mode === 'cam' && cam.body && !cam.body.live.face) code = 0;   // out of the picture = not looking at anyone
        R.gaze.push([t, code]); R.gazeCount[code]++; R.gazeSamples++;
        R.gazeNow = code >= 1 && code <= 3 ? code : 0;
        if (code === 5) R.backSecs += 0.1;
        // holds: head steady within ~6 degrees for 1.5 s while on the audience
        if (R.gazeNow) {
          if (!R.hold.dir || R.hold.dir.angleTo(d) > 0.1) { R.hold.dir = d.clone(); R.hold.since = t; R.hold.counted = false; }
          else if (!R.hold.counted && t - R.hold.since >= 1.5) { R.holds++; R.hold.counted = true; }
        } else R.hold.dir = null;
        if (session) trackBody();
        if (R.beacon != null) tickBeacon(d, 0.1);
      }
      // scrolling teleprompter follows your voice
      if (S.prompter === 'scroll' && live.speaking) {
        R.scroll = Math.min(scriptWords().length, R.scroll + Math.max(1.6, (live.wpm || 140) / 60) * dt);
        if (Math.floor(R.scroll * 2) !== R.lastScrollDraw) { R.lastScrollDraw = Math.floor(R.scroll * 2); if (onScreen()) drawScrollCue(); }
      }
      // live quality (feeds the crowd) + coach, twice a second
      if (t - R.coachAt >= 0.5) { R.coachAt = t; coach(live, t); }
      tickWrong(t, live, dt);
      if (cards[R.card] && cards[R.card].inside && state === 'talk') { if (R.insideAt == null || R.insideCard !== R.card) { R.insideAt = t; R.insideCard = R.card; } else if (t - R.insideAt > 20 && S.coach !== 'off') nudge('Inside joke: bring the others back in', false, 'inside' + R.card); }
      if (t - R.draftAt >= (session ? 60 : t < 180 ? 8 : 30)) { R.draftAt = t; keepDraft(false); }
      // the clock: the talk against its target, or this answer
      var ans = state === 'qa' && R.qa ? t - R.qa.t0 : null;
      if (ans != null) {
        $('[data-clock]').textContent = MB.fmtSecs(ans); $('[data-clock]').className = 'st-clock' + (ans > 120 ? ' warn' : '');
        var at = $('[data-anst]'); if (at && at.textContent !== MB.fmtSecs(ans)) at.textContent = MB.fmtSecs(ans);
      }
      if (ans == null) $('[data-clock]').textContent = R.target ? (t > R.target ? '+' : '') + MB.fmtSecs(Math.abs(R.target - t)) : MB.fmtSecs(t);
      if (ans == null) $('[data-clock]').className = 'st-clock' + (R.target && t > R.target ? ' over' : R.target && R.target - t < 60 ? ' warn' : '');
      if (state === 'talk' && R.target && !R.chimed && t >= R.target) { R.chimed = true; audio.chime(true); if (S.coach !== 'off') nudge('Time! Land your last line', false, 'time'); }
      if (drill && (drill.impromptu || drill.key === 'elevator') && t >= R.target + (drill.key === 'elevator' ? 5 : 3) && state === 'talk') endTalk();
      if (state === 'qa' && R.qa) R.answerSecs += dt;
    }
    function coach(live, t) {
      var recentF = R.fillerTimes.filter(function (x) { return x > (voice ? voice.t : 0) - 60; }).length;
      var gs = R.gaze.slice(-100), onAud = gs.filter(function (g) { return g[1] >= 1 && g[1] <= 3; }).length / Math.max(1, gs.length);
      var w = live.wpm, talkingLong = t > 6;
      var pace = !talkingLong || !w ? 0.7 : w >= 125 && w <= 170 ? 1 : w < 125 ? Math.max(0.2, 1 - (125 - w) / 60) : Math.max(0.2, 1 - (w - 170) / 60);
      var mel = live.pitchVar >= 2 ? 1 : live.pitchVar >= 1.2 ? 0.75 : 0.5;
      var vol = live.speaking ? (live.snr >= 18 ? 1 : live.snr >= 12 ? 0.75 : 0.45) : (R.lastVol || 0.8);
      if (live.speaking) R.lastVol = vol;
      var q = 0.28 * pace + 0.24 * mel + 0.2 * vol + 0.28 * onAud - 0.06 * Math.max(0, recentF - 1);
      if (live.silence > 4) q -= 0.2;
      var B = mode === 'cam' && cam.body && !cam.err ? cam.body.live : null;   // the camera: a warm face and open hands win a crowd too
      if (B && B.face) q += (B.smileAgo < 20 ? 0.04 : -0.02) + (B.pose && B.gestAgo < 15 ? 0.03 : 0);
      R.q = Math.max(0, Math.min(1, R.q * 0.7 + q * 0.3)); R.qs.push(R.q);
      R.lights = { pace: !talkingLong || !w ? '' : pace >= 0.95 ? 'g' : pace >= 0.6 ? 'a' : 'r', vol: !live.speaking ? (R.lights && R.lights.vol) || '' : vol >= 1 ? 'g' : vol >= 0.75 ? 'a' : 'r',
        fill: recentF === 0 ? 'g' : recentF <= 2 ? 'a' : 'r', eyes: mode === 'flat' && R.gazeSamples < 30 ? '' : onAud >= 0.65 ? 'g' : onAud >= 0.4 ? 'a' : 'r' };
      if (B) {
        R.lights.smile = !B.face ? '' : B.smiling || (B.lastSmile != null && B.smileAgo < 20) ? 'g' : B.smileAgo < 25 ? '' : B.smileAgo < 45 ? 'a' : 'r';
        R.lights.hands = !B.pose ? '' : B.gest || B.gestAgo < 12 ? 'g' : B.gestAgo < 30 ? 'a' : 'r';
        R.lights.stand = !B.pose ? '' : B.touching ? 'r' : B.upright ? 'g' : B.slouchFor > 6 ? 'r' : 'a';
      }
      if (onScreen()) drawCoach(live, recentF, onAud);
      if (S.coach !== 'full' || !talkingLong) return;
      if (w > 178 && live.speaking) nudge('Slow down', false, 'fast');
      else if (w && w < 105 && live.speaking && t > 15) nudge('A little more energy', false, 'slow');
      else if (live.sincePause > 22) nudge('Breathe. Pause.', false, 'breath');
      else if (live.speaking && live.snr < 11) nudge('Louder: reach the back row', false, 'quiet');
      else if (t > 20 && live.pitchVar < 1.1 && live.speaking) nudge('Add some melody', false, 'mono');
      else if (onAud < 0.35 && t > 10) nudge(B ? 'Look into the camera: that\'s their eyes' : 'Look up at them', false, 'eyes');
      else if (B && B.touching) nudge('Hands away from your face', false, 'touch');
      else if (B && B.pose && B.slouchFor > 8) nudge('Stand tall, shoulders back', false, 'posture');
      else if (B && B.face && t > 30 && B.smileAgo > 45) nudge('Smile: they smile back', false, 'smile');
      else if (B && B.pose && t > 35 && B.gestAgo > 35) nudge('Let your hands talk too', false, 'hands');
      else {
        var cnt = [0, 0, 0, 0]; gs.forEach(function (g) { if (g[1] >= 1 && g[1] <= 3) cnt[g[1]]++; });
        if (t > 25 && R.gaze.length > 200) {
          var long = R.gaze.slice(-250), lc = [0, 0, 0, 0]; long.forEach(function (g) { if (g[1] >= 1 && g[1] <= 3) lc[g[1]]++; });
          if (lc[1] < 8) nudge('Look to the left side', false, 'left'); else if (lc[3] < 8) nudge('Look to the right side', false, 'right');
        }
      }
    }
    function drawCoach(live, recentF, onAud) {
      var box = $('[data-coach]'); if (box.hidden) return;
      var L = R.lights, dot = function (k) { return '<i class="' + (k || '') + '"></i>'; };
      var row = function (name, val, k) { return '<div class="st-brow"><span>' + name + '</span><b>' + esc(val) + '</b>' + dot(k) + '</div>'; };
      var w = Math.round(live.wpm || 0), pv = Math.min(100, Math.max(0, (w - 60) / 160 * 100));
      var pitchSvg = '';
      if (voice && (drill && drill.live === 'pitch' || S.coach === 'full')) {
        var pts = [], n = voice.F0.length, from = Math.max(0, n - 220);
        for (var i = from; i < n; i += 2) if (voice.F0[i] > 0) pts.push([(i - from) / 220 * 140, 30 - Math.max(-12, Math.min(12, 12 * Math.log2(voice.F0[i] / (voice.live.pitch || voice.F0[i] || 150)))) - 15]);
        pitchSvg = '<svg viewBox="0 0 140 34"><polyline fill="none" stroke="#ff6a5c" stroke-width="2" points="' + pts.map(function (p) { return p[0].toFixed(0) + ',' + p[1].toFixed(0); }).join(' ') + '"/></svg>';
      }
      box.innerHTML =
        '<div class="st-gauge">Pace<b>' + (w ? w + ' wpm' : '–') + dot(L.pace) + '</b><div class="bar"><span class="zone" style="left:' + ((125 - 60) / 160 * 100) + '%;width:' + (45 / 160 * 100) + '%"></span><i style="width:' + pv + '%"></i></div></div>' +
        '<div class="st-gauge">Volume<b>' + (live.speaking ? Math.round(live.snr) + ' dB' : '…') + dot(L.vol) + '</b><div class="bar"><i style="width:' + Math.round(live.level * 100) + '%"></i></div></div>' +
        '<div class="st-gauge">Um / uh<b>' + (voice ? voice.live.fillers : 0) + (transcript ? ' + ' + transcript.fillers : '') + dot(L.fill) + '</b></div>' +
        '<div class="st-gauge">Pauses<b>' + (voice ? voice.live.pauses : 0) + dot(voice && voice.live.sincePause > 20 ? 'a' : 'g') + '</b></div>' +
        (pitchSvg ? '<div class="st-gauge">Melody' + pitchSvg + '</div>' : '') +
        (mode === 'cam' && L.smile !== undefined ? '<div class="st-gauge st-body">Camera' +
          row('Eyes', L.eyes ? Math.round(onAud * 100) + '%' : '–', L.eyes) +
          row('Smile', L.smile === 'g' ? 'warm' : L.smile ? 'not lately' : '–', L.smile) +
          row('Hands', L.hands ? (L.hands === 'g' ? 'moving' : 'still') : '–', L.hands) +
          row('Posture', L.stand ? (L.stand === 'g' ? 'tall' : cam.body.live.touching ? 'face touch' : 'slumped') : '–', L.stand) + '</div>' : '') +
        (R.beacon != null || (drill && drill.beacons) ? '<div class="st-gauge">Lighthouse<b>' + R.beaconsHit + ' / ' + R.beacons + dot('g') + '</b></div>' : '');
    }
    function nudge(text, good, key) {
      var now = performance.now();
      if (R.nudgeAt[key] && now - R.nudgeAt[key] < (key === 'filler' ? 15000 : 9000)) return;
      if (R.lastNudge && now - R.lastNudge < 3500) return;
      R.nudgeAt[key] = now; R.lastNudge = now; R.nudgeText = text; R.nudgeAt0 = now;
      if (onScreen()) {
        var n = $('[data-nudge]');
        n.innerHTML = '<span class="' + (good ? 'good' : '') + '">' + esc(text) + '</span>';
        setTimeout(function () { if (alive && n.firstChild && R && R.nudgeText === text) n.innerHTML = ''; }, 3000);
      }
    }
    /* ---------------------------------------------------------------- things go wrong
       One mishap at a time, at a natural moment (in a breath, or on a new slide), never in the first seconds, never while
       you are already stuck, never in the last stretch. Then we only measure: how long until your next word. */
    var WRONG = {   // say: shown in words too. secs: how long it lasts. mute: seconds our own sound would spoil the measuring
      cough: { say: 'Somebody coughs', secs: 1.2, mute: 0.8 }, phone: { say: 'A phone is ringing', secs: 5, mute: 4.4 },
      late: { say: 'Somebody comes in late', secs: 5, mute: 0 }, leave: { say: 'Somebody gets up and leaves', secs: 5, mute: 0 },
      feedback: { say: 'The speakers hum', secs: 2, mute: 1.5 }, projector: { say: 'The projector has gone dark', secs: 14, mute: 0 },
      mic: { say: 'Your microphone cut out. Speak up', secs: 8, mute: 0 }
    };
    function firstWrong() { if (TEST && TEST.wrong) return TEST.wrong; var short = R.target && R.target <= 90; return S.trouble === 'mild' ? (short ? 18 : 30) + Math.random() * 15 : (short ? 12 : 20) + Math.random() * 12; }
    function nextWrong(t) { return TEST && TEST.wrong ? t + TEST.wrong : t + (S.trouble === 'mild' ? 60 + Math.random() * 30 : 28 + Math.random() * 22); }
    function tickWrong(t, live) {
      var W = R.wrong; if (!W) return;
      if (W.ev && t >= W.ev.end) endWrong();
      if (W.wait && !(voice && voice.muted)) {   // the first word after it
        if (live.speaking && t >= W.wait.from) { var s = Math.max(0, t - W.wait.from - (W.wait.was ? 0.1 : 0)); wentOn(s); }
        else if (t - W.wait.from > 15) W.wait = null;   // no words for 15 seconds: the report says only that
      }
      if (!W.on || state !== 'talk' || W.ev || W.wait || t < W.next) return;
      if (S.trouble === 'mild' && W.n >= 3) return;
      if (R.target && t > R.target - Math.min(20, R.target * 0.2)) return;
      if (live.silence > 3 && !TEST) return;
      var late = t - W.next, breath = live.silence >= 0.35, turn = voice && t - (R.cardAt || -9) < 2.5;
      if (!TEST && !(breath || (deck && turn)) && late < 12) return;
      var kinds = S.distractions.filter(function (k) { return WRONG[k] && k !== W.last; });
      if (!kinds.length) kinds = S.distractions.filter(function (k) { return WRONG[k]; });
      if (!kinds.length) { W.next = 1e9; return; }   // only a late question is switched on: it comes at the end
      if (deck && turn && kinds.indexOf('projector') >= 0 && Math.random() < 0.5) kinds = ['projector'];
      goWrong(kinds[Math.floor(Math.random() * kinds.length)], t);
    }
    function wentOn(s) {
      var W = R.wrong, k = W.wait.k; W.wait = null;
      if (s <= 4) R.recovered++;
      if (voice) voice.mark('went', k + '|' + (Math.round(s * 10) / 10));
    }
    function goWrong(k, t) {
      var W = R.wrong, e = WRONG[k]; if (!e) return false;
      W.next = nextWrong(t);
      if (k === 'cough') { var p = venue.crowd.cough(); audio.cough(Math.max(-1, Math.min(1, p.x / 10))); }
      else if (k === 'phone') { venue.crowd.fuss(5); audio.phone(); }
      else if (k === 'feedback') audio.squeal();
      else if (k === 'late' || k === 'leave') { if (!venue.crowd.walk(k === 'leave')) return false; }
      else if (k === 'projector') { R.dark = true; screenPower(); }
      var talking = voice && voice.live.speaking;
      W.n++; W.last = k; W.say = e.say; W.ev = { k: k, end: t + (TEST && TEST.wrong ? Math.min(3, e.secs) : e.secs) };
      R.distractions++;
      if (voice) {
        voice.mark('distract', k);
        if (e.mute) { voice.muted = true; W.muteT = setTimeout(function () { if (voice && !(R && R.speaking)) voice.muted = false; }, e.mute * 1000); }
      }
      W.wait = { k: k, from: t + e.mute, was: talking };
      var b = $('[data-trouble]'); if (b) b.innerHTML = onScreen() ? '<span>' + UI.icon('info') + esc(e.say) + '</span>' : '';
      drawMonitor(true);
      return true;
    }
    function endWrong() {
      var W = R && R.wrong; if (!W || !W.ev) return;
      if (W.ev.k === 'projector') { R.dark = false; screenPower(); }
      W.ev = null; W.say = '';
      var b = $('[data-trouble]'); if (b) b.innerHTML = '';
    }
    /* stop at once, for the rest of this run: sounds end, the screen comes back, nothing more happens */
    function calmRoom(quiet) {
      if (!R || !R.wrong || !R.wrong.on) return;
      R.wrong.on = false; audio.hush(); clearTimeout(R.wrong.muteT);
      if (voice && !R.speaking) voice.muted = false;
      endWrong(); R.wrong.wait = null;
      $('[data-calm]').hidden = true;
      if (!quiet) UI.toast('The room is calm for the rest of this run.');
    }

    /* ---------------------------------------------------------------- lighthouse beacons */
    function nextBeacon() {
      var side = R.beacons % 3, cand = venue.people.map(function (p, i) { return i; }).filter(function (i) {
        var p = venue.people[i]; return !p.hidden && p.sec === [1, 3, 2][side] && p.dist < 24;
      });
      var i = cand.length ? cand[Math.floor(Math.random() * cand.length)] : venue.crowd.pick(20);
      R.beacon = { i: i, held: 0, age: 0 }; R.beacons++;
      venue.crowd.light(i);
    }
    function tickBeacon(d, dt) {
      var b = R.beacon; if (!b) return;
      b.age += dt;
      var hp = venue.crowd.headPos(b.i, tmpV2), eye = headPos();
      var to = hp.sub(eye).normalize();
      if (to.angleTo(d) < 0.13) b.held += dt; else b.held = Math.max(0, b.held - dt * 0.5);
      if (b.held >= 2.2) { R.beaconsHit++; audio.chime(true); R.beacon = null; venue.crowd.light(-1); setTimeout(function () { if (alive && R && state === 'talk') nextBeacon(); }, 1200); }
      else if (b.age > 10) { R.beacon = null; venue.crowd.light(-1); setTimeout(function () { if (alive && R && state === 'talk') nextBeacon(); }, 600); }
    }

    /* ---------------------------------------------------------------- Q&A */
    function myQuestions() { return (!drill && talk && talk.questions) ? talk.questions.filter(function (q) { return q && q.trim(); }) : []; }
    function lateOne() { return !defence && S.trouble !== 'off' && R && R.wrong && R.wrong.on && S.distractions.indexOf('question') >= 0; }
    function questionSet() {
      if (defence) return defence.questions.map(function (q) { return q.q; });
      var mine = myQuestions().slice(), pick = [];
      while (pick.length < (mine.length > 3 ? 5 : 3) && mine.length) pick.push(mine.splice(Math.floor(Math.random() * mine.length), 1)[0]);
      if (pick.length >= 3) return pick;
      var key = S.venue === 'interview' ? 'interview' : S.venue === 'boardroom' ? 'boardroom' : S.venue === 'townhall' ? 'townhall' : 'general';
      var list = (C.questions[key] || []).concat(key === 'general' ? [] : C.questions.general.slice(0, 4)), out = [];
      while (pick.length + out.length < 3 && list.length) out.push(list.splice(Math.floor(Math.random() * list.length), 1)[0]);
      return pick.concat(out);
    }
    /* a shape for the answer, chosen from the words of the question (a rule of thumb, not a script) */
    function answerHint(q) {
      if (/tell (me|us) about (a|the|your) (time|moment|project|situation)|example of|describe a/i.test(q)) return 'A story: the situation, what you had to do, what you did, how it ended.';
      if (/weakness|fail|mistake|wrong|risk|worr|regret/i.test(q)) return 'Name it plainly first. Then what you changed, or would do.';
      if (/how much|how many|cost|budget|price|number|percent|revenue|how long/i.test(q)) return 'The number first, then what it rests on. Not sure? Say when you will know.';
      if (/^why|why (should|do|did|are|is)|what makes/i.test(q)) return 'Your answer in one sentence, then one reason, then one example.';
      return 'Point, reason, example, and the point again.';
    }
    function startQA() {
      state = 'qa';
      if (R.talkEnd == null) R.talkEnd = R.t;
      R.dark = false; R.blank = false; screenPower(); endWrong();
      R.qa = { list: S.qa || defence || (drill && drill.qa) ? questionSet() : [], i: -1, late: -1 };
      if (lateOne()) { var lq = C.questions.late || []; if (lq.length) { R.qa.late = R.qa.list.length; R.qa.list.push(lq[Math.floor(Math.random() * lq.length)]); } }
      R.allCards = cards; cards = []; $('[data-cue]').hidden = !onScreen();
      nextQuestion();
    }
    function nextQuestion() {
      R.qa.i++;
      if (R.qa.i >= R.qa.list.length) { venue.crowd.ask(-1); return finish(); }
      R.questions++;
      var q = R.qa.list[R.qa.i], who = venue.crowd.pick(S.venue === 'arena' ? 30 : 16), D = defence && defence.questions[R.qa.i], isLate = R.qa.i === R.qa.late;
      if (D) { var row = venue.people.map(function (p, i) { return i; }).sort(function (a, b) { return venue.people[a].x - venue.people[b].x; }); who = row[D.who % row.length]; }
      venue.crowd.ask(who);
      if (!deck) venue.setSlide(defence ? 'Examiner ' + (D.who + 1) : 'Q&A', '');
      if (isLate && voice) { R.distractions++; voice.mark('distract', 'question'); }
      R.qa.t0 = voice ? voice.now() : R.t;
      if (voice) voice.mark('q', D ? 'Examiner ' + (D.who + 1) + ': ' + D.about : q.slice(0, 80));   // a thesis question quotes your abstract, so only its subject leaves this device
      var box = $('[data-cuecard]');
      if (box) box.innerHTML = '<div class="n"><span><i></i>' + (isLate ? 'One more, sorry' : D ? 'Examiner ' + (D.who + 1) + ' · ' + (R.qa.i + 1) + ' of ' + R.qa.list.length : 'Question ' + (R.qa.i + 1) + ' of ' + (R.qa.late >= 0 ? R.qa.list.length - 1 : R.qa.list.length)) + '</span><span><b data-anst>0:00</b> · 30 s to 2 min is plenty</span></div><div class="tx">“' + esc(q) + '”</div><div class="st-shape">' + (D ? esc(D.hint) + (D.from ? '<details><summary>' + (defence.lang === 'fr' ? 'La phrase d’où elle vient' : 'The sentence it comes from') + '</summary>“' + esc(D.from) + '”</details>' : '') : esc(answerHint(q))) + '</div><div class="next">Press → when you\'ve answered</div>';
      drawHandCard(); drawMonitor(true);
      if (box) box.className = 'st-cuecard';
      speak(q, D);
    }
    function speak(text, D) {
      if (!window.speechSynthesis || TEST) return;
      try {
        var u = new SpeechSynthesisUtterance(text);
        var lang = D && defence.lang === 'fr' ? 'fr' : 'en', vs = speechSynthesis.getVoices().filter(function (v) { return v.lang.toLowerCase().indexOf(lang) === 0 && v.localService !== false; });
        if (!vs.length) vs = speechSynthesis.getVoices().filter(function (v) { return v.lang.toLowerCase().indexOf(lang) === 0; });
        if (D && !vs.length) return;   // no voice for this language: the question is on the card and the monitor
        if (D && vs.some(function (v) { return v.localService === false; })) return;   // an online voice would send your words away
        if (vs.length) u.voice = vs[D ? D.who % vs.length : Math.floor(Math.random() * vs.length)];
        u.lang = u.voice ? u.voice.lang : lang; u.rate = 1; u.pitch = D ? [0.85, 1.1, 0.97][D.who] : 0.9 + Math.random() * 0.3;
        if (voice) voice.muted = true;
        if (R) R.speaking = true;
        u.onend = u.onerror = function () { if (R) R.speaking = false; setTimeout(function () { if (voice) voice.muted = false; }, 300); };
        speechSynthesis.cancel(); speechSynthesis.speak(u);
      } catch (e) { if (voice) voice.muted = false; }
    }

    /* ---------------------------------------------------------------- body (VR): gestures + sway */
    function trackBody() {
      var h = headPos();
      if (R.sway.last) { var dx = h.x - R.sway.last.x, dz = h.z - R.sway.last.z; R.sway.dist += Math.sqrt(dx * dx + dz * dz); R.sway.secs += 0.1; }
      R.sway.last = { x: h.x, z: h.z };
      var active = false, any = false;
      grips.forEach(function (g) {
        if (!g.grip.visible) return;
        any = true;
        g.grip.getWorldPosition(tmpV);
        var sp = g.prev ? tmpV.distanceTo(g.prev) / 0.1 : 0;
        g.prev = (g.prev || new T.Vector3()).copy(tmpV);
        if (tmpV.y > h.y - 0.72 && sp > 0.12) active = true;
      });
      if (any) { R.hands.samples++; if (active) R.hands.active++; }
    }

    /* ---------------------------------------------------------------- ending */
    function endTalk() {
      if (state !== 'talk') return;
      if (R.talkEnd == null) R.talkEnd = R.t;
      if ((S.qa || defence || (drill && drill.qa) || lateOne()) && !(R.qa)) { audio.applause(0.35, 2); venue.crowd.applaud(0.35, false); setTimeout(function () { if (alive && R) { venue.crowd.calm(); startQA(); } }, 2200); state = 'between'; return; }
      finish();
    }
    function finish() {
      if (state === 'outro' || state === 'saving' || state === 'results') return;
      if (held) release();
      calmRoom(true); $('[data-calm]').hidden = true; look.back = false;
      state = 'outro';
      var avgQ = R.qs.length ? MB.mean(R.qs.slice(-60)) : 0.6;
      if (voice) voice.muted = true;
      if (transcript) transcript.stop();
      var stopRec = new Promise(function (res) {
        var rec = recorder, whole = function () { res(chunks.length ? new Blob(chunks, { type: rec.mimeType || 'audio/webm' }) : null); };
        if (!rec) return res(null);
        if (rec.state === 'inactive') return whole();   // it stopped by itself: keep what it had
        rec.onstop = whole;
        setTimeout(whole, 4000);   // a recorder that never answers must not hold up the report
        try { rec.stop(); } catch (e) { whole(); }
      });
      if (S.applause) { audio.applause(Math.min(1, 0.35 + avgQ * 0.8), avgQ > 0.72 ? 6 : 4); venue.crowd.applaud(Math.min(1, 0.3 + avgQ), avgQ > 0.72); }
      $('[data-cue]').hidden = true; $('[data-coach]').hidden = true; $('[data-nudge]').innerHTML = '';
      $('[data-center]').innerHTML = '<div><div class="big">' + (avgQ > 0.72 ? 'Standing ovation!' : avgQ > 0.5 ? 'Thank you!' : 'Thank you.') + '</div><div class="sub">Counting the claps and crunching your numbers…</div></div>';
      var payload = buildPayload(), mine = draft, words = transcript ? transcript.parts : null;
      if (mine) payload.run = mine.id;
      var kept = keepDraft(true);
      setTimeout(function () {
        if (!alive) return;
        state = 'saving';
        stopRec.then(function (blob) {
          tape = blob;
          return Promise.resolve(kept).then(function (ok) { sendRun(payload, mine, words, ok); });
        });
      }, TEST ? 400 : (S.applause ? 2600 : 900));
    }
    /* save (or score) the run; when that fails nothing is thrown away and the same run can be sent again */
    function sendRun(payload, mine, words, kept) {
      state = 'saving'; unsaved = true;
      return (ctx.me ? UI.api('save_session', payload) : UI.api('score_preview', payload)).then(function (res) { unsaved = false; showResults(res, payload, mine, words); }, function (e) {
        if (!alive) return;
        state = 'results';
        $('[data-center]').innerHTML = ''; $('[data-hud]').hidden = true; $('[data-look]').hidden = true; selfView(false);
        panel.hidden = false;
        var final = !!e.expected && /too short/i.test(e.message || '');
        if (final) { unsaved = false; if (mine) MB.Drafts.drop(mine.id); }
        panel.innerHTML = '<div class="st-card"><h1>' + (final ? 'Too short to save' : 'Not saved yet, but nothing is lost') + '</h1><div class="st-error">' + esc(e.message) + '</div>' +
          (final ? '' : '<p>' + (kept ? 'Your ' + MB.fmtSecs(payload.metrics.secs) + ' run is kept on this device. Try again now, or later: ' + (ctx.me ? 'Backstage' : 'the stage') + ' will offer it.' : 'This browser could not keep a copy, so please stay on this page and try again.') + '</p>') +
          '<div class="st-actions"><button class="st-btn ghost" data-leave>Leave</button>' + (tape && !final ? '<button class="st-btn" data-savetape>' + UI.icon('down') + 'Download the recording</button>' : '') +
          '<button class="st-btn' + (final ? ' red' : '') + '" data-again>Go again</button>' + (final ? '' : '<button class="st-btn red big" data-resend>' + UI.icon('refresh') + 'Try again</button>') + '</div></div>';
        var rs = panel.querySelector('[data-resend]');
        if (rs) rs.onclick = function () { rs.disabled = true; sendRun(payload, mine, words, kept); };
      });
    }
    function downloadTape() {
      if (!tape) return;
      MB.download(tape, (saved ? saved.payload.title : 'recording') + (/^video/.test(tape.type) ? '-video' : ''));
      unsaved = false;
    }
    function buildPayload() {
      var tot = Math.max(1, R.gazeSamples), aud = R.gazeCount[1] + R.gazeCount[2] + R.gazeCount[3];
      var extra = { target_secs: R.target || 0, cards: cards.length, distractions: R.distractions, recovered: R.recovered, questions: R.questions, answer_secs: R.answerSecs, talk_secs: R.talkEnd == null ? R.t : R.talkEnd,
        tracked_gaze: mode !== 'flat' || R.gazeSamples > 50, gaze_aud: aud / tot, gaze_l: R.gazeCount[1] / Math.max(1, aud), gaze_c: R.gazeCount[2] / Math.max(1, aud),
        gaze_r: R.gazeCount[3] / Math.max(1, aud), gaze_down: R.gazeCount[4] / tot, gaze_back: R.backSecs, holds_pm: R.holds / Math.max(0.2, R.t / 60) };
      if (mode === 'flat') {   // on a flat screen the mouse is your head: only count eyes if you actually looked around
        var moved = R.gaze.some(function (g) { return g[1] !== R.gaze[0][1]; });
        if (!moved) extra.tracked_gaze = false;
      }
      if (mode === 'cam' && cam.body) {   // the camera: eye contact only counts when it saw your face, plus face + body numbers
        var body = cam.body.summary();
        extra.tracked_gaze = !!body.tracked_face && R.gazeSamples > 50;
        Object.assign(extra, body);
      }
      if (R.hands.samples > 30) { extra.tracked_hands = true; extra.gest_share = R.hands.active / R.hands.samples; extra.sway = R.sway.secs ? R.sway.dist / R.sway.secs : 0; }
      if (deck) extra.slides = deck.pages;
      if (R.beacons) { extra.beacons = R.beacons; extra.beacons_hit = R.beaconsHit; }
      if (transcript) { extra.transcript = true; extra.words = transcript.words; extra.word_fillers = transcript.fillers; extra.filler_words = transcript.byWord; }
      var metrics = voice ? voice.summary(extra) : Object.assign({ secs: R.t }, extra);
      var tl = voice ? voice.timeline(R.gaze.map(function (g) { return [g[0], g[1]]; })) : { step: 1, events: [] };
      var ins = []; (R.allCards || cards).forEach(function (c, i) { if (c.inside) ins.push(i); });
      if (ins.length) tl.inside = ins;
      return { kind: drill ? 'drill' : ref === 'sample' ? 'sample' : ref === 'free' || defence ? 'impromptu' : 'talk', drill: drill ? drill.key : null,
        talk_id: drill || isPublic ? null : talk.id, title: drill ? drill.name + (R.topic ? ': ' + R.topic : '') : talk.title, venue: S.venue, crowd: crowdCount(), mood: S.mood,
        mode: mode, nerves_before: nervesBefore, nerves_after: nervesAfter, metrics: metrics, timeline: tl, ladder: info.ladder ? info.ladder.n : null };
    }

    /* ---------------------------------------------------------------- results */
    var saved = null;
    function showResults(res, payload, mine, words) {
      if (!alive) { if (mine && res.id) { MB.Drafts.drop(mine.id); if (tape) MB.Tapes.put(res.id, tape, { title: payload.title, when: Date.now() }, words); } return; }
      state = 'results';
      houseMusic('results');
      saved = { res: res, payload: payload };
      var sc = res.score, id = res.id || null;
      var meta = { title: payload.title, when: Date.now(), run: mine ? mine.id : null, set: payload.talk_id || payload.drill || payload.title };
      var stored = tape || (words && words.length) ? MB.Tapes.put(id || 'guest', tape, meta, words) : (id ? Promise.resolve({ ok: true }) : MB.Tapes.del('guest').then(function () { return { ok: true }; }));
      stored.then(function (r) {
        if (mine) {   // the run is safe now; a visitor's numbers stay, so an account made afterwards can still have them
          MB.Drafts.drop(mine.id).then(function () { if (!id && payload.metrics.secs >= 10) MB.Drafts.save(Object.assign({}, mine, { payload: payload, done: true })).catch(function () {}); });
        }
        if (!r.ok && tape && alive) {
          unsaved = true;
          var box = panel.querySelector('[data-tapelost]');
          if (box) box.innerHTML = '<div class="st-error"><b>The recording could not be kept.</b> ' + (r.full ? 'This browser\'s storage is full.' : 'This browser would not store it.') + ' Your scores are safe. Download the recording now, or it goes when you leave this page.<br><button class="st-btn" data-savetape style="margin-top:10px">' + UI.icon('down') + 'Download the recording</button></div>';
        }
      });
      if (!id) { try { sessionStorage.setItem('mb.guestReport', JSON.stringify({ score: sc, timeline: res.timeline, moments: res.moments, answers: res.answers, went: res.went, cards: res.cards, payload: { title: payload.title, venue: payload.venue, crowd: payload.crowd, mode: payload.mode, metrics: payload.metrics, kind: payload.kind, drill: payload.drill } })); } catch (e) { UI.toast('This browser is blocking storage, so the full report can\'t open. Your score is below.', 'error'); } }
      $('[data-center]').innerHTML = ''; $('[data-hud]').hidden = true; $('[data-look]').hidden = true; selfView(false);
      if (session) { vrResults(sc); }
      drawFlatResults(sc, res, id);
      if (venue) { venue.crowd.calm(); venue.crowd.state = 'idle'; }
    }
    /* the few seconds worth hearing again; a click plays them from the recording just made */
    function momentsHtml(res) {
      var list = (res.moments && res.moments.list) || [];
      if (!list.length) return '';
      return '<h3>' + (tape ? 'Hear these seconds again' : 'The seconds to look at') + '</h3><div class="st-moments">' + list.map(function (m) {
        return '<div class="st-moment' + (m.good ? ' good' : '') + '">' + (tape ? '<button class="st-btn" data-hear="' + m.t + '" data-to="' + m.end + '" aria-label="Play from ' + MB.fmtSecs(m.t) + '">' + UI.icon('play') + MB.fmtSecs(m.t) + '</button>' : '<b class="st-mt">' + MB.fmtSecs(m.t) + '</b>') +
          '<div><b>' + esc(m.title) + '</b><span>' + esc(m['try']) + '</span></div></div>';
      }).join('') + '</div>';
    }
    function drawFlatResults(sc, res, id) {
      panel.hidden = false;
      var badges = (res.new_badges || []).map(function (b) { return '<span class="st-chip badge">★ ' + esc(b.name) + '</span>'; }).join('');
      var strengths = (sc.strengths || []).map(function (s) { return '<span class="st-chip good">' + esc(s.label) + ' ' + s.score + '</span>'; }).join('');
      var noScore = sc.confidence == null;
      panel.innerHTML = '<div class="st-card"><div class="st-tag"><i></i>' + (noScore ? 'Done' : 'Stage Confidence') + '</div>' +
        '<div class="st-res">' + (noScore ? '<div style="font-size:4rem">🫁</div>' : MB.ring(sc.confidence, 150, sc.band ? sc.band.name : '')) + '<div>' +
        '<h1>' + (noScore ? (drill && drill.breathing ? 'Nicely breathed.' : 'Too short to score') : esc(sc.band.name)) + '</h1>' +
        '<p>' + (noScore ? (drill && drill.breathing ? 'Notice how you feel now, before you do anything else.' : 'Speak for at least ten seconds so we can hear your voice properly.') : esc(sc.band.line)) +
        (sc.facts && sc.facts.wpm ? ' ' + sc.facts.wpm + ' words a minute, ' + sc.facts.fillers_pm + ' hesitations a minute.' : '') + '</p>' +
        '<div class="st-chips">' + strengths + badges + (res.xp_gained ? '<span class="st-chip">+' + res.xp_gained + ' XP</span>' : '') +
        (res.level_up ? '<span class="st-chip badge">Level up: ' + esc(res.level.name) + '</span>' : '') + (res.streak > 1 ? '<span class="st-chip">🔥 ' + res.streak + '-day streak</span>' : '') + '</div></div></div>' +
        ((sc.tips || []).length ? '<div class="st-tips">' + sc.tips.map(function (t) { return '<div class="st-tip"><b>' + esc(t.label) + ' · ' + t.score + '</b>' + esc(t.text) + '</div>'; }).join('') + '</div>' : '') +
        momentsHtml(res) + '<div data-tapelost></div>' +
        '<h3>How do you feel now?</h3><div class="st-nerves" data-nerves="after">' + [1, 2, 3, 4, 5].map(function (n) {
          return '<button data-n="' + n + '" class="' + (nervesAfter === n ? 'on' : '') + '"><span>' + NERVE_FACES[n] + '</span>' + esc(C.nerves[n]) + '</button>';
        }).join('') + '</div>' + (info.ladder && id ? '<p class="st-hint">On the ladder: tap “' + esc(C.nerves[2]) + '” or calmer to climb this rung (or come back for a second run).</p>' : '') + (nervesBefore ? '<p class="st-hint">Before: ' + NERVE_FACES[nervesBefore] + ' ' + esc(C.nerves[nervesBefore]) + '</p>' : '') +
        (id ? '<h3>One line for next time</h3><textarea data-reflect maxlength="1000" placeholder="What went well? One thing to change?"></textarea>' : '') +
        '<div class="st-actions"><button class="st-btn ghost" data-leave>' + UI.icon('back') + (info.ladder ? 'The ladder' : 'Leave') + '</button><button class="st-btn" data-again>' + UI.icon('refresh') + 'Go again</button>' +
        (noScore && drill && drill.breathing ? '' : '<button class="st-btn red big" data-report>' + UI.icon('chart') + 'Full report</button>') + '</div>' +
        (!ctx.me ? '<p class="st-hint" style="text-align:right;margin-top:10px">This was a preview. <a href="#auth/signup" data-go="auth/signup" style="color:#ff6a5c">Create a free account</a> and this run comes with you.</p>' : '') + '</div>';
    }
    /* the note and "how do you feel now" (which climbs ladder rungs) are real data: say when they weren't saved */
    function reflectFailed(e) { UI.toast('Your note and feelings were not saved: ' + (e && e.message || 'please try again.'), 'error'); }
    function saveReflection() {
      if (!saved || !saved.res.id) return Promise.resolve();
      var ta = panel.querySelector('[data-reflect]'), text = ta ? ta.value : '';
      if (!text && !nervesAfter) return Promise.resolve();
      return UI.apiQuiet('set_reflection', saved.res.id, text, nervesAfter).catch(reflectFailed);
    }

    /* ---------------------------------------------------------------- box breathing */
    var B = null;
    function startBreathe(thenTalk) {
      state = 'breathe';
      houseMusic(null);
      panel.hidden = true;
      audio.init(); audio.murmur(0, 0.5);
      venue.crowd.state = 'idle';
      B = { t: 0, phase: -1, then: !!thenTalk, total: thenTalk ? 64 : (drill ? drill.minutes * 60 : 120) };
      if (TEST) B.total = 3;
      $('[data-center]').innerHTML = '<div><div class="st-breath" data-ring>…</div><div class="big" data-bword>Breathe</div><div class="sub" data-bsub>Follow the circle. In through the nose, out through the mouth.</div></div>';
      $('[data-hud]').hidden = !onScreen(); $('[data-ttl]').textContent = 'Box breathing';
      R = null;
    }
    function tickBreathe(dt) {
      B.t += dt;
      var ph = Math.floor(B.t / 4) % 4, left = 4 - Math.floor(B.t % 4);
      var words = ['Breathe in', 'Hold', 'Breathe out', 'Hold'];
      if (ph !== B.phase) {
        B.phase = ph;
        var ring = $('[data-ring]'); if (ring) ring.classList.toggle('big', ph === 0 || ph === 1);
        var bw = $('[data-bword]'); if (bw) bw.textContent = words[ph];
        venue.setSlide(words[ph], 'Box breathing · ' + MB.fmtSecs(B.total - B.t) + ' left');
        if (ph === 0) audio.chime(false);
      }
      var r2 = $('[data-ring]'); if (r2) r2.textContent = left;
      $('[data-clock]').textContent = MB.fmtSecs(Math.max(0, B.total - B.t));
      if (B.t >= B.total) {
        $('[data-center]').innerHTML = '';
        if (B.then) { B = null; walkOn(); return; }
        state = 'outro';
        var payload = { kind: 'drill', drill: drill.key, title: drill.name, venue: S.venue, crowd: 1, mood: S.mood, mode: mode, nerves_before: nervesBefore, nerves_after: null,
          metrics: { secs: B.t }, timeline: { step: 1, events: [] } };
        B = null;
        draft = null; sendRun(payload, null, null, false);
      }
    }

    /* ---------------------------------------------------------------- VR */
    var grips = [], handGrip = null, vrp = { mesh: null, buttons: [], hover: null, waitHead: 0, waited: 0, redo: null }, ray = null, lasers = [];
    function setupXRControllers() {
      if (grips.length) return;
      for (var i = 0; i < 2; i++) (function (i) {
        var grip = renderer.xr.getControllerGrip(i); scene.add(grip);
        var g = { grip: grip, hand: null, source: null, prev: null, mesh: null };
        var pad = new T.Mesh(new T.BoxGeometry(0.04, 0.03, 0.11), new T.MeshLambertMaterial({ color: '#2a2a30' })); grip.add(pad);
        grip.addEventListener('connected', function (e) {
          g.source = e.data; g.hand = e.data.handedness;
          if (g.hand === 'left') { handGrip = grip; venue.card.mesh.position.set(0.02, 0.09, -0.04); venue.card.mesh.rotation.set(-0.95, 0, 0); grip.add(venue.card.mesh); drawHandCard(); }
        });
        grip.addEventListener('disconnected', function () { if (grip === handGrip) { grip.remove(venue.card.mesh); handGrip = null; } g.source = null; });
        var ctl = renderer.xr.getController(i); scene.add(ctl);
        var lg = new T.BufferGeometry().setFromPoints([new T.Vector3(0, 0, 0), new T.Vector3(0, 0, -3)]);
        var laser = new T.Line(lg, new T.LineBasicMaterial({ color: '#ff6a5c' })); laser.visible = false; ctl.add(laser); lasers.push(laser);
        ctl.addEventListener('select', function () { vrSelect(ctl); });
        g.ctl = ctl;
        grips.push(g);
      })(i);
    }
    var pads = {};
    function xrInput(dt) {
      if (!session) return;
      var srcs = session.inputSources || [];
      for (var k = 0; k < srcs.length; k++) {
        var s = srcs[k], gp = s.gamepad; if (!gp) continue;
        var h = s.handedness, p = pads[h] || (pads[h] = { a: false, b: false, flick: 0, hold: 0 });
        var a = gp.buttons[4] && gp.buttons[4].pressed, b = gp.buttons[5] && gp.buttons[5].pressed;
        var ax = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0] || 0, ay = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1] || 0;
        if (state === 'talk' || state === 'qa') {
          if (a && !p.a) nextCard();
          if (b && !p.b && state === 'talk') prevCard();
          if (b) { p.hold += dt; R.endHold = p.hold; if (p.hold > 1.5) { p.hold = 0; R.endHold = 0; if (state === 'qa') finish(); else endTalk(); } } else if (p.hold) { p.hold = 0; R.endHold = 0; }
          if (Math.abs(ax) > 0.75 && !p.flick) { p.flick = 1; if (ax > 0) nextCard(); else prevCard(); }
          if (Math.abs(ax) < 0.3) p.flick = 0;
          if (S.prompter === 'scroll' && Math.abs(ay) > 0.3 && R) R.scroll = Math.max(0, Math.min(scriptWords().length, R.scroll - ay * dt * 6));
        } else if (vrp.mesh && a && !p.a) { var act = vrp.buttons.filter(function (x) { return x.primary; })[0]; if (act) act.action(); }
        p.a = a; p.b = b;
      }
    }
    function enterXR(kind) {
      audio.init();
      var init = { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] };
      navigator.xr.requestSession(kind === 'ar' ? 'immersive-ar' : 'immersive-vr', init).then(function (s) {
        if (!alive) { s.end(); return; }
        session = s;
        setupXRControllers();
        renderer.xr.setSession(s).then(function () {
          mode = kind; buildVenue();
          panel.hidden = false;
          panel.innerHTML = '<div class="st-card"><div class="st-tag"><i></i>In the headset</div><h1>You\'re on stage</h1><p>Take the headset off or press the menu button to come back here.</p></div>';
          camera.position.set(0, -5, 0); camera.updateMatrixWorld(true);
          vrp.waited = 0; vrp.waitHead = 3; vrp.redo = vrReady;
        });
        s.addEventListener('end', onXREnd);
      }, function (e) { UI.toast('Couldn\'t start VR: ' + (e && e.message || 'the headset said no'), 'error'); });
    }
    function onXREnd() {
      session = null; vrp.waitHead = 0; vrClear();
      if (!alive) return;
      var was = mode; mode = 'flat';
      buildVenue(); resize();
      if (state === 'talk' || state === 'qa') { mode = was; finish(); return; }
      if (state === 'results' && saved) { drawFlatResults(saved.res.score, saved.res, saved.res.id); return; }
      if (state !== 'results') showMic();
    }
    function waitForHead() {
      if (!vrp.waitHead) return;
      vrp.waited++;
      if (renderer.xr.isPresenting && headPos().y > 0.3) vrp.waitHead--;
      if (vrp.waitHead <= 0 || vrp.waited > 90) { vrp.waitHead = 0; if (vrp.redo) vrp.redo(); }
    }
    function vrClear() { if (vrp.mesh) { scene.remove(vrp.mesh); vrp.mesh.geometry.dispose(); vrp.mesh.material.map.dispose(); vrp.mesh.material.dispose(); vrp.mesh = null; } vrp.buttons = []; lasers.forEach(function (l) { l.visible = false; }); }
    /* a floating panel in front of the head with buttons you point at and trigger */
    function vrPanel(w, h, draw, buttons) {
      vrClear();
      var ct = MB.canvasTex(T, 1024, Math.round(1024 * h / w)), c = ct.ctx;
      c.fillStyle = 'rgba(14,14,17,0.96)'; c.fillRect(0, 0, ct.canvas.width, ct.canvas.height);
      c.fillStyle = '#e62b1e'; c.fillRect(0, 0, ct.canvas.width, 8);
      draw(c, ct.canvas.width, ct.canvas.height);
      vrp.buttons = buttons;
      buttons.forEach(function (b) {
        c.fillStyle = b.primary ? '#e62b1e' : 'rgba(255,255,255,.1)';
        roundRect(c, b.x, b.y, b.w, b.h, 18); c.fill();
        c.fillStyle = '#ffffff'; c.font = '800 40px Inter, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 2);
      });
      ct.tex.needsUpdate = true;
      var m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: ct.tex, transparent: true, side: T.DoubleSide }));
      var hp = headPos().clone(), d = headDir().clone(); d.y = 0; if (d.lengthSq() < 0.01) d.set(0, 0, -1); d.normalize();
      m.position.copy(hp).addScaledVector(d, 1.5); m.position.y = hp.y - 0.05;
      m.lookAt(hp.x, m.position.y, hp.z);
      m.userData.canvas = ct.canvas;
      scene.add(m); vrp.mesh = m;
      lasers.forEach(function (l) { l.visible = true; });
    }
    function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
    function vrHit(ctl) {
      if (!vrp.mesh) return null;
      ray = ray || new T.Raycaster();
      var m = new T.Matrix4().extractRotation(ctl.matrixWorld);
      ray.ray.origin.setFromMatrixPosition(ctl.matrixWorld); ray.ray.direction.set(0, 0, -1).applyMatrix4(m);
      var hit = ray.intersectObject(vrp.mesh)[0];
      if (!hit || !hit.uv) return null;
      var cw = vrp.mesh.userData.canvas.width, ch = vrp.mesh.userData.canvas.height, x = hit.uv.x * cw, y = (1 - hit.uv.y) * ch;
      return vrp.buttons.filter(function (b) { return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; })[0] || null;
    }
    function vrHover() { /* lasers already show where you point */ }
    function vrSelect(ctl) { var b = vrHit(ctl); if (b) b.action(); }
    function vrReady() {
      vrPanel(1.1, 0.62, function (c, w) {
        c.textAlign = 'left'; c.textBaseline = 'top'; c.fillStyle = '#ff6a5c'; c.font = '800 30px Inter, Arial, sans-serif'; c.fillText('YOU\'RE ON STAGE', 60, 50);
        var ttl = drill ? drill.name : talk.title, fs = 64; c.fillStyle = '#f3efe8';
        do { c.font = '900 ' + fs + 'px Archivo, Arial Black, sans-serif'; fs -= 4; } while (c.measureText(ttl).width > w - 120 && fs > 30);
        c.fillText(ttl, 60, 100);
        c.fillStyle = '#c9c3ba'; c.font = '600 32px Inter, Arial, sans-serif';
        MB.wrapText(c, (S.venue === 'redcircle' ? 'Stand on the red circle. ' : '') + 'Your notes are ' + (S.prompter === 'cards' ? 'in your left hand' : S.prompter === 'none' ? 'in your head' : 'on the floor monitor') + '. A / X = next card, B / Y = back, hold B / Y to finish. Pull the trigger on START when ready.', w - 120).forEach(function (l, i) { c.fillText(l, 60, 200 + i * 42); });
      }, [{ x: 60, y: 440, w: 420, h: 110, label: 'START', primary: true, action: function () { vrClear(); afterWalkOn(); } },
          { x: 520, y: 440, w: 420, h: 110, label: 'EXIT VR', action: function () { session && session.end(); } }]);
      vrp.redo = vrReady;
    }
    function vrResults(sc) {
      vrPanel(1.1, 0.7, function (c, w) {
        c.textAlign = 'left'; c.textBaseline = 'top';
        c.fillStyle = '#ff6a5c'; c.font = '800 30px Inter, Arial, sans-serif'; c.fillText(sc.confidence == null ? 'DONE' : 'STAGE CONFIDENCE', 60, 50);
        c.fillStyle = '#f3efe8'; c.font = '900 150px Archivo, Arial Black, sans-serif'; c.fillText(sc.confidence == null ? '✓' : String(sc.confidence), 60, 90);
        c.font = '900 52px Archivo, Arial Black, sans-serif'; c.fillText(sc.band ? sc.band.name : 'Nicely done', 380, 120);
        c.fillStyle = '#c9c3ba'; c.font = '600 30px Inter, Arial, sans-serif';
        (sc.tips || []).slice(0, 2).forEach(function (t, i) { MB.wrapText(c, t.label + ': ' + t.text, w - 120).slice(0, 2).forEach(function (l, k) { c.fillText(l, 60, 270 + i * 90 + k * 36); }); });
      }, [{ x: 60, y: 560, w: 420, h: 110, label: 'GO AGAIN', action: function () { again(); } },
          { x: 520, y: 560, w: 420, h: 110, label: 'SEE REPORT', primary: true, action: function () { session && session.end(); } }]);
      vrp.redo = function () { vrResults(sc); };
    }

    /* ---------------------------------------------------------------- again / leave */
    function again() {
      if (player) { player.stop(); player = null; }
      unsaved = false; held = null; draft = null;
      saveReflection();
      R = null; tape = null; saved = null; recorder = null; transcript = null; nervesAfter = null; scrollWords = null;
      cards = ownCards(); slideNow = 0;
      buildVenue();
      if (session) { vrReady(); state = 'ready'; return; }
      showMic();
    }
    function leave() {
      saveReflection().then(function () { UI.go(info && info.ladder ? 'ladder' : ctx.me ? (drill ? 'drills' : isPublic ? 'home' : 'talks') : 'landing'); });
    }

    /* ---------------------------------------------------------------- DOM events */
    view.addEventListener('click', function (e) {
      var b;
      if (e.target.closest('[data-hold]')) { hold('pause'); return; }
      if (e.target.closest('[data-calm]')) { calmRoom(); return; }
      if ((b = e.target.closest('[data-lookback]'))) { look.preview = !look.preview; panel.classList.toggle('peek', look.preview); b.lastChild.textContent = look.preview ? 'Back to the room' : 'See it on the stage'; return; }
      if (e.target.closest('[data-decknotes]')) { notesBox(); return; }
      if (e.target.closest('[data-deckdel]')) {
        MB.Deck.del(DECK).then(function () { if (deck) deck.close(); deck = null; look.preview = false; panel.classList.remove('peek'); cards = ownCards(); drawSlidesBox(); setupFacts(); buildVenue(); }, function () { UI.toast('The slides were not removed. Please try again.', 'error'); });
        return;
      }
      if (e.target.closest('[data-flipok]')) { panel.querySelector('[data-camflip]').innerHTML = '<span>Good. This device remembers it.</span>'; return; }
      if (e.target.closest('[data-flipno]')) { UI.store.set('cam_flip', !UI.store.get('cam_flip', false)); panel.querySelector('[data-camflip] span').textContent = 'Turned round. Look left again: right now?'; return; }
      if (e.target.closest('[data-goon]')) { goOn(); return; }
      if (e.target.closest('[data-heldend]')) { release(); finishNow(); return; }
      if (e.target.closest('[data-micagain]')) { showMic(); return; }
      if (e.target.closest('[data-savetape]')) { downloadTape(); return; }
      if ((b = e.target.closest('[data-hear]')) && tape) { houseMusic(null); player = player || MB.Player(tape); player.play(+b.getAttribute('data-hear') - 0.6, +b.getAttribute('data-to') + 0.6); return; }
      if ((b = e.target.closest('[data-venue]'))) { S.venue = b.getAttribute('data-venue'); panel.querySelectorAll('[data-venue]').forEach(function (x) { x.classList.toggle('on', x === b); }); panel.querySelector('[data-vblurb]').textContent = venueInfo().blurb; panel.querySelector('[data-crowdn]').textContent = MB.num(crowdCount()); savePrefs(); rebuildSoon(); return; }
      if ((b = e.target.closest('[data-seg] button'))) {
        var k = b.parentNode.getAttribute('data-seg'); S[k] = b.getAttribute('data-v');
        b.parentNode.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
        if (k === 'trouble') { var dl = panel.querySelector('[data-dislist]'); dl.hidden = S.trouble === 'off'; if (S.trouble !== 'off' && !S.distractions.length) { S.distractions = C.distractions.map(function (d) { return d.key; }); dl.querySelectorAll('input').forEach(function (x) { x.checked = true; }); } }
        refreshHints(); savePrefs(); if (k === 'mood') rebuildSoon(); return;
      }
      if ((b = e.target.closest('[data-nerves] button'))) {
        var n = +b.getAttribute('data-n'), which = b.parentNode.getAttribute('data-nerves');
        if (which === 'before') nervesBefore = n; else { nervesAfter = n; if (saved && saved.res.id) UI.apiQuiet('set_reflection', saved.res.id, (panel.querySelector('[data-reflect]') || {}).value || '', n).catch(reflectFailed); }
        b.parentNode.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
        return;
      }
      if (e.target.closest('[data-tomic]')) { saveNotes(); look.preview = false; panel.classList.remove('peek'); if (deckBusy) { UI.toast('One moment, your slides are still opening.'); return; } if (drill && drill.breathing) { mode = 'flat'; startBreathe(false); } else showMic(); return; }
      if (e.target.closest('[data-backsetup]')) { showSetup(); return; }
      var bf = panel.querySelector('[data-breathefirst]');
      if (e.target.closest('[data-go-vr]')) { wantBreathe = !!(bf && bf.checked); enterXR('vr'); return; }
      if (e.target.closest('[data-go-ar]')) { wantBreathe = !!(bf && bf.checked); enterXR('ar'); return; }
      if (e.target.closest('[data-go-flat]')) { if (bf) wantBreathe = bf.checked; begin('flat'); return; }
      if (e.target.closest('[data-go-cam]')) { wantBreathe = !!(bf && bf.checked); showCam(); return; }
      if (e.target.closest('[data-camgo]')) { begin('cam'); return; }
      if (e.target.closest('[data-backmic]')) { showMic(); return; }
      if (e.target.closest('[data-selfhide]')) { cam.hidden = true; selfView(false); return; }
      if (e.target.closest('[data-end]')) { if (state === 'qa') finish(); else if (state === 'breathe') { B.t = B.total; } else endTalk(); return; }
      if (e.target.closest('[data-next]')) { nextCard(); return; }
      if (e.target.closest('[data-prev]')) { prevCard(); return; }
      if (e.target.closest('[data-again]')) { again(); return; }
      if (e.target.closest('[data-leave]')) { leave(); return; }
      if (e.target.closest('[data-report]')) {
        saveReflection().then(function () { if (saved && saved.res.id) UI.go('report', saved.res.id); else UI.go('report', 'guest'); });
      }
    });
    view.addEventListener('change', function (e) {
      var t = e.target;
      if (t.matches('[data-fill]')) { S.fill = +t.value; panel.querySelector('[data-crowdn]').textContent = MB.num(crowdCount()); savePrefs(); rebuildSoon(); }
      else if (t.matches('[data-deckfile]')) { addDeck(t.files[0]); t.value = ''; }
      else if (t.matches('[data-dis]')) { var k = t.getAttribute('data-dis'); S.distractions = S.distractions.filter(function (x) { return x !== k; }); if (t.checked) S.distractions.push(k); savePrefs(); }
      else if (t.matches('[data-opt]')) { S[t.getAttribute('data-opt')] = t.checked; savePrefs(); if (t.getAttribute('data-opt') === 'house_lights') rebuildSoon(); }
      else if (t.matches('[data-housemusic]')) { UI.store.set('house_music', t.checked); houseMusic(t.checked ? 'setup' : null); }
    });
    view.addEventListener('input', function (e) { if (e.target.matches('[data-note]')) { clearTimeout(noteT); noteT = setTimeout(saveNotes, 700); return; } if (e.target.matches('[data-fill]')) panel.querySelector('[data-crowdn]').textContent = MB.num(Math.max(venueInfo().min, Math.round(venueInfo().max * +e.target.value))); });
    // looking around with the mouse or a finger
    cv.addEventListener('pointerdown', function (e) { look.drag = { x: e.clientX, y: e.clientY, yaw: look.yaw, pitch: look.pitch }; try { cv.setPointerCapture(e.pointerId); } catch (x) {} });
    cv.addEventListener('pointermove', function (e) {
      if (!look.drag || state === 'setup' || state === 'mic' || state === 'camcheck' || (mode === 'cam' && !cam.err)) return;
      look.yaw = Math.max(-2.6, Math.min(2.6, look.drag.yaw - (e.clientX - look.drag.x) * 0.005));
      look.pitch = Math.max(-1.1, Math.min(0.7, look.drag.pitch - (e.clientY - look.drag.y) * 0.004));
    });
    cv.addEventListener('pointerup', function () { look.drag = null; });
    cv.addEventListener('wheel', function (e) { if (R && S.prompter === 'scroll') { R.scroll = Math.max(0, R.scroll + (e.deltaY > 0 ? 3 : -3)); drawScrollCue(); } }, { passive: true });
    // swipe the cue card on a phone
    var sw = null;
    view.addEventListener('touchstart', function (e) { var c = e.target.closest('[data-cuecard]'); if (c) sw = { x: e.touches[0].clientX }; }, { passive: true });
    view.addEventListener('touchend', function (e) { if (!sw) return; var dx = e.changedTouches[0].clientX - sw.x; sw = null; if (dx < -40) nextCard(); else if (dx > 40) prevCard(); });
    view.addEventListener('dblclick', function (e) { if (e.target.closest('[data-cuecard]')) nextCard(); });
    on(document, 'keydown', function (e) {
      if (e.target.matches && e.target.matches('input, textarea')) return;
      if (held && !/^[pP]$/.test(e.key)) return;
      if (state === 'talk' || state === 'qa') {
        if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); nextCard(); }
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); prevCard(); }
        else if ((e.key === 'b' || e.key === 'B' || e.key === '.') && state === 'talk') { e.preventDefault(); blank(); }   // B and "." are what clickers send for a blank screen
        else if (e.key === 'v' || e.key === 'V') { if (onScreen()) look.back = !look.back; }
        else if (e.key === 'c' || e.key === 'C') calmRoom();
        else if (e.key === 'ArrowUp' && R) { R.scroll = Math.max(0, R.scroll - 4); drawScrollCue(); }
        else if (e.key === 'ArrowDown' && R) { R.scroll += 4; drawScrollCue(); }
        else if (e.key === 'p' || e.key === 'P') { if (held) goOn(); else hold('pause'); }
        else if (e.key === 'e' || e.key === 'E') { if (state === 'qa') finish(); else endTalk(); }
      }
    });

    /* ---------------------------------------------------------------- load */
    var fontsP = (document.fonts && document.fonts.load) ? Promise.race([Promise.all([document.fonts.load('900 40px Archivo'), document.fonts.load('700 30px Inter')]), new Promise(function (r) { setTimeout(r, 1500); })]).catch(function () {}) : Promise.resolve();
    var xrP = navigator.xr && navigator.xr.isSessionSupported ? Promise.all([
      navigator.xr.isSessionSupported('immersive-vr').catch(function () { return false; }),
      navigator.xr.isSessionSupported('immersive-ar').catch(function () { return false; })]).then(function (r) { xrOK = { vr: !!r[0], ar: !!r[1] }; }) : Promise.resolve();
    function destroy() {
      if (running()) { if (R.talkEnd == null) R.talkEnd = R.t; keepDraft(true); }   // left in the middle: Backstage offers it
      alive = false;
      if (player) player.stop();
      clearTimeout(rebuildTimer); if (noteT) saveNotes();
      if (deck) { deck.close(); deck = null; }
      houseMusic(null);
      try { if (session) session.end(); } catch (e) {}
      try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch (e) {}
      try { if (transcript) transcript.stop(); } catch (e) {}
      try { if (voice) voice.stop(); } catch (e) {}
      try { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      stopCam();
      try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) {}
      audio.close();
      listeners.forEach(function (l) { l[0].removeEventListener(l[1], l[2], l[3]); });
      try { if (renderer) { renderer.setAnimationLoop(null); if (venue) venue.dispose(); renderer.dispose(); } } catch (e) {}
      window.MB_STAGE = null;
    }
    var ready = Promise.all([MB.content(), UI.apiQuiet('get_stage', ref), MB.three(), fontsP, xrP]).then(function (r) {
      if (!alive) return;
      C = r[0]; info = r[1]; T = r[2];
      tmpV = new T.Vector3(); tmpV2 = new T.Vector3(); headV = new T.Vector3(); dirV = new T.Vector3(); quat = new T.Quaternion();
      S = Object.assign({}, info.prefs, ctx.me ? {} : guestPrefs(), info.preset || {});
      if (['off', 'mild', 'lively'].indexOf(S.trouble) < 0) S.trouble = (S.distractions || []).length ? 'lively' : 'off';
      talk = info.talk || { title: 'Talk', cards: [], target_min: 0, venue: S.venue };
      drill = info.drill || null;
      if (drill) S.venue = drill.venue; else if (talk.venue && (!isPublic || info.ladder)) S.venue = talk.venue;
      if (!C.venueBy[S.venue]) S.venue = 'redcircle';
      kindRoom();
      if (ref === 'defence') {
        defence = MB.Prep.defence.load();
        if (!defence || !defence.questions.length) { UI.go('defence'); return; }
        talk = Object.assign({}, talk, { title: defence.title || talk.title, target_min: defence.minutes || 0 }); S.venue = 'interview'; S.fill = 0.75; S.trouble = 'off';
      }
      cards = ownCards();
      init3D();
      buildVenue();
      showSetup();
      openDeck(true);
      window.MB_STAGE = { deck: function () { return deck; }, wrong: function (k) { return goWrong(k, R.t); }, calm: calmRoom, cards: function () { return cards; }, blank: blank, state: function () { return state; }, R: function () { return R; }, voice: function () { return voice; }, venue: function () { return venue; },
        S: function () { return S; }, hold: hold, goOn: goOn, stream: function () { return stream; }, draft: function () { return draft; }, cam: function () { return cam; }, begin: begin, endTalk: endTalk, finish: finish, nextCard: nextCard, vrPreview: function (w) { if (w === 'results' && saved) vrResults(saved.res.score); else vrReady(); } };
    }, function (e) {
      panel.hidden = false;
      panel.innerHTML = '<div class="st-card"><h1>The stage didn\'t open</h1><div class="st-error">' + esc(e && e.message || 'Something went wrong.') + '</div><div class="st-actions"><button class="st-btn" data-leave>Leave</button></div></div>';
      if (e && e.denied) { UI.after = '#stage/' + ref; UI.go('auth'); }
    });
    return { ready: ready, destroy: destroy };
  };
})();
