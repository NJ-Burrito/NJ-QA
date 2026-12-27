"""Credentials for scripts: the shipped defaults overlaid by the user's own file. Stdlib only.

    from creds import get, accounts, primary, active
    get("backoffice", "user")            # the active account's value (the primary unless NJQA_ACCOUNT_BACKOFFICE names another)
    accounts("portal")                   # every account of the group, in the user's order: {id, title, fields, enabled, source}
    primary("portal")                    # the first enabled account, or None

Schema v2 (same rules as mcp/lib/creds-model.js): each group holds an ordered list of accounts; the first enabled one is the
primary, the rest are backups. DATA/credentials/local.json overlays HOME/defaults/credentials/defaults.json: a local group sets the
order, a local account with a default's id overlays it per field (an empty value means "use the default"), defaults it neither
names nor removes are appended. A v1 file ({"v":1,"values":{"group.key": "..."}}) reads as one account per group.
NJQA_ACCOUNT_<GROUP>=<position|id|title> picks the account `get` uses (to try a backup once). NJQA_PROJECT=<id|name> reads
another credentials project (local.json `projects`, no shipped defaults); unset = the project of the run this process belongs to
(NJQA_RUN + NJQA_KEY -> work.json `project`), else DEMO; unknown = no accounts. Values never go to a log:

    python -X utf8 creds.py              # group.key  set|default|missing   (the active account)
    python -X utf8 creds.py --accounts [group]   # JSON: wired groups and the user's own sets (`sets`), notes, secrets as ••••

Free sets (the user's own sets of any type, mcp/lib/creds-model.js «free sets»): get("facebook", "username"), accounts("facebook"), primary, active,
NJQA_ACCOUNT_<SET> work like a wired group (entries are the accounts, rows the fields); read_file(set, key) gives the bytes of a file row.
"""
import json, os, pathlib, sys

_SELF = pathlib.Path(__file__).resolve().parents[3]
def _roots(home):
    """roots.json of a tool folder (none = a 1.0.x install: the release names). Same rules as mcp/lib/roots.mjs."""
    r = {"id": "njqa", "data": "NJ-QA-data", "local": "NJ-QA"}
    try: r.update(json.loads((pathlib.Path(home) / "roots.json").read_text(encoding="utf-8-sig")))
    except FileNotFoundError: pass  # no roots.json is a normal 1.0.x install
    except (OSError, ValueError, TypeError) as e: print(f"creds: roots.json ignored ({e})", file=sys.stderr)
    return r
ROOTS = _roots(_SELF)
def _user_scope_home():
    """NJQA_HOME as set for the whole Windows account (HKCU\\Environment); None elsewhere or when unset."""
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as k:
            return os.path.normcase(os.path.abspath(os.path.expandvars(winreg.QueryValueEx(k, "NJQA_HOME")[0])))
    except (ImportError, OSError):  # no winreg (not Windows) or no such value
        return None
def _home():
    """Same rule as mcp/lib/roots.mjs: the account-wide NJQA_HOME of another product line (1.0's) is ignored; any other value counts."""
    h = os.environ.get("NJQA_HOME")
    if not h:
        return _SELF
    foreign = _roots(h)["id"] != ROOTS["id"]
    return _SELF if foreign and _user_scope_home() == os.path.normcase(os.path.abspath(h)) else pathlib.Path(h)
HOME = _home()
def _data():
    """NJQA_DATA, else the folder the user assigned in the hub's picker (LOCAL/assigned.json), else %USERPROFILE%/NJ-QA-data."""
    if os.environ.get("NJQA_DATA"):
        return pathlib.Path(os.environ["NJQA_DATA"])
    local = pathlib.Path(os.environ.get("NJQA_LOCAL") or (pathlib.Path(os.environ.get("LOCALAPPDATA") or (pathlib.Path.home() / "AppData" / "Local")) / ROOTS["local"]))
    try:
        d = json.loads((local / "assigned.json").read_text(encoding="utf-8-sig")).get("data")
        if isinstance(d, str) and d and os.path.isabs(d):
            return pathlib.Path(d)
    except FileNotFoundError:
        pass
    except (OSError, ValueError, AttributeError) as e:  # AttributeError: valid JSON that is not an object
        print(f"creds: assigned.json ignored ({e})", file=sys.stderr)
    return pathlib.Path(os.environ.get("USERPROFILE") or pathlib.Path.home()) / ROOTS["data"]


