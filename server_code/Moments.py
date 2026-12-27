"""The exact seconds of a run worth hearing again: what was measured there, why it matters and what to try.

find(metrics, timeline) reads only the numbers the browser sent (the timeline: loudness, pitch, syllables a second and
gaze every `step` seconds, plus events) and returns moments in time order:
  {"t", "end", "kind", "part", "good", "title", "why", "try", "w"}      t/end in seconds from the start of the run
Every title holds the number that was measured, so the speaker can press play and check it. pick() chooses the few that
everyone gets (Sessions.moments_for decides who gets the whole list). The limits below are rules of thumb and the
report says so.
"""
import math

FREE_FIX, FREE_GOOD = 3, 1
FAST_WPM = 190          # over a stretch of 5 seconds or more
FREEZE = 3.0            # silence in seconds
QUIET_DB = 12           # above the room noise
FLAT_ST = 0.8           # semitones of spread between half-second medians, over 10 seconds
AWAY = 6.0              # seconds without looking at the audience
WORDS = 1 / 1.45        # words a syllable, average for English


def _num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) else 0


def _secs(x):
    return ("%.1f" % x).rstrip("0").rstrip(".")


def _m(t, end, kind, part, title, why, tip, w, good=False):
    return {"t": round(max(0, t), 1), "end": round(max(t + 0.5, end), 1), "kind": kind, "part": part, "title": title,
            "why": why, "try": tip, "w": round(w, 2), "good": good}


def _runs(flags, step, shortest):
    """[(from, to)] in seconds of the stretches where flags stay true for at least `shortest` seconds."""
    out, start = [], None
    for i, f in enumerate(list(flags) + [False]):
        if f and start is None:
            start = i
        elif not f and start is not None:
            if (i - start) * step >= shortest:
                out.append((start * step, i * step))
            start = None
    return out


def _std(a):
    if len(a) < 2:
        return 0.0
    m = sum(a) / len(a)
    return math.sqrt(sum((x - m) ** 2 for x in a) / len(a))


