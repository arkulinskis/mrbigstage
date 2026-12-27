"""Club evenings: an order of speakers, timing lights and written feedback, for any speaking club. Not connected to
Toastmasters International or any other organisation, and it doesn't use their names, roles or colours as its own.

Who can do what
    The host has an account, starts an evening and gets an 8-letter code. Members have no account: with the code they see
    the running order, add themselves with a first name and write feedback.
    Feedback for a speech is readable ONLY with that speaker's own key. The key is made once, for whoever opens the
    speech's feedback first (or adds it), and is shown to nobody else: the host sees how many notes there are, never the text.
    If the wrong person opened it, the host can start it afresh, which deletes the notes first.
How long it stays
    KEEP_DAYS after the evening everything goes: an evening past its date can't be opened, and it is deleted by the next
    call that touches the club pages (there is no background job). The host can delete it at any moment.
Every function that takes a code goes through _evening(); each evening's rows hang on that one row, so nothing of one
club can show up in another.
"""
import datetime as dt
import secrets

import anvil.server
import anvil.tables as tables
from anvil.tables import app_tables

from . import common as C
from . import Lifetime

KEEP_DAYS = 14
LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"   # no I, L, O, 0, 1
CODE_LEN, KEY_LEN = 8, 12
MAX_SPEECHES, MAX_NOTES, MAX_OPEN = 30, 60, 40
KINDS = {   # seconds: green (enough), amber (start to finish), red (stop)
    "speech": ("Prepared speech", 300, 360, 420), "short": ("Short talk", 180, 210, 240), "quick": ("Off the cuff", 60, 90, 120),
    "reply": ("Feedback on a speech", 120, 150, 180), "test": ("Trying the lights", 5, 10, 15),
}
ROLES = ["Opens the evening", "Keeps time", "Counts the ums", "Asks the surprise questions", "Closes the evening"]
BUSY = "The club pages are being set up. Please try again in a little while."


def _ready():
    """The tables came after launch: until the schema is accepted the pages say so instead of breaking."""
    try:
        return all(getattr(app_tables, t) is not None for t in ("club_evenings", "club_speeches", "club_notes"))
    except Exception:
        return False


def _aware(v):
    return v if v is None or v.tzinfo else v.replace(tzinfo=dt.timezone.utc)


def _drop(ev):
    for s in app_tables.club_speeches.search(evening=ev):
        for n in app_tables.club_notes.search(speech=s):
            n.delete()
        s.delete()
    ev.delete()


@tables.in_transaction
def _drop_by_id(row_id):
    ev = C.row_by_id(app_tables.club_evenings, row_id)
    if ev is not None:
        _drop(ev)


def sweep():
    """Delete the evenings whose time is up. Called by the club pages themselves."""
    now = C.now()
    for ev in list(app_tables.club_evenings.search()):
        if ev["expires"] is None or _aware(ev["expires"]) <= now:
            _drop_by_id(ev.get_id())


def _code(v):
    v = "".join(ch for ch in str(v or "").upper() if ch in LETTERS)
    return v if len(v) == CODE_LEN else ""


def _evening(code):
    code = _code(code)
    if not code:
        return None
    ev = app_tables.club_evenings.get(code=code)
    if ev is None:
        return None
    if ev["expires"] is None or _aware(ev["expires"]) <= C.now():
        _drop_by_id(ev.get_id())
        return None
    return ev


GONE = "There is no evening with that code. Codes stop working %d days after the evening, when everything is deleted." % KEEP_DAYS


def _speech(ev, sid):
    s = C.row_by_id(app_tables.club_speeches, sid)
    return s if s is not None and s["evening"] == ev else None


def _first(v):
    """A first name: one short line, no email addresses."""
    v = C.text(v, 60).split("@")[0]
    return C.text(v, 24)


def _public(ev, me=None):
    rows = sorted(app_tables.club_speeches.search(evening=ev), key=lambda s: (s["pos"] or 0, s["created"]))
    out = []
    for s in rows:
        out.append({"id": s.get_id(), "who": s["who"], "title": s["title"] or "", "kind": s["kind"], "green": s["green"], "amber": s["amber"], "red": s["red"],
                    "seconds": s["seconds"], "notes": len(app_tables.club_notes.search(speech=s)), "opened": bool(s["key"])})
    return {"code": ev["code"], "name": ev["name"], "date": C.iso(ev["held"]), "roles": ev["roles"] or [], "speeches": out,
            "until": C.iso(_aware(ev["expires"]).date()), "host": me is not None and ev["host"] == me}


def _limit(name, n):
    return C.rate_limited("club_" + name, n, 3600)


# ------------------------------------------------------------------------------------------------ the host
def allowed(me):
    """{free: may start one now, hosted, pack}: the first evening is free, then the club pack (one payment)."""
    hosted = 0
    try:
        hosted = int(me["clubs_hosted"] or 0)
    except Exception:
        hosted = 0
    pack = Lifetime.club_unlocked(me)
    return {"can": pack or hosted < 1, "hosted": hosted, "pack": pack, "price": Lifetime.club_price(me), "gate": Lifetime.gate_on()}


