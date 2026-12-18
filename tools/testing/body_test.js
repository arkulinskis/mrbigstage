// MB.Body (theme/assets/mb-cam.js) on synthetic MediaPipe results: head direction, notes, smiles, blinks, gestures,
// posture, face touches and the summary the server scores.   node tools/testing/body_test.js  -> BODY TEST PASSED
const fs = require('fs'), path = require('path');
global.window = {};
new Function(fs.readFileSync(path.join(__dirname, '..', '..', 'theme', 'assets', 'mb-cam.js'), 'utf8'))();
const MB = window.MB;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// a face: 478 points, nose (1) between the outer eye corners (33, 263); turn = nose shift in eye widths
function face(turn, tip, shapes) {
  const lm = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  lm[33] = { x: 0.44, y: 0.40 }; lm[263] = { x: 0.56, y: 0.40 };
  const w = 0.12 * 4 / 3;   // eye width in iso units (aspect 4:3)
  lm[1] = { x: 0.5 + turn * w / (4 / 3), y: 0.40 + (0.5 + (tip || 0)) * w };
  return { faceLandmarks: [lm], faceBlendshapes: [{ categories: Object.entries(shapes || {}).map(([categoryName, score]) => ({ categoryName, score })) }] };
}
// a pose: shoulders at y .75, nose .55, wrists given (or out of view)
function pose(wl, wr, opts) {
  opts = opts || {};
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
  const dx = opts.shift || 0;
  lm[0] = { x: 0.5 + dx, y: opts.noseY || 0.55, visibility: 0.99 };
  lm[11] = { x: 0.62 + dx, y: 0.75 + (opts.tilt || 0), visibility: 0.99 }; lm[12] = { x: 0.38 + dx, y: 0.75, visibility: 0.99 };
  lm[15] = wl ? { x: wl[0], y: wl[1], visibility: 0.95 } : { x: 0.6, y: 1.2, visibility: 0.05 };
  lm[16] = wr ? { x: wr[0], y: wr[1], visibility: 0.95 } : { x: 0.4, y: 1.2, visibility: 0.05 };
  return { landmarks: [lm] };
}

// 1. calibration + head direction signs
let B = MB.Body(); B.aspect = 4 / 3;
for (let i = 0; i < 20; i++) { B.face(face(0.05, 0), i * 0.066); B.pose(pose(), i * 0.066 + 0.03); }
ok(B.calibrate(), 'calibrates on a steady face');
for (let i = 20; i < 40; i++) B.face(face(0.05 + 0.2, 0), i * 0.066);
ok(B.live.yaw > 0.25 && B.live.yaw < 0.6, 'turning to your left gives + yaw (' + B.live.yaw.toFixed(2) + ' rad)');
for (let i = 40; i < 60; i++) B.face(face(0.05, 0), i * 0.066);
ok(Math.abs(B.live.yaw) < 0.05, 'back to straight ahead (' + B.live.yaw.toFixed(2) + ')');
for (let i = 60; i < 80; i++) B.face(face(0.05, 0.3), i * 0.066);
ok(B.live.pitch > 0.3 && B.live.down, 'head tipped down = notes (pitch ' + B.live.pitch.toFixed(2) + ')');
for (let i = 80; i < 90; i++) B.face(face(0.05, 0, { eyeLookDownLeft: 0.8, eyeLookDownRight: 0.8 }), i * 0.066);
ok(B.live.down, 'eyes down (head level) = notes too');
B.face({ faceLandmarks: [] }, 6);
ok(!B.live.face, 'no face in the picture');

// 2. a 60-second talk: smiles 25%, 15 blinks, gestures, one face touch, a slump, no sway
B.reset();
let t = 100, blinks = 0;
for (let k = 0; k < 900; k++) {           // 15 fps x 60 s
  t += 1 / 15;
  const smiling = k % 100 < 25, blink = k % 60 === 0;
  if (blink) blinks++;
  B.face(face(0.05, 0, { mouthSmileLeft: smiling ? 0.7 : 0.05, mouthSmileRight: smiling ? 0.7 : 0.05, eyeBlinkLeft: blink ? 0.9 : 0.1, eyeBlinkRight: blink ? 0.9 : 0.1 }), t);
  if (k % 2 === 0) {
    const sec = k / 15, phase = Math.sin(sec * 6);
    let wl = null, opts = {};
    if (sec >= 10 && sec < 30) wl = [0.7 + 0.05 * phase, 0.85];           // gesturing above the waist (waist = .75 + 1.3 * .18)
    if (sec >= 40 && sec < 42) wl = [0.52, 0.56];                         // hand at the face for 2 s
    if (sec >= 48 && sec < 55) opts.noseY = 0.70;                          // slumped: head dropped towards the shoulders
    B.pose(pose(wl, null, opts), t + 0.02);
  }
}
const s = B.summary();
console.log('     summary', JSON.stringify(s));
ok(s.tracked_face && s.face_share > 0.95, 'face tracked the whole time');
ok(Math.abs(s.smile_share - 0.25) < 0.03, 'smile share ~25% (' + s.smile_share.toFixed(2) + ')');
ok(Math.abs(s.blink_pm - blinks) < 2, 'blinks a minute ~' + blinks + ' (' + s.blink_pm.toFixed(1) + ')');
ok(s.tracked_hands && s.gest_share > 0.2 && s.gest_share < 0.4, 'gesturing about a third of the time (' + s.gest_share.toFixed(2) + ')');
ok(s.face_touch === 1, 'one face touch (' + s.face_touch + ')');
ok(s.upright_share > 0.8 && s.upright_share < 0.95, 'slumped ~7 s of 60 (' + s.upright_share.toFixed(2) + ' upright)');
ok(s.sway < 0.05, 'standing still: little sway (' + s.sway.toFixed(3) + ' m/s)');

// 3. swaying side to side, ~0.15 m/s
const S2 = MB.Body(); S2.aspect = 4 / 3;
for (let k = 0; k < 300; k++) { const tt = k / 7; S2.face(face(0.05, 0), tt); S2.pose(pose(null, null, { shift: 0.06 * Math.sin(tt * 1.6) }), tt + 0.01); }
const s2 = S2.summary();
ok(s2.sway > 0.08 && s2.sway < 0.4, 'side-to-side sway shows (' + s2.sway.toFixed(3) + ' m/s)');
ok(s2.gest_share === 0, 'hands out of the picture = no gestures');

// 4. too little to judge
const S3 = MB.Body();
for (let k = 0; k < 30; k++) S3.face({ faceLandmarks: [] }, k / 15);
ok(!S3.summary().tracked_face, 'no face, no face score');

console.log(fails ? 'BODY TEST FAILED (' + fails + ')' : 'BODY TEST PASSED');
process.exit(fails ? 1 : 0);
