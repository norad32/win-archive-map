"""File locations and options shared by the archive commands."""

import argparse
import subprocess
import sys
from pathlib import Path

from jsonio import load_json, save_json


class Options(argparse.Namespace):
    ids: list[int] | None
    max_id: int
    batch_size: int
    all: bool
    apply: bool
    apply_only: bool
    dry_run: bool
    list_pending: bool
    no_headless: bool
    page_delay: float
    skip_districts: bool
    skip_geocode: bool
    skip_spellcheck: bool
    blacklist_groups: bool
    diff_report: str | None


DATA_DIR = Path(__file__).resolve().parent.parent / "src" / "data"
SCRIPTS_DIR = Path(__file__).resolve().parent
MASTER_PATH = DATA_DIR / "archive-master.json"
BLACKLIST_PATH = SCRIPTS_DIR / "archive-blacklist.json"
ARCHIVE_PATH = DATA_DIR / "archive.json"
ADDRESSES_PATH = DATA_DIR / "addresses.geojson"
LOCATIONS_PATH = DATA_DIR / "locations.geojson"


def validate_report_path(output: Path) -> None:
    destination = output.resolve()
    if destination.is_relative_to(DATA_DIR.resolve()) or destination in {
        BLACKLIST_PATH.resolve(),
        (SCRIPTS_DIR / "unlocated-blacklist-groups.json").resolve(),
    }:
        raise ValueError(f"Report cannot overwrite maintenance data: {output}")


def load_blacklist() -> set[int]:
    if not BLACKLIST_PATH.exists():
        return set()
    values = load_json(BLACKLIST_PATH, list[int | str])
    if not isinstance(values, list) or any(
        type(value) not in (int, str)
        or not str(value).isascii()
        or not str(value).isdigit()
        for value in values
    ):
        raise ValueError(f"Invalid blacklist in {BLACKLIST_PATH}")
    return {int(value) for value in values}


def save_blacklist(blacklist: set[int], *, checkpoint: bool = False) -> None:
    save_json(BLACKLIST_PATH, sorted(blacklist), checkpoint=checkpoint)


def run_maintenance_step(
    name: str, extra_args: list[str] | None = None, *, optional: bool = False
) -> None:
    print(f"Running {name} ...")
    result = subprocess.run([sys.executable, SCRIPTS_DIR / name, *(extra_args or [])])
    if optional and result.returncode:
        print(
            f"WARNING: optional {name} exited with code {result.returncode}",
            file=sys.stderr,
        )
    else:
        result.check_returncode()
