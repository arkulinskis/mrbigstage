from anvil import *
import datetime
import anvil.js
from anvil.js import window

from ._anvil_designer import TalksTemplate
from ... import mb, router, state
from ...Items.CueCard import WPM, words

BLANK = {"title": "Untitled talk", "occasion": "other", "target_min": 5, "venue": "redcircle", "cards": [{"text": "Start here."}]}
CRAFT = ["Write how you speak, not how you write.", "One idea per card. Put a big word on the screen for each.",
         "Mark a pause with \" / \" and stage directions in (brackets)."]


def _date(iso):
    """'2026-12-24' -> a date (or None) for the DatePicker."""
    if not iso:
        return None
    try:
        y, m, d = [int(x) for x in iso[:10].split("-")]
        return datetime.date(y, m, d)
    except (TypeError, ValueError):
        return None


class Talks(TalksTemplate):
    """#talks (your talks), #talks/new (templates, paste a script, blank) and #talks/<id> (the cue-card editor with
    the length estimate). Cards are edited in self.cards; Items/CueCard writes into it and calls cards_changed."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.arg = args[0] if args else ""
        self.cards = []
        self.talk: dict = {}
        self.dirty = False
        self._unload = anvil.js.report_exceptions(self._before_unload)
        self.talks_panel.add_event_handler("x-changed", self._list)
        self.templates_panel.add_event_handler("x-template", self._template)
        self.list_part.visible = not self.arg
        self.new_part.visible = self.arg == "new"
        self.edit_part.visible = bool(self.arg) and self.arg != "new"
        if not self.arg:
            self._list()
        elif self.arg == "new":
            self._gallery()
        else:
            self._editor()

    # ---------------------------------------------------------------- list
    def _list(self, **event_args):
        r = state.call("get_talks")
        talks = r["talks"] if r else []
        self.talks_panel.items = talks
        self.no_talks.visible = not talks

    # ---------------------------------------------------------------- new: templates
    def _gallery(self):
        c = mb.content()
        items = [{"key": "paste", "icon": "copy", "name": "Paste my script", "blurb": "Already written it? Paste it and we'll cut it into cue cards."},
                 {"key": "blank", "icon": "edit", "name": "Blank talk", "blurb": "Start with an empty card and build it your way."}]
        for t in c["templates"]:
            items.append({"key": t["key"], "icon": t["icon"], "name": t["name"], "blurb": t["blurb"],
                          "chips": ["%s min" % t["minutes"], state.plural(len(t["cards"]), "card"), mb.venue_name(t["venue"])]})
        self.templates_panel.items = items

    def _template(self, key, **event_args):
        if key == "paste":
            from ...Dialogs.PasteScript import PasteScript
            got = alert(PasteScript(mode="new"), buttons=[], role="app-dialog", large=True)
            if not got:
                return
            r = state.call("save_talk", None, {"title": got["title"], "occasion": "other", "venue": "redcircle",
                                               "target_min": max(1, round(got["words"] / float(WPM))), "cards": got["cards"]})
        elif key == "blank":
            r = state.call("save_talk", None, BLANK)
        else:
            r = state.call("new_talk_from_template", key)
        if r:
            router.go("talks", r["talk"]["id"])

    # ---------------------------------------------------------------- editor
    def _editor(self):
        r = state.call("get_talk", self.arg)
        if not r:
            router.go("talks")
            return
        t, c = r["talk"], mb.content()
        self.talk = t
        self.title_box.text = t["title"]
        self.occasion_box.items = [(o["name"], o["key"]) for o in c["occasions"]]
        self.occasion_box.selected_value = t["occasion"] if t["occasion"] in [o["key"] for o in c["occasions"]] else c["occasions"][0]["key"]
        self.target_box.text = t["target_min"]
        self.venue_box.items = [(v["name"], v["key"]) for v in c["venues"]]
        self.venue_box.selected_value = t["venue"] if t["venue"] in c["venue_by"] else "redcircle"
        state.set_control_attr(self.target_box, "min", "0.5")
        state.set_control_attr(self.target_box, "max", "60")
        state.set_control_attr(self.target_box, "step", "0.5")
        self.date_box.date = _date(t.get("event_date"))
        self.date_box.min_date = datetime.date.today()
        self.questions_box.text = "\n".join(t.get("questions") or [])
        state.set_control_attr(self.questions_box, "aria-label", "Questions you expect, one per line")
        tpl = c["template_by"].get(t["occasion"])
        self.tips_panel.items = list((tpl or {}).get("tips") or []) + CRAFT
        state.set_attr(self.plan_link, "href", router.href("plan", t["id"]))
        self.plan_link.visible = bool(t.get("event_date"))
        self.cards = [{"text": x.get("text") or "", "slide": x.get("slide") or "", "inside": bool(x.get("inside"))} for x in t["cards"]] or [{"text": "", "slide": ""}]
        self._draw_cards()

    def _draw_cards(self, focus=None):
        n = len(self.cards)
        self.cards_panel.items = [{"i": i, "n": n, "text": cd["text"], "slide": cd["slide"], "inside": bool(cd.get("inside")), "wedding": self._wedding(), "page": self} for i, cd in enumerate(self.cards)]
        self._times()
        if focus is not None:
            area = anvil.js.get_dom_node(self.cards_panel).querySelector(".tk-c-item:nth-child(%d) textarea" % (focus + 1))
            if area:
                getattr(area, "focus")()

    # ---- wedding speech: the room should be able to laugh along
    def _wedding(self):
        return self.occasion_box.selected_value == "toast" or self.venue_box.selected_value == "wedding"

    def _wedding_part(self):
        on = self._wedding()
        self.wedding_part.visible = on
        if not on:
            return
        over = self._secs() - 180
        self.wedding_line.text = "About %s when you read it aloud. %s" % (mb.fmt_secs(self._secs()), "Three minutes is what a room with full glasses enjoys: %d seconds could go." % round(over) if over > 10
                                                                         else "Three minutes or less: the room will thank you.")
        self.three_button.visible = abs(self._target() - 3) > 0.01
        rows = []
        for j in window.MB.Prep.jokes(mb.js(self.cards), WPM):
            signs = " ".join("“%s”: %s" % (s.words, s.why) for s in j.signs)
            rows.append({"head": "Card %d, about %d seconds%s" % (int(j.i) + 1, j.secs, ". You marked it as an inside joke" if j.marked else ""),
                         "why": (signs + " " if signs else "") + ("Over 20 seconds is long for people who weren't there: say in one line who and where, or cut it." if j.long else "Short enough. One line on who and where lets everybody in.")})
        self.inside_panel.items = rows
        self.inside_none.visible = not rows

    @handle("three_button", "click")
    def three_button_click(self, **event_args):
        self.target_box.text = "3"
        self.target_box_change()

    def cards_changed(self, redraw=True):
        self._set_dirty()
        if redraw:
            self._draw_cards()
        else:
            self._times()

    def move_card(self, i, step):
        j = i + step
        if 0 <= j < len(self.cards):
            self.cards[i], self.cards[j] = self.cards[j], self.cards[i]
            self.cards_changed()

    def remove_card(self, i):
        del self.cards[i]
        if not self.cards:
            self.cards.append({"text": "", "slide": ""})
        self.cards_changed()

    def _target(self):
        try:
            return float(self.target_box.text) or float(self.talk["target_min"])
        except (TypeError, ValueError):
            return float(self.talk["target_min"] or 5)

    def _secs(self):
        return sum(words(x["text"]) for x in self.cards) / float(WPM) * 60 + len(self.cards) * 2.5

    def _times(self):
        w = sum(words(x["text"]) for x in self.cards)
        secs = self._secs()
        self._wedding_part()
        tgt = self._target() * 60
        self.time.text = mb.fmt_secs(secs)
        over, ok = secs > tgt * 1.1, secs > tgt * 0.7
        self.time.role = ["tk-time", "over" if over else "ok" if ok else "short"]
        self.bar.style["width"] = "%d%%" % min(100, secs / tgt * 100 if tgt else 100)
        self.bar.classes["over"] = over
        self.time_note.text = "%d words at %d words a minute, plus a breath per card. Target %s.%s" % (
            w, WPM, mb.fmt_secs(tgt), " Cut a card or an example." if over else " Room for one more story." if secs < tgt * 0.7 else " Right on.")

    def _set_dirty(self):
        if not self.dirty:
            self.dirty = True
            window.addEventListener("beforeunload", self._unload)

    def _before_unload(self, event):
        if self.dirty:
            event.preventDefault()
            event.returnValue = ""

    @handle("", "hide")
    def form_hide(self, **event_args):
        window.removeEventListener("beforeunload", self._unload)

    @handle("title_box", "change")
    def title_box_change(self, **event_args):
        self._set_dirty()

    @handle("target_box", "change")
    def target_box_change(self, **event_args):
        self._set_dirty()
        self._times()

    @handle("occasion_box", "change")
    def occasion_box_change(self, **event_args):
        self._set_dirty()
        self._draw_cards()

    @handle("venue_box", "change")
    def venue_box_change(self, **event_args):
        self._set_dirty()
        self._draw_cards()

    @handle("date_box", "change")
    def date_box_change(self, **event_args):
        self._set_dirty()

    @handle("questions_box", "change")
    def questions_box_change(self, **event_args):
        self._set_dirty()

    @handle("add_button", "click")
    def add_button_click(self, **event_args):
        self.cards.append({"text": "", "slide": ""})
        self._set_dirty()
        self._draw_cards(focus=len(self.cards) - 1)

    @handle("resplit_button", "click")
    def resplit_button_click(self, **event_args):
        from ...Dialogs.PasteScript import PasteScript
        got = alert(PasteScript(mode="replace"), buttons=[], role="app-dialog", large=True)
        if got and got["cards"]:
            self.cards = got["cards"]
            self.cards_changed()

    def _save(self):
        title = (self.title_box.text or "").strip()
        if not title:
            state.toast("Give your talk a title.", "error")
            return None
        r = state.call("save_talk", self.talk["id"], {
            "title": title, "occasion": self.occasion_box.selected_value, "target_min": self._target(),
            "venue": self.venue_box.selected_value, "cards": [x for x in self.cards if x["text"].strip()],
            "event_date": self.date_box.date.isoformat() if self.date_box.date else None,
            "questions": [x.strip() for x in (self.questions_box.text or "").split("\n") if x.strip()]})
        if r:
            self.dirty = False
            window.removeEventListener("beforeunload", self._unload)
            self.talk = r["talk"]
            self.plan_link.visible = bool(self.talk.get("event_date"))
            if r.get("warning"):
                state.toast(r["warning"], "error")
            else:
                state.toast("Saved", "ok")
        return r

    @handle("save_button", "click")
    def save_button_click(self, **event_args):
        self._save()

    @handle("practise_button", "click")
    def practise_button_click(self, **event_args):
        if self._save():
            router.go("stage", self.talk["id"])
