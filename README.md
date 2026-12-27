# MrBigStage

A public-speaking rehearsal app. You step onto a stage in VR (Meta Quest or any WebXR headset) or on an ordinary screen
with your webcam, give your talk to a 3D audience that reacts to you, and get coached on how you really sound and look: pace,
pauses, hesitation sounds, projection, vocal variety, steadiness and timbre, sentence endings, eye contact, gestures, posture,
smile and timing,
blended into one **Stage Confidence** score. For anyone who has to speak: a toast, an interview, a class, a pitch, a
conference talk, or just stage fright. Built on [Anvil](https://anvil.works).

- **App repo:** github.com/arkulinskis/mrbigstage (branch `master`). Anvil pulls `master`.
- **Live:** https://mrbigstage.yourupskill.com

## What it does

**For everyone (no account needed):**
- **Landing page** with a live counter (talks, minutes, audience faced), "Confidence, decoded" (the eleven things we measure and their weights), the seven rooms, features, FAQ.
- **Try it now:** the sample talk (`#stage/sample`) and every drill work without an account; the score is shown (`score_preview`) and a preview report (`#report/guest`) lives in the browser tab.

**On stage** (`#stage/<talk id | sample | free | drill:key>`):
- **Seven rooms:** The Red Circle (1,200-seat theatre, round red carpet, spotlight, big screen, red letters), The Boardroom (glass wall, city at dusk, laptop as monitor), Lecture Hall (tiered benches, chalkboard), Wedding Reception (round tables, string lights), Town Hall (folding chairs, lectern, flags), The Arena (5,000 people, moving light beams, side screens), Interview Room (panelists, desk, tablet).
- **Setup:** crowd size, crowd mood (warm / neutral / tough), notes (cue cards in the left hand, floor confidence monitor, voice-following teleprompter, none), live coach (off / subtle lights / full nudges), things going wrong (off / mild / lively, and which ones), your slides, audience Q&A at the end, applause, house lights, voice recording, transcript.
- **Green room:** mic check (room-noise calibration, then "say your first line"), nerves rating 1-5, optional box breathing first.
- **The talk:** walk-on applause, clock (amber in the last minute, red when over), cue cards (keyboard, buttons, swipe; in VR A/X B/Y, thumbstick flick, hold B/Y to finish), slide words on the big screen, live coach panel (pace needle, volume, ums, pauses, melody trace) and nudges ("Slow down", "Look to the left side", "Nice pause"…).
- **The audience reacts:** attention per section (left/centre/right) rises with good delivery and when you look at them, falls with long silences, fillers and monotone; engaged people lean in and nod, bored ones check phones or look away, tough crowds cross arms; applause and standing ovations at the end.
- **Q&A:** someone stands with a hand up under a spotlight, the question is spoken (speech synthesis) and shown; questions fit the room (interview, boardroom, town hall, general).
- **Results:** score ring + band, strengths, three coaching tips, XP, new badges, level-up, streak, nerves after, a note for next time; in VR a results panel.
- **Camera mode (no headset):** "Start with my camera" after the mic check. A camera check loads Google's MediaPipe face + pose
  models in the browser (from jsDelivr / Google storage, ~10 MB once), finds your face and shoulders, and has you look into the lens
  to set "straight ahead". On stage your head steers the room (about 20° of head turn sweeps a section), so eye contact, left/centre/right
  sharing, held looks and the Lighthouse drill work like in VR; eyes or head down = notes. It also measures smiles, blink rate, hand
  gestures above the waist, sway, posture (shoulders level, head up vs your calibration) and hands at your face. A small mirror of
  you (green = with them, amber = away, red = out of the picture) and live gauges (eyes, smile, hands, posture) plus nudges ("Look
  into the camera", "Hands away from your face", "Stand tall", "Smile", "Let your hands talk"). "Record me" saves a video of the
  talk on this device for the report. Pictures never leave the browser; only the numbers are scored (new skill **Face & warmth**;
  Body & gestures now also scored from the camera). Code: theme/assets/mb-cam.js (MB.Cam loader, MB.Body analyser).
- **VR:** Enter VR (immersive-vr) or "Audience in my room" (passthrough, immersive-ar), controller laser + trigger for panels.

**Members:**
- **Backstage** (`#home`): greeting, practise-next button, level/XP/streak/people faced, first-time goal picker and three ways to start, your talks, recent sessions, confidence trend, "work on this" (weakest skill → drill), nerves before/after bars, tip of the day.
- **Talks** (`#talks`, `#talks/new`, `#talks/<id>`): list (best score ring, practised count), ten templates (big-idea talk, lightning talk, wedding toast, tell me about yourself, team update, investor pitch, tribute, class presentation, asking for a raise, introduce yourself), paste-a-script splitter, cue-card editor (screen words per card, reorder, estimated length vs target at 140 wpm, craft tips).
- **Stage-fright ladder** (`#ladder`, open to everyone): eight rungs of graded exposure, from one kind face in the Interview Room to a tough 5,000-seat Arena with every distraction and questions. Each rung opens the stage with its room, crowd, mood and distractions preset (`#stage/rung:<n>`). A rung is climbed after a run that ends "a little nervous" or calmer, or after two runs; then the next unlocks. Guests can do rung 1.
- **The big day:** a talk can have a date and the questions you expect. Backstage shows a countdown card for the nearest one with a readiness ring (runs, best recent score, one run under pressure) and today's one step (first run, a drill for your weakest skill, a pressure run, a Q&A run, dress rehearsal, the day itself). In Q&A the audience asks your questions first.
- **Drills** (`#drills`, `#drills/handbook`): twelve drills (Power Pause, Metronome, Filler Zapper, Pitch Ladder, Back Row, Table Topics, Elevator Pitch, Lighthouse eye-contact beacons, Vocal Warm-up, Box Breathing, Hot Seat Q&A, Raise a Glass) with "For you" on the weakest skill; the speaker's handbook (before you go on, structure, voice, body and eyes, Q&A, after the talk).
- **Reports** (`#report/<id>`): score + change vs the last run, the eleven parts with what each measures (tap a line) and last-run ticks, a second-by-second timeline (loudness, pitch, pace band, pauses, hesitations, fading endings, card changes, gaze strip), playback of the recording kept on this device with a moving cursor, coach tips with drill buttons, the numbers, notes, delete.
- **Progress** (`#progress`): level (Open Mic → Legend), totals, Stage Confidence over time (click a point), 12-week calendar, skills first-five vs last-five, nerves trend, 16 badges, full history.
- **Moments and the talk walk** (`Moments.py`, `mb-walk.js`): the finished run drawn as a path across a stage; numbered markers are the seconds worth hearing again, each with what was measured, why it matters and what to try. Clicking plays that second. "Say it again" (`mb-retake.js`) redoes one moment and shows both numbers; nothing is saved. `#report/example` is a labelled example. `#compare/<id>` puts two takes on one stage (lifetime access, checked on the server).
- **A run is never lost** (`MB.Drafts`, IndexedDB `mrbigstage-drafts`): copied to the device every few seconds; a closed tab, a failed save, a full disk and an unplugged microphone all have a way on.
- **Your slides** (`mb-deck.js`, pdf.js 3.11 in `theme/assets`, IndexedDB `mrbigstage-decks`): a PDF on the stage's screen, a thumbnail of this and the next slide with your notes on the cue card and monitor, clicker and arrow keys, B blank, V look at the screen. Never uploaded. The report shows the time on each slide.
- **Things go wrong** (`WRONG` in `mb-stage.js`, `Moments.went_on`): cough, phone, latecomer, somebody leaving, hum, dead projector, microphone cut, one last question. "Calm the room" (C) ends it at once. The report gives the seconds to your next word and your pace before and after.
- **Countdown plan** (`#plan/<talk>`, `Talks.plan`), **opening line lab** (`#openings`), **thesis defence panel** (`#defence`, then `#stage/defence`; rules in `mb-prep.js`), **wedding speech** panel in the talk editor, **before and after clip** (under `#compare`), **your voice stays here** (`#voice`: counted list, real delete).
- **Club evening** (`#club`, `#evening/<code>`, `Clubs.py`): running order, timing lights, feedback only the speaker can read (key per speech), deleted 14 days after. First evening free, then the club pack (`CLUB_PRICE`). Not connected to any club organisation.
- **Accent-friendly:** no score uses recognised words or rising sentences. Profile has "clarity and pace only", your own words, and the language the transcript listens for.
- **Profile:** goal, favourite room, notes, coach, filler-word list, recording and transcript switches, delete recordings on this device.

**For admins** (`#admin`; your admin email (App Secret `admin_emails`) becomes an admin on first sign-in):
- **Stages:** sessions, minutes, speakers, average score; rooms and drills used, VR vs screen, average per skill, latest sessions (with/without demo speakers).
- **Feedback inbox, Users, Demo data** (four demo speakers with talks and 16 sessions each, getting better over time).

**Privacy:** the voice is analysed in the browser; only numbers are saved. Recordings stay in the browser (IndexedDB, the last 12 and the first take of each talk). The transcript (opt-in) sends the sound to the browser maker's speech service; the words are kept only on the device, next to the recording.

## Setting it up in Anvil (once)

1. In the Anvil editor: **Create app → Clone from GitHub**, and paste `https://github.com/arkulinskis/mrbigstage`.
2. **Users** service: email + password and "Continue with Google", sign-up allowed (already set in `anvil.yaml`; check it).
3. Open the app in the editor. If it shows a **Schema Mismatch** alert, choose **"The schema of the source code is correct"** so Anvil creates the tables.
4. **Run** it and sign up with **your admin email** (App Secret `admin_emails`) straight away (that account becomes the admin).
5. **Publish** (Publish → public URL, or your own domain). The microphone and VR need HTTPS, which Anvil provides.

<!-- libraries:start -->
## Libraries and outside services

What this project uses besides its own code. Generated by `APP_MAKER/tools/libraries.py`; to change it, edit `APP_MAKER/libraries/catalog.py` and re-run the script.

| Name | How it gets in | Used here for |
|---|---|---|
| [three.js](https://threejs.org) r158 | Copied into the app | Draws 3D scenes in the browser: shapes, lights, cameras, textures and VR. |
| [MediaPipe vision tasks](https://ai.google.dev/edge/mediapipe/solutions/guide) 0.10.14 | Loaded from a CDN | Google's small vision models for the browser: finding hands (21 points each), cutting a person out of a picture, and more. |
| [Arkvital music library (ArkMusic)](https://arkvital-media.addanapp.workers.dev) | Outside web service | Background music: the user's licensed Audiio tracks, streamed from our own Cloudflare R2 bucket by a small shared player. |
| [YouTube embeds](https://developers.google.com/youtube/player_parameters) | Outside web service | Plays a YouTube video inside the page (the privacy-friendlier youtube-nocookie address). |
| [Google Fonts](https://fonts.google.com) | Loaded from a CDN | Archivo, Inter |

**Built into the browser:** Canvas 2D, WebGL, WebXR, Speech synthesis, Speech recognition, Web Audio API, Camera, microphone and screen, MediaRecorder, localStorage, File downloads (Blob), IndexedDB.

**Anvil platform:** Anvil, Anvil Data Tables, Anvil Email, Anvil JS bridge (anvil.js), Anvil Secrets, Anvil Users, Anvil Google service, Anvil HTTP, Anvil timezones (anvil.tz).

**Build and test tools (not shipped):** axe-core, Node.js, Headless Chrome (DevTools Protocol), PyYAML.

<!-- libraries:end -->

## Working on it

See `.claude/skills/mrbigstage/SKILL.md`. In short:

```
python -I tools/check.py --ui                    # syntax, server tests, headless UI tests (a fake mic speaks) → ALL CHECKS PASSED
python -I tools/preview/devserver.py 8765        # the app on in-memory data: http://localhost:8765/  (?as=ana#home, ?as=admin#admin)
python tools/deploy.py                           # dry run (needs PyYAML, so no -I)
python tools/deploy.py --push "Message"          # deploy: commit + push to GitHub, Anvil pulls it
```

## Project layout

```
web/            core.js/core.css (engine + tokens), app.js (header, footer, icons), pages/*.html
  pages/_mb.html     MB: content cache, three.js loader, the voice analyser (MB.Voice), transcript, recordings, charts
  pages/_venue.html  MB.Venue (the seven 3D rooms + instanced reacting audience) and MB.CrowdAudio (synthesised crowd sounds)
  pages/stage.html   the stage: setup, green room, talk, Q&A, results, VR
client_code/    Main.py (the only Anvil form), legal.py
server_code/    content.py (venues, drills, templates, parts, badges…), Scoring.py, Talks.py, Sessions.py, DemoData.py, Admin.py, …
assets/         icon.svg + PNG icons, three.min.js (r158)
tools/          sync_to_anvil.py (settings + tables), deploy.py, check.py, preview/ (dev server, UI tests + speech.wav, screenshots), testing/
```
