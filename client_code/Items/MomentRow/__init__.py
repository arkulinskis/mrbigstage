import anvil.js
from anvil import *
from anvil.js import window

from ._anvil_designer import MomentRowTemplate
from ... import mb


class MomentRow(MomentRowTemplate):
    """One moment of a run: when, what was measured, why it matters, what to try. The button raises x-play on the list
    (t, end). item = Moments.find entry + n (its number on the path) + timeline when the speaker may say that part again
    (mb-retake.js MB.Retake, opened in the row; it raises x-hush so the recording stops first)."""

    def __init__(self, **properties):
        super().__init__(**properties)
        m = self.item
        self.when.text = mb.fmt_secs(m["t"])
        self.dom_nodes["num"].textContent = str(m.get("n", ""))
        self.row.classes["good"] = bool(m.get("good"))
        self._retake = None
        self.again.visible = bool(m.get("timeline")) and not m.get("good") and m["kind"] in list(window.MB.retakeKinds)
        anvil.js.get_dom_node(self.btn).setAttribute("aria-label", "Play from %s: %s" % (mb.fmt_secs(m["t"]), m["title"]))

    def play_click(self, event):
        self.parent.raise_event("x-play", t=max(0, self.item["t"] - 0.6), end=self.item["end"] + 0.6)

    def again_click(self, event):
        m = self.item
        self.again.visible = False
        self._retake = window.MB.Retake(self.dom_nodes["retake"], {
            "kind": m["kind"], "t": m["t"], "end": m["end"], "timeline": mb.js(m["timeline"]), "onThen": lambda: self.play_click(None),
            "onStart": lambda: self.parent.raise_event("x-hush"), "onClose": self._closed})

    def _closed(self):
        self._retake = None
        self.again.visible = True

    @handle("", "hide")
    def form_hide(self, **event_args):
        if self._retake is not None:   # leaving the page lets the microphone go
            self._retake.dispose()
            self._retake = None