data_dir = _data  # the one resolver; tokens.py calls it at use time so a test's NJQA_DATA is honoured
DATA = _data()
MASK = "••••"


_DPAPI = "dpapi:v1:"


def _unprotect(s):
    """F-09: a secret field of local.json is stored as dpapi:v1:<base64 DPAPI blob> (mcp/lib/dpapi.mjs). Windows DPAPI, current user, no entropy;
    '' when this user cannot open it (another machine or account), so the shipped default is used instead of a leak."""
    try:
        import base64, ctypes
        from ctypes import wintypes
        class Blob(ctypes.Structure):
            _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]
        raw = base64.b64decode(s[len(_DPAPI):])
        buf = ctypes.create_string_buffer(raw, len(raw))
        src, dst = Blob(len(raw), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char))), Blob()
        crypt = ctypes.windll.crypt32
        crypt.CryptUnprotectData.argtypes = [ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(Blob)]
        if not crypt.CryptUnprotectData(ctypes.byref(src), None, None, None, None, 0, ctypes.byref(dst)):
            return ""
        try:
            return ctypes.string_at(dst.pbData, dst.cbData).decode("utf-8")
        finally:
            ctypes.windll.kernel32.LocalFree.argtypes = [ctypes.c_void_p]
            ctypes.windll.kernel32.LocalFree(ctypes.cast(dst.pbData, ctypes.c_void_p))
    except Exception:
        return ""


def _open(v):
    if isinstance(v, str):
        return _unprotect(v) if v.startswith(_DPAPI) else v
    if isinstance(v, list):
        return [_open(x) for x in v]
    if isinstance(v, dict):
        return {k: _open(x) for k, x in v.items()}
    return v


def _read(path):
    try:
        v = json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
        return _open(v) if isinstance(v, dict) else {}
    except (OSError, ValueError):
        return {}


def _schema():
    return json.loads((HOME / "mcp" / "lib" / "creds-schema.json").read_text(encoding="utf-8"))


def schema():
    return _schema().get("fields", [])


def _keys_of(s):
    return {g["id"]: [f["key"] for f in s["fields"] if f["group"] == g["id"]] for g in s["groups"]}


def placeholder(i, lang="en"):
    if lang == "ar":
        return "حساب 1" if i == 0 else f"حساب احتياطي {i}"
    return "Account 1" if i == 0 else f"Backup {i}"


def _s(v):
    return v if isinstance(v, str) else "" if v is None else str(v)


def _clean(a, keys, fallback):
    a = a if isinstance(a, dict) else {}
    src = a.get("fields") if isinstance(a.get("fields"), dict) else {}
    return {"id": _s(a.get("id")) or fallback, "title": _s(a.get("title")).strip(),
            "fields": {k: _s(src.get(k)) for k in keys}, "enabled": a.get("enabled") is not False}


def normalize(file, keys_of, all_groups):
    groups = file.get("groups") if isinstance(file.get("groups"), dict) else None
    vals = file.get("values") if isinstance(file.get("values"), dict) else {}
    out = {}
    for g, keys in keys_of.items():
        if groups is not None:
            gg = groups.get(g)
            if not isinstance(gg, dict):
                if all_groups:
                    out[g] = {"accounts": [], "removed": []}
                continue
            seen, accs = set(), []
            for i, a in enumerate(gg.get("accounts") if isinstance(gg.get("accounts"), list) else []):
                c = _clean(a, keys, f"a{i + 1}")
                if c["id"] not in seen:
                    seen.add(c["id"]); accs.append(c)
            rem = gg.get("removed") if isinstance(gg.get("removed"), list) else []
            out[g] = {"accounts": accs, "removed": [_s(x) for x in rem if _s(x)]}
        else:
            f = {k: _s(vals.get(f"{g}.{k}")) for k in keys}
            if any(f.values()) or all_groups:
                out[g] = {"accounts": [{"id": "d1", "title": "", "fields": f, "enabled": True}], "removed": []}
    return out


def _from_default(d, a, keys):
    return {"id": d["id"], "title": (a and a["title"]) or d["title"] or "",
            "fields": {k: (a and a["fields"].get(k)) or d["fields"].get(k) or "" for k in keys},
            "enabled": a["enabled"] if a else d["enabled"], "source": "default", "_base": d}


