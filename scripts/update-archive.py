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

Only a direct HTTP 410 Gone response excludes an ID. Unverified IDs stay pending.

Usage:
    venv/bin/python scripts/update-archive.py [--batch-size 100] [--apply]
        [--apply-only] [--list-pending] [--dry-run] [--ids 12,34-56]
        [--page-delay 0.2] [--no-headless] [--max-id 100000]
        [--skip-geocode] [--skip-districts] [--skip-spellcheck]
        [--diff-report [PATH]]
"""

import argparse
import math
import re
import subprocess
import sys
from pathlib import Path

from archive_apply import run_apply_pipeline
from archive_blacklist import run_blacklist_groups
from archive_common import MASTER_PATH, Options, load_blacklist, validate_report_path
from archive_report import write_diff_report
from archive_scrape import (
    DEFAULT_BATCH_SIZE,
    DEFAULT_MAX_ID,
    DEFAULT_PAGE_DELAY,
    pending_ids,
    scrape_batch,
)
from archive_validation import read_records


def parse_ids_arg(raw: str) -> list[int]:
    ids: list[int] = []
    for part in raw.split(","):
        part = part.strip()
        if not re.fullmatch(r"[0-9]+(?:\s*-\s*[0-9]+)?", part):
            raise argparse.ArgumentTypeError("Expected nonnegative IDs or ranges")
        first, _, last = part.partition("-")
        start, end = int(first), int(last or first)
        if end < start:
            raise argparse.ArgumentTypeError(f"Reversed ID range: {part}")
        if end - start > 1_000_000:
            raise argparse.ArgumentTypeError(
                "Split large ID ranges into smaller batches"
            )
        ids.extend(range(start, end + 1))
    return sorted(set(ids))


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--batch-size", type=int, default=DEFAULT_BATCH_SIZE)
    parser.add_argument("--max-id", type=int, default=DEFAULT_MAX_ID)
    modes = parser.add_mutually_exclusive_group()
    selection = parser.add_mutually_exclusive_group()
    modes.add_argument("--list-pending", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    selection.add_argument("--ids", type=parse_ids_arg, default=None)
    modes.add_argument("--apply", action="store_true")
    modes.add_argument("--apply-only", action="store_true")
    selection.add_argument(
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
    modes.add_argument(
        "--blacklist-groups",
        action="store_true",
        help="blacklist street-less unplaced entries per "
        "scripts/unlocated-blacklist-groups.json",
    )
    modes.add_argument(
        "--diff-report", nargs="?", const="archive-diff.md", default=None
    )
    args = parser.parse_args(namespace=Options())

    if args.batch_size <= 0 or args.max_id < 0:
        parser.error("Expected a positive batch size and a nonnegative maximum ID")
    if not math.isfinite(args.page_delay) or args.page_delay < 0:
        parser.error("Expected a finite nonnegative page delay")
    if args.all and not (args.apply or args.apply_only):
        parser.error("--all requires --apply or --apply-only")
    if args.ids is not None and (
        args.blacklist_groups or args.diff_report is not None or args.list_pending
    ):
        parser.error("--ids requires a scrape or apply operation")
    if args.diff_report is not None and (args.dry_run or not args.diff_report.strip()):
        parser.error(
            "--diff-report needs a report path and cannot be combined with --dry-run"
        )

    try:
        return execute(args)
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        print(f"Archive update failed: {error}", file=sys.stderr)
        return 1


def execute(args: Options) -> int:
    if args.blacklist_groups:
        return run_blacklist_groups(args)

    if args.diff_report:
        output = Path(args.diff_report)
        validate_report_path(output)
        return write_diff_report(output)

    if args.list_pending:
        master = read_records(MASTER_PATH) if MASTER_PATH.exists() else []
        blacklist = load_blacklist()

        pending = pending_ids(master, blacklist, args.max_id)
        print(
            f"Pending ids: {len(pending)} of {args.max_id + 1} "
            f"(master {len(master)}, blacklist {len(blacklist)})"
        )
        print(
            f"Next {min(args.batch_size, len(pending))}: {pending[: args.batch_size]}"
        )
        return 0

    if not args.apply_only and scrape_batch(args):
        return 1

    if args.apply or args.apply_only:
        run_apply_pipeline(args)
    return 0


if __name__ == "__main__":
    sys.exit(main())
