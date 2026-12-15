from datetime import datetime, timezone


def utcnow() -> datetime:
    """Return UTC as a naive value for the existing timestamp columns."""
    return datetime.now(timezone.utc).replace(tzinfo=None)
