"""Reconcile one scraped ID with its curated records without overwriting edits."""

from enum import Enum

from records import Record


class Identity(Enum):
    NEW = "new"
    EXISTING = "existing"
    CURATED = "curated"
    CHANGED_SIGNATURE = "changed signature"
    DUPLICATE = "duplicate"
    CONFLICT = "conflict"


def reconcile(source: Record, existing: list[Record]) -> Identity:
    if not existing:
        return Identity.NEW
    if len(existing) > 1:
        if all(row == existing[0] for row in existing):
            return Identity.DUPLICATE
        return Identity.CONFLICT

    entry = existing[0]
    if entry.get("signature") != source.get("signature"):
        return Identity.CHANGED_SIGNATURE
    if entry.get("loc") or any(
        entry.get(field) != source.get(field)
        for field in ("title", "year", "street", "housenumber")
    ):
        return Identity.CURATED
    return Identity.EXISTING


def index_records(
    master: list[Record], archive: list[Record]
) -> tuple[dict[str, Record], dict[str, list[Record]]]:
    sources = {row["id"]: row for row in master}
    if len(sources) != len(master):
        raise ValueError("Duplicate master ID. Reconcile the master before applying.")

    existing: dict[str, list[Record]] = {}
    for entry in archive:
        existing.setdefault(entry["id"], []).append(entry)
    return sources, existing
