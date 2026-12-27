from anvil import *

from ._anvil_designer import WentRowTemplate


class WentRow(WentRowTemplate):
    """Report: one thing that went wrong and how the speaker went on, from what was measured. item = {head, say}."""

    def __init__(self, **properties):
        super().__init__(**properties)
