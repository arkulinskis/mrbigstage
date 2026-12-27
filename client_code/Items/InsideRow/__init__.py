from anvil import *

from ._anvil_designer import InsideRowTemplate


class InsideRow(InsideRowTemplate):
    """Talks, wedding speech: a card that may hold an inside joke, with the words that gave it away. item = {head, why}."""

    def __init__(self, **properties):
        super().__init__(**properties)
