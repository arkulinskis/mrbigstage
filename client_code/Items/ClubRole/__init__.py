from anvil import *

from ._anvil_designer import ClubRoleTemplate
from ... import state


class ClubRole(ClubRoleTemplate):
    """Club evening, host: one role and who has it. item = {role, who}, edited in place."""

    def __init__(self, **properties):
        super().__init__(**properties)
        state.set_control_attr(self.role_box, "aria-label", "Role")
        state.set_control_attr(self.who_box, "aria-label", "Who: " + self.item["role"])

    @handle("role_box", "change")
    def role_box_change(self, **event_args):
        self.item["role"] = self.role_box.text or ""

    @handle("who_box", "change")
    def who_box_change(self, **event_args):
        self.item["who"] = self.who_box.text or ""
