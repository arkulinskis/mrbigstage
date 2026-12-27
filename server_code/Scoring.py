"""Turns what the browser measured during a talk into scores, the overall Stage Confidence and coaching tips.

The browser (MB.Voice + the stage page in web/pages) listens to the microphone and watches the head and hands
(VR controllers, or the camera through MB.Body in mb-cam.js), and sends only numbers (never audio or pictures). clean() keeps the known keys, as numbers, in sane ranges; score() returns
{"confidence", "parts": {key: 0-100 or None}, "band", "tips", "facts"}. A part is None when it can't be judged
(e.g. eye contact in a voice-only session, timing without a target, too little speech).

What "confidence" means here: an audience hears confidence as a combination of things, so no single number
decides it. Each part is scored against what good speakers do (content.PARTS has the ideal ranges), then
weighted: fillers, pace, pauses, vocal variety and eye contact count most.
"""
from typing import Any
import math

from . import content

# key -> (min, max) accepted from the browser; anything else is dropped
FIELDS = {
    "secs": (0, 7200), "span_secs": (0, 7200), "speak_secs": (0, 7200), "start_delay": (0, 600), "target_secs": (0, 7200),
    "syllables": (0, 100000), "words": (0, 30000), "art_rate": (0, 12), "pace_cv": (0, 3), "rush": (0, 5),
    "pauses": (0, 5000), "pause_long": (0, 1000), "pause_mean": (0, 60), "pause_longest": (0, 600), "pause_card": (0, 1000),
    "fillers": (0, 5000), "word_fillers": (0, 5000),
    "vol_snr": (-20, 90), "vol_var": (0, 40), "quiet_share": (0, 1),
    "pitch_med": (0, 1000), "pitch_std": (0, 24), "pitch_range": (0, 48), "monotone_share": (0, 1),
    "jitter": (0, 12), "shimmer": (0, 24), "clarity": (0, 1), "centroid": (0, 12000),
    "phrases": (0, 5000), "uptalk": (0, 5000), "trail": (0, 5000),
    "gaze_aud": (0, 1), "gaze_l": (0, 1), "gaze_c": (0, 1), "gaze_r": (0, 1), "gaze_down": (0, 1), "gaze_back": (0, 7200),
    "holds_pm": (0, 60), "gest_share": (0, 1), "sway": (0, 5),
    "face_share": (0, 1), "smile_share": (0, 1), "blink_pm": (0, 120), "upright_share": (0, 1), "face_touch": (0, 1000),
    "distractions": (0, 100), "recovered": (0, 100), "cards": (0, 500), "slides": (0, 500), "questions": (0, 20), "answer_secs": (0, 3600), "talk_secs": (0, 7200),
    "beacons": (0, 200), "beacons_hit": (0, 200),
}
FLAGS = {"transcript", "tracked_gaze", "tracked_hands", "tracked_face", "plain"}
# Accents: nothing here may cost points for how somebody's language sounds. Rising sentence ends are only stored, pace
# comes from the beats in the voice (never from recognised words), recognised filler words are shown but not scored, and
# with "plain" (Profile: clarity and pace only) the two melody and timbre parts are left out of the score altogether.
MELODY = ("expression", "steadiness")
WORDS_PER_SYLLABLE = 1 / 1.45  # average for English speech


def clean(m):
    out = {}
    if not isinstance(m, dict):
        return out
    for k, (lo, hi) in FIELDS.items():
        v = m.get(k)
        if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v or v in (float("inf"), float("-inf")):
            continue
        out[k] = round(min(hi, max(lo, float(v))), 4)
    for k in FLAGS:
        if k in m:
            out[k] = bool(m.get(k))
    fw = m.get("filler_words")
    if isinstance(fw, dict):
        out["filler_words"] = {str(w)[:24]: int(min(999, max(0, n))) for w, n in list(fw.items())[:20]
                               if isinstance(n, (int, float)) and not isinstance(n, bool) and n > 0}
    return out


