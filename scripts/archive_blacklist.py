"""Apply reviewed exclusions to the archive and master together."""

import re

from archive_common import (
    ARCHIVE_PATH,
    MASTER_PATH,
    SCRIPTS_DIR,
    Options,
    load_blacklist,
    run_script,
    save_blacklist,
)
from jsonio import load_json, save_json
from records import Record

DECISIONS_PATH = SCRIPTS_DIR / "unlocated-blacklist-groups.json"


def load_decisions() -> dict[str, str]:
    if not DECISIONS_PATH.exists():
        save_json(DECISIONS_PATH, {})
        print(
            f"Created empty {DECISIONS_PATH.name} — set group keys to "
            '"blacklist" (see todo-report.md, section "Unplaced entries '
            'without street") and re-run with --blacklist-groups.'
        )
    return load_json(DECISIONS_PATH, dict[str, str])


def signature_prefix(signature: str | None) -> str:
    """Group key: everything before the first digit."""
    match = re.match(r"^(\D+)", str(signature or "").strip())
    prefix = (match.group(1) if match else "").strip(" _-.")
    return prefix or "numeric"


def run_blacklist_groups(args: Options) -> int:
    """Blacklist street-less unplaced entries per the decisions file.

    Only entries with loc == null AND no street are ever touched: entries
    with an address stay placeable, located entries are never removed.
    """
    decisions = load_decisions()
    blacklist_groups = {
        key for key, verdict in decisions.items() if verdict == "blacklist"
    }
    if not blacklist_groups:
        print("No groups marked 'blacklist' in the decisions file. Nothing to do.")
        return 0

    master = load_json(MASTER_PATH, list[Record])
    archive = load_json(ARCHIVE_PATH, list[Record])
    blacklist = load_blacklist()

    stats = {}
    removed_ids: set[int] = set()

    def is_target(record: Record) -> bool:
        if record.get("loc"):
            return False
        if (record.get("street") or "").strip():
            return False
        prefix = signature_prefix(record.get("signature"))
        return prefix in blacklist_groups

    for source_name, records in (("archive", archive), ("master", master)):
        targets = [record for record in records if is_target(record)]
        by_group: dict[str, int] = {}
        for record in targets:
            group = signature_prefix(record.get("signature"))
            by_group[group] = by_group.get(group, 0) + 1
            removed_ids.add(int(record["id"]))
        stats[source_name] = (len(targets), by_group)

    new_ids = sorted(removed_ids - blacklist)
    blacklist.update(removed_ids)

    if args.dry_run:
        print("Dry run — nothing removed or blacklisted.")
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
    save_json(ARCHIVE_PATH, kept_archive)
    save_json(MASTER_PATH, kept_master)
    save_blacklist(blacklist)

    print(
        f"Blacklisted {len(removed_ids)} ids "
        f"(+{len(new_ids)} new), removed {len(archive) - len(kept_archive)} "
        f"archive and {len(master) - len(kept_master)} master records."
    )
    for name, (_, by_group) in stats.items():
        print(f"  {name}:")
        for group in sorted(by_group):
            print(f"    {group}: {by_group[group]}")

    run_script("todo-report.py")
    return 0
