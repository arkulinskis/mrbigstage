from anvil import *
from anvil.js import window

from ._anvil_designer import LandingTemplate
from ... import mb, state

# The app's video on the Addanapp YouTube channel (APP_MAKER/youtube/manifest.json), shown in the Watch section.
YT_VIDEO = "TRZIV07vVYg"
# The step-by-step how-to video (APP_MAKER/youtube/watch_both.py), the second frame in the Watch section.
YT_HOWTO = "By6GUmr6RZ0"


class Landing(LandingTemplate):
    """#landing: the real stage to look around in (mb-walk.js MB.FrontOfHouse; the drawing MB.heroArt stands in without
    WebGL), the seven rooms that change it, the labelled example run (Components/TalkWalk + MomentRow), the eleven skills
    with their weights, steps, the ladder, privacy, questions, the Watch section. Skills, rooms and the example come
    from get_content (server content.py, content_example.py)."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        me = state.me()
        self.guest_cta.visible = not me
        self.member_cta.visible = bool(me)
        self.dom_nodes["yt_cover"].addEventListener("click", self._play)
        self.dom_nodes["yt_cover_howto"].addEventListener("click", self._play_howto)
        c = self.c = mb.content()
        self._stage, self._room, self._mood = None, "redcircle", "neutral"
        self.dom_nodes["still"].innerHTML = window.MB.heroArt()
        self.parts_panel.items = c["parts"]
        self.venues_panel.add_event_handler("x-room", self._pick_room)
        self._rooms()
        self._moods()
        ex = c["example"]
        items = [dict(x, n=i + 1) for i, x in enumerate(ex["moments"]["list"])]
        self.moments_panel.items = items
        self.moments_panel.add_event_handler("x-play", self._play_moment)
        self.walk.load(ex["timeline"], items, src="_/theme/example-talk.mp3", title=ex["title"])
        s = state.call_quiet("stage_stats")
        real = bool(s) and s["sessions"] >= 25   # a handful of runs says nothing: leave the numbers out
        self.counters.visible = real
        if real:
            self.count_line.text = "%s rehearsals so far, %s minutes on stage." % (mb.num(s["sessions"]), mb.num(s["minutes"]))

    # ---- the stage in the hero
    @handle("", "show")
    def form_show(self, **event_args):
        if self._stage is None:
            self._stage = window.MB.FrontOfHouse(self.dom_nodes["scene"], {"room": self._room, "onLook": self._looked, "onSlide": self._slide})

    @handle("", "hide")
    def form_hide(self, **event_args):
        if self._stage is not None:
            self._stage.dispose()
            self._stage = None

    def _looked(self, section):
        words = {1: "The left side is with you.", 2: "The middle is with you.", 3: "The right side is with you."}
        self.dom_nodes["say"].textContent = words.get(section, "Nobody there. Look back at the people.")

    def _slide(self, on):
        self.dom_nodes["b_slide"].classList.toggle("on", bool(on))
        self.dom_nodes["b_slide"].setAttribute("aria-pressed", "true" if on else "false")
        if on:
            self.dom_nodes["say"].textContent = "Turn round and it is there, sharp. The room is behind you now."

    def slide_click(self, event):
        if self._stage is not None:
            on = bool(self._stage.slide())
            self._slide(on)
            if not on:
                self.dom_nodes["say"].textContent = "Back to the people."

    def wrong_click(self, event):
        if self._stage is not None:
            said = self._stage.wrong()
            if said:
                self.dom_nodes["say"].textContent = said

    def _rooms(self):
        self.venues_panel.items = [dict(v, on=v["key"] == self._room) for v in self.c["venues"]]
        v = self.c["venue_by"][self._room]
        self.room_blurb.text = v["blurb"]

    def _pick_room(self, key, **event_args):
        self._room = key
        self._rooms()
        if self._stage is not None:
            self._stage.room(key)
        prefs = window.UI.store.get("guestPrefs", mb.js({}))
        prefs["venue"] = key
        window.UI.store.set("guestPrefs", prefs)   # "Speak in this room" opens the free talk there
        self.dom_nodes["scene"].scrollIntoView(mb.js({"block": "nearest", "behavior": "auto" if window.ND.calm() else "smooth"}))

    def _moods(self):
        for k in ("warm", "neutral", "tough"):
            self.dom_nodes["m_" + k].setAttribute("aria-pressed", "true" if k == self._mood else "false")

    def mood_click(self, event):
        self._mood = event.currentTarget.getAttribute("data-mood")
        self._moods()
        if self._stage is not None:
            self._stage.mood(self._mood)

    def left_click(self, event):
        if self._stage is not None:
            self._stage.turn(-0.5)

    def right_click(self, event):
        if self._stage is not None:
            self._stage.turn(0.5)

    def applaud_click(self, event):
        if self._stage is not None:
            self._stage.applaud()

    def _play_moment(self, t, end, **event_args):
        self.walk.play(t, end)

    def _play(self, event):
        """Swap the video's cover for YouTube's player (privacy-enhanced); nothing loads from YouTube before this click."""
        self.dom_nodes["yt_frame"].innerHTML = (
            '<iframe src="https://www.youtube-nocookie.com/embed/' + YT_VIDEO + '?autoplay=1&rel=0&playsinline=1" '
            'title="MrBigStage video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen '
            'referrerpolicy="strict-origin-when-cross-origin"></iframe>')

    def _play_howto(self, event):
        """Swap the how-to video's cover for YouTube's player (privacy-enhanced); nothing loads from YouTube before this click."""
        self.dom_nodes["yt_frame_howto"].innerHTML = (
            '<iframe src="https://www.youtube-nocookie.com/embed/' + YT_HOWTO + '?autoplay=1&rel=0&playsinline=1" '
            'title="MrBigStage how-to video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen '
            'referrerpolicy="strict-origin-when-cross-origin"></iframe>')
    @handle("stage_button", "click")
    def stage_button_click(self, **event_args):
        from ...Dialogs.PickStage import open_picker
        open_picker()
