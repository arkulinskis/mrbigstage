/* mb-cam.js: the camera coach (no headset needed). Two parts:
   MB.Cam   loads Google's MediaPipe Tasks Vision (Apache 2.0) from jsDelivr and its face + pose models from Google's
            storage, only when someone picks "Start with my camera" (same loader as ML Showcase's ml-cam.js). Frames are
            analysed in the browser and never leave the device.
   MB.Body  turns landmark results into body language: head direction (drives where you look in the 3D room, so eye
            contact works like in VR), eyes down at notes, smiles, blinks, hand gestures, sway, posture, face touches.
            Pure maths on landmark arrays, so Node can test it (tools/testing/body_test.js).
   Face landmarks used: 1 nose tip, 33 / 263 outer eye corners. Pose: 0 nose, 11/12 shoulders, 15/16 wrists, 23/24 hips. */
(function () {
  'use strict';
  var MB = window.MB = window.MB || {};

  /* ------------------------------------------------------------------ loading MediaPipe */
  var LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';   // written out in full: tools/libraries.py finds it
  var M = 'https://storage.googleapis.com/mediapipe-models/';
  var MODELS = {
    face: M + 'face_landmarker/face_landmarker/float16/1/face_landmarker.task',
    pose: M + 'pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'
  };
  var loadP = null;
  function make(V, fs, kind, delegate) {
    var o = { baseOptions: { modelAssetPath: MODELS[kind], delegate: delegate }, runningMode: 'VIDEO' };
    if (kind === 'face') { o.numFaces = 1; o.outputFaceBlendshapes = true; }
    else o.numPoses = 1;
    return (kind === 'face' ? V.FaceLandmarker : V.PoseLandmarker).createFromOptions(fs, o);
  }
  MB.Cam = {
    size: 'about 10 MB, once',
    /* -> Promise of {face, pose} tasks (cached for the whole visit) */
    load: function () {
      if (loadP) return loadP;
      loadP = import(LIB + '/vision_bundle.mjs').then(function (V) {
        return V.FilesetResolver.forVisionTasks(LIB + '/wasm').then(function (fs) {
          function both(delegate) { return Promise.all([make(V, fs, 'face', delegate), make(V, fs, 'pose', delegate)]); }
          return both('GPU').catch(function () { return both('CPU'); }).then(function (t) { return { face: t[0], pose: t[1] }; });
        });
      }).catch(function (e) { loadP = null; throw e; });
      return loadP;
    },
    open: function (video) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('This browser has no camera access.'));
      return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false }).then(function (s) {
        video.muted = true; video.playsInline = true; video.srcObject = s;
        return video.play().then(function () { return s; }, function () { return s; });
      });
    },
    error: function (e) {
      var n = e && e.name;
      if (n === 'NotAllowedError' || n === 'SecurityError') return 'Your browser blocked the camera. Allow it for this site (the camera icon in the address bar), then try again.';
      if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No camera found. Plug one in, or start without the camera.';
      if (n === 'NotReadableError') return 'Another app is using the camera. Close it (a video call?) and try again.';
      return 'The camera coach didn\'t start (' + (e && e.message || 'unknown error') + '). Check your connection, or start without the camera.';
    },
    /* Run the models on the live video, face ~15x and pose ~7x a second, alternating so one frame never runs both.
       -> a tick(nowMs) function the stage calls every animation frame. */
    runner: function (tasks, video, body) {
      var lastF = 0, lastP = 0, ts = 0, failed = null;
      return function tick(now) {
        if (failed || !video || video.readyState < 2 || !video.videoWidth) return failed;
        body.aspect = video.videoWidth / video.videoHeight;
        ts = Math.max(ts + 1, Math.round(now));
        try {
          if (now - lastF >= 66 && now - lastP >= 20) { lastF = now; body.face(tasks.face.detectForVideo(video, ts), now / 1000); }
          else if (now - lastP >= 140 && now - lastF >= 20) { lastP = now; body.pose(tasks.pose.detectForVideo(video, ts), now / 1000); }
        } catch (e) { failed = e; }
        return failed;
      };
    }
  };

  /* ------------------------------------------------------------------ body language */
  function avg(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; }
  function shapes(res) {
    var out = {}, b = res && res.faceBlendshapes && res.faceBlendshapes[0];
    (b && b.categories || []).forEach(function (c) { out[c.categoryName] = c.score; });
    return out;
  }
  var NOSE_DEPTH = 0.45;   // sideways nose shift per unit tan(angle), in eye-corner widths (tuned on MediaPipe's face mesh)

  MB.Body = function () {
    var B = { aspect: 4 / 3, base: null, live: null };
    var a, recent;
    function fresh() {
      a = { secs: 0, faceSecs: 0, poseSecs: 0, smileSecs: 0, blinks: 0, blinkOn: false, blinkAt: -9, gestSecs: 0, uprightSecs: 0,
        touches: 0, touchSince: null, touchCounted: false, swayDist: 0, swaySecs: 0, lastFace: null, lastPose: null, prevMid: null, prevWrist: [null, null], startT: null };
      B.live = { face: false, pose: false, yaw: 0, pitch: 0, down: false, smile: 0, smiling: false, gest: false, touching: false, upright: true,
        smileAgo: 0, gestAgo: 0, slouchFor: 0, lastSmile: null, lastGest: null, slouchSince: null, at: 0 };
      recent = { off: [], ratio: [] };
    }
    fresh();
    function dtOf(last, t) { return last == null ? 0 : Math.max(0, Math.min(0.35, t - last)); }

    /* one face result (FaceLandmarker.detectForVideo) at time t (s) */
    B.face = function (res, t) {
      var L = B.live, lm = res && res.faceLandmarks && res.faceLandmarks[0];
      var dt = dtOf(a.lastFace, t); a.lastFace = t; a.secs += dt; if (a.startT == null) a.startT = t;
      L.at = t;
      if (!lm || lm.length < 264) { L.face = false; return; }
      L.face = true; a.faceSecs += dt;
      var asp = B.aspect || 4 / 3, n = lm[1], e1 = lm[33], e2 = lm[263];
      var mx = (e1.x + e2.x) / 2, my = (e1.y + e2.y) / 2;
      var w = Math.sqrt(Math.pow((e2.x - e1.x) * asp, 2) + Math.pow(e2.y - e1.y, 2)) || 1e-3;
      var off = { x: (n.x - mx) * asp / w, y: (n.y - my) / w };
      recent.off.push(off); if (recent.off.length > 40) recent.off.shift();
      var b = B.base || { x: 0, y: off.y };
      // + yaw = the person turned to their own left (nose moves right in the unmirrored picture); + pitch = head tipped down
      var yaw = Math.atan((off.x - b.x) / NOSE_DEPTH), pitch = Math.atan((off.y - b.y) / NOSE_DEPTH);
      L.yaw = L.yaw * 0.6 + yaw * 0.4; L.pitch = L.pitch * 0.6 + pitch * 0.4;
      var s = shapes(res);
      L.down = avg([s.eyeLookDownLeft || 0, s.eyeLookDownRight || 0]) > 0.55 || L.pitch > 0.36;
      L.smile = avg([s.mouthSmileLeft || 0, s.mouthSmileRight || 0]);
      L.smiling = L.smile > 0.4;
      if (L.smiling) { a.smileSecs += dt; L.lastSmile = t; }
      L.smileAgo = L.lastSmile == null ? t - a.startT : t - L.lastSmile;
      var blink = avg([s.eyeBlinkLeft || 0, s.eyeBlinkRight || 0]) > 0.5 && !L.down;
      if (blink && !a.blinkOn && t - a.blinkAt > 0.15) { a.blinks++; a.blinkAt = t; }
      a.blinkOn = blink;
    };

    /* one pose result (PoseLandmarker.detectForVideo) at time t (s) */
    B.pose = function (res, t) {
      var L = B.live, lm = res && res.landmarks && res.landmarks[0];
      var dt = dtOf(a.lastPose, t); a.lastPose = t;
      function vis(p) { return p && (p.visibility == null || p.visibility > 0.6); }
      if (!lm || lm.length < 25 || !vis(lm[11]) || !vis(lm[12])) { L.pose = false; L.gest = false; return; }
      L.pose = true; a.poseSecs += dt;
      var asp = B.aspect || 4 / 3, ls = lm[11], rs = lm[12], nose = lm[0];
      var sw = Math.sqrt(Math.pow((ls.x - rs.x) * asp, 2) + Math.pow(ls.y - rs.y, 2)) || 1e-3;
      var mid = { x: (ls.x + rs.x) / 2 * asp, y: (ls.y + rs.y) / 2 };
      // sway: how fast the shoulders drift, in metres a second (shoulders are about 0.4 m apart)
      if (a.prevMid && dt > 0) {
        var sm = { x: a.prevMid.x * 0.5 + mid.x * 0.5, y: a.prevMid.y * 0.5 + mid.y * 0.5 };
        a.swayDist += Math.abs(sm.x - a.prevMid.x) / sw * 0.4; a.swaySecs += dt; a.prevMid = sm;
      } else a.prevMid = mid;
      // posture: shoulders level and the head held up (compared with how you sat or stood in the camera check)
      var ratio = vis(nose) ? (mid.y - nose.y) / sw : null;
      if (ratio != null) { recent.ratio.push(ratio); if (recent.ratio.length > 30) recent.ratio.shift(); }
      var level = Math.abs(ls.y - rs.y) / sw < 0.16;
      var tall = ratio == null || !B.base || B.base.ratio == null ? true : ratio > B.base.ratio * 0.78;
      L.upright = level && tall;
      if (L.upright) { a.uprightSecs += dt; L.slouchSince = null; L.slouchFor = 0; }
      else { if (L.slouchSince == null) L.slouchSince = t; L.slouchFor = t - L.slouchSince; }
      // hands: a wrist in the picture, above the waist and moving = gesturing; a wrist at the face = touching it
      var waist = vis(lm[23]) && vis(lm[24]) ? (lm[23].y + lm[24].y) / 2 : mid.y + 1.3 * sw;
      var gest = false, touch = false;
      [15, 16].forEach(function (k, j) {
        var wr = lm[k];
        if (!vis(wr) || wr.x < 0 || wr.x > 1 || wr.y < 0 || wr.y > 1) { a.prevWrist[j] = null; return; }
        var p = { x: wr.x * asp, y: wr.y };
        var prev = a.prevWrist[j], speed = prev && dt > 0 ? Math.sqrt(Math.pow(p.x - prev.x, 2) + Math.pow(p.y - prev.y, 2)) / sw / dt : 0;
        a.prevWrist[j] = p;
        if (wr.y < waist && speed > 0.35) gest = true;
        if (vis(nose) && Math.sqrt(Math.pow(p.x - nose.x * asp, 2) + Math.pow(p.y - nose.y, 2)) < 0.55 * sw) touch = true;
      });
      L.gest = gest; if (gest) { a.gestSecs += dt; L.lastGest = t; }
      L.gestAgo = L.lastGest == null ? t - (a.startT == null ? t : a.startT) : t - L.lastGest;
      if (touch) {
        if (a.touchSince == null) { a.touchSince = t; a.touchCounted = false; }
        if (!a.touchCounted && t - a.touchSince >= 0.4) { a.touches++; a.touchCounted = true; L.touching = true; }
      } else { a.touchSince = null; L.touching = false; }
    };

    /* "Look into the camera": take the last second or so as straight ahead and upright. -> true when a face was seen */
    B.calibrate = function () {
      var o = recent.off.slice(-15);
      if (o.length < 4) return false;
      var xs = o.map(function (p) { return p.x; }).sort(function (x, y) { return x - y; }), ys = o.map(function (p) { return p.y; }).sort(function (x, y) { return x - y; });
      var rs = recent.ratio.slice(-12).sort(function (x, y) { return x - y; });
      B.base = { x: xs[xs.length >> 1], y: ys[ys.length >> 1], ratio: rs.length >= 3 ? rs[rs.length >> 1] : null };
      B.live.yaw = 0; B.live.pitch = 0;
      return true;
    };
    /* start counting from now (keeps the calibration) */
    B.reset = function () { var base = B.base; fresh(); B.base = base; };

    /* the numbers the server scores (Scoring.FIELDS) */
    B.summary = function () {
      var out = {}, secs = a.secs;
      if (secs < 5) return out;
      var fs = a.faceSecs, mins = Math.max(0.2, fs / 60);
      out.face_share = fs / secs;
      if (fs >= 8 && out.face_share >= 0.4) {
        out.tracked_face = true;
        out.smile_share = a.smileSecs / fs;
        out.blink_pm = a.blinks / mins;
      }
      var ps = a.poseSecs;
      if (ps >= 8 && ps / secs >= 0.4) {
        out.tracked_hands = true;
        out.gest_share = a.gestSecs / ps;
        out.sway = a.swaySecs ? a.swayDist / a.swaySecs : 0;
        out.upright_share = a.uprightSecs / ps;
        out.face_touch = a.touches;
      }
      return out;
    };
    return B;
  };
})();
