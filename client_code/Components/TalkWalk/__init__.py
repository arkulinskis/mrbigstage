from anvil import *
from anvil.js import window

from ._anvil_designer import TalkWalkTemplate
from ... import mb


class TalkWalk(TalkWalkTemplate):
    """A finished run you can look at and walk through: the 3D path, play button, scrub bar, the recording kept in this
    browser and its transcript. load(...) once with the run; play(t, end) plays a stretch. The engine is MB.Review."""

    def __init__(self, **properties):
        self._engine, self._run = None, None
        super().__init__(**properties)

    def load(self, timeline, moments, tape_id=None, src=None, title="", fillers="", second=None, own=""):
        self._run = {"timeline": timeline or {}, "moments": moments or [], "id": tape_id, "src": src, "title": title, "fillers": fillers, "second": second, "own": own}
        self.dom_nodes["eyes_key"].hidden = not (timeline or {}).get("gaze")
        self._mount()

    @handle("", "show")
    def form_show(self, **event_args):
        self._mount()

    def _mount(self):
        node = self.dom_nodes["root"]
        if self._engine is None and self._run and node.isConnected:
            self._engine = window.MB.Review(node, mb.js(self._run))

    @handle("", "hide")
    def form_hide(self, **event_args):
        if self._engine is not None:
            self._engine.dispose()
            self._engine = None

    def stop(self):
        if self._engine is not None:
            self._engine.stop()

    def play(self, t, end):
        if self._engine is not None:
            self.dom_nodes["root"].scrollIntoView(mb.js({"block": "nearest", "behavior": "auto" if window.ND.calm() else "smooth"}))
            self._engine.play(t, end)
