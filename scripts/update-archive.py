#!/usr/bin/env python3
"""Scrape the Winterthur Bilddatenbank and maintain the archive data model.

The archive ids run from 0 to --max-id (default 100000). Scraping the whole
archive takes days, so the script works in batches and is fully resumable:
every run processes the next --batch-size (default 100) pending ids, i.e.
ids that are neither in archive-master.json nor blacklisted.

Data files (src/data/):
- archive-master.json      one record per scraped id
- archive-blacklist.json   ids that do not exist or are excluded by hand;
                           script only ever appends, manual ids are kept

Modes:
- default                  scrape the next batch (no merge into live data)
- --apply                  scrape batch, then merge into archive.json +
                           addresses.geojson, geocode new houses, re-derive
                           districts, refresh the spell-check report
- --apply-only             no scraping: apply the next --batch-size (100)
                           unapplied master records to the live data (same
                           pipeline); use --ids or --all for other selections
- --list-pending           show pending count + next ids, no fetching
- --diff-report [PATH]     write a Markdown diff report master vs archive.json

Detail pages that yield no data after the full retry chain (including
session re-init) are considered non-existent and blacklisted.

Usage:
    venv/bin/python scripts/update-archive.py [--batch-size 100] [--apply]
        [--apply-only] [--list-pending] [--dry-run] [--ids 12,34-56]
        [--page-delay 0.2] [--no-headless] [--max-id 100000]
        [--skip-geocode] [--skip-districts] [--skip-spellcheck]
        [--diff-report [PATH]]
"""

import argparse
import sys
from pathlib import Path

from archive_apply import run_apply_pipeline
from archive_blacklist import run_blacklist_groups
from archive_common import MASTER_PATH, Options, load_blacklist
from archive_report import write_diff_report
from archive_scrape import (
    DEFAULT_BATCH_SIZE,
    DEFAULT_MAX_ID,
    DEFAULT_PAGE_DELAY,
    pending_ids,
    scrape_batch,
)
from jsonio import load_json
from records import Record


def parse_ids_arg(raw: str) -> list[int]:
    ids: list[int] = []
    for part in raw.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            start, end = part.split("-", 1)
            ids.extend(range(int(start), int(end) + 1))
        else:
            ids.append(int(part))
    return sorted(set(ids))


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--batch-size", type=int, default=DEFAULT_BATCH_SIZE)
    parser.add_argument("--max-id", type=int, default=DEFAULT_MAX_ID)
    parser.add_argument("--list-pending", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--ids", type=parse_ids_arg, default=None)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--apply-only", action="store_true")
    parser.add_argument(
        "--all",
        action="store_true",
        help="with --apply/--apply-only: apply all pending master records, not just one batch",
    )
    parser.add_argument("--page-delay", type=float, default=DEFAULT_PAGE_DELAY)
    parser.add_argument("--no-headless", action="store_true")
    parser.add_argument("--skip-geocode", action="store_true")
    parser.add_argument("--skip-districts", action="store_true")
    parser.add_argument(
        "--skip-spellcheck",
        action="store_true",
        help="skip the spell-check report after apply",
    )
    parser.add_argument(
        "--blacklist-groups",
        action="store_true",
        help="blacklist street-less unplaced entries per "
        "scripts/unlocated-blacklist-groups.json",
    )
    parser.add_argument(
        "--diff-report", nargs="?", const="archive-diff.md", default=None
    )
    args = parser.parse_args(namespace=Options())

    if args.blacklist_groups:
        return run_blacklist_groups(args)

    if args.diff_report:
        return write_diff_report(Path(args.diff_report))

    if args.list_pending or (args.dry_run and not args.apply_only):
        master = load_json(MASTER_PATH, list[Record]) if MASTER_PATH.exists() else []
        blacklist = load_blacklist()
        if not args.list_pending:
            selection = (
                args.ids
                or pending_ids(master, blacklist, args.max_id)[: args.batch_size]
            )
            print(f"Dry run: would scrape {len(selection)} ids: {selection}")
            return 0

        pending = pending_ids(master, blacklist, args.max_id)
        print(
            f"Pending ids: {len(pending)} of {args.max_id + 1} "
            f"(master {len(master)}, blacklist {len(blacklist)})"
        )
        print(
            f"Next {min(args.batch_size, len(pending))}: {pending[: args.batch_size]}"
        )
        return 0

    if args.apply_only:
        load_blacklist()
        run_apply_pipeline(args)
        return 0

    scrape_batch(args)

    if args.apply:
        run_apply_pipeline(args)
    return 0


if __name__ == "__main__":
    sys.exit(main())