def find(m, tl):
    m = m if isinstance(m, dict) else {}
    tl = tl if isinstance(tl, dict) else {}
    step = _num(tl.get("step")) or 1.0
    vol, pitch, rate = ([_num(x) for x in tl.get(k) or []] for k in ("vol", "pitch", "rate"))
    gaze = [int(_num(x)) for x in tl.get("gaze") or []]
    ev = [e for e in tl.get("events") or [] if isinstance(e, (list, tuple)) and len(e) >= 2]
    n = len(vol)
    if n * step < 8:
        return []
    out = []
    at = {k: [e for e in ev if e[1] == k] for k in ("pause", "filler", "card", "trail", "distract", "q")}
    near = lambda k, a, b: any(a <= e[0] <= b for e in at[k])   # noqa: E731

    # silences
    for e in at["pause"]:
        t, d = _num(e[0]), _num(e[2] if len(e) > 2 else 0)
        if d < FREEZE or near("q", t - 1, t + d + 8) or near("distract", t - 1, t + d):
            continue
        card = near("card", t - 2, t + d)
        out.append(_m(t, t + d, "freeze", "pauses", "A %s second silence%s" % (_secs(d), " while you changed cards" if card else ""),
                      "Up to about two seconds sounds deliberate. Past three, people start to wonder if you are lost.",
                      "Glance at the card before you stop talking, so the next idea is ready." if card else
                      "Say the first word of the next card out loud, even slowly. The rest follows.", (2 if card else 3.2) + d / 3))

    # hesitation sounds, grouped when they come close together
    group = []
    for e in at["filler"] + [[1e9, "filler", 0]]:
        if group and e[0] - group[-1][0] > 8:
            a, b, k = _num(group[0][0]), _num(group[-1][0]), len(group)
            long_ = max(_num(g[2] if len(g) > 2 else 0) for g in group)
            title = "%d hesitation sounds in %d seconds" % (k, max(1, round(b - a + 1))) if k > 1 else \
                "A hesitation sound" + (", held for %s s" % _secs(long_) if long_ else "")
            out.append(_m(a, b + max(0.6, long_), "filler", "fillers", title,
                          "A long, flat sound like \"um\" or \"uh\". One is normal. Several close together usually mean the next sentence was not ready.",
                          "Play it, then say that sentence again with silence where the sound was.", 1.8 + 1.1 * k))
            group = []
        group.append(e)

    # fast stretches: 5-second windows of continuous speech
    win = max(1, int(round(5 / step)))
    fast, speed = [False] * n, [0.0] * n
    for i in range(0, n - win + 1):
        voiced = sum(1 for v in vol[i:i + win] if v > 0) / float(win)
        w = sum(rate[i:i + win]) * step * WORDS / (win * step / 60.0) if len(rate) >= i + win else 0
        if voiced >= 0.8:
            for j in range(i, i + win):
                speed[j] = max(speed[j], w)
                if w >= FAST_WPM:
                    fast[j] = True
    for a, b in _runs(fast, step, 4):
        i, j = int(a / step), int(b / step)
        w = sum(rate[i:j]) * step * WORDS / ((b - a) / 60.0)
        if w < FAST_WPM - 15:
            continue
        out.append(_m(a, b, "fast", "pace", "About %d words a minute for %d seconds" % (round(w / 5.0) * 5, round(b - a)),
                      "Most people follow 130 to 165 easily. This stretch was quicker and had hardly a gap in it.",
                      "Find the one sentence here that matters most and stop for a full breath after it.", 2.2 + (w - FAST_WPM + 15) / 18.0 + (b - a) / 8))

    # quiet stretches
    quiet = [0 < v < QUIET_DB for v in vol]
    for a, b in _runs(quiet, step, 3):
        i, j = int(a / step), int(b / step)
        out.append(_m(a, b, "quiet", "projection", "Only about %d dB above the room for %d seconds" % (round(sum(vol[i:j]) / max(1, j - i)), round(b - a)),
                      "Under roughly 12 dB your voice starts to sink into the room noise. It can also mean you moved away from the microphone.",
                      "Say this line to somebody at the far wall.", 2 + (b - a) / 4))

    # flat stretches (left out when the speaker asked for clarity and pace only: melody differs between languages)
    pv = sorted(p for p in pitch if p > 0) if not m.get("plain") else []
    if pv:
        med, fw = pv[len(pv) // 2], max(1, int(round(10 / step)))
        flat = [False] * n
        for i in range(0, n - fw + 1, max(1, fw // 5)):
            st = [12 * math.log(p / med, 2) for p in pitch[i:i + fw] if med / 1.9 < p < med * 1.9]
            if len(st) >= 0.6 * fw and _std(st) < FLAT_ST:
                for j in range(i, i + fw):
                    flat[j] = True
        for a, b in _runs(flat, step, 9):
            out.append(_m(a, b, "flat", "expression", "Nearly one note for %d seconds" % round(b - a),
                          "Your pitch hardly moved here, so nothing tells the listener which word counts.",
                          "Pick one word in this stretch and go clearly up or down on it.", 2.2 + (b - a) / 12))

    # eyes away (only when they were measured)
    if gaze and m.get("tracked_gaze"):
        for a, b in _runs([g not in (1, 2, 3) for g in gaze], step, AWAY):
            i, j = int(a / step), int(b / step)
            notes = sum(1 for g in gaze[i:j] if g == 4) >= 0.5 * (j - i)
            out.append(_m(a, b, "away", "eyes", "%d seconds %s" % (round(b - a), "on your notes" if notes else "without looking at the audience"),
                          "We measure where your head points, not your eyes, so a quick glance is not counted against you.",
                          "Read the line in silence, look up, then say it." if notes else "Choose one friendly face and give them this whole sentence.",
                          2 + (b - a) / 5))

    # sentence endings
    for k, part, title, why, tip in (
            ("trail", "endings", "The end of this sentence fades", "The last word is often the one that matters, and it came out much quieter than the rest.",
             "Keep some breath for the last three words."),):
        for e in at[k]:
            t = _num(e[0])
            out.append(_m(t - 1.5, t + 0.3, k, part, title, why, tip, 1.6))

    # what worked
    best = None
    for e in at["pause"]:
        t, d = _num(e[0]), _num(e[2] if len(e) > 2 else 0)
        before = [v for v in vol[max(0, int((t - 3) / step)):int(t / step)]]
        if 0.8 <= d <= 2.4 and t > 3 and before and sum(1 for v in before if v > 0) >= 0.6 * len(before) \
                and not near("filler", t - 1.2, t + d + 1) and not near("distract", t - 1, t + d):
            q = 3 - abs(d - 1.4)
            if best is None or q > best["w"]:
                best = _m(t - 2.5, t + d + 0.5, "pause", "pauses", "A clean %s second pause" % _secs(d),
                          "You finished the thought, left it alone and went on without a filler sound.",
                          "Do exactly this after your most important line.", q, True)
    if best:
        out.append(best)
    if pv:
        lw, top = max(1, int(round(8 / step))), None
        for i in range(0, n - lw + 1, max(1, lw // 4)):
            st = [12 * math.log(p / med, 2) for p in pitch[i:i + lw] if med / 1.9 < p < med * 1.9]
            s = _std(st)
            if len(st) >= 0.6 * lw and 2.2 <= s <= 6 and not any(fast[i:i + lw]) and (top is None or s > top[0]):
                top = (s, i * step)
        if top:
            out.append(_m(top[1], top[1] + 8, "lively", "expression", "Your liveliest 8 seconds",
                          "Your pitch moved about %s semitones here, the most of the whole run at a speed people can follow." % _secs(top[0]),
                          "Listen to what you were talking about. More of that.", 2 + top[0] / 6, True))
    clean = [vol[i] > 0 or i * step < 1 for i in range(n)]
    bad = [(x["t"] - 0.5, x["end"]) for x in out if not x["good"]]
    calm = _runs([not any(a <= i * step <= b for a, b in bad) for i in range(n)], step, 20)
    if calm and any(clean):
        a, b = max(calm, key=lambda r: r[1] - r[0])
        out.append(_m(a, b, "steady", "pace", "%d seconds with nothing to flag" % round(b - a),
                      "Speed, volume and silences all stayed in the comfortable range.", "This is your normal. Start the next run like this.", 1.5 + (b - a) / 60, True))
    out.sort(key=lambda x: (x["t"], x["kind"]))
    return out[:80]


def pick(moments, fix=FREE_FIX, good=FREE_GOOD):
    """The most useful few: the heaviest of each kind first, so three moments teach three things."""
    chosen = []
    for want, count in ((False, fix), (True, good)):
        pool = sorted([x for x in moments if x["good"] is want], key=lambda x: -x["w"])
        first, rest, seen = [], [], set()
        for x in pool:
            (rest if x["kind"] in seen else first).append(x)
            seen.add(x["kind"])
        chosen += (first + rest)[:count]
    return sorted(chosen, key=lambda x: x["t"])


def answers(tl):
    """How each audience question went: [{q, t, secs, wait}] (wait = silence before the first word)."""
    tl = tl if isinstance(tl, dict) else {}
    step, vol = _num(tl.get("step")) or 1.0, [_num(v) for v in tl.get("vol") or []]
    total = len(vol) * step
    qs = [e for e in tl.get("events") or [] if isinstance(e, (list, tuple)) and len(e) > 2 and e[1] == "q"]
    out = []
    for i, e in enumerate(qs):
        t, end = _num(e[0]), _num(qs[i + 1][0]) if i + 1 < len(qs) else total
        said = [k * step for k in range(int(t / step), min(len(vol), int(end / step))) if vol[k] > 0]
        out.append({"q": str(e[2] or "Question"), "t": round(t, 1), "secs": round(said[-1] - said[0] + step, 1) if said else 0,
                    "wait": round(said[0] - t, 1) if said else None})
    return out


# what each mishap was, for the report: (what happened, seconds our own sound covered your voice)
WRONG = {"cough": ("Somebody coughed", 0.8), "phone": ("A phone rang", 4.4), "late": ("Somebody came in late", 0), "leave": ("Somebody left", 0),
         "feedback": ("The speakers hummed", 1.5), "projector": ("The projector went dark", 0), "mic": ("Your microphone cut out", 0),
         "question": ("One more question, just when you were done", 0)}


def _pace(rate, vol, step, a, b):
    """Words a minute while speaking between a and b seconds, or None with less than 4 seconds of speech."""
    i, j = max(0, int(a / step)), max(0, int(b / step))
    said = sum(1 for v in vol[i:j] if v > 0) * step
    return sum(rate[i:j]) * step * WORDS / (said / 60.0) if said >= 4 else None


def went_on(tl):
    """How the speaker went on after each mishap, only from what was measured:
    [{t, kind, what, wait (seconds to the next word, None = none heard), before, after (words a minute), say}]"""
    tl = tl if isinstance(tl, dict) else {}
    step = _num(tl.get("step")) or 1.0
    vol, rate = [_num(v) for v in tl.get("vol") or []], [_num(v) for v in tl.get("rate") or []]
    ev = [e for e in tl.get("events") or [] if isinstance(e, (list, tuple)) and len(e) > 2]
    out = []
    for i, e in enumerate(ev):
        if e[1] != "distract" or str(e[2]) not in WRONG:
            continue
        kind, t = str(e[2]), _num(e[0])
        what, cover = WRONG[kind]
        wait = None
        for f in ev[i + 1:]:
            if f[1] == "distract":
                break
            if f[1] == "went" and str(f[2]).startswith(kind + "|"):
                try:
                    wait = max(0.0, float(str(f[2]).split("|")[1]))
                except ValueError:
                    wait = None
                break
        row = {"t": round(t, 1), "kind": kind, "what": what, "wait": wait, "before": None, "after": None}
        if kind == "question":
            row["say"] = "It is with your answers."
        elif not any(f[1] == "went" for f in ev):
            continue   # a run from before this was measured
        elif wait is None:
            row["say"] = "No words in the 15 seconds after it, or the run ended there."
        else:
            a, b = _pace(rate, vol, step, t - 15, t), _pace(rate, vol, step, t + cover + wait, t + cover + wait + 15)
            row["before"], row["after"] = (None if x is None else int(round(x)) for x in (a, b))
            say = "You went straight on." if wait < 0.7 else "You took %s s, then went on." % _secs(wait)
            if a and b:
                d = b - a
                say += " Same pace as before (about %d words a minute)." % round(b) if abs(d) < 12 else \
                    " Then a little %s: %d words a minute, %d before." % ("faster" if d > 0 else "slower", round(b), round(a))
            row["say"] = say
        out.append(row)
    return out


def card_times(m, tl):
    """Seconds spent on each slide or cue card: [{n, secs, inside}]. Going back adds to that card's time. [] with one card or none."""
    m, tl = m if isinstance(m, dict) else {}, tl if isinstance(tl, dict) else {}
    total = int(_num(m.get("cards")))
    ev = [(_num(e[0]), int(_num(e[2]))) for e in tl.get("events") or [] if isinstance(e, (list, tuple)) and len(e) > 2 and e[1] == "card"]
    if not ev or (total and total < 2):
        return []
    end = _num(m.get("talk_secs")) or _num(m.get("secs")) or len(tl.get("vol") or []) * (_num(tl.get("step")) or 1.0)
    n = min(200, max([total] + [i for _, i in ev]) if not total else total)   # 200 = the most slides a deck may have
    secs, at, cur = [0.0] * max(1, n), 0.0, 0
    for t, i in ev + [(end, -1)]:
        t = min(t, end)
        if 0 <= cur < len(secs):
            secs[cur] += max(0.0, t - at)
        at, cur = t, i
    inside = set(tl.get("inside") or [])
    return [{"n": i + 1, "secs": round(s, 1), "inside": i in inside} for i, s in enumerate(secs)]
