"""NJ-QA security pass (Awn): passive only, standard library only, ON DEMAND only.

  service-record --host H     the one host a pass may touch -> <S>/service.json (the owner or director; only the director changes it)
  security-pass --url U       GET requests only: response headers, cookie flags, TLS, a short list of commonly exposed files
                              -> <S>/reports/<agent>/report.json

security-pass refuses unless the work's `security` switch is ON, refuses any host but the recorded one, never follows a redirect off
that host, sends no input and runs no active test.
"""
import datetime as dt, json, os, re, socket, ssl, urllib.error, urllib.request
from urllib.parse import urljoin, urlparse
import qa_crew

AGENT_NAME_RE = re.compile(r"^[A-Za-z0-9_-]{1,32}$")
LINK_LOCAL = re.compile(r"^(169\.254\.|fe80:|fd00:ec2:)|^(metadata|metadata\.google\.internal)$", re.I)
PROD_RE = re.compile(r"(^|[.\-_])(prod|production|live)([.\-_]|$)", re.I)
HOST_RE = re.compile(r"^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$|^\d{1,3}(\.\d{1,3}){3}$|^\[[0-9a-f:]+\]$")
# (path, a mark the real file has): a site that answers 200 to everything is not reported
EXPOSED = (("/.env", rb"(?m)^\s*[A-Z][A-Z0-9_]{2,}\s*="), ("/.git/HEAD", rb"^ref: refs/"), ("/.git/config", rb"\[core\]"),
           ("/.svn/entries", rb"^\d+\s"), ("/.DS_Store", rb"Bud1"), ("/backup.zip", rb"^PK\x03\x04"), ("/phpinfo.php", rb"PHP Version"),
           ("/server-status", rb"Apache Server Status"))
HEADERS = (("content-security-policy", "no Content-Security-Policy: injected script is not restricted"),
           ("x-content-type-options", "no X-Content-Type-Options: the browser may guess file types"),
           ("referrer-policy", "no Referrer-Policy: addresses may leak to other sites"))


def role_of():
    return (os.environ.get("NJ_QA_ROLE") or "").strip().lower()


def service_host(run, ctx):
    d = ctx.read_json(run / "service.json", None)
    if not isinstance(d, dict):
        return None
    h = urlparse(str(d.get("staging_url") or "")).hostname or str(d.get("host") or "").strip() or None
    return h.lower() if h else None


def service_record(run, a, ctx):
    raw = (a.host or "").strip()
    host = (urlparse(raw).hostname or "") if "://" in raw else re.sub(r":\d+$", "", raw.split("/")[0])
    host = host.lower()
    if not HOST_RE.match(host):
        print("REFUSED: --host must be a test host name or URL")
        return 2
    if PROD_RE.search(host):
        print(f"REFUSED: host {host} looks like production (prod/production/live): record the test host")
        return 2
    if LINK_LOCAL.search(host):
        print(f"REFUSED: host {host} is a link-local or cloud-metadata address")
        return 2
    f = run / "service.json"
    old = ctx.read_json(f, None)
    if isinstance(old, dict) and old.get("host") and old["host"] != host and role_of() != "director":
        print(f"REFUSED: the run already records {old['host']}; only the director changes it")
        return 2
    doc = {**(old if isinstance(old, dict) else {}), "host": host, "staging_url": raw if "://" in raw else "", "recorded_by": role_of() or "owner", "at": ctx.now().isoformat()}
    ctx.write_json(f, doc)
    ctx.log(run, ev="service-record", host=host, by=role_of() or "owner")
    print("recorded", host)
    return 0


class _SameHost(urllib.request.HTTPRedirectHandler):
    def __init__(self, host):
        self.host = host

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if (urlparse(newurl).hostname or "").lower() != self.host:
            return None
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(opener, url):
    """-> (status, headers, first 4 kB). A refused or off-host redirect is an ordinary non-200 answer."""
    try:
        with opener.open(urllib.request.Request(url, headers={"User-Agent": "NJ-QA passive check"}), timeout=15) as r:
            return r.status, r.headers, r.read(4096)
    except urllib.error.HTTPError as e:
        return e.code, e.headers, b""