@anvil.server.callable(require_user=True)
def club_mine():
    me = C.require_user()
    if not _ready():
        return C.fail(BUSY)
    sweep()
    rows = sorted(app_tables.club_evenings.search(host=me), key=lambda e: e["created"], reverse=True)
    return C.ok(evenings=[{"code": e["code"], "name": e["name"], "date": C.iso(e["held"]), "until": C.iso(_aware(e["expires"]).date()),
                           "speeches": len(app_tables.club_speeches.search(evening=e))} for e in rows], keep_days=KEEP_DAYS, **allowed(me))


@anvil.server.callable(require_user=True)
def club_start(name, iso=None):
    me = C.require_user()
    if not _ready():
        return C.fail(BUSY)
    name = C.text(name, 60)
    if len(name) < 2:
        return C.fail("Give the evening a name, for example \"Thursday club\".")
    today = C.now().date()
    try:
        held = dt.date.fromisoformat(str(iso)[:10]) if iso else today
    except ValueError:
        held = today
    if held < today - dt.timedelta(days=1) or held > today + dt.timedelta(days=120):
        return C.fail("Pick a day from today on, up to four months ahead.")
    if _limit("start", 10):
        return C.fail("That's a lot of evenings in one hour. Please try again later.")
    sweep()
    return _start(me, name, held)


@tables.in_transaction
def _start(me, name, held):
    me = app_tables.users.get_by_id(me.get_id())   # read again in here: the row from outside keeps old values, and two clicks would both use the free evening
    if me is None:
        return C.fail("Please sign in again.")
    a = allowed(me)
    if not a["can"]:
        return C.fail("Your free evening is used. The club pack opens as many as you like, for one payment.")
    if len(app_tables.club_evenings.search(host=me)) >= MAX_OPEN:
        return C.fail("You have %d evenings open. Delete an old one first." % MAX_OPEN)
    code = ""
    while not code or app_tables.club_evenings.get(code=code) is not None:
        code = "".join(secrets.choice(LETTERS) for _ in range(CODE_LEN))
    me["clubs_hosted"] = a["hosted"] + 1
    end = dt.datetime(held.year, held.month, held.day, tzinfo=dt.timezone.utc) + dt.timedelta(days=KEEP_DAYS + 1)
    app_tables.club_evenings.add_row(code=code, host=me, name=name, held=held, roles=[{"role": r, "who": ""} for r in ROLES], created=C.now(), expires=end)
    return C.ok(code=code)


def _mine(code):
    me = C.require_user()
    ev = _evening(code) if _ready() else None
    return ev if ev is not None and ev["host"] == me else None


NOT_HOST = "Only the person who started this evening can do that."


@anvil.server.callable(require_user=True)
def club_roles(code, roles):
    ev = _mine(code)
    if ev is None:
        return C.fail(NOT_HOST)
    out = []
    for r in (roles if isinstance(roles, list) else [])[:12]:
        if isinstance(r, dict) and C.text(r.get("role"), 40):
            out.append({"role": C.text(r.get("role"), 40), "who": _first(r.get("who"))})
    ev["roles"] = out
    return C.ok(evening=_public(ev, C.me()))


@anvil.server.callable(require_user=True)
def club_time(code, sid, seconds):
    """What the timing light measured for one speech."""
    ev = _mine(code)
    s = _speech(ev, sid) if ev is not None else None
    if s is None:
        return C.fail(NOT_HOST)
    if not isinstance(seconds, (int, float)) or isinstance(seconds, bool):
        return C.fail("That isn't a time.")
    s["seconds"] = round(max(0, min(7200, float(seconds))), 1)
    return C.ok(evening=_public(ev, C.me()))


@anvil.server.callable(require_user=True)
def club_afresh(code, sid):
    """The wrong person opened this speech's feedback: delete the notes, then let the speaker open it again."""
    ev = _mine(code)
    s = _speech(ev, sid) if ev is not None else None
    if s is None:
        return C.fail(NOT_HOST)
    _afresh(sid)
    return C.ok(evening=_public(ev, C.me()))


@tables.in_transaction
def _afresh(sid):
    s = C.row_by_id(app_tables.club_speeches, sid)
    if s is None:
        return
    for n in app_tables.club_notes.search(speech=s):
        n.delete()
    s["key"] = None


@anvil.server.callable(require_user=True)
def club_remove(code, sid):
    ev = _mine(code)
    s = _speech(ev, sid) if ev is not None else None
    if s is None:
        return C.fail(NOT_HOST)
    _remove(sid)
    return C.ok(evening=_public(ev, C.me()))


@tables.in_transaction
def _remove(sid):
    s = app_tables.club_speeches.get_by_id(sid)
    if s is not None:
        for n in app_tables.club_notes.search(speech=s):
            n.delete()
        s.delete()


