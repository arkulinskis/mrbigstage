from anvil import *
from anvil.js import window

from ._anvil_designer import OpeningsTemplate


class Openings(OpeningsTemplate):
    """#openings: record up to five first lines and compare them by ear, without knowing which is which. Open to
    everybody; the sound stays in this browser (theme/assets/mb-lab.js MB.OpeningLab)."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self._lab = None

    @handle("", "show")
    def form_show(self, **event_args):
        if self._lab is None:
            self._lab = window.MB.OpeningLab(self.dom_nodes["lab"])

    @handle("", "hide")
    def form_hide(self, **event_args):
        if self._lab is not None:
            self._lab.dispose()
            self._lab = None
