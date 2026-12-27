from anvil import *

from ._anvil_designer import PlanRowTemplate
from ... import state


class PlanRow(PlanRowTemplate):
    """Countdown plan: one day. item = {when, title, text, minutes, href, button, now}."""

    def __init__(self, **properties):
        super().__init__(**properties)
        i = self.item
        self.row.classes["now"] = bool(i["now"])
        self.x.text = "%s About %s." % (i["text"], state.plural(i["minutes"], "minute"))
        state.set_attr(self.go, "href", i["href"])
        self.go.visible = bool(i["now"])
        self.go_text.text = i["button"]
