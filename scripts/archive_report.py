"""Compare scraped fields with curated values for the detailed report."""

import difflib
from pathlib import Path
from typing import Final, cast

from archive_common import ARCHIVE_PATH, MASTER_PATH
from archive_identity import Identity, index_records, reconcile
from jsonio import load_json
from records import Record


def write_diff_report(output: Path) -> int:
    master = load_json(MASTER_PATH, list[Record]) if MASTER_PATH.exists() else []
    archive = load_json(ARCHIVE_PATH, list[Record])

    master_by_id, archive_by_id = index_records(master, archive)
    identities = {
        key: reconcile(source, archive_by_id.get(key, []))
        for key, source in master_by_id.items()
    }
    master_only = [key for key, status in identities.items() if status is Identity.NEW]
    conflicts = [
        key
        for key, status in identities.items()
        if status is Identity.CHANGED_SIGNATURE
    ]
    archive_only = [i for i in archive_by_id if i not in master_by_id]
    duplicates = {
        i: records for i, records in archive_by_id.items() if len(records) > 1
    }
    changed = []
    for archive_id, records in archive_by_id.items():
        if archive_id not in master_by_id or len(records) != 1:
            continue
        diffs = diff_record(master_by_id[archive_id], records[0])
        if diffs:
            changed.append((archive_id, diffs))

    lines = ["# Archive diff report", ""]
    lines.append(f"- Master records: {len(master)}")
    lines.append(f"- Archive entries: {len(archive)}")
    lines.append(f"- In master only (pending --apply): {len(master_only)}")
    lines.append(f"- In archive only (not from scrape): {len(archive_only)}")
    lines.append(f"- Changed after apply: {len(changed)}")
    lines.append(f"- Duplicate ids in archive: {len(duplicates)}")
    lines.append(f"- Signature changes held for manual review: {len(conflicts)}")
    for key in conflicts:
        lines.append(
            f"  - ID `{key}`: archive `{archive_by_id[key][0].get('signature')}`, "
            f"master `{master_by_id[key].get('signature')}`"
        )

    def section(
        title: str, items: list[str], count: int | None = None, cap: int = 100
    ) -> None:
        if not items and not count:
            return
        lines.append("")
        lines.append(f"## {title} ({count if count is not None else len(items)})")
        lines.extend(items[:cap])
        if len(items) > cap:
            lines.append(f"- ... and {len(items) - cap} more")

    section(
        "In master, not in archive",
        [
            f"- `{record['id']}` sig `{record.get('signature')}` {record.get('title') or '(no title)'}"
            for record in (master_by_id[i] for i in sorted(master_only))
        ],
    )
    section(
        "In archive, not in master",
        [
            f"- `{record['id']}` sig `{record.get('signature')}` {record.get('title') or '(no title)'}"
            for record in (archive_by_id[i][0] for i in sorted(archive_only))
        ],
    )
    section(
        "Duplicate ids in archive",
        [
            f"- `{archive_id}`: signatures {', '.join('`' + str(r.get('signature')) + '`' for r in records)}"
            for archive_id, records in sorted(duplicates.items())
        ],
    )

    changed_items = []
    for archive_id, diffs in sorted(changed)[:50]:
        changed_items.append(f"### id {archive_id}")
        for field, old, new in diffs:
            if field == "title":
                changed_items.append("```diff")
                changed_items.extend(
                    word_diff(cast(str, old or ""), cast(str, new or ""))
                )
                changed_items.append("```")
            else:
                changed_items.append(f"- {field}: `{old}` → `{new}`")
    section(
        "Changed records (archive value → master value)",
        changed_items,
        count=len(changed),
    )

    report = "\n".join(lines) + "\n"
    output.write_text(report, encoding="utf-8")
    print(f"Diff report written to {output}")
    return 0


def diff_record(
    master_record: Record, archive_record: Record
) -> list[tuple[str, object, object]]:
    diffs = []
    # district/neighbourhood are deliberately re-derived from boundary data by
    # update-districts.py, so they are excluded from the comparison.
    comparable: Final = ("signature", "title", "year", "street", "housenumber")
    for field in comparable:
        old, new = archive_record.get(field), master_record.get(field)
        if old != new:
            diffs.append((field, old, new))
    return diffs


def word_diff(old: str, new: str) -> list[str]:
    result = []
    for token in difflib.ndiff(old.split(), new.split()):
        marker = token[0]
        if marker in "+-":
            result.append(f"{marker} {token[2:]}")
        elif marker == "?":
            continue
    return result or [f"- {old}", f"+ {new}"]