def merge(dfl, loc, keys):
    dl = dfl["accounts"] if dfl else []
    by_id = {d["id"]: d for d in dl}
    if not loc:
        return [_from_default(d, None, keys) for d in dl]
    used, removed, out = set(), set(loc["removed"]), []
    for a in loc["accounts"]:
        used.add(a["id"])
        if a["id"] in by_id:
            out.append(_from_default(by_id[a["id"]], a, keys))
        else:
            out.append({"id": a["id"], "title": a["title"], "fields": {k: a["fields"].get(k) or "" for k in keys},
                        "enabled": a["enabled"], "source": "own", "_base": None})
    out += [_from_default(d, None, keys) for d in dl if d["id"] not in used and d["id"] not in removed]
    return out


MAIN = "demo"


def _project_rows(local):
    rows = local.get("projects") if isinstance(local.get("projects"), list) else []
    return [r for r in rows if isinstance(r, dict) and isinstance(r.get("id"), str) and r["id"] and r["id"] != MAIN]


def projects(local=None):
    """[{id, name, main}]: one project first, then the user's own projects in their order."""
    local = _read(DATA / "credentials" / "local.json") if local is None else local
    out, seen = [{"id": MAIN, "name": "DEMO", "main": True}], set()
    for r in _project_rows(local):
        if r["id"] not in seen:
            seen.add(r["id"])
            out.append({"id": r["id"], "name": _s(r.get("name")).strip() or r["id"], "main": False})
    return out


def _pick_project(lst, sel):
    sel = _s(sel).strip()
    if not sel:
        return lst[0]
    low = sel.lower()
    return next((p for p in lst if p["id"].lower() == low or p["name"].lower() == low), None)


def _run_project():
    """Inside a run (NJQA_SERVICE_DIR, or NJQA_RUN + NJQA_KEY) the work's own project as [id, name], from its work.json and
    DATA/projects/<id>/project.json; [] outside a run and for a 1.0 folder (no work.json = one project)."""
    e = os.environ
    d = e.get("NJQA_SERVICE_DIR") or (e.get("NJQA_RUN") and e.get("NJQA_KEY") and DATA / "runs" / e["NJQA_RUN"] / e["NJQA_KEY"])
    pid = _s(_plain(pathlib.Path(d) / "work.json").get("project")).strip() if d else ""
    if not pid:
        return []
    safe = all(c.isalnum() or c in "._-" for c in pid)
    return [pid, _s(_plain(DATA / "projects" / pid / "project.json").get("name")).strip() if safe else ""]


def _plain(path):
    try:
        v = json.loads(pathlib.Path(path).read_text(encoding="utf-8-sig"))
        return v if isinstance(v, dict) else {}
    except (OSError, ValueError):
        return {}


def select_project(project=None, local=None):
    """The credentials project to read: the one named (`project`), else NJQA_PROJECT, else the project of the run this process
    belongs to (its work.json), else one project. A named or run project the credentials do not know -> None: no accounts, never one project's
    by mistake."""
    lst = projects(local)
    sel = _s(project).strip() or _s(os.environ.get("NJQA_PROJECT")).strip()
    if sel:
        return _pick_project(lst, sel)
    names = [MAIN if n.lower() == "p-" + MAIN else n for n in _run_project() if n]   # the 1.0 tree's id of one project
    return next((p for p in (_pick_project(lst, n) for n in names) if p), None) if names else lst[0]


def _all(project=None):
    s = _schema()
    k = _keys_of(s)
    local = _read(DATA / "credentials" / "local.json")
    p = select_project(project, local)
    if p is None:
        return s, {g: [] for g in k}
    if p["main"]:
        d = {} if os.environ.get("NJQA_NO_DEFAULT_CREDS") else _read(HOME / "defaults" / "credentials" / "defaults.json")
    else:
        d = {"v": 2, "groups": {}}
        row = next(r for r in _project_rows(local) if r["id"] == p["id"])
        local = {"v": 2, "groups": row.get("groups") if isinstance(row.get("groups"), dict) else {}}
    dn, ln = normalize(d, k, True), normalize(local, k, False)
    return s, {g: merge(dn.get(g), ln.get(g), k[g]) for g in k}


def _primary(lst):
    return next((a for a in lst if a["enabled"]), None)


def _pick(lst, sel):
    sel = _s(sel).strip()
    if not sel:
        return None
    if sel.isdigit():
        i = int(sel) - 1
        return lst[i] if 0 <= i < len(lst) else None
    low = sel.lower()
    for i, a in enumerate(lst):
        if a["id"] == sel or a["title"].lower() == low or placeholder(i).lower() == low or placeholder(i, "ar") == sel:
            return a
    return None


