"""NJ-QA run state: the rules a model must not be trusted to count. Stdlib only.

usage: python -X utf8 nj_qa.py <cmd> --run SERVICE_RUN_DIR [...]
  plan-check                  every note in exactly one route, each route with its work; writes plan.md
  preflight --status pass|form-only|fail --evidence TEXT
                              records whether the main path could be walked; refused in fast mode and after the crew started
  mode [--parts notes,scavenge,script | --mode full|notes|scavenge|script] [--by WHO]
                              the owner's test mode for the service, asked once after the ticket harvest: a set of parts.
                              notes = testers on the Jira notes; scavenge = scavengers on the branches no route owns; script = the
                              automation package (Sani, the automator). At least one part. --mode is the short form: full = all three,
                              notes | scavenge | script = that part alone. With neither flag it only prints the mode and its parts.
                              mode.json keeps {mode}: the crew parts as one word (notes | scavenge | full = both | script = neither); the
                              script part is the automator's on-demand switch (ondemand.json), which this command writes, so the two can
                              never disagree. No mode.json = notes + scavenge, script as the switch says. Only the owner or the director sets
                              it, never a crew role; refused once a tester or scavenger has started (after that the script part changes
                              through `ondemand` alone)
  mode --mode fast            ⚡ fast: the notes only, no harvest, no scavengers, no Sani, no leader while the work is small; runs alone
                              (REFUSED with any other part); mode.json {"mode":"fast","parts":["notes"],"speed":"fast"}; Faddi (lease --role fast) tests
  fast-check                  LEADERLESS (requests <= 2, desks <= 6, notes <= 6, routes <= 2 in plan.json) or NEEDS LEADER: <which limit>; exit 1 when a leader is needed
  fast-setup --keys K1,K2 [--service-from EARLIER_S]
                              notes.json, a one-route plan.json, decisions.md, the dated copy of the earlier harvest, navigation.md, shared-requests.md from raw/
  fast-escalate --reason TEXT fast -> a leader, never silent: logs fast-escalated and sets leader_required in mode.json (the mode stays fast)
  review-from-report --agent A | --agents A,B,C [--leader-note N1=TEXT ...] [--force]
                              the director's builder: reports/<each agent>/report.json + notes.json + plan.json -> ONE review.json (notes merged by id, the later
                              lease winning a retaken note, findings renumbered F1...); the reports' findings and
                              unlisted_observations become findings[] with leader decision pending
  browser [--set headed|headless] [--by WHO]
                              the service's browser mode: every Chrome an agent of this service opens. No browser.json =
                              headed (today's hidden, off-screen, then at the back window); headless = the same Chrome with --headless=new
                              (reCAPTCHA unproven). Read-only without --set; --set is the owner's or the director's alone. Applies to browsers
                              opened after it; a running window is not restarted
  lease-start --agent A --role leader|tester|harvester|scavenger [--route R] [--notes N1,N2]
                              refuses a third agent on a note (exit 2) and any new agent once the service's budget is at stop; prints the deadline;
                              refuses a tester without the notes part, a scavenger without the scavenge part, the automator without the script part.
                              A tester, Faddi or scavenger gets its own <S>/kit/<agent>/ (printed as KIT)
  lease-end --agent A --status done|timeout|blocked [--no-progress --reason TEXT]
                              --no-progress = stopped by an outside block; does not use up the note's limit.
                              A lease ends once: a second lease-end for it is refused.
  lease-left --agent A        minutes left; prints REPORT-NOW and exits 3 with 3 minutes or less to go. When the owner paused or stopped the
                              service (control.json) it prints PAUSE (exit 4) or STOP (exit 5) first: save evidence, write
                              handoffs/<agent>.md, lease-end --no-progress --reason pause|stop, close the browser, finish.
                              Past the deadline + 2 minutes it prints STOP-NOW (exit 6): lease-enforce ends its process, and a second lease-start for it is refused until
                              lease-end. No hook denies its shell in 2.0 (guard_hook.py exists and is tested, but no agent file runs it; crew_guard.py does not). At the service's token stop (the effective
                              budget: Settings per task, else the default, else 2.5M warn / 3.0M stop) a worker gets REPORT-NOW.
  lease-pid --agent A --pid N the agent registers a process it started; with lease-start --pid the same. lease-enforce ends it by PID
                              (image and start time must still match, never by image name) and never ends a leader
  lease-enforce [--status apply]
                              the watcher runs this: every lease past its grace gets stops/<agent>.stop and one lease-expired event; apply also ends the
                              registered pid and closes the agent Chromes started inside the dead lease only
  control --action pause|resume|stop [--by WHO --reason TEXT]
                              writes control.json + a ledger event (the hub and the MCP tool service_control do the same); lease-start
                              refuses new agents while paused or stopped. resume also leaves needs-nader-resume.md for the director.
  pause-check                 live agents (and which still lack handoffs/<agent>.md); exit 1 while any agent is still running
  lift-limit --notes N --reason R   director only: the owner gives these notes one more agent round (logged note-limit-lifted)
  resume-ack                  the director restarted the leader: needs-nader-resume.md -> .answered.md and a resume-started event
  estimate --finish HH:MM|ISO --opus K --sonnet K --haiku K [--reason BASIS] [--by WHO]
                              the service card's finish time and token estimate (estimate.json); plan-check writes a default one when
                              none exists, the leader overwrites it with its own at plan time, the Batch Monitor refreshes it
  lease-check                 lists expired leases; exit 1 if any
  sendback --agent A          allows one correction per report; exit 2 on the second
  report-check FILE           validates an agent report before the leader reads it (a verdict needs a picture; names are issue-service-date-HH.MM, see evidence_name.py)
  classify --status S --reporter R --created YYYY-MM-DD [--today YYYY-MM-DD] [--me NAME|NAME2]  (who "me" is: --me, NJQA_ME, the hub profile)
                              verdict and proposed Jira action for a note that still fails
  lesson --cause script|data|route|timing|tooling|brief|requirement --rule "..." --why "..." [--evidence PATH]
                              records a healing rule (with the reason for it) for this service and the whole run; a repeat of a rule is
                              flagged; the same rule in 2 different runs becomes a durable lesson (DATA/lessons/lessons.jsonl)
  project                     this work's project, for every agent: name and id, preset, its credentials project (groups that hold
                              accounts, no values) and its addresses. lease-start prints the same
  lessons [--role R] [--agent A]
                              prints every rule the next agent must follow: this run's own, then every durable ACTIVE lesson whose scope
                              (project, preset, type, service, role) matches this work; counts a hit for each; lists the candidates
                              waiting for the owner. lease-start prints the same. It leads with the KNOWLEDGE block: the owner's approved
                              rules of THIS run's project (top 10 by confidence), which outrank a single lesson
  learn [--background]        the close-out learning: the owner's hub decisions -> lessons, the durable-store sync, then the Knowledge distill. --background () starts it hidden and detached and returns AT ONCE: the task's delivery never waits for it. One learner per
                              task (<S>/learn.lock), log <S>/learn.log, ledger learn-start / learn-done {new, updated, drafts, candidates} (or
                              learn-failed: it never changes the task's state). Idempotent: run it again after later decisions
  knowledge distill [--project P] [--run R]
                              grows the project's knowledge from its lessons (3 on one topic -> a draft for the owner; no model call). `learn`
                              runs it for the run's project. Needs node; the owner approves in the hub (Lessons, Knowledge)
  branch-check [--plan]       every row of branches.json (when there is one) has an owner (route:R | scav:AGENT | waived + why); without --plan also
                              checks the owners' report.branches: each assigned branch walked to its end (`end`) or not walked with a `why`
  preview-check               review.json (v1): every verdict has evidence, headline, test action and expected result; criteria agree with the verdict;
                              wording lint: a ✅/❌ in `current`, a headline of at most 160 characters, no internal jargon or file names
                              outside «», every Bug's Jira text has its five labelled blocks 🐞 🪜 ✅ ❌ 📎 and no Priority/Severity/Verdict/Source lines
  tamper-scan [--live]        scripts that alter the site's traffic: marks the notes they reached `tampered` and cannot-test.
                              --live (the Batch Monitor, every wake): scan only, touches no review.json, logs only when the hits changed
  publish                     tamper-scan, preview-check, thumbs, then review-ready or review-blocked (the hub shows either).
                              Script only (mode script, no review.json): the output is the automator's automation/handover.md; publish checks
                              it and logs handover-ready (or review-blocked). No review is written.
  phase --phase P             hub: the service's phase (intake|planning|preflight|testing|reviewing|paused|complete|partial)
  wave-start --n N            hub: a leader's spawn round begins
  wall-close --wall ID --outcome corrected|blocked|system-defect
  findings                    the findings funnel: outside the notes, found, kept by the leader, approved by the owner
  status                      live leases
  ondemand [--role R] [--set on|off] [--by WHO]
                              the on-demand switch (skills/nj-qa/ondemand.json lists the roles: security, regression, automator). Default OFF per work;
                              prints `<role>: ON|OFF`. --set is the owner's or the director's, never a crew role's. lease-start and the role's own
                              entry command (security-pass) refuse a role that is OFF. The automator also needs a proven path: a passed
                              preflight or a passing note
  data-claim|data-release --item KIND:ID --agent A [--by director]    Amin: one account / ticket / data item in use by one agent; data-list shows them
  regression-list --prev PREVIOUS_REVIEW.json   Hafiz: the notes the previous review left open -> <S>/regression.json
  judge                       Adil: every verdict's evidence is a real capture, every «quote» exists, nothing rests on a tampered script
                              -> judge/judge.json (bound to review.json's hash); publish refuses a failed or stale one
  vibium-check [--route R]    OFF by default (settings.local.json vibium_gate.on, or NJQA_VIBIUM_GATE=1; needs ANTHROPIC_API_KEY): `vibium check` reads
                              traces/<note id>.zip against the note's expected outcome -> judge/vibium.json (agree | disagree | not-checked). judge copies it
                              into judge.json as an extra field; a disagreement prints REVIEW and flags the note, never changes the verdict, never blocks publish
  service-record --host H     the one test host a security pass may touch -> service.json (production-looking and link-local hosts refused)
  security-pass --url U [--agent Awn]     passive only: headers, cookies, TLS, commonly exposed files -> reports/<agent>/report.json (switch ON + recorded host)
"""
import argparse, datetime as dt, filecmp, hashlib, json, os, pathlib, re, shutil, subprocess, sys
NOWIN = 0x08000000 if __import__('os').name == 'nt' else 0  # CREATE_NO_WINDOW: no console window pops up
import evidence_name  # evidence names are Arabic <issue>-<service>-<date>-<HH.MM>
import lessons_store as ls  # NJ-QA 2: lessons that outlive one run (durable store in the DATA folder)
import knowledge_store as ks  # the owner's approved knowledge, distilled from several lessons of one project (DATA/knowledge/<project>/)
import budget  # the token budget a service runs under: per task, else the Settings default, else 2500/3000 (docs/BUDGET-CONTRACT.md)
import guards  # the guards that run in code: evidence truth, quotes, the Jira-write block, the lease registry, the PreToolUse hook's decisions
from guards import PATCH_SIGNS, EVAL_VALUE, SCRIPT_EXT, scan_text  # re-exported: tests and the hub import them from here
from leases import LEASE_GRACE_MIN
from needs import answer_need  # one lease rule for every Python reader; the grace is in leases.py
import estimate, qa_crew, qa_security  # Crew D on-demand switch, data claims, regression list, the judge, Awn (security)

