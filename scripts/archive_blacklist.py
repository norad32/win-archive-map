"""Apply reviewed exclusions to the archive and master together."""

import re
from itertools import chain

from archive_common import (
    ARCHIVE_PATH,
    MASTER_PATH,
    SCRIPTS_DIR,
    Options,
    load_blacklist,
    run_maintenance_step,
    save_blacklist,
)
from archive_validation import read_records
from jsonio import load_json, save_json
from records import Record

DECISIONS_PATH = SCRIPTS_DIR / "unlocated-blacklist-groups.json"


def load_decisions(dry_run: bool) -> dict[str, str]:
    if not DECISIONS_PATH.exists():
        if dry_run:
            return {}
        save_json(DECISIONS_PATH, {})
        print(
            f"Created empty {DECISIONS_PATH.name} — set group keys to "
            '"blacklist" (see todo-report.md, section "Unplaced entries '
            'without street") and re-run with --blacklist-groups.'
        )
    decisions = load_json(DECISIONS_PATH, dict[str, str])
    if not isinstance(decisions, dict) or not all(
        isinstance(value, str) for value in decisions.values()
    ):
        raise ValueError(f"Invalid decisions in {DECISIONS_PATH}")
    return decisions


def signature_prefix(signature: str | None) -> str:
    """Group key: everything before the first digit."""
    match = re.match(r"^(\D+)", str(signature or "").strip())
    prefix = (match.group(1) if match else "").strip(" _-.")
    return prefix or "numeric"


def is_blacklist_candidate(record: Record, groups: set[str]) -> bool:
    return (
        record.get("loc") is None
        and not record.get("locationParts")
        and not (record.get("street") or "").strip()
        and record.get("housenumber") in (None, "")
        and signature_prefix(record.get("signature")) in groups
    )


def run_blacklist_groups(args: Options) -> int:
    """Blacklist street-less unplaced entries per the decisions file.

    Only entries with loc == null AND no street are ever touched: entries
    with an address stay placeable, located entries are never removed.
    """
    decisions = load_decisions(args.dry_run)
    blacklist_groups = {
        key for key, verdict in decisions.items() if verdict == "blacklist"
    }
    if not blacklist_groups:
        print("No groups marked 'blacklist' in the decisions file. Nothing to do.")
        return 0

    master = read_records(MASTER_PATH)
    archive = read_records(ARCHIVE_PATH)
    blacklist = load_blacklist()

    stats = {}
    candidates: dict[int, str | None] = {}
    protected: set[int] = set()
    for record in chain(archive, master):
        key = int(record["id"])
        signature = record.get("signature")
        if not is_blacklist_candidate(record, blacklist_groups) or (
            key in candidates and candidates[key] != signature
        ):
            protected.add(key)
        else:
            candidates[key] = signature

    removed_ids = candidates.keys() - protected

    for source_name, records in (("archive", archive), ("master", master)):
        targets = [record for record in records if int(record["id"]) in removed_ids]
        by_group: dict[str, int] = {}
        for record in targets:
            group = signature_prefix(record.get("signature"))
            by_group[group] = by_group.get(group, 0) + 1
        stats[source_name] = (len(targets), by_group)

    new_ids = sorted(removed_ids - blacklist)
    blacklist.update(removed_ids)

    if args.dry_run:
        print("Dry run: nothing removed or blacklisted.")
        for name, (count, by_group) in stats.items():
            print(f"  {name}: would remove {count} records")
            for group in sorted(by_group):
                print(f"    {group}: {by_group[group]}")
        print(f"  would blacklist {len(new_ids)} new ids")
        return 0

    kept_archive = [
        record for record in archive if int(record["id"]) not in removed_ids
    ]
    kept_master = [record for record in master if int(record["id"]) not in removed_ids]
    if new_ids:
        save_blacklist(blacklist)
    if len(kept_master) != len(master):
        save_json(MASTER_PATH, kept_master)
    if len(kept_archive) != len(archive):
        save_json(ARCHIVE_PATH, kept_archive)

    print(
        f"Blacklisted {len(removed_ids)} ids "
        f"(+{len(new_ids)} new), removed {len(archive) - len(kept_archive)} "
        f"archive and {len(master) - len(kept_master)} master records."
    )
    for name, (_, by_group) in stats.items():
        print(f"  {name}:")
        for group in sorted(by_group):
            print(f"    {group}: {by_group[group]}")

    if removed_ids:
        run_maintenance_step("todo-report.py", optional=True)
    return 0
