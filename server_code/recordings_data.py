"""The recordings of this course. Written by APP_MAKER/new-dawn/voice_rollout.py: don't edit, run it again.

TRACKS = (id, file on Cloudflare, number of its group, title, language, seconds, 1 = free sample, page of the app it stands on)."""
COURSE = "mrbigstage"
GROUPS = [
    "Handbook",
    "Talk templates",
    "Drills",
    "First principles",
    "The principle behind each lesson"
]


def also(user):
    """Who may listen besides buyers and admins: nobody else in this app."""
    return False


TRACKS = [
    ("hand-nerves", "hand-nerves-d61dab80", 0, "Before you go on", "en", 60, 0, "drills/handbook"),
    ("hand-structure", "hand-structure-23ad804b", 0, "Shape your talk", "en", 45, 0, "drills/handbook"),
    ("hand-voice", "hand-voice-a3c114ab", 0, "Your voice", "en", 50, 0, "drills/handbook"),
    ("hand-body", "hand-body-8aea442d", 0, "Body and eyes", "en", 46, 0, "drills/handbook"),
    ("hand-qa", "hand-qa-cb9e8ea2", 0, "Questions and answers", "en", 38, 0, "drills/handbook"),
    ("hand-after", "hand-after-9a5bbc98", 0, "After the talk", "en", 36, 0, "drills/handbook"),
    ("parts", "parts-68670a7d", 0, "What makes a good talk", "en", 195, 1, "drills/handbook"),
    ("talk-idea", "talk-idea-204ef900", 1, "Big-idea talk", "en", 79, 0, ""),
    ("talk-lightning", "talk-lightning-a5718d95", 1, "Lightning talk", "en", 50, 0, ""),
    ("talk-toast", "talk-toast-89b74e24", 1, "Wedding toast", "en", 52, 0, ""),
    ("talk-interview", "talk-interview-5b12cbe8", 1, "Tell me about yourself", "en", 44, 0, ""),
    ("talk-update", "talk-update-9e4590f1", 1, "Team update", "en", 38, 0, ""),
    ("talk-pitch", "talk-pitch-a235c22e", 1, "Investor pitch", "en", 46, 0, ""),
    ("talk-tribute", "talk-tribute-0c1cccae", 1, "Tribute or eulogy", "en", 44, 0, ""),
    ("talk-class", "talk-class-d74c3d36", 1, "Class presentation", "en", 41, 0, ""),
    ("talk-raise", "talk-raise-ec85005e", 1, "Asking for a raise", "en", 36, 0, ""),
    ("talk-intro", "talk-intro-4a1bf2fa", 1, "Introduce yourself", "en", 28, 0, ""),
    ("drill-powerpause", "drill-powerpause-50f08434", 2, "The Power Pause", "en", 32, 0, "drills"),
    ("drill-metronome", "drill-metronome-e1dd6bd0", 2, "Metronome", "en", 45, 0, "drills"),
    ("drill-zapper", "drill-zapper-5d3eed6c", 2, "Filler Zapper", "en", 11, 0, "drills"),
    ("drill-ladder", "drill-ladder-7a419fc9", 2, "Pitch Ladder", "en", 34, 0, "drills"),
    ("drill-backrow", "drill-backrow-b6a94a86", 2, "The Back Row", "en", 27, 0, "drills"),
    ("drill-topics", "drill-topics-564d1ce0", 2, "Table Topics", "en", 9, 0, "drills"),
    ("drill-elevator", "drill-elevator-60c7e3e6", 2, "Elevator Pitch", "en", 27, 0, "drills"),
    ("drill-lighthouse", "drill-lighthouse-89afcb36", 2, "Lighthouse", "en", 27, 0, "drills"),
    ("drill-warmup", "drill-warmup-d5131fbe", 2, "Vocal Warm-up", "en", 35, 0, "drills"),
    ("drill-breathe", "drill-breathe-143c89cb", 2, "Box Breathing", "en", 11, 0, "drills"),
    ("drill-qa", "drill-qa-07a92877", 2, "Hot Seat Q and A", "en", 10, 0, "drills"),
    ("drill-toastdrill", "drill-toastdrill-9fb1639e", 2, "Raise a Glass", "en", 27, 0, "drills"),
    ("ladder", "ladder-122266df", 2, "The courage ladder", "en", 110, 0, "ladder"),
    ("pr-en-00", "pr-en-00-dae01d84", 3, "The first principles of speaking to an audience", "en", 129, 0, "principles"),
    ("pr-en-01-one-sentence-home", "pr-en-01-one-sentence-home-d6ab8b1b", 3, "One sentence goes home", "en", 72, 0, "principles"),
    ("pr-en-02-leave-time-to-think", "pr-en-02-leave-time-to-think-984547cd", 3, "Leave time to think", "en", 76, 0, "principles"),
    ("pr-en-03-give-it-to-somebody", "pr-en-03-give-it-to-somebody-ec1672a4", 3, "Give it to somebody", "en", 76, 0, "principles"),
    ("pr-en-04-last-word-last-row", "pr-en-04-last-word-last-row-55717781", 3, "Last word, last row", "en", 74, 0, "principles"),
    ("pr-en-05-practise-the-real-thing", "pr-en-05-practise-the-real-thing-30150b41", 3, "Practise the real thing", "en", 80, 0, "principles"),
    ("pr-en-06-change-one-thing", "pr-en-06-change-one-thing-e6bf2ad1", 3, "Change one thing", "en", 79, 0, "principles"),
    ("pr-en-99-sort", "pr-en-99-sort-a76557dd", 3, "Principle, rule or value?", "en", 195, 0, "principles"),
    ("prh-drills-handbook", "prh-drills-handbook-5648aec4", 4, "Before you go on", "en", 28, 0, "pr:drills/handbook"),
    ("prh-drills", "prh-drills-505106a2", 4, "The Power Pause", "en", 26, 0, "pr:drills"),
    ("prh-ladder", "prh-ladder-fcbc0f64", 4, "The courage ladder", "en", 27, 0, "pr:ladder"),
]
