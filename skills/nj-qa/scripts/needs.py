"""«Is this need still open»: one answer for the Python readers. The same rule as `NEED_RE` in mcp/lib/parse.mjs: a needs-nader-<topic>.md is
closed when one or more `.answered` / `.answer` / `.stale` suffixes (each with an optional `-N`) sit before `.md`. The writers: `nj_qa.py` and
the hub answer with `.answered[-N]`, `mcp/lib/control.mjs` and the engine's otp-stage.ts retire with `.stale`."""
import pathlib, re

NEED_FILE = re.compile(r"^needs-nader-.+\.md$")
NEED_CLOSED = re.compile(r"(?:\.(?:answered|answer|stale)(?:-\d+)?)+\.md$")
NEED_RE = re.compile(r"^needs-nader-(.+?)((?:\.(?:answered|answer|stale)(?:-\d+)?)*)\.md$")


def is_open_need(name):
    """One FILE: a needs-nader-<topic>.md that carries no closing suffix (what a Write/Edit lints)."""
    return bool(NEED_FILE.match(name)) and not NEED_CLOSED.search(name)


def open_needs(folder):
    """Sorted names of the needs of a service folder (and its reports/ tree) still waiting for the owner. As parse.mjs parseNeeds: a topic is closed once an
    `.answered[-N]` or `.answer[-N]` file of the same folder exists beside its plain file, whether or not the plain file is still there; `.stale` files are ignored."""
    folder = pathlib.Path(folder)
    plain, closed = {}, set()
    for p in [*folder.glob("needs-nader-*.md"), *(folder / "reports").rglob("needs-nader-*.md")]:
        m = NEED_RE.match(p.name)
        if not m or "stale" in m[2]:
            continue
        if m[2]:
            closed.add((p.parent, m[1]))
        else:
            plain[(p.parent, m[1])] = p.name
    return sorted({n for k, n in plain.items() if k not in closed})


def answer_need(need):
    """Closes an open need by renaming it to `.answered.md`, or `.answered-N.md` when an earlier answer exists: a need asked again (the mode on every
    start and resume, a second resume) never overwrites what was answered before. -> the new path."""
    need = pathlib.Path(need)
    n, dst = 1, need.with_name(need.name.replace(".md", ".answered.md"))
    while dst.exists():
        n += 1
        dst = need.with_name(need.name.replace(".md", f".answered-{n}.md"))
    need.rename(dst)
    return dst