def _active(lst, group):
    return _pick(lst, os.environ.get(f"NJQA_ACCOUNT_{group.upper()}")) or _primary(lst)


def _strip(a):
    return None if a is None else {"id": a["id"], "title": a["title"], "fields": dict(a["fields"]), "enabled": a["enabled"], "source": a["source"]}


def _gate(group):
    """The jira, azure and email groups are the director's: a crew role gets a refusal, not the secret (method fix F-07)."""
    import guards
    why = guards.secret_group_block(group)
    if why:
        raise PermissionError(why)


def accounts(group):
    f = _free(group)
    if f is not None:
        return [_strip(_entry_account(e)) for e in _live(f["entries"])]
    _gate(group)
    return [_strip(a) for a in _all()[1].get(group, [])]


def primary(group):
    f = _free(group)
    if f is not None:
        p = _entry_primary(f)
        return _strip(_entry_account(p)) if p else None
    _gate(group)
    return _strip(_primary(_all()[1].get(group, [])))


def active(group):
    f = _free(group)
    if f is not None:
        e = _entry_pick(f, os.environ.get(f"NJQA_ACCOUNT_{f['id'].upper()}")) or _entry_primary(f)
        return _strip(_entry_account(e)) if e else None
    _gate(group)
    return _strip(_active(_all()[1].get(group, []), group))


def get(group, key, fallback=""):
    f = _free(group)
    if f is not None:
        e = _entry_pick(f, os.environ.get(f"NJQA_ACCOUNT_{f['id'].upper()}")) or _entry_primary(f)
        return (e and _entry_fields(e).get(key)) or fallback
    _gate(group)
    a = _active(_all()[1].get(group, []), group)
    return (a and a["fields"].get(key)) or fallback


def listing(group=None, project=None):
    s, al = _all(project)
    secret = {f"{f['group']}.{f['key']}" for f in s["fields"] if f.get("secret")}
    local = _read(DATA / "credentials" / "local.json")
    p = select_project(project, local)
    # a project other than one project shows only the wired sets it has (a new project shows nothing until a set is added)
    here = _present_groups(local, p["id"], [g["id"] for g in s["groups"]]) if p and not p["main"] else None
    out = []
    for g in s["groups"]:
        if group and g["id"] != group:
            continue
        if here is not None and g["id"] not in here:
            continue
        lst, p = al[g["id"]], _primary(al[g["id"]])
        out.append({"group": g["id"], "label_en": g["label_en"], "label_ar": g["label_ar"], "accounts": [
            {"n": i + 1, "id": a["id"], "title": a["title"] or placeholder(i), "title_ar": a["title"] or placeholder(i, "ar"),
             "placeholder": not a["title"], "role": "primary" if a is p else "backup", "enabled": a["enabled"], "source": a["source"],
             "fields": {k: "" if not v else MASK if f"{g['id']}.{k}" in secret else v for k, v in a["fields"].items()}}
            for i, a in enumerate(lst)]})
    return out


# ---------------------------------------------------------------- free sets
# A project may hold sets of any type under the file's one top-level key `sets` (never inside `groups`): each set has entries, each entry rows
# the user named. A free set reads like a wired group: its entries are the accounts, its rows the fields, so get(set, key), accounts(set),
# primary(set), active(set) and NJQA_ACCOUNT_<SET> work for it too. An owner-only set (the default) is refused to a crew role.
KINDS = ("text", "secret", "email", "url", "phone", "number", "date", "multiline", "image", "file")


def _live(lst):
    return [x for x in lst if not x.get("removed")]


def _clean_file(f):
    if not isinstance(f, dict) or not _s(f.get("rel")):
        return None
    try:
        size = int(f.get("size") or 0)
    except (TypeError, ValueError):
        size = 0
    return {"name": _s(f.get("name")), "mime": _s(f.get("mime")), "size": size, "rel": _s(f.get("rel")), "enc": bool(f.get("enc"))}


def _clean_row(r, i):
    r = r if isinstance(r, dict) else {}
    kind = r.get("kind") if r.get("kind") in KINDS else "text"
    o = {"key": _s(r.get("key")) or f"f{i + 1}", "label": _s(r.get("label")), "kind": kind, "value": _s(r.get("value")), "updated": _s(r.get("updated"))}
    f = _clean_file(r.get("file"))
    if f and kind in ("image", "file"):
        o["file"], o["value"] = f, ""
    if r.get("removed"):
        o["removed"] = _s(r.get("removed")) or "1"
    return o


