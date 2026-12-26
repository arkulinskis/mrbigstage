import anvil.js
from anvil import *

from ._anvil_designer import MomentRowTemplate
from ... import mb


class MomentRow(MomentRowTemplate):
    """One moment of a run: when, what was measured, why it matters, what to try. The button raises x-play on the list
    (t, end). item = Moments.find entry + n (its number on the path)."""

    def __init__(self, **properties):
        super().__init__(**properties)
        m = self.item
        self.when.text = mb.fmt_secs(m["t"])
        self.dom_nodes["num"].textContent = str(m.get("n", ""))
        self.row.classes["good"] = bool(m.get("good"))
        anvil.js.get_dom_node(self.btn).setAttribute("aria-label", "Play from %s: %s" % (mb.fmt_secs(m["t"]), m["title"]))

    def play_click(self, event):
        self.parent.raise_event("x-play", t=max(0, self.item["t"] - 0.6), end=self.item["end"] + 0.6)
