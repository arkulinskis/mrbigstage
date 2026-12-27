from anvil import *
from anvil.js import window

from ._anvil_designer import CompareTemplate
from ... import lifetime, mb, router, state


class Compare(CompareTemplate):
    """#compare/<session id>[/<other id>]: two runs of the same talk on one stage (the earlier one in grey), every score
    and count next to each other, and each skill over all takes. Lifetime access; the server decides (compare_takes).
    Under it, free for everybody: the before and after clip, made in this browser (theme/assets/mb-lab.js MB.Clip)."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        state.heading(self.title, 1)
        self._clip = None
        self.sid, self.busy = (args[0] if args else ""), True
        for part in (self.offer_part, self.few_part, self.table_part, self.walk_part, self.pickers):
            part.visible = False
        d = state.call("compare_takes", self.sid, args[1] if len(args) > 1 else None)
        if not d:
            self.lead.text = "That run isn't available."
            return
        n = len(d["takes"])
        self.lead.text = "%s. %s so far." % (d["title"], state.plural(n, "scored take"))
        if n < 2:
            self.few_part.visible = True
        elif d["locked"]:
            self.offer_part.visible = True
            self.own_line.text = "Your takes so far: %s." % ", ".join(str(t["confidence"]) for t in d["takes"][-8:])
        elif d["pair"]:
            self._draw(d)

    @handle("", "show")
    def form_show(self, **event_args):
        if self._clip is None:
            self._clip = window.MB.Clip(self.dom_nodes["clip"], {"take": self.sid})

    @handle("", "hide")
    def form_hide(self, **event_args):
        if self._clip is not None:
            self._clip.dispose()
            self._clip = None

    def _draw(self, d):
        a, b = d["pair"]
        for part in (self.table_part, self.walk_part, self.pickers):
            part.visible = True
        opts = [("Take %d · %s · %s" % (t["n"], mb.date(t["created"]), t["confidence"]), t["id"]) for t in d["takes"]]
        self.a_box.items = self.b_box.items = opts
        self.a_box.selected_value, self.b_box.selected_value = a["id"], b["id"]
        self.walk.load(b["timeline"], [], tape_id=b["id"], title=b["title"], second=a["timeline"])
        skills = {s["key"]: s for s in d["skills"]}
        rows, up, down = [], [], []
        for p in mb.content()["parts"]:
            x, y = a["parts"].get(p["key"]), b["parts"].get(p["key"])
            if x is None and y is None:
                continue
            diff = y - x if x is not None and y is not None else None
            if diff is not None and abs(diff) >= 5:
                (up if diff > 0 else down).append((abs(diff), p["label"].lower()))
            rows.append({"label": p["label"], "a": "n/a" if x is None else str(x), "b": "n/a" if y is None else str(y), "d": self._signed(diff),
                         "up": None if diff is None or abs(diff) < 5 else diff > 0, "line": skills[p["key"]]["line"], "why": b["reasons"].get(p["key"]) if y is not None else ""})
        self.skills_panel.items = rows
        total = (b["confidence"] or 0) - (a["confidence"] or 0)
        text = "Stage Confidence went from %s to %s." % (a["confidence"], b["confidence"]) if abs(total) >= 3 else "Stage Confidence stayed about the same (%s and %s)." % (a["confidence"], b["confidence"])
        if up:
            text += " Up most: %s." % ", ".join(k for _, k in sorted(up, reverse=True)[:2])
        if down:
            text += " Down most: %s." % ", ".join(k for _, k in sorted(down, reverse=True)[:2])
        self.summary.text = text
        names = (("filler", "Hesitation moments"), ("freeze", "Silences over 3 seconds"), ("fast", "Fast stretches"), ("flat", "Stretches on one note"),
                 ("quiet", "Hard to hear"), ("away", "Long looks away"))
        out = []
        for k, label in names:
            x, y = a["counts"].get(k, 0), b["counts"].get(k, 0)
            if x or y:
                out.append({"label": label, "a": str(x), "b": str(y), "d": self._signed(y - x), "up": None if x == y else y < x})
        x, y = a["talk_secs"], b["talk_secs"]
        out.append({"label": "Length of the talk", "a": mb.fmt_secs(x), "b": mb.fmt_secs(y), "d": ("+" if y >= x else "-") + mb.fmt_secs(abs(y - x)), "up": None})
        self.counts_panel.items = out
        self.busy = False

    @staticmethod
    def _signed(v):
        return "" if v is None else "=" if v == 0 else "%+d" % v

    @handle("a_box", "change")
    def a_box_change(self, **event_args):
        self._picked()

    @handle("b_box", "change")
    def b_box_change(self, **event_args):
        self._picked()

    def _picked(self):
        a, b = self.a_box.selected_value, self.b_box.selected_value
        if a == b:
            state.toast("Pick two different takes.")
        elif not self.busy:
            router.go("compare", b, a)

    @handle("offer_button", "click")
    def offer_button_click(self, **event_args):
        lifetime.gate("Comparing takes")
