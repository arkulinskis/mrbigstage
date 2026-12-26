from anvil import *
import anvil.js

from ._anvil_designer import RoomTabTemplate
from ... import mb


class RoomTab(RoomTabTemplate):
    """Landing: one of the seven rooms; pressing it changes the stage above and raises x-room (key) on the list.
    item = a content.VENUES entry + on."""

    def __init__(self, **properties):
        super().__init__(**properties)
        v = self.item
        self.dot.style["background"] = v["colors"][1]
        self.size.text = "up to %s" % mb.num(v["max"])
        self.btn.classes["on"] = bool(v.get("on"))
        anvil.js.get_dom_node(self.btn).setAttribute("aria-pressed", "true" if v.get("on") else "false")

    def room_click(self, event):
        self.parent.raise_event("x-room", key=self.item["key"])
