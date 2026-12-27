from anvil import *
from anvil.js import window

from ._anvil_designer import EveningTemplate
from ... import mb, router, state

KINDS = [("Prepared speech (5 to 7 minutes)", "speech"), ("Short talk (3 to 4 minutes)", "short"), ("Off the cuff (1 to 2 minutes)", "quick"),
         ("Feedback on a speech (2 to 3 minutes)", "reply"), ("Trying the lights (15 seconds)", "test")]


class Evening(EveningTemplate):
    """#evening/<code>: one club evening for everybody in the room: running order, joining in with a first name, writing
    feedback. The host also gets the timing light and the roles. #evening/<code>/<speech>[/<key>] opens one speaker's own
    feedback: the server only answers whoever holds that speech's key, which stays on the speaker's device
    (MB.ClubKeys) and in the link they may send themselves."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.code = "".join(ch for ch in (args[0] if args else "").upper() if ch.isalnum())
        self.sid, self.given = (args[1] if len(args) > 1 else ""), (args[2] if len(args) > 2 else "")
        self.light, self.to = None, None
        self.kind_box.items = KINDS
        self.kind_box.selected_value = "speech"
        for part in (self.body, self.missing, self.mine_part, self.write_part):
            part.visible = False
        for box, name, most in ((self.who_box, "First name", 24), (self.title_box, "Title of the speech", 80), (self.from_box, "Your first name", 24),
                                (self.strong_box, "What worked", 500), (self.better_box, "One thing to try", 500)):
            state.set_control_attr(box, "aria-label", name)
            state.set_control_attr(box, "maxlength", most)
        self.order_panel.add_event_handler("x-write", self._write)
        self.order_panel.add_event_handler("x-mine", self._mine)
        self.order_panel.add_event_handler("x-light", self._light)
        self.order_panel.add_event_handler("x-afresh", self._afresh)
        self.order_panel.add_event_handler("x-remove", self._remove)
        if self.sid:
            self._read()
        else:
            r = state.call("club_open", self.code)
            if r:
                self.me_check.checked = not r["evening"]["host"]
                self._draw(r["evening"])
            else:
                self.missing.visible = True

    # ---- the evening
    def _draw(self, ev):
        self.ev = ev
        self.body.visible = True
        self.name.text = ev["name"]
        state.heading(self.name, 1)
        self.when.text = "%s. Everything here is deleted after %s." % (mb.date(ev["date"]), mb.date(ev["until"]))
        self.dom_nodes["code"].textContent = ev["code"][:4] + " " + ev["code"][4:]
        self.host_part.visible = self.host_foot.visible = ev["host"]
        self.roles_read.visible = not ev["host"] and any(r["who"] for r in ev["roles"])
        self.roles_text.text = "\n".join("%s: %s" % (r["role"], r["who"]) for r in ev["roles"] if r["who"])
        if ev["host"]:
            self.roles_panel.items = [dict(r) for r in ev["roles"]]
        mine = window.MB.ClubKeys
        self.order_panel.items = [dict(s, no=i + 1, host=ev["host"], own=bool(mine.get(s["id"]))) for i, s in enumerate(ev["speeches"])]
        self.nobody.visible = not ev["speeches"]

    @handle("refresh_button", "click")
    def refresh_button_click(self, **event_args):
        r = state.call("club_open", self.code)
        if r:
            self._draw(r["evening"])

    @handle("copy_button", "click")
    def copy_button_click(self, **event_args):
        url = str(window.location.href).split("#")[0] + router.href("evening", self.code)
        self.dom_nodes["share"].hidden = False
        self.dom_nodes["share"].textContent = url
        try:
            window.navigator.clipboard.writeText(url)
            state.toast("Link copied. Members open it and type a first name.", "ok")
        except Exception:
            state.toast("Copy the link shown under the code.")

    @handle("add_button", "click")
    def add_button_click(self, **event_args):
        r = state.call("club_add", self.code, self.who_box.text or "", self.title_box.text or "", self.kind_box.selected_value, bool(self.me_check.checked))
        if r:
            if r.get("key"):
                window.MB.ClubKeys.put(r["id"], r["key"], self.code, r["evening"]["until"])
            self.who_box.text = self.title_box.text = ""
            self._draw(r["evening"])
            state.toast("You're in. Your feedback opens on this device only." if r.get("key") else "Added.", "ok")

    # ---- writing feedback
    def _write(self, sid, who, **event_args):
        self.to = sid
        self.write_title.text = "Feedback for %s" % who
        state.heading(self.write_title, 2)
        self.write_part.visible = True
        self.dom_nodes["write_top"].scrollIntoView(mb.js({"block": "center"}))
        state.focus(self.strong_box)

    @handle("send_button", "click")
    def send_button_click(self, **event_args):
        if state.call("club_feedback", self.code, self.to, self.from_box.text or "", self.strong_box.text or "", self.better_box.text or ""):
            self.strong_box.text = self.better_box.text = ""
            self.write_part.visible = False
            state.toast("Sent. Only the speaker can read it.", "ok")
            self.refresh_button_click()

    @handle("cancel_button", "click")
    def cancel_button_click(self, **event_args):
        self.write_part.visible = False

    # ---- my own feedback
    def _mine(self, sid, who, **event_args):
        if not window.MB.ClubKeys.get(sid):
            if not confirm("Only %s should do this. It opens the feedback on this device, and then nobody else can." % who, title="Are you %s?" % who,
                           buttons=[("No", False), ("Yes, that's me", True)], role="app-dialog"):
                return
            r = state.call("club_claim", self.code, sid)
            if not r:
                return
            window.MB.ClubKeys.put(sid, r["key"], self.code, self.ev["until"])
        router.go("evening", self.code, sid)

    def _read(self):
        key = self.given or window.MB.ClubKeys.get(self.sid) or ""
        r = state.call("club_read", self.code, self.sid, key)
        if not r:
            self.missing.visible = True
            return
        if self.given:   # the key goes out of the address bar: a screen in the room may be showing it
            window.MB.ClubKeys.put(self.sid, key, self.code, r["until"])
            router.replace("evening", self.code, self.sid)
        self.key = key
        self.mine_part.visible = True
        self.mine_title.text = "%s, this is for you" % r["who"]
        state.heading(self.mine_title, 1)
        self.mine_lead.text = "%s%s%s Deleted after %s." % (r["evening"], (", “%s”" % r["title"]) if r["title"] else "",
                                                          (". You spoke for %s." % mb.fmt_secs(r["seconds"])) if r["seconds"] else ".", mb.date(r["until"]))
        self.notes_panel.items = r["notes"]
        self.no_notes.visible = not r["notes"]
        state.set_attr(self.mine_back, "href", router.href("evening", self.code))

    @handle("key_button", "click")
    def key_button_click(self, **event_args):
        url = str(window.location.href).split("#")[0] + router.href("evening", self.code, self.sid, self.key)
        try:
            window.navigator.clipboard.writeText(url)
            state.toast("Private link copied. Whoever has it can read this, so send it only to yourself.", "ok")
        except Exception:
            state.toast("This browser did not allow copying.", "error")

    # ---- the host
    def _light(self, sid, who, green, amber, red, **event_args):
        self._light_off()
        self._light_sid = sid
        self.light = window.MB.ClubLight(self.dom_nodes["light"], {"who": who, "green": green, "amber": amber, "red": red, "key": sid, "onStop": self._timed})
        self.dom_nodes["light"].scrollIntoView(mb.js({"block": "start"}))

    def _timed(self, seconds):
        self._light_off()
        if seconds is not None:
            r = state.call("club_time", self.code, self._light_sid, seconds)
            if r:
                self._draw(r["evening"])
                state.toast("Time kept: %s." % mb.fmt_secs(seconds), "ok")

    def _light_off(self):
        if self.light is not None:
            self.light.dispose()
            self.light = None

    @handle("", "hide")
    def form_hide(self, **event_args):
        self._light_off()

    @handle("roles_button", "click")
    def roles_button_click(self, **event_args):
        r = state.call("club_roles", self.code, [{"role": i["role"], "who": i["who"]} for i in self.roles_panel.items])
        if r:
            self._draw(r["evening"])
            state.toast("Roles saved", "ok")

    def _afresh(self, sid, who, **event_args):
        if confirm("The feedback written for %s so far is deleted, and they can open it again on their own phone. Use this when somebody else opened it." % who, title="Start afresh?",
                   buttons=[("Cancel", False), ("Delete it and start afresh", True)], role="app-dialog"):
            r = state.call("club_afresh", self.code, sid)
            if r:
                self._draw(r["evening"])

    def _remove(self, sid, who, **event_args):
        if confirm("%s's place and any feedback for it are deleted." % who, title="Take %s out?" % who, buttons=[("Cancel", False), ("Remove", True)], role="app-dialog"):
            r = state.call("club_remove", self.code, sid)
            if r:
                self._draw(r["evening"])

    @handle("delete_button", "click")
    def delete_button_click(self, **event_args):
        if confirm("The running order, times and all feedback go now, for everybody. This can't be undone.", title="Delete this evening?",
                   buttons=[("Cancel", False), ("Delete", True)], role="app-dialog"):
            if state.call("club_delete", self.code):
                router.go("club")