def _clean_entry(e, i):
    e = e if isinstance(e, dict) else {}
    seen, rows = set(), []
    for j, r in enumerate(e.get("rows") if isinstance(e.get("rows"), list) else []):
        c = _clean_row(r, j)
        if c["key"] not in seen:
            seen.add(c["key"]); rows.append(c)
    o = {"id": _s(e.get("id")) or f"e{i + 1}", "title": _s(e.get("title")).strip(), "notes": _s(e.get("notes")), "enabled": e.get("enabled") is not False, "updated": _s(e.get("updated")), "rows": rows}
    if e.get("removed"):
        o["removed"] = _s(e.get("removed")) or "1"
    return o


def _clean_set(s, i):
    s = s if isinstance(s, dict) else {}
    seen, entries = set(), []
    for j, e in enumerate(s.get("entries") if isinstance(s.get("entries"), list) else []):
        c = _clean_entry(e, j)
        if c["id"] not in seen:
            seen.add(c["id"]); entries.append(c)
    o = {"id": _s(s.get("id")) or f"s{i + 1}", "type": _s(s.get("type")) or "custom", "title": _s(s.get("title")).strip(), "notes": _s(s.get("notes")),
         "access": "crew" if s.get("access") == "crew" else "owner", "updated": _s(s.get("updated")), "entries": entries}
    if s.get("removed"):
        o["removed"] = _s(s.get("removed")) or "1"
    return o


def _sets_of(local, pid):
    sec = local.get("sets") if isinstance(local.get("sets"), dict) else {}
    sec = sec.get(pid or MAIN)
    sec = sec if isinstance(sec, dict) else {}
    seen, free = set(), []
    for i, s in enumerate(sec.get("free") if isinstance(sec.get("free"), list) else []):
        c = _clean_set(s, i)
        if c["id"] not in seen:
            seen.add(c["id"]); free.append(c)
    notes = {}
    for g, n in (sec.get("notes") if isinstance(sec.get("notes"), dict) else {}).items():
        if not isinstance(n, dict):
            continue
        ent = {k: _s(v) for k, v in (n.get("entries") if isinstance(n.get("entries"), dict) else {}).items() if _s(v)}
        if _s(n.get("set")) or ent:
            notes[g] = {"set": _s(n.get("set")), "entries": ent}
    hidden = [_s(x) for x in (sec.get("hidden") if isinstance(sec.get("hidden"), list) else []) if _s(x)]
    return {"free": free, "notes": notes, "hidden": hidden}


def _present_groups(local, pid, ids):
    """A wired group exists in a project other than one project only when the project's `groups` names it and it is not hidden."""
    if not pid or pid == MAIN:
        return list(ids)
    row = next((r for r in _project_rows(local) if r["id"] == pid), None)
    g = row.get("groups") if row and isinstance(row.get("groups"), dict) else {}
    hid = _sets_of(local, pid)["hidden"]
    return [i for i in ids if i in g and i not in hid]


def _free_sec(project=None):
    local = _read(DATA / "credentials" / "local.json")
    p = select_project(project, local)
    return (p["id"] if p else None), (_sets_of(local, p["id"]) if p else {"free": [], "notes": {}, "hidden": []})


def _find_set(sec, sel):
    sel = _s(sel).strip().lower()
    if not sel:
        return None
    lst = _live(sec["free"])
    return next((s for s in lst if s["id"].lower() == sel), None) or next((s for s in lst if s["title"].lower() == sel), None)


def _entry_placeholder(i, lang="en"):
    return f"إدخال {i + 1}" if lang == "ar" else f"Entry {i + 1}"


def _entry_fields(e):
    return {r["key"]: r["value"] for r in _live(e["rows"]) if r["kind"] not in ("image", "file")}


def _entry_account(e):
    return {"id": e["id"], "title": e["title"], "fields": _entry_fields(e), "enabled": e["enabled"], "source": "own"}


def _entry_pick(s, sel):
    lst = _live(s["entries"])
    sel = _s(sel).strip()
    if not sel:
        return None
    if sel.isdigit():
        i = int(sel) - 1
        return lst[i] if 0 <= i < len(lst) else None
    low = sel.lower()
    for i, e in enumerate(lst):
        if e["id"] == sel or e["title"].lower() == low or _entry_placeholder(i).lower() == low or _entry_placeholder(i, "ar") == sel:
            return e
    return None


def _entry_primary(s):
    return next((e for e in _live(s["entries"]) if e["enabled"]), None)


