from anvil import *
from anvil.js import window

from ._anvil_designer import VoiceTemplate
from ... import state


class Voice(VoiceTemplate):
    """#voice: what is recorded, where it is kept, what leaves the device and how to delete it. The list is counted live
    from this browser's storage (theme/assets/mb-lab.js MB.Kept), and the buttons really delete, then count again."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self._kept = None
        self.member_part.visible = bool(state.me())

    @handle("", "show")
    def form_show(self, **event_args):
        if self._kept is None:
            self._kept = window.MB.Kept.mount(self.dom_nodes["kept"])

    @handle("", "hide")
    def form_hide(self, **event_args):
        if self._kept is not None:
            self._kept.dispose()
            self._kept = None