def band(x, bad_lo, good_lo, good_hi, bad_hi):
    """100 inside [good_lo, good_hi], falling straight to 0 at bad_lo / bad_hi."""
    if x is None:
        return None
    if good_lo <= x <= good_hi:
        return 100.0
    if x < good_lo:
        return 0.0 if x <= bad_lo else 100.0 * (x - bad_lo) / (good_lo - bad_lo)
    return 0.0 if x >= bad_hi else 100.0 * (bad_hi - x) / (bad_hi - good_hi)


def clamp(x, lo=0.0, hi=100.0):
    return max(lo, min(hi, x))


def wpm(m):
    span = m.get("span_secs") or m.get("secs") or 0
    if span < 5:
        return None
    return (m.get("syllables") or 0) * WORDS_PER_SYLLABLE / (span / 60.0)


def talk_secs(m):
    """The talk itself, without the questions afterwards (runs saved before Dec 2026 only have the total)."""
    return m.get("talk_secs") or m.get("secs") or 0


def parts(m):
    """Each part 0-100 (rounded) or None."""
    speak = m.get("speak_secs") or 0
    span = max(1.0, m.get("span_secs") or m.get("secs") or 1)
    mins = span / 60.0
    enough = speak >= 8
    P = {}

    w = wpm(m)
    if enough and w is not None:
        s = band(w, 70, 128, 168, 230)
        s -= 40 * max(0.0, (m.get("pace_cv") or 0) - 0.35)          # big swings in speed
        s -= 60 * max(0.0, (m.get("rush") or 1) - 1.2)               # speeding up at the end
        P["pace"] = clamp(s)
    else:
        P["pace"] = None

    if enough:
        rate = (m.get("pauses") or 0) / mins
        s = 0.7 * band(rate, 0.5, 3, 16, 32) + 0.3 * band(m.get("pause_mean") or 0, 0.25, 0.55, 1.9, 4.5)
        s -= 7 * max(0.0, (m.get("pause_long") or 0) - (m.get("pause_card") or 0) * 0.5)  # freezes (card changes are half forgiven)
        P["pauses"] = clamp(s)
    else:
        P["pauses"] = None

    if enough:
        fpm = (m.get("fillers") or 0) / mins
        P["fillers"] = clamp(100 - 13 * fpm)
    else:
        P["fillers"] = None

    if enough and m.get("vol_snr") is not None:
        s = 0.75 * band(m.get("vol_snr"), 4, 16, 45, 70) + 0.25 * band(m.get("vol_var") or 0, 0.8, 2.5, 8, 15)
        s -= 45 * (m.get("quiet_share") or 0)
        P["projection"] = clamp(s)
    else:
        P["projection"] = None

    if enough and m.get("pitch_std") is not None:
        s = 0.7 * band(m.get("pitch_std"), 0.6, 2.0, 6.0, 10) + 0.3 * (100 - 100 * (m.get("monotone_share") or 0))
        P["expression"] = clamp(s)
    else:
        P["expression"] = None

    if enough and m.get("jitter") is not None:
        j = 100 * clamp((1.25 - m.get("jitter")) / (1.25 - 0.35), 0, 1)
        sh = 100 * clamp((4.5 - (m.get("shimmer") or 0)) / (4.5 - 1.6), 0, 1)
        cl = band(m.get("clarity") or 0, 0.3, 0.62, 1, 1.1)
        P["steadiness"] = clamp(0.45 * j + 0.2 * sh + 0.35 * cl)
    else:
        P["steadiness"] = None

    ph = m.get("phrases") or 0
    if enough and ph >= 3:
        P["endings"] = clamp(100 - 160 * max(0.0, (m.get("trail") or 0) / ph - 0.08))
    else:
        P["endings"] = None

    if m.get("tracked_gaze") and span >= 10:
        aud = m.get("gaze_aud") or 0
        shares = [m.get("gaze_l") or 0, m.get("gaze_c") or 0, m.get("gaze_r") or 0]
        tot = sum(shares) or 1
        ent = -sum((x / tot) * math.log(x / tot) for x in shares if x > 0) / math.log(3)  # 1 = perfectly even
        s = 0.5 * band(aud, 0.15, 0.68, 1, 1.1) + 0.3 * 100 * ent + 0.2 * band(m.get("holds_pm") or 0, 0.5, 4, 14, 30)
        s -= 1.5 * max(0.0, (m.get("gaze_back") or 0) - 2)
        if m.get("beacons"):
            s = 0.6 * s + 40 * ((m.get("beacons_hit") or 0) / m.get("beacons"))
        P["eyes"] = clamp(s)
    else:
        P["eyes"] = None

    if m.get("tracked_hands") and span >= 10:
        s = 0.6 * band(m.get("gest_share") or 0, 0.02, 0.18, 0.6, 0.95) + 0.4 * 100 * clamp((0.4 - (m.get("sway") or 0)) / (0.4 - 0.1), 0, 1)
        if m.get("upright_share") is not None:   # the camera also sees posture and hands at the face
            s = 0.8 * s + 20 * m["upright_share"]
            s -= 6 * max(0.0, (m.get("face_touch") or 0) / mins - 0.5)
        P["presence"] = clamp(s)
    else:
        P["presence"] = None

    if m.get("tracked_face") and span >= 10:   # the camera: a face that smiles now and then, eyes that blink calmly
        s = 0.65 * band(m.get("smile_share") or 0, -0.1, 0.12, 0.65, 0.95) + 0.35 * band(m.get("blink_pm") or 0, -4, 6, 26, 48)
        P["face"] = clamp(s)
    else:
        P["face"] = None

    tgt, took = m.get("target_secs") or 0, talk_secs(m)
    if tgt >= 10 and took >= 5:
        P["timing"] = clamp(band(took / tgt, 0.45, 0.9, 1.1, 1.6))
    else:
        P["timing"] = None

    if m.get("plain"):
        for k in MELODY:
            P[k] = None
    return {k: (None if v is None else int(round(v))) for k, v in P.items()}


