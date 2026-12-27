import datetime

from anvil import *
from anvil.js import window

from ._anvil_designer import PlanTemplate
from ... import mb, router, state


def step_href(go, talk_id):
    """Where a step of the plan leads: a drill, the opening line lab, or the talk itself on stage."""
    if go == "openings":
        return router.href("openings")
    return router.href("stage", talk_id if go == "talk" else go)


class Plan(PlanTemplate):
    """#plan/<talk id>: the days left until the talk, made fresh every time it is opened (server Talks.plan). A date,
    the list, and a calendar file made in this browser. A day that went by is simply not there any more."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        state.heading(self.title, 1)
        self.tid = args[0] if args else ""
        self.d = state.call("get_plan", self.tid)
        self.body.visible = bool(self.d)
        self.title.text = "This talk isn't available"
        if self.d:
            self.date_box.min_date = datetime.date.today()
            iso = self.d["talk"].get("event_date")
            if iso:
                self.date_box.date = datetime.date(*[int(x) for x in iso[:10].split("-")])
            self._draw()

    def _draw(self):
        t, p = self.d["talk"], self.d["plan"]
        left = t.get("days_left")
        n = sum(1 for x in p if x["key"] != "day")
        self.title.text = "The way to “%s”" % t["title"]
        rest = left is not None and len(p) <= left   # a day without a session exists
        self.lead.text = "Pick the day you speak. You get a plan that fits the days left." if not p else \
            "It's today. Nothing left to rehearse." if left == 0 else "%s left, %s.%s" % (
                state.plural(left, "day"), state.plural(n, "short session"), " The other days are free on purpose." if rest else "")
        self.plan_panel.items = [dict(x, now=x["day"] == 0, href=step_href(x["step"]["go"], t["id"]), button=x["step"]["button"], when="Today" if x["day"] == 0 else "Tomorrow" if x["day"] == 1 else
                                      str(window.MB.fmtDate(x["date"] + "T12:00:00", mb.js({"weekday": "short", "day": "numeric", "month": "short"})))) for x in p]
        self.after.visible = bool(p)
        self.clear_button.visible = bool(p)
        state.set_attr(self.back, "href", router.href("talks", t["id"]))

    @handle("date_box", "change")
    def date_box_change(self, **event_args):
        self._set(self.date_box.date.isoformat() if self.date_box.date else None)

    @handle("clear_button", "click")
    def clear_button_click(self, **event_args):
        self.date_box.date = None
        self._set(None)

    def _set(self, iso):
        r = state.call("set_talk_date", self.tid, iso)
        if r:
            self.d = r
            self._draw()

    @handle("ics_button", "click")
    def ics_button_click(self, **event_args):
        t = self.d["talk"]
        items = [{"date": x["date"], "title": "%s: %s" % (t["title"], x["title"]), "text": "%s About %s." % (x["text"], state.plural(x["minutes"], "minute"))} for x in self.d["plan"]]
        window.MB.Prep.saveIcs(t["title"], mb.js(items), t["id"])
        state.toast("Calendar file saved. Open it to add the days to your calendar.", "ok")