def tls_findings(host, port):
    try:
        with socket.create_connection((host, port), timeout=15) as s, ssl.create_default_context().wrap_socket(s, server_hostname=host) as t:
            cert, version = t.getpeercert(), t.version()
    except ssl.SSLError as e:
        return [("TLS is not trusted", f"the certificate or handshake failed: {e.__class__.__name__}: {getattr(e, 'reason', '') or e}")]
    out = []
    if version in ("TLSv1", "TLSv1.1"):
        out.append(("old TLS version", f"the server negotiated {version}"))
    left = int((ssl.cert_time_to_seconds(cert["notAfter"]) - dt.datetime.now(dt.timezone.utc).timestamp()) // 86400)
    if left < 21:
        out.append(("certificate near its end", f"expires in {left} day(s)"))
    return out


def passive(url, host):
    opener = urllib.request.build_opener(_SameHost(host))
    status, head, _ = fetch(opener, url)
    u = urlparse(url)
    found = [(f"missing header: {name}", why) for name, why in HEADERS if not head.get(name)]
    if not head.get("x-frame-options") and "frame-ancestors" not in (head.get("content-security-policy") or ""):
        found.append(("page can be framed", "no X-Frame-Options and no frame-ancestors rule"))
    if u.scheme != "https":
        found.append(("no HTTPS", "the address is served over plain HTTP"))
    else:
        if not head.get("strict-transport-security"):
            found.append(("missing header: strict-transport-security", "a browser may still try plain HTTP"))
        found += tls_findings(host, u.port or 443)
    if re.search(r"\d", head.get("server") or ""):
        found.append(("server version shown", f"Server: {head.get('server')}"))
    for c in head.get_all("set-cookie") or []:
        name, flags = c.split("=", 1)[0].strip(), c.lower()
        lack = [f for f in ("secure", "httponly", "samesite") if not re.search(rf";\s*{f}\b", flags)]
        if lack:
            found.append((f"cookie {name}: flags missing", "no " + ", ".join(lack)))   # the name only, never the value
    for path, mark in EXPOSED:
        code, _, body = fetch(opener, urljoin(url, path))
        if code == 200 and re.search(mark, body):
            found.append((f"exposed file {path}", "the file is readable by anyone (its content is not copied here)"))
    return status, found


def security_cli(a, run, events, ctx):
    if a.cmd == "service-record":
        return service_record(run, a, ctx)
    agent = a.agent or "Awn"
    if not AGENT_NAME_RE.match(agent):
        print("REFUSED: --agent must match ^[A-Za-z0-9_-]{1,32}$")
        return 2
    if not qa_crew.ondemand_on(run, "security"):
        print("REFUSED:", qa_crew.ondemand_off_message("security"))
        return 2
    host = service_host(run, ctx)
    if not host:
        print("REFUSED: no host recorded for this run: ask the director for it (`service-record --host`)")
        return 2
    if not a.url:
        print("REFUSED: security-pass needs --url")
        return 2
    u = urlparse(a.url)
    if u.scheme not in ("http", "https") or (u.hostname or "").lower() != host:
        print(f"REFUSED: the address must be http(s) on this run's host ({host}); a pass never leaves it")
        return 2
    if LINK_LOCAL.search(host):
        print(f"REFUSED: host {host} is a link-local or cloud-metadata address")
        return 2
    try:
        status, found = passive(a.url, host)
    except (urllib.error.URLError, OSError, ValueError) as e:
        print(f"REFUSED: the host did not answer ({type(e).__name__}: {e})")
        return 2
    rep = {"agent": agent, "route": "security", "notes": [],
           "observations": [{"screen": a.url, "seen": seen, "expected": title, "title": title, "class": "defect", "evidence": []} for title, seen in found],
           "unlisted_observations": [f"{title}: {seen}" for title, seen in found]}
    (run / "reports" / agent).mkdir(parents=True, exist_ok=True)
    ctx.write_json(run / "reports" / agent / "report.json", rep)
    ctx.log(run, ev="security-pass", agent=agent, target=a.url, findings=len(found))
    for title, seen in found:
        print(f"FINDING {title}: {seen}")
    print(f"security-pass: HTTP {status}, {len(found)} finding(s) -> reports/{agent}/report.json")
    return 0


COMMANDS = {"service-record": security_cli, "security-pass": security_cli}
