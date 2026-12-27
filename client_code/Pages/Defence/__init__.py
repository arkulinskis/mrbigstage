from anvil import *
from anvil.js import window

from ._anvil_designer import DefenceTemplate
from ... import mb, router, state

EXAMPLE = ("This thesis asks why school gardens close within three years. Using interviews with 24 teachers and a survey of 310 schools, we found that 62% of gardens closed after "
           "the teacher who started them left. Gardens with a written handover plan lasted twice as long as those without. However, the sample covers only two regions. "
           "The results suggest that schools should share the work between at least two people from the first season.")


class Defence(DefenceTemplate):
    """#defence: paste an abstract, get questions from three examiners, each with the sentence it comes from. Rules, not
    understanding (theme/assets/mb-prep.js MB.Prep.panel): nothing is sent anywhere, and no answer is ever judged right
    or wrong. "Face the panel" keeps the questions in this browser and opens #stage/defence."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.lang_box.items = [("Work it out from the text", ""), ("English", "en"), ("Français", "fr")]
        self.lang_box.selected_value = ""
        self.minutes_box.items = [("Straight to the questions", "0"), ("After a 10 minute talk", "10"), ("After a 20 minute talk", "20")]
        self.minutes_box.selected_value = "0"
        self.count_box.items = [("6 questions", "6"), ("9 questions", "9"), ("12 questions", "12")]
        self.count_box.selected_value = "6"
        for box, name, most in ((self.abstract_box, "Your abstract", 6000), (self.title_box, "Title", 120)):
            state.set_control_attr(box, "aria-label", name)
            state.set_control_attr(box, "maxlength", most)
        self.lang = "en"
        self.panel_part.visible = False
        old = window.MB.Prep.defence.load()
        if old:
            self.title_box.text = old.title or ""
            self.minutes_box.selected_value = str(old.minutes or 0)
            self.lang = old.lang or "en"
            self._show([{"who": q.who, "about": q.about, "q": q.q, "from": q["from"], "hint": q.hint, "k": q.k} for q in old.questions])

    def _show(self, qs):
        self.qs = qs
        fr = self.lang == "fr"
        self.questions_panel.items = [dict(q, on=True, seat="%s %d: %s" % ("Membre du jury" if fr else "Examiner", int(q["who"]) + 1, q["about"]),
                                           source=(("De votre phrase : « %s »" if fr else "From your sentence: “%s”") % q["from"]) if q["from"] else
                                           ("Question que tout jury peut poser." if fr else "A question any panel may ask.")) for q in qs]
        self.panel_part.visible = bool(qs)

    @handle("example_button", "click")
    def example_button_click(self, **event_args):
        self.abstract_box.text = EXAMPLE
        self.title_box.text = "Why school gardens close"
        self.make_button_click()

    @handle("make_button", "click")
    def make_button_click(self, **event_args):
        text = (self.abstract_box.text or "").strip()
        if len(text.split()) < 25:
            state.toast("Paste at least a few sentences of your abstract (25 words or more).", "error")
            state.focus(self.abstract_box)
            return
        prep = window.MB.Prep
        self.lang = self.lang_box.selected_value or prep.guessLang(text)
        self._show([{"who": q.who, "about": q.about, "q": q.q, "from": q["from"], "hint": q.hint, "k": q.k} for q in prep.panel(text, self.lang, int(self.count_box.selected_value))])
        self.dom_nodes["panel_top"].scrollIntoView(mb.js({"block": "start", "behavior": "auto" if window.ND.calm() else "smooth"}))

    @handle("face_button", "click")
    def face_button_click(self, **event_args):
        keep = [{k: i[k] for k in ("who", "about", "q", "from", "hint", "k")} for i in self.questions_panel.items if i["on"]]
        if not keep:
            state.toast("Keep at least one question.", "error")
            return
        d = {"title": (self.title_box.text or "").strip()[:120] or "Thesis defence", "lang": self.lang, "minutes": int(self.minutes_box.selected_value), "questions": keep}
        if not window.MB.Prep.defence.save(mb.js(d)):
            state.toast("This browser is not letting us keep the questions (a private window, perhaps).", "error")
            return
        router.go("stage", "defence")

    @handle("forget_button", "click")
    def forget_button_click(self, **event_args):
        window.MB.Prep.defence.clear()
        self.abstract_box.text = self.title_box.text = ""
        self._show([])
        state.toast("Questions deleted from this browser.")
