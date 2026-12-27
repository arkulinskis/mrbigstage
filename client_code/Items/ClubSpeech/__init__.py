from anvil import *

from ._anvil_designer import ClubSpeechTemplate
from ... import mb, state

KIND = {"speech": "Prepared speech", "short": "Short talk", "quick": "Off the cuff", "reply": "Feedback on a speech", "test": "Trying the lights"}


class ClubSpeech(ClubSpeechTemplate):
    """Club evening: one place in the running order. item = a speech from Clubs._public + {no, host, own}.
    Raises x-write, x-mine, x-light, x-afresh, x-remove on the panel."""

    def __init__(self, **properties):
        super().__init__(**properties)
        i = self.item
        self.no.text = str(i["no"])
        bits = [i["title"], KIND.get(i["kind"], ""), "%s to %s" % (mb.fmt_secs(i["green"]), mb.fmt_secs(i["red"]))]
        if i["seconds"] is not None:
            over = i["seconds"] - i["red"]
            bits.append("spoke %s%s" % (mb.fmt_secs(i["seconds"]), ", %d s over" % round(over) if over > 0 else ""))
        bits.append(state.plural(i["notes"], "note") if i["notes"] else "")
        self.what.text = " · ".join(b for b in bits if b)
        self.light_button.visible = self.remove_button.visible = i["host"]
        self.afresh_button.visible = i["host"] and i["opened"] and not i["own"]
        self.mine_button.visible = i["own"] or not i["opened"]
        self.mine_button.text = "Read my feedback" if i["own"] else "This is me"
        state.set_control_attr(self.write_button, "aria-label", "Give feedback to %s" % i["who"])
        state.set_control_attr(self.remove_button, "aria-label", "Take %s out" % i["who"])

    def _tell(self, event):
        i = self.item
        self.parent.raise_event(event, sid=i["id"], who=i["who"], green=i["green"], amber=i["amber"], red=i["red"])

    @handle("write_button", "click")
    def write_button_click(self, **event_args):
        self._tell("x-write")

    @handle("mine_button", "click")
    def mine_button_click(self, **event_args):
        self._tell("x-mine")

    @handle("light_button", "click")
    def light_button_click(self, **event_args):
        self._tell("x-light")

    @handle("afresh_button", "click")
    def afresh_button_click(self, **event_args):
        self._tell("x-afresh")

    @handle("remove_button", "click")
    def remove_button_click(self, **event_args):
        self._tell("x-remove")