def confidence(p):
    num = den = 0.0
    for part in content.PARTS:
        v = p.get(part["key"])
        if v is not None:
            w: Any = part["weight"]
            num += v * w
            den += w
    return int(round(num / den)) if den else None


def facts(m):
    """Plain numbers for the report, rounded for people."""
    span = max(1.0, m.get("span_secs") or m.get("secs") or 1)
    w = wpm(m)
    f = {"wpm": None if w is None else int(round(w)),
         "fillers_pm": round((m.get("fillers") or 0) / (span / 60.0), 1),
         "pauses_pm": round((m.get("pauses") or 0) / (span / 60.0), 1),
         "speak_share": round((m.get("speak_secs") or 0) / span, 2)}
    c = m.get("centroid")
    if c:
        f["timbre"] = "warm and dark" if c < 1200 else "balanced" if c < 2200 else "bright"
    pm = m.get("pitch_med")
    if pm:
        f["voice"] = "low" if pm < 140 else "middle" if pm < 210 else "high"
    return f


def _tip(key, m, f):
    if key == "pace":
        w = f.get("wpm") or 0
        if w > 168:
            return "You averaged %d words a minute. Aim for 130 to 165: land the last word of each sentence, then take a breath." % w
        if w and w < 128:
            return "At %d words a minute you may lose energy. Speed up for stories, slow down only for the big ideas." % w
        if (m.get("rush") or 1) > 1.2:
            return "You sped up towards the end. Mark your last two cards \"slow\" and finish at the pace you started."
        return "Your speed swings a lot. Try the Metronome drill to find a steady 140."
    if key == "pauses":
        if (m.get("pause_long") or 0) > 2:
            return "You froze for more than three seconds %d times. When you lose your place, look at the card, smile, and pick up the idea, not the words." % int(m.get("pause_long"))
        return "You paused %.1f times a minute. Pause after every key sentence; it feels long to you and confident to them." % f.get("pauses_pm", 0)
    if key == "fillers":
        return "About %.1f hesitation sounds a minute. When you feel an um coming, close your mouth and pause instead." % f.get("fillers_pm", 0)
    if key == "projection":
        if (m.get("quiet_share") or 0) > 0.2:
            return "Parts of your talk were too quiet for the back row. Breathe low into your belly and aim your voice at the last seat."
        return "Your volume stays flat. Drop to almost a whisper for one line, then come back strong: contrast makes people listen."
    if key == "expression":
        return "Your pitch moved about %.1f semitones. Let it climb for questions and excitement, and fall to land statements." % (m.get("pitch_std") or 0)
    if key == "steadiness":
        return "Your pitch or loudness wobbled a little from moment to moment. Nerves can do that, and so can a cold or a weak microphone. Two rounds of box breathing and a hum before you start steady it."
    if key == "endings":
        ph = m.get("phrases") or 1
        return "%d of %d sentences faded away at the end. Keep full volume to the very last word." % (int(m.get("trail") or 0), int(ph))
    if key == "eyes":
        aud = m.get("gaze_aud") or 0
        if aud < 0.6:
            return "You looked at the audience %d%% of the time. Glance at the card, take the idea, then look up before you speak." % int(aud * 100)
        sides = [("left", m.get("gaze_l") or 0), ("centre", m.get("gaze_c") or 0), ("right", m.get("gaze_r") or 0)]
        low = min(sides, key=lambda x: x[1])
        return "The %s of the room got little attention. Give each section a whole sentence, then move on." % low[0]
    if key == "presence":
        if (m.get("sway") or 0) > 0.3:
            return "You swayed quite a bit. Plant your feet; move with purpose to a new spot, then stand still."
        if m.get("face_touch") and m["face_touch"] / max(0.2, (m.get("span_secs") or m.get("secs") or 60) / 60.0) > 0.5:
            return "Your hands went to your face %d times. People notice that more than you do: rest them loosely at your sides or together at your waist between gestures." % int(m["face_touch"])
        if m.get("upright_share") is not None and m["upright_share"] < 0.7:
            return "You slumped for %d%% of the talk. Feet under your shoulders, chest up, crown of the head to the ceiling, then breathe." % int(100 - m["upright_share"] * 100)
        return "Your hands stayed low or out of sight. Let gestures happen above the waist, palms open, to show size, number and direction."
    if key == "face":
        if (m.get("blink_pm") or 0) > 30:
            return "You blinked about %d times a minute (8 to 25 is usual). Nerves can do that, and so can a dry room or a bright screen. Try a slow breath out before each new point." % int(m.get("blink_pm"))
        return "You smiled %d%% of the time. Smile on your first line and at every story: the room smiles back and relaxes." % int((m.get("smile_share") or 0) * 100)
    if key == "timing":
        tgt, secs = m.get("target_secs") or 0, talk_secs(m)
        if secs > tgt:
            return "You ran %d seconds over. Cut one example rather than talking faster." % int(secs - tgt)
        return "You finished %d seconds early. Pause more, and let your best story breathe." % int(tgt - secs)
    return ""


