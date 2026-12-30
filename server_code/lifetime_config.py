"""What lifetime access means in THIS app (Lifetime.py is the same in every app; this file is the app's own).

    APP_NAME   shown on the offer and on the Stripe receipt
    FREE       what everyone gets (shown on the offer, so people see what they keep)
    PAID       what the one-time price unlocks (shown on the offer); keep each line short
    PRICE      the one-time price in US dollars
    CAPS       fair-use limits for lifetime buyers per month, e.g. {"scans": 20} (check with Lifetime.within_cap)
    FREE_CAPS  the same limits for free users, e.g. {"scans": 3}
Written by tools/lifetime_rollout.py from APP_MAKER/money/lifetime/plan.json; edit freely afterwards.
"""
APP_NAME = "MrBigStage"
FREE = [
    "Every room, drill, ladder rung and the camera coach",
    "A full report for every run: all scores with their reasons, tips, timeline and recording",
    "The 3 moments to work on first, and one that went well",
    "All your runs, progress, badges and recordings",
    "Your slides on the stage, things going wrong, the countdown plan, wedding mode, the thesis panel and the opening lab",
    "Your first club evening, and every evening for members",
]
PAID = [
    "30 recordings: the course read aloud, 22 minutes",
    "Every moment in every run, each with what to try",
    "Compare any two takes of a talk side by side",
    "Each skill over all the takes of one talk",
]
PRICE = 29
CLUB_PRICE = 69   # one payment: any number of club evenings for one host, with lifetime access. The first evening is free.
CAPS = {}
FREE_CAPS = {}
