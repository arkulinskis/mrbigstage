from anvil import *

from ._anvil_designer import SkillLineTemplate


class SkillLine(SkillLineTemplate):
    """Landing: one of the eleven skills with its share of the score. item = a content.PARTS entry."""

    def __init__(self, **properties):
        super().__init__(**properties)
        p = self.item
        self.icon.classes.add("ic-" + p["icon"])
        self.bar.style["width"] = "%d%%" % round(p["weight"] / 13.0 * 100)
        self.weight.text = "%d%%" % p["weight"]
