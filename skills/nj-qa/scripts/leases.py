"""Which leases still hold. One rule for Python, the same as `liveLeases` in mcp/lib/works.mjs: a lease ends on `lease-end`
or `lease-expired` (lease-enforce logs it when the deadline plus the grace has gone by); `lease_alive` adds the clock for readers with no
enforcer of their own, and the Batch Monitor's lease never counts as work."""
import datetime as dt

LEASE_GRACE_MIN = 2  # past the deadline + this, the lease is dead: lease-left says STOP-NOW, the guard hook refuses the shell, lease-enforce ends the process


def live_leases(events, ended_by=("lease-end", "lease-expired")):
    """agent -> its lease-start event, for every lease no `ended_by` event followed."""
    open_ = {}
    for e in events:
        if e["ev"] == "lease-start":
            open_[e["agent"]] = e
        elif e["ev"] in ended_by:
            open_.pop(e["agent"], None)
    return open_


def unended_leases(events):
    """The leases the agent itself has not ended: an expired one is still here, so lease-end, lease-left, lease-check and lease-enforce can close it."""
    return live_leases(events, ended_by=("lease-end",))


def lease_alive(lease, now=None):
    """Not the Batch Monitor's, and not past its deadline + the grace (no deadline = alive)."""
    if lease.get("role") == "monitor":
        return False
    try:
        due = dt.datetime.fromisoformat(str(lease["deadline"]).replace("Z", "+00:00")).replace(tzinfo=None)
    except (KeyError, ValueError):
        return True
    return due + dt.timedelta(minutes=LEASE_GRACE_MIN) > (now or dt.datetime.now())
