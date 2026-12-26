from anvil import *
from anvil.js import window

from ._anvil_designer import CompareRowTemplate
from ... import mb


class CompareRow(CompareRowTemplate):
    """Compare: one line, earlier take / later take / change, with the skill's line over all takes when there is one.
    item = {label, a, b, d, up (True better, False worse, None neither), line, why}."""

    def __init__(self, **properties):
        super().__init__(**properties)
        up = self.item.get("up")
        self.d.role = ["cmp-d"] + (["up"] if up else ["down"] if up is False else [])
        pts = [v for v in self.item.get("line") or [] if v is not None]
        self.line.visible = len(pts) > 1
        if len(pts) > 1:
            self.line.content = window.MB.spark(mb.js(pts), 120, 34)
        self.why.visible = bool(self.item.get("why"))
