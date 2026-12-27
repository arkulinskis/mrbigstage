import datetime

import anvil.server
from anvil import *
from anvil.js import window

from ._anvil_designer import ClubTemplate
from ... import mb, router, state


class Club(ClubTemplate):
    """#club: your club evenings, starting a new one, and joining one with its code. The evening itself is
    Pages/Evening. The first evening is free; after that the club pack (one payment), while the gate is on."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        me = state.me()
        self.host_part.visible = bool(me)
        self.guest_part.visible = not me
        self.offer_part.visible = False
        state.set_control_attr(self.code_box, "autocapitalize", "characters")
        state.set_control_attr(self.code_box, "maxlength", 12)
        self.date_box.min_date = datetime.date.today()
        self.date_box.date = datetime.date.today()
        if me:
            self._load()

    def _load(self):
        d = state.call("club_mine")
        self.start_part.visible = bool(d) and d["can"]
        if not d:
            return
        self.evenings_panel.items = d["evenings"]
        self.none.visible = not d["evenings"]
        self.offer_part.visible = d["gate"] and not d["pack"]
        self.price.text = "$%d once" % d["price"]
        self.offer_text.text = ("Your first evening is free. " if d["can"] else "Your free evening is used. ") + "The club pack opens as many as you like for one payment, and gives you lifetime access to the rest of the app. Members never pay and never need an account."

    @handle("start_button", "click")
    def start_button_click(self, **event_args):
        r = state.call("club_start", self.name_box.text or "", self.date_box.date.isoformat() if self.date_box.date else None)
        if r:
            router.go("evening", r["code"])

    @handle("join_button", "click")
    def join_button_click(self, **event_args):
        code = "".join(ch for ch in (self.code_box.text or "").upper() if ch.isalnum())
        if len(code) != 8:
            state.toast("The code has 8 letters and numbers.", "error")
            return
        router.go("evening", code)

    @handle("code_box", "pressed_enter")
    def code_box_pressed_enter(self, **event_args):
        self.join_button_click()

    @handle("buy_button", "click")
    def buy_button_click(self, **event_args):
        r = state.call("lifetime_checkout", "club")
        if r:
            window.location.href = r["url"]
