/* For screenshots of member pages: sign up a fresh account and add one item. Resolves to window.SEED.
   Extend it so every member page has something to show (the app's own main objects). */
(async function () {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, what, ms) {
    const end = Date.now() + (ms || 30000);
    while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) {} await sleep(150); }
    throw new Error('timed out waiting for: ' + what);
  }
  const $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  function type(input, value) {
    input.focus(); input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  try {
    if (location.hash !== '#auth/signup') window.UI_READY = false;
    location.hash = '#auth/signup';
    await until(() => window.UI_READY && $$('.au-card input').length >= 3, 'sign-up');
    const inputs = $$('.au-card input[type=text], .au-card input[type=email], .au-card input[type=password]');
    type(inputs[0], 'Sam Rivera'); type(inputs[1], 'shots' + Date.now() + '@example.com'); type(inputs[2], 'Hb-' + Math.random().toString(36).slice(2) + '-Kq7');
    const tick = $('.au-card input[type=checkbox]'); if (tick && !tick.checked) tick.click();
    $$('.anvil-role-btn-block button').find((b) => /Create account/.test(b.textContent)).click();
    await until(() => location.hash === '#home' && window.UI_READY, 'home', 60000);
    const call = async (fn, args) => { const r = JSON.parse(await window.MB_PY.call(fn, JSON.stringify(args || []), true)); if (r.error) throw new Error(fn + ': ' + r.error); return r.result; };
    const ex = (await call('get_content')).example;
    const talk = (await call('new_talk_from_template', ['toast'])).talk;
    const run = (over, tl) => ({ kind: 'talk', talk_id: talk.id, title: talk.title, venue: 'wedding', crowd: 60, mode: 'cam', mood: 'neutral', nerves_before: 4, nerves_after: 3,
      run: 'seed-' + Math.random().toString(36).slice(2), timeline: tl || ex.timeline, metrics: Object.assign({}, ex.metrics || {}, over, { talk_secs: over.secs }) });
    const base = { secs: 95, span_secs: 93, speak_secs: 66, syllables: 330, pace_cv: 0.45, rush: 1.3, pauses: 6, pause_long: 2, pause_mean: 1.4, fillers: 9, vol_snr: 16, vol_var: 3, quiet_share: 0.1,
      pitch_med: 160, pitch_std: 2, monotone_share: 0.3, jitter: 0.7, shimmer: 2.4, clarity: 0.6, phrases: 14, uptalk: 3, trail: 3, tracked_gaze: true, gaze_aud: 0.5, gaze_l: 0.1, gaze_c: 0.75, gaze_r: 0.15, holds_pm: 3, target_secs: 120 };
    const tl = (bad) => { const n = 190, r = { step: 0.5, vol: [], pitch: [], rate: [], gaze: [], events: [] };
      for (let i = 0; i < n; i++) { const quiet = i % 23 < 3; r.vol.push(quiet ? 1 : 20 + 8 * Math.sin(i / 6)); r.pitch.push(quiet ? 0 : 160 + 25 * Math.sin(i / 5)); r.rate.push(quiet ? 0 : bad && i > 60 && i < 95 ? 8.4 : 4.1); r.gaze.push(bad && i > 110 && i < 150 ? 4 : 1 + (Math.floor(i / 16) % 3)); }
      for (let i = 0; i < (bad ? 9 : 2); i++) r.events.push([12 + i * 9.1, 'filler', null]);
      r.events.push([40, 'pause', bad ? 4.6 : 1.3], [62, 'q', 'How long have you known each other?']); r.events.sort((a, b) => a[0] - b[0]); return r; };
    const r1 = await call('save_session', [run(base, tl(true))]);
    const r2 = await call('save_session', [run(Object.assign({}, base, { syllables: 300, fillers: 2, pause_long: 0, pause_mean: 0.9, pitch_std: 3.2, monotone_share: 0.1, gaze_aud: 0.8, gaze_l: 0.3, gaze_c: 0.4, gaze_r: 0.3, pace_cv: 0.25, rush: 1.05, secs: 118, span_secs: 116, speak_secs: 82 }), tl(false))]);
    if (!r1.id || !r2.id) throw new Error('runs: ' + JSON.stringify([r1, r2]).slice(0, 300));
    window.SEED = { home: '#home', progress: '#progress', talks: '#talks', report1: '#report/' + r1.id, report: '#report/' + r2.id, compare: '#compare/' + r2.id };
    return window.SEED;
  } catch (e) {
    return { error: String(e && e.message || e) };
  }
})();
