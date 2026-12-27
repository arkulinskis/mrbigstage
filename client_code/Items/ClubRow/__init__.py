from anvil import *

from ._anvil_designer import ClubRowTemplate
from ... import mb, router, state


class ClubRow(ClubRowTemplate):
    """Club: one of your evenings. item = {code, name, date, until, speeches}."""

    def __init__(self, **properties):
        super().__init__(**properties)
        i = self.item
        state.set_attr(self.link, "href", router.href("evening", i["code"]))
        self.what.text = "%s · %s · deleted after %s" % (mb.date(i["date"]), state.plural(i["speeches"], "speech", "speeches"), mb.date(i["until"]))