def reasons(p, m, f):
    """One sentence a part: the measured numbers behind the score, or why there is none. Shown beside every bar."""
    out, mins = {}, max(1.0, m.get("span_secs") or m.get("secs") or 1) / 60.0
    short = (m.get("speak_secs") or 0) < 8
    voice = "Not scored: fewer than 8 seconds of speech."
    plural = lambda n, w: "%d %s%s" % (n, w, "" if n == 1 else "s")   # noqa: E731
    pct = lambda x: "%d%%" % round((x or 0) * 100)   # noqa: E731
    for key in p:
        if key in MELODY and m.get("plain") and p[key] is None:
            out[key] = "Left out: you asked for feedback on clarity and pace only (Profile)."
            continue
        if p[key] is None:
            out[key] = {"eyes": "Not measured. It needs VR, the camera, or looking around with the mouse.",
                        "presence": "Not measured. It needs VR controllers, or the camera with your shoulders in the picture.",
                        "face": "Not measured. It needs the camera.",
                        "timing": "Not scored: this run had no target length.",
                        "endings": voice if short else "Not scored: fewer than 3 full sentences were heard."}.get(key, voice if short else "Not enough voice was heard to judge this.")
            continue
        if key == "pace":
            t = "%d words a minute on average" % (f.get("wpm") or 0)
            if (m.get("rush") or 1) > 1.2:
                t += ", and the last third was %d%% faster than the first" % round((m["rush"] - 1) * 100)
            elif (m.get("pace_cv") or 0) > 0.35:
                t += ", with big swings between slow and fast"
        elif key == "pauses":
            t = "%s of half a second or more (%.1f a minute), %.1f s on average" % (plural(int(m.get("pauses") or 0), "pause"), f.get("pauses_pm") or 0, m.get("pause_mean") or 0)
            if m.get("pause_long"):
                t += "; %d lasted 3 s or longer" % int(m["pause_long"])
        elif key == "fillers":
            a, b = int(m.get("fillers") or 0), int(m.get("word_fillers") or 0)
            t = "%s in %s" % (plural(a, "hesitation sound"), "%.1f min" % mins)
            if m.get("transcript") and b:
                t += ". The transcript also shows %s, which don't count" % plural(b, "filler word")
        elif key == "projection":
            t = "Your voice sat %d dB above the room noise and moved by %.1f dB" % (round(m.get("vol_snr") or 0), m.get("vol_var") or 0)
            if m.get("quiet_share"):
                t += "; %s of it was hard to hear" % pct(m["quiet_share"])
        elif key == "expression":
            t = "Your pitch moved by %.1f semitones" % (m.get("pitch_std") or 0)
            if m.get("monotone_share"):
                t += "; %s of the 10-second stretches were nearly flat" % pct(m["monotone_share"])
        elif key == "steadiness":
            t = "Tiny pitch wobble of %.2f semitones, and a voice that is %s clear. The microphone matters here too" % (m.get("jitter") or 0, pct(m.get("clarity")))
        elif key == "endings":
            t = "Of %d sentences, %d faded away at the end" % (int(m.get("phrases") or 0), int(m.get("trail") or 0))
        elif key == "eyes":
            t = "%s of the time facing the audience: %s left, %s centre, %s right" % (pct(m.get("gaze_aud")), pct(m.get("gaze_l")), pct(m.get("gaze_c")), pct(m.get("gaze_r")))
        elif key == "presence":
            t = "Hands moving above the waist %s of the time, swaying %.2f m a second" % (pct(m.get("gest_share")), m.get("sway") or 0)
            if m.get("face_touch"):
                t += ", %s to your face" % plural(int(m["face_touch"]), "touch").replace("touchs", "touches")
        elif key == "face":
            t = "Smiling %s of the time, %d blinks a minute" % (pct(m.get("smile_share")), round(m.get("blink_pm") or 0))
        elif key == "timing":
            d = int(round(talk_secs(m) - (m.get("target_secs") or 0)))
            t = "On the second" if d == 0 else "%d seconds %s your target" % (abs(d), "over" if d > 0 else "under")
        else:
            t = ""
        out[key] = t + "." if t else ""
    return out


def tips(p, m, f, n=3):
    order = sorted([(v, k) for k, v in p.items() if v is not None])
    out = []
    by_key = {x["key"]: x for x in content.PARTS}
    for v, k in order:
        if v >= 88 or len(out) >= n:
            break
        out.append({"part": k, "label": by_key[k]["label"], "score": v, "text": _tip(k, m, f), "drill": by_key[k]["drill"]})
    return out


def strengths(p, n=2):
    by_key = {x["key"]: x["label"] for x in content.PARTS}
    best = sorted([(v, k) for k, v in p.items() if v is not None and v >= 75], reverse=True)[:n]
    return [{"part": k, "label": by_key[k], "score": v} for v, k in best]


def score(metrics):
    m = clean(metrics)
    p = parts(m)
    f = facts(m)
    c = confidence(p)
    return {"confidence": c, "parts": p, "band": content.band_for(c, talk_secs(m)), "tips": tips(p, m, f), "strengths": strengths(p), "reasons": reasons(p, m, f),
            "facts": f, "metrics": m, "enough": (m.get("speak_secs") or 0) >= 8}