@anvil.server.callable(require_user=True)
def club_delete(code):
    ev = _mine(code)
    if ev is None:
        return C.fail(NOT_HOST)
    _drop_by_id(ev.get_id())
    return C.ok()


# ------------------------------------------------------------------------------------------------ everybody with the code
@anvil.server.callable
def club_open(code):
    if not _ready():
        return C.fail(BUSY)
    if _limit("open", 900):
        return C.fail("That's a lot of looking in one hour. Please try again later.")
    ev = _evening(code)
    if ev is None:
        if _limit("miss", 30):   # nobody gets to guess codes
            return C.fail("Too many wrong codes. Please try again in an hour.")
        return C.fail(GONE)
    return C.ok(evening=_public(ev, C.me()))


@anvil.server.callable
def club_add(code, who, title="", kind="speech", keep_key=False):
    """Put a speaker in the running order. keep_key=True (somebody adding themselves on their own phone) answers with
    the key to their feedback; the host adding others gets none."""
    ev = _evening(code) if _ready() else None
    if ev is None:
        return C.fail(GONE)
    who = _first(who)
    if len(who) < 2:
        return C.fail("Write a first name (at least 2 letters).")
    if _limit("add", 40):
        return C.fail("That's a lot of speakers in one hour. Please try again later.")
    return _add(ev.get_id(), who, C.text(title, 80), kind if kind in KINDS else "speech", keep_key is True)


@tables.in_transaction
def _add(ev_id, who, title, kind, keep_key):
    ev = app_tables.club_evenings.get_by_id(ev_id)
    if ev is None:
        return C.fail(GONE)
    n = len(app_tables.club_speeches.search(evening=ev))
    if n >= MAX_SPEECHES:
        return C.fail("This evening is full: %d speakers." % MAX_SPEECHES)
    key = secrets.token_hex(KEY_LEN) if keep_key else None
    _, green, amber, red = KINDS[kind]
    s = app_tables.club_speeches.add_row(evening=ev, who=who, title=title, kind=kind, green=green, amber=amber, red=red, seconds=None, key=key, pos=n + 1, created=C.now())
    return C.ok(evening=_public(ev, C.me()), id=s.get_id(), key=key)


@anvil.server.callable
def club_claim(code, sid):
    """Open a speech's feedback for the first time: the caller gets the key, once."""
    ev = _evening(code) if _ready() else None
    s = _speech(ev, sid) if ev is not None else None
    if s is None:
        return C.fail(GONE)
    if _limit("claim", 30):
        return C.fail("Please try again later.")
    key = _claim(sid)
    if key is None:
        return C.fail("This feedback was already opened, with the speaker's own link. Not you? The host can start it afresh, which deletes the notes so far.")
    return C.ok(key=key)


@tables.in_transaction
def _claim(sid):
    s = C.row_by_id(app_tables.club_speeches, sid)
    if s is None or s["key"]:
        return None
    key = secrets.token_hex(KEY_LEN)
    s["key"] = key
    return key


@anvil.server.callable
def club_feedback(code, sid, frm, strong, better):
    ev = _evening(code) if _ready() else None
    s = _speech(ev, sid) if ev is not None else None
    if s is None:
        return C.fail(GONE)
    strong, better = C.text(strong, 500, multiline=True), C.text(better, 500, multiline=True)
    if len(strong) + len(better) < 3:
        return C.fail("Write at least one of the two: what worked, or one thing to try.")
    if _limit("note", 60):
        return C.fail("That's a lot of feedback in one hour. Please try again later.")
    if len(app_tables.club_notes.search(speech=s)) >= MAX_NOTES:
        return C.fail("This speech already has %d notes. That's plenty." % MAX_NOTES)
    app_tables.club_notes.add_row(speech=s, frm=_first(frm), strong=strong, better=better, created=C.now())
    return C.ok()


@anvil.server.callable
def club_read(code, sid, key):
    """One speech's feedback, for whoever holds its key. A wrong key gets the same answer as no speech."""
    ev = _evening(code) if _ready() else None
    s = _speech(ev, sid) if ev is not None else None
    if ev is None or s is None or not isinstance(key, str) or not s["key"] or not secrets.compare_digest(key.encode("utf-8"), s["key"].encode("utf-8")):
        if _limit("badkey", 30):
            return C.fail("Please try again later.")
        return C.fail("This link doesn't open any feedback. It may have been started afresh by the host, or the evening is over.")
    notes = sorted(app_tables.club_notes.search(speech=s), key=lambda n: n["created"])
    return C.ok(who=s["who"], title=s["title"] or "", evening=ev["name"], until=C.iso(_aware(ev["expires"]).date()), seconds=s["seconds"], red=s["red"], green=s["green"],
                notes=[{"frm": n["frm"] or "Somebody", "strong": n["strong"] or "", "better": n["better"] or ""} for n in notes])