def _free_gate(s):
    """An owner-only set (the default) is refused to a crew role, as the director's jira/azure/email/mattermost groups are."""
    import guards
    why = guards.secret_set_block(s["id"], s["access"])
    if why:
        raise PermissionError(why)


def _free(group, project=None):
    """The free set a group name stands for (None for a wired group or no such set), after the crew gate."""
    if group in _keys_of(_schema()):
        return None
    _, sec = _free_sec(project)
    s = _find_set(sec, group)
    if s:
        _free_gate(s)
    return s


def _mask_row(r):
    o = {"key": r["key"], "label": r["label"], "kind": r["kind"], "value": "" if not r["value"] else MASK if r["kind"] == "secret" else r["value"],
         "has_value": bool(r["value"] or r.get("file")), "updated": r["updated"]}
    if r.get("file"):
        o["file"] = {"name": r["file"]["name"], "mime": r["file"]["mime"], "size": r["file"]["size"]}
    if r.get("removed"):
        o["removed"] = True
    return o


def sets_listing(project=None, set=None, removed=False):
    """The free sets of one project, masked like mcp get_credentials (`sets`): secrets as ••••, files as name and size; an owner-only set is empty for a crew role."""
    import guards
    _, sec = _free_sec(project)
    crew = guards.role_of() in guards.CREW_ROLES
    out = []
    for s in (sec["free"] if removed else _live(sec["free"])):
        if set and set.lower() not in (s["id"].lower(), s["title"].lower()):
            continue
        o = {"id": s["id"], "type": s["type"], "title": s["title"], "notes": s["notes"], "access": s["access"], "updated": s["updated"]}
        if s.get("removed"):
            o["removed"] = True
        if crew and s["access"] != "crew":
            o["restricted"], o["entries"] = True, []
            out.append(o)
            continue
        live, p = _live(s["entries"]), _entry_primary(s)
        ents = []
        for i, e in enumerate(s["entries"] if removed else live):
            n = live.index(e) if e in live else -1
            x = {"n": n + 1 if n >= 0 else 0, "id": e["id"], "title": e["title"] or _entry_placeholder(i), "title_ar": e["title"] or _entry_placeholder(i, "ar"),
                 "placeholder": not e["title"], "notes": e["notes"], "role": "primary" if e is p else "backup", "enabled": e["enabled"], "updated": e["updated"],
                 "rows": [_mask_row(r) for r in (e["rows"] if removed else _live(e["rows"]))]}
            if e.get("removed"):
                x["removed"] = True
            ents.append(x)
        o["entries"] = ents
        out.append(o)
    return out


def wired_notes(project=None):
    return _free_sec(project)[1]["notes"]


def read_file(group, key, entry=None):
    """The bytes of a file row of a free set (a key, certificate or picture), decrypted when it is protected: the entry NJQA_ACCOUNT_<SET> names, else the primary."""
    import base64
    s = _free(group)
    if not s:
        raise KeyError(f"no set {group}")
    e = _entry_pick(s, entry if entry is not None else os.environ.get(f"NJQA_ACCOUNT_{s['id'].upper()}")) or _entry_primary(s)
    r = next((r for r in _live(e["rows"]) if r["key"] == key and r.get("file")), None) if e else None
    if not r:
        raise KeyError(f"no file row {key} in {group}")
    f = r["file"]
    p = (DATA / f["rel"]).resolve()
    if not str(p).startswith(str((DATA / "credentials" / "files").resolve())):
        raise PermissionError("not a credential file")
    raw = p.read_bytes()
    return base64.b64decode(_unprotect(raw.decode("utf-8"))) if f["enc"] else raw


def main(argv):
    if argv[:1] == ["--accounts"]:
        p = select_project()
        g = argv[1] if len(argv) > 1 else None
        wired = bool(g) and g in _keys_of(_schema())
        print(json.dumps({"project": p["id"] if p else None, "projects": projects(),
                          "groups": listing(g) if wired else ([] if g else listing()),
                          "sets": [] if wired else sets_listing(set=g or None), "notes": wired_notes()}, ensure_ascii=False, indent=1))
        return 0
    s, al = _all()
    for f in s["fields"]:
        a = _active(al[f["group"]], f["group"])
        v = a["fields"].get(f["key"], "") if a else ""
        d = a["_base"]["fields"].get(f["key"], "") if a and a["_base"] else ""
        print(f"{f['group']}.{f['key']}\t{'missing' if not v else 'default' if v == d else 'set'}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