HERE = pathlib.Path(__file__).resolve().parent
LEASE_MIN = 30
LEADER_LEASE_MIN = 240
REPORT_AT_MIN = 3
MAX_AGENTS_PER_NOTE = 2
MAX_SENDBACKS = 1
MAX_SERVICES = int(os.environ.get("NJQA_MAX_SERVICES") or 2)  # leaders (services) running at once, counted across the service folders of one run
VERDICTS = {"fixed", "not-fixed", "too-new", "not-delivered", "blocked", "dropped", "no-system-change", "cannot-test", "pass", "fail", "not-run"}  # last three: NJ-QA 2 generic presets
NOT_DELIVERED = {"to do", "open", "in progress", "backlog", "reopened", "re opened"}
PHASES = {"intake", "planning", "preflight", "testing", "reviewing", "paused", "complete", "partial"}

# NJ-QA 2: guards come from the work's preset (presets/<id>/preset.json next to this tool). A folder without work.json is a 1.0 one project
# service: the one project portal guards (a filed request's serial before any crew, process diagram branch ownership).
_TOOL = pathlib.Path(__file__).resolve().parents[3]
DEFAULT_GUARDS = ["tamper-scan", "budget"]
_WARNED = set()
def _warn_once(path, err):
    if path not in _WARNED:
        _WARNED.add(path)
        sys.stderr.write(f"NJ-QA WARNING: {path} is unreadable ({type(err).__name__}); every guard stays ON until it is fixed.\n")
