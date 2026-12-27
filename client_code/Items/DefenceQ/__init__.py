from anvil import *

from ._anvil_designer import DefenceQTemplate
from ... import state


class DefenceQ(DefenceQTemplate):
    """Thesis defence: one question, who asks it and the sentence it comes from. item = {seat, q, source, hint, on};
    unticking it sets item["on"] = False."""

    def __init__(self, **properties):
        super().__init__(**properties)
        self.dom_nodes["tick"].checked = bool(self.item["on"])
        self.dom_nodes["tick"].setAttribute("aria-label", "Ask this: " + self.item["q"])

    def tick_change(self, event):
        self.item["on"] = bool(event.currentTarget.checked)
        self.row.classes["off"] = not self.item["on"]
