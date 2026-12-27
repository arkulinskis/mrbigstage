from anvil import *

from ._anvil_designer import ClubNoteTemplate


class ClubNote(ClubNoteTemplate):
    """Club evening: one person's feedback, on the speaker's own page. item = {frm, strong, better}."""

    def __init__(self, **properties):
        super().__init__(**properties)
        self.strong_part.visible = bool(self.item["strong"])
        self.better_part.visible = bool(self.item["better"])
