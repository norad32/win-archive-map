#!/usr/bin/env python3
"""Write aggregate property-mismatch counts for archive-master.json vs archive.json.

Records are paired by id, preferring an equal signature. The report contains
counts only, not per-record/property value diffs. `loc` and `neighbourhood`
are ignored because they are derived during location processing. District
`Altstadt` in the scrape is normalized to `Winterthur-Stadt` before compare.

Usage:
    venv/bin/python scripts/diff-archive.py [--output archive-property-diff.md]
"""

import argparse
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

from jsonio import load_json

type Row = dict[str, object]
type Pair = tuple[Row, Row]
type Groups = dict[str, list[Row]]

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "src" / "data"
MASTER_PATH = DATA_DIR / "archive-master.json"
ARCHIVE_PATH = DATA_DIR / "archive.json"
DEFAULT_REPORT = ROOT / "archive-property-diff.md"
IGNORED_FIELDS = {"id", "loc", "neighbourhood"}
DISTRICT_ALIASES = {"Altstadt": "Winterthur-Stadt"}


def normalize_value(field: str, value: object) -> object:
    if isinstance(value, str):
        value = value.strip() or None
    if field == "district" and isinstance(value, str) and value in DISTRICT_ALIASES:
        return DISTRICT_ALIASES[value]
    return value


def freeze(value: object) -> object:
    if isinstance(value, dict):
        return tuple(sorted((key, freeze(item)) for key, item in value.items()))
    if isinstance(value, list):
        return tuple(freeze(item) for item in value)
    return value


def record_sort_key(record: Row) -> tuple[str, str]:
    return (str(record.get("signature") or ""), str(record.get("title") or ""))


def pair_records(
    master: list[Row], archive: list[Row]
) -> tuple[list[Pair], list[Row], list[Row], Groups, Groups]:
    """Pair same-id records, matching signatures first, and return leftovers."""
    master_by_id: Groups = defaultdict(list)
    archive_by_id: Groups = defaultdict(list)
    for record in master:
        master_by_id[str(record.get("id", ""))].append(record)
    for record in archive:
        archive_by_id[str(record.get("id", ""))].append(record)

    pairs: list[Pair] = []
    master_only: list[Row] = []
    archive_only: list[Row] = []
    duplicate_master = {
        key: rows for key, rows in master_by_id.items() if len(rows) > 1
    }
    duplicate_archive = {
        key: rows for key, rows in archive_by_id.items() if len(rows) > 1
    }

    for record_id in sorted(master_by_id.keys() | archive_by_id.keys()):
        master_rows = master_by_id.get(record_id, [])
        archive_rows = archive_by_id.get(record_id, [])
        if len(master_rows) == len(archive_rows) == 1:
            pairs.append((master_rows[0], archive_rows[0]))
            continue

        remaining_archive = sorted(archive_rows, key=record_sort_key)
        remaining_master = []

        for master_record in sorted(master_rows, key=record_sort_key):
            signature = master_record.get("signature")
            match_index = next(
                (
                    i
                    for i, archive_record in enumerate(remaining_archive)
                    if archive_record.get("signature") == signature
                ),
                None,
            )
            if match_index is None:
                remaining_master.append(master_record)
            else:
                pairs.append((master_record, remaining_archive.pop(match_index)))

        pair_count = min(len(remaining_master), len(remaining_archive))
        pairs.extend(zip(remaining_master, remaining_archive, strict=False))
        master_only.extend(remaining_master[pair_count:])
        archive_only.extend(remaining_archive[pair_count:])

    return pairs, master_only, archive_only, duplicate_master, duplicate_archive


def aggregate_mismatches(
    pairs: list[Pair],
) -> tuple[Counter[str], dict[str, set[str]], set[str]]:
    field_counts: Counter[str] = Counter()
    field_ids: dict[str, set[str]] = defaultdict(set)
    mismatched_ids = set()

    for master_record, archive_record in pairs:
        record_id = str(master_record.get("id", ""))
        fields = (master_record.keys() | archive_record.keys()) - IGNORED_FIELDS
        for field in fields:
            master_value = normalize_value(field, master_record.get(field))
            archive_value = normalize_value(field, archive_record.get(field))
            if freeze(master_value) == freeze(archive_value):
                continue
            field_counts[field] += 1
            field_ids[field].add(record_id)
            mismatched_ids.add(record_id)

    return field_counts, field_ids, mismatched_ids


@dataclass(frozen=True, slots=True)
class Comparison:
    report: str
    matched: int
    mismatched_ids: int
    field_mismatches: int
    master_only: int
    archive_only: int


def compare(master: list[Row], archive: list[Row]) -> Comparison:
    pairs, master_only, archive_only, duplicate_master, duplicate_archive = (
        pair_records(master, archive)
    )
    field_counts, field_ids, mismatched_ids = aggregate_mismatches(pairs)

    lines = [
        "# Archive master vs archive comparison",
        "",
        "Records are paired by id, preferring matching signatures. `loc` and "
        "`neighbourhood` are excluded. Scraped district `Altstadt` is treated "
        "as equivalent to derived district `Winterthur-Stadt`.",
        "",
        "## Summary",
        "",
        f"- Archive-master records: {len(master)}",
        f"- Archive records: {len(archive)}",
        f"- Matched record pairs: {len(pairs)}",
        f"- Matched ids with property mismatches: {len(mismatched_ids)}",
        f"- Master-only records: {len(master_only)}",
        f"- Archive-only records: {len(archive_only)}",
        f"- Duplicate ids in master: {len(duplicate_master)}",
        f"- Duplicate ids in archive: {len(duplicate_archive)}",
        "",
        "## Property mismatch counts",
        "",
        "Counts are mismatched matched-record pairs; no record-level diff values are included.",
        "",
        "| Property | Mismatched pairs | Distinct ids affected |",
        "| --- | ---: | ---: |",
    ]

    for field in sorted(field_counts):
        lines.append(f"| `{field}` | {field_counts[field]} | {len(field_ids[field])} |")
    if not field_counts:
        lines.append("| — | 0 | 0 |")

    return Comparison(
        "\n".join(lines) + "\n",
        len(pairs),
        len(mismatched_ids),
        sum(field_counts.values()),
        len(master_only),
        len(archive_only),
    )


def create_report(master: list[Row], archive: list[Row]) -> str:
    return compare(master, archive).report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--master", type=Path, default=MASTER_PATH)
    parser.add_argument("--archive", type=Path, default=ARCHIVE_PATH)
    parser.add_argument("--output", type=Path, default=DEFAULT_REPORT)
    args = parser.parse_args()

    master = load_json(args.master, list[Row])
    archive = load_json(args.archive, list[Row])
    result = compare(master, archive)
    args.output.write_text(result.report, encoding="utf-8")

    print(f"Report written to {args.output}")
    print(
        f"matched={result.matched} mismatchedIds={result.mismatched_ids} "
        f"fieldMismatches={result.field_mismatches} "
        f"masterOnly={result.master_only} archiveOnly={result.archive_only}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
