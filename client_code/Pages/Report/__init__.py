import json

import anvil.server
from anvil import *
from anvil.js import window

from ._anvil_designer import ReportTemplate
from ... import lifetime, mb, router, state

FACES = ["", "😌", "🙂", "😬", "😰", "😱"]


def r1(x, k=0):
    """A number rounded to k decimals, shown without trailing zeros; '–' when unknown."""
    if x is None:
        return "–"
    return "%g" % round(x, k)


def pct(x):
    return "%d%%" % round((x or 0) * 100)


class Report(ReportTemplate):
    """#report/<session id> (saved, members), #report/guest (the guest's preview, kept in this tab's sessionStorage by
    the stage) and #report/example. Score ring, the run as a path across the stage with its recording and transcript
    (Components/TalkWalk), the moments (server Moments.py; every one of them with lifetime access), the eleven skills
    with their reasons, coaching tips, answers, timeline, numbers, notes, a picture to share, delete."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.sid = args[0] if args else "guest"
        self.guest, self.example = self.sid == "guest", self.sid == "example"
        self.moments_panel.add_event_handler("x-play", self._play)
        self.moments_panel.add_event_handler("x-hush", self._hush)
        self.c = mb.content()
        self.body.visible = False
        self.missing.visible = False
        if self.example:
            d = self._from_example()
        elif self.guest:
            d = self._from_guest()
        else:
            r = anvil.server.call("get_report", self.sid)
            d = r.get("report") if r.get("ok") else None
            if d is None:
                self.missing_title.text = "That report isn't available"
        if d is None:
            self.missing.visible = True
            return
        self.d = d
        self.body.visible = True
        self._draw()

    def _from_guest(self):
        try:
            g = json.loads(window.sessionStorage.getItem("mb.guestReport") or "null")
        except Exception:
            g = None
        if not g:
            return None
        p, sc = g["payload"], g["score"]
        return {"id": "guest", "title": p.get("title"), "venue": p.get("venue"), "crowd": p.get("crowd"), "mode": p.get("mode"),
                "seconds": p["metrics"].get("secs"), "confidence": sc.get("confidence"), "created": None,
                "parts": sc.get("parts"), "metrics": p.get("metrics"), "timeline": g.get("timeline") or {}, "band": sc.get("band"),
                "tips": sc.get("tips"), "strengths": sc.get("strengths"), "facts": sc.get("facts"), "before": None, "reflection": "",
                "reasons": sc.get("reasons") or {}, "moments": g.get("moments") or {}, "answers": g.get("answers") or [], "went": g.get("went") or [], "cards": g.get("cards") or [],
                "kind": p.get("kind"), "drill": p.get("drill"), "talk_id": None, "guest": True}

    def _from_example(self):
        x = self.c["example"]
        sc = x["score"]
        return dict(sc, id="example", title=x["title"], venue="redcircle", crowd=1200, mode="flat", seconds=x["metrics"]["secs"], metrics=x["metrics"],
                    timeline=x["timeline"], moments=x["moments"], answers=[], before=None, reflection="", kind="sample", guest=True, created=None)

    def _play(self, t, end, **event_args):
        self.walk.play(t, end)

    def _hush(self, **event_args):
        self.walk.stop()

    def _moments(self, d):
        mo = d.get("moments") or {}
        may_retake = None if self.example else d.get("timeline")
        items = [dict(x, n=i + 1, timeline=may_retake) for i, x in enumerate(mo.get("list") or [])]
        self.moments_part.visible = bool(items)
        self.moments_panel.items = items
        locked = mo.get("locked") or 0
        self.more_button.visible = locked > 0
        self.more_button.text = "%s in this run" % state.plural(locked, "more moment")
        note = "The numbers match the markers on the stage. Press one to go there. The limits behind them (3 seconds, 190 words a minute) are rules of thumb, so trust your ear over ours."
        if self.example:
            note = "A computer voice read this short toast and the app measured the sound. Where it \"looked\" was added by hand. The average is high, and still about ten seconds would lose the room: that is what the moments are for."
        self.moments_note.text = note
        tl = d.get("timeline") or {}
        self.walk_part.visible = self.line_part.visible = bool(tl.get("vol"))
        if tl.get("vol"):
            self.walk.load(tl, [dict(x, timeline=None) for x in items], tape_id=None if self.example else d["id"], src="_/theme/example-talk.mp3" if self.example else None,
                           title=d.get("title") or "", fillers=d.get("fillers") or self.c.get("fillers") or "", own=d.get("my_words") or "")

    @handle("more_button", "click")
    def more_button_click(self, **event_args):
        if lifetime.gate("Every moment"):
            router.show()   # bought meanwhile: fetch the whole list

    def _draw(self):
        d, c = self.d, self.c
        m, f, p, before = d.get("metrics") or {}, d.get("facts") or {}, d.get("parts") or {}, d.get("before")
        conf = d.get("confidence")
        # hero
        self.ring.visible = conf is not None
        self.breath.visible = conf is None
        self.ring.label = d["band"]["name"] if d.get("band") else ""
        self.ring.score = conf
        self.kicker.text = "Example: a computer voice" if self.example else "Preview report" if d.get("guest") else "Report · " + mb.date_time(d.get("created"))
        self.title.text = d.get("title") or "Talk"
        state.heading(self.title, 1)
        self.band_line.text = d["band"]["line"] if d.get("band") else "No voice score for this one."
        mode = {"vr": "In VR", "ar": "Passthrough", "cam": "With the camera"}.get(d.get("mode"), "On screen")
        bits = [mb.venue_name(d.get("venue")), "%s people" % mb.num(d.get("crowd")), mb.fmt_secs(d.get("seconds")), mode]
        if d.get("mood"):
            bits.append("%s crowd" % d["mood"])
        self.meta.text = " · ".join(bits)
        delta = conf - before["confidence"] if before and conf is not None and before.get("confidence") is not None else None
        self.delta_box.visible = delta is not None
        if delta is not None:
            self.delta.text = ("+" if delta >= 0 else "") + str(delta)
            self.delta.role = ["rp-delta-n", "up" if delta >= 0 else "down"]
            self.delta_note.text = "vs your last run (%s)" % before["confidence"]
        # actions
        again = ("stage/drill:" + d["drill"]) if d.get("drill") else ("stage/" + d["talk_id"]) if d.get("talk_id") else \
            "stage/sample" if d.get("kind") == "sample" else "stage/free"
        state.set_attr(self.again, "href", "#" + again)
        self.progress_link.visible = not d.get("guest")
        self.compare_link.visible = not d.get("guest") and conf is not None and (d.get("takes") or 0) > 1
        state.set_attr(self.compare_link, "href", router.href("compare", d["id"], (before or {}).get("id")))
        # skills
        self.parts_panel.items = [{"label": pp["label"], "icon": pp["icon"], "score": p.get(pp["key"]), "what": pp["what"], "ideal": pp["ideal"], "reason": (d.get("reasons") or {}).get(pp["key"]),
                                   "mark": (before.get("parts") or {}).get(pp["key"]) if before else None} for pp in c["parts"]]
        self.parts_note.text = "Tap a line to see what it measures and what we aim for. %sThe targets are rules of thumb from what most listeners find easy to follow, not laws." % (
            "The thin tick is your previous run. " if before else "")
        # coach
        tips = d.get("tips") or []
        self.tips_panel.items = tips
        self.no_tips.visible = not tips
        self.no_tips.text = "Nothing to coach here: this one was about calming down." if conf is None else \
            "Every part scored 88 or more. Spellbinding. Try a tougher crowd or a bigger room."
        strengths = d.get("strengths") or []
        self.strengths_part.visible = bool(tips) and bool(strengths)
        self.strengths_panel.items = [{"text": "%s %s" % (s["label"], s["score"]), "kind": "good"} for s in strengths]
        # timeline + recording
        tl = d.get("timeline") or {}
        self.timeline.content = window.MB.timeline(mb.js(tl), mb.js({"cursor": True}))
        self.legend.content = window.MB.timelineLegend(bool(tl.get("gaze")))
        self._moments(d)
        ans = d.get("answers") or []
        self.answers_part.visible = bool(ans)
        self.answers_panel.items = [{"q": a["q"], "v": "no answer heard" if not a["secs"] else "%s, after %s s" % (mb.fmt_secs(a["secs"]), r1(max(0, a["wait"] or 0), 1))}
                                    for a in ans]
        went = d.get("went") or []
        self.went_part.visible = bool(went)
        self.went_panel.items = [{"head": "%s, %s" % (mb.fmt_secs(w["t"]), w["what"][0].lower() + w["what"][1:]), "say": w["say"]} for w in went]
        ct = d.get("cards") or []
        self.cards_part.visible = len(ct) > 1
        slides = bool(m.get("slides"))
        top = max([x["secs"] for x in ct] or [1]) or 1
        self.cards_panel.items = [{"name": "%s %d" % ("Slide" if slides else "Card", x["n"]), "secs": x["secs"], "share": round(x["secs"] / float(top) * 100), "inside": x.get("inside")} for x in ct]
        self.cards_title.text = "Time on each %s" % ("slide" if slides else "card")
        state.heading(self.cards_title, 2)
        long = [x for x in ct if x.get("inside") and x["secs"] > 20]
        self.cards_note.visible = any(x.get("inside") for x in ct)
        self.cards_note.text = "The yellow bars are the cards you marked as inside jokes. %s" % (
            "Card %s took over 20 seconds, which is long for people who weren't there." % ", ".join(str(x["n"]) for x in long) if long else "All under 20 seconds.")
        self._card()
        # numbers
        nums = [(f.get("wpm") if f.get("wpm") is not None else "–", "words a minute"),
                (r1(f.get("fillers_pm"), 1), "hesitations a minute"), (r1(f.get("pauses_pm"), 1), "pauses a minute"),
                (r1(m.get("pause_longest"), 1) + " s" if m.get("pause_longest") is not None else "–", "longest pause"),
                (r1(m.get("start_delay"), 1) + " s" if m.get("start_delay") is not None else "–", "before your first word"),
                (pct(f["speak_share"]) if f.get("speak_share") is not None else "–", "of the time speaking"),
                ("%d Hz" % round(m["pitch_med"]) if m.get("pitch_med") else "–", "voice pitch" + (" (%s)" % f["voice"] if f.get("voice") else "")),
                (r1(m.get("pitch_range"), 1) + " st" if m.get("pitch_range") is not None else "–", "pitch range (semitones)"),
                (pct(m["monotone_share"]) if m.get("monotone_share") is not None else "–", "flat, monotone stretches"),
                ("%d dB" % round(m["vol_snr"]) if m.get("vol_snr") is not None else "–", "above the room noise"),
                (f.get("timbre") or "–", "timbre (brightness)"),
                (pct(m["clarity"]) if m.get("clarity") is not None else "–", "voice clarity (vs breathy)"),
                ("%s / %s" % (m.get("trail") or 0, m["phrases"]) if m.get("phrases") else "–", "sentences fading out")]
        if m.get("distractions"):
            nums.append(("%s / %s" % (m.get("recovered") or 0, m["distractions"]), "distractions you talked through"))
        if m.get("questions"):
            nums.append((m["questions"], "questions answered"))
        if m.get("beacons"):
            nums.append(("%s / %s" % (m.get("beacons_hit") or 0, m["beacons"]), "lighthouse people found"))
        if m.get("tracked_hands"):
            nums.append((pct(m.get("gest_share")), "time gesturing"))
            nums.append((r1(m.get("sway"), 2) + " m/s", "swaying"))
        if m.get("upright_share") is not None:
            nums.append((pct(m["upright_share"]), "standing or sitting tall"))
            nums.append((int(m.get("face_touch") or 0), "times your hands went to your face"))
        if m.get("tracked_face"):
            nums.append((pct(m.get("smile_share")), "of the time smiling"))
            nums.append((r1(m.get("blink_pm"), 0), "blinks a minute"))
        self.numbers_panel.items = [{"value": v, "label": label} for v, label in nums]
        self.eyes_part.visible = bool(m.get("tracked_gaze"))
        if m.get("tracked_gaze"):
            self.eyes_panel.items = [{"label": "Left", "share": m.get("gaze_l")}, {"label": "Centre", "share": m.get("gaze_c")},
                                     {"label": "Right", "share": m.get("gaze_r")}]
            self.eyes_note.text = "%s of the time on the audience, %s on your notes%s. %s held looks a minute." % (
                pct(m.get("gaze_aud")), pct(m.get("gaze_down")),
                (", %d s with your back turned" % round(m["gaze_back"])) if m.get("gaze_back") else "", r1(m.get("holds_pm"), 1))
        fw = m.get("filler_words") or {}
        self.fillers_part.visible = bool(fw)
        self.fillers_panel.items = [{"text": "“%s” × %s" % (w, fw[w]), "kind": "warn"} for w in sorted(fw, key=lambda k: -fw[k])]
        # notes / sign up
        self.guest_part.visible = self.guest and not state.me()
        self.example_part.visible = self.example
        self.notes_part.visible = not d.get("guest")
        if not d.get("guest"):
            nb, na = d.get("nerves_before"), d.get("nerves_after")
            self.nerves_line.visible = bool(nb or na)
            self.nerves_line.text = " ".join(x for x in [("Before " + FACES[nb]) if nb else "", ("→ After " + FACES[na]) if na else ""] if x)
            self.note_box.text = d.get("reflection") or ""
            state.set_control_attr(self.note_box, "aria-label", "Notes to self")
            state.set_control_attr(self.note_box, "maxlength", "1000")

    # ---- the picture
    def _card_data(self):
        d = self.d
        return mb.js({"score": d["confidence"], "band": (d.get("band") or {}).get("name", ""), "title": d.get("title") if self.title_check.checked else "",
                      "room": "%s, %s people" % (mb.venue_name(d.get("venue")), mb.num(d.get("crowd"))), "secs": d.get("seconds"),
                      "timeline": d.get("timeline") or {}, "strengths": [s["label"] for s in d.get("strengths") or []]})

    def _card(self):
        self.share_part.visible = self.d.get("confidence") is not None and not self.example
        if self.share_part.visible:
            self.share_button.visible = bool(window.MB.canShare())
            window.MB.shareCard(self.dom_nodes["card_view"], self._card_data())

    @handle("title_check", "change")
    def title_check_change(self, **event_args):
        self._card()

    @handle("card_button", "click")
    def card_button_click(self, **event_args):
        window.MB.saveCard(self.dom_nodes["card_view"], False)

    @handle("share_button", "click")
    def share_button_click(self, **event_args):
        window.MB.saveCard(self.dom_nodes["card_view"], True)

    @handle("save_note_button", "click")
    def save_note_button_click(self, **event_args):
        if state.call("set_reflection", self.sid, self.note_box.text or "") is not None:
            state.toast("Note saved", "ok")

    @handle("delete_button", "click")
    def delete_button_click(self, **event_args):
        if confirm("Its score leaves your progress too. This can't be undone.", title="Delete this report?",
                   buttons=[("Cancel", False), ("Delete", True)], role="app-dialog"):
            if state.call("delete_session", self.sid) is not None:
                getattr(window.MB.Tapes, "del")(self.sid)  # the recording kept in this browser goes too
                state.toast("Deleted")
                router.go("progress")
