#!/usr/bin/env python3
"""Convert glossary string matching fields to loc, street and tags arrays.

Usage:
    python scripts/convert-glossary.py [--dry-run]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from housenumbers import address_id, unroll_housenumber
from jsonio import save_json

GLOSSARY_PATH = (
    Path(__file__).resolve().parent.parent / "src" / "data" / "glossary.json"
)
ADDRESS_ID_RE = re.compile(r"^[\w-]+_\d+[\w-]*$", re.UNICODE)
ADDRESS_RE = re.compile(r"^(.+?)\s+(\d.*)$")


def split_values(value) -> list[str]:
    values = value if isinstance(value, list) else [value]
    result = []
    for item in values:
        if not isinstance(item, str):
            continue
        result.extend(part.strip() for part in item.split(",") if part.strip())
    return result


def convert_address(value, title: str, warnings: list[str]) -> list[str]:
    locations = []
    for part in split_values(value):
        if ADDRESS_ID_RE.fullmatch(part):
            locations.append(part)
            continue

        match = ADDRESS_RE.fullmatch(part)
        if not match:
            warnings.append(f"{title}: address has no house number: {part!r}")
            continue

        street, raw_housenumber = match.groups()
        housenumbers, failed = unroll_housenumber(raw_housenumber)
        locations.extend(address_id(street, number) for number in housenumbers)
        for failed_part in failed:
            warnings.append(f"{title}: cannot parse house number {failed_part!r}")

    return list(dict.fromkeys(locations))


def convert_entries(entries: list[dict]) -> tuple[list[dict], list[str]]:
    converted = []
    warnings = []
    for original in entries:
        entry = dict(original)
        address_locs = convert_address(
            entry.pop("address", None), entry.get("title", "(untitled)"), warnings
        )
        entry["loc"] = list(
            dict.fromkeys([*split_values(entry.get("loc")), *address_locs])
        )
        entry["street"] = split_values(entry.get("street"))
        entry["tags"] = split_values(entry.get("tags"))
        converted.append(entry)
    return converted, warnings


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Convert glossary match fields to arrays."
    )
    parser.add_argument("--input", type=Path, default=GLOSSARY_PATH)
    parser.add_argument("--output", type=Path, default=GLOSSARY_PATH)
    parser.add_argument(
        "--dry-run", action="store_true", help="report conversion without writing"
    )
    args = parser.parse_args()

    with args.input.open(encoding="utf-8") as source:
        entries = json.load(source)
    converted, warnings = convert_entries(entries)

    print(f"Converted {len(converted)} glossary entries.")
    for warning in warnings:
        print(f"Warning: {warning}", file=sys.stderr)
    if args.dry_run:
        print("Dry run: no files written.")
        return 0

    save_json(args.output, converted)
    print(f"Wrote {args.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
