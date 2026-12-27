from anvil import *

from ._anvil_designer import CardTimeTemplate
from ... import mb


class CardTime(CardTimeTemplate):
    """Report: how long one slide or card took. item = {name, secs, share (0 to 100), inside}."""

    def __init__(self, **properties):
        super().__init__(**properties)
        i = self.item
        self.v.text = mb.fmt_secs(i["secs"])
        self.fill.style["width"] = "%d%%" % i["share"]
        self.fill.classes["inside"] = bool(i["inside"])