def preset_of(run):
    """A missing file keeps the fallback (no work.json = a 1.0 one project folder; no preset.json = the budget guard only). A file that exists but cannot
    be read must not switch guards off: it gets ALL the one project guards (the strictest set), with a warning on stderr."""
    wf = pathlib.Path(run) / "work.json"
    try:
        w = json.loads(wf.read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return {"id": "generic", "guards": DEFAULT_GUARDS}
    except Exception as e:
        _warn_once(wf, e)
        return {"id": "generic", "guards": DEFAULT_GUARDS}
    pf = _TOOL / "presets" / str(w.get("preset") or "generic") / "preset.json"
    try:
        return json.loads(pf.read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return {"id": str(w.get("preset") or "generic"), "guards": ["budget"]}
    except Exception as e:
        _warn_once(pf, e)
        return {"id": str(w.get("preset") or "generic"), "guards": DEFAULT_GUARDS}
def guard_on(run, name):
    return name in (preset_of(run).get("guards") or [])

# NJ-QA 2 (D6): the leader designs each work's test approach from the bible (docs/2.0/02-BIBLE.md) and writes approach.md before any
# route plan. 1.0 one project folders (no work.json) keep their 1.0 method and need none.
APPROACH_SECTIONS = ["type", "risks", "levels", "techniques", "oracles", "exit criteria"]
def approach_problems(run):
    if not (pathlib.Path(run) / "work.json").exists():
        return []
    f = pathlib.Path(run) / "approach.md"
    if not f.exists():
        return ["approach.md is missing: write the test approach from the bible (type, risks, levels, techniques, oracles, exit criteria) before the plan"]
    t = f.read_text(encoding="utf-8-sig")
    heads = [h.strip().lower() for h in re.findall(r"(?m)^#{1,3}\s*(.+)$", t)]
    bad = [f"approach.md has no '{s}' section" for s in APPROACH_SECTIONS if not any(h.startswith(s) for h in heads)]
    risks = re.search(r"(?ims)^#{1,3}\s*risks.*?$(.*?)(?=^#{1,3}\s|\Z)", t)
    if risks and not re.search(r"(?i)(likelihood|احتمال).*(impact|أثر)|\b[1-5]\s*[x×]\s*[1-5]\b", risks.group(1)):
        bad.append("approach.md risks: rate each risk as likelihood x impact (e.g. 3x4) [KB#991]")
    if not re.search(r"\[(KB#\d+|[a-z-]+:S\d+|Rule R-[A-Z]+-\d+)", t):
        bad.append("approach.md cites nothing: every choice cites the bible ([KB#id], [file:Sn] or [Rule R-x])")
    return bad
WALL_OUTCOMES = {"corrected", "blocked", "system-defect"}
CRITERION_RESULTS = {"pass", "fail", "blocked", "n/a"}
BLOCK_CAUSES = {"data", "system", "tool"}  # Note.block_cause (contract 3.3)
FINDING_DECISIONS = {"kept", "merged", "dropped"}
ROLES = {"monitor", "leader", "tester", "fast", "harvester", "scavenger", "judge", "scribe", "regression", "data", "security", "automator"}  # judge Adil, scribe Katib, regression Hafiz, data Amin, security Awn, automator Sani
TESTERS = ("tester", "fast")  # Faddi (lease role fast) tests the notes of a fast run; for every gate he counts as a tester
CONTROLS = {"pause", "resume", "stop"}
RESUME_NEED = "needs-nader-resume.md"
MODES = {"notes", "full", "scavenge", "script", "fast"}  # mode.json's word names the CREW parts: notes | scavenge | full (both) | script (neither: the automator alone) | fast
PARTS = ("notes", "scavenge", "script")  # the mode is a set of parts; `script` is the automator's on-demand switch, never a second copy
CREW_PARTS = {"notes": ["notes"], "scavenge": ["scavenge"], "full": ["notes", "scavenge"], "script": [], "fast": ["notes"]}  # fast reads as notes to every old reader
HANDOVER = "automation/handover.md"
MODE_NEED = "needs-nader-mode.md"
CAUSES = {"script", "data", "route", "timing", "tooling", "brief", "requirement"}
SERIAL = re.compile(r"^\d{11,12}$")  # food requests carry 12 digits
SERIAL_IN = re.compile(r"(?<!\d)\d{4,12}(?!\d)")   # a record number inside the preflight evidence, when there is one
NEEDS_EVIDENCE = {"fixed", "not-fixed", "too-new", "pass", "fail"}
PICTURE_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp"}
WEEKEND = frozenset(int(x) for x in re.findall(r"\d", os.environ.get("NJQA_WEEKEND") or "45"))  # Friday, Saturday (Jordan; Monday = 0); NJQA_WEEKEND="56" for another week


def now():
    fixed = os.environ.get("NJQA_NOW")  # tests pin the clock
    return dt.datetime.fromisoformat(fixed) if fixed else dt.datetime.now().replace(microsecond=0)


def read_json(p, default=None):
    try:
        return json.loads(pathlib.Path(p).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default

# The rest of this file lives in nj_qa_parts/. Each part is run in THIS module's
# namespace, in this order, so every name stays nj_qa.<name> and a test that patches nj_qa.<name> still reaches the code that uses it.
for _part in ("ledger", "estimate", "verdict", "reports", "fast", "cli"):
    _pf = HERE / "nj_qa_parts" / (_part + ".py")
    exec(compile(_pf.read_text(encoding="utf-8"), str(_pf), "exec"), globals())
del _part, _pf


if __name__ == "__main__":
    sys.exit(main())
