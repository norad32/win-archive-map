"""Geocode addresses in src/data/addresses.geojson via the geo.admin.ch location
search.

By default every house with status "todo" is looked up. Confirmed results are
written to the feature geometry and get status "auto". Use --redo-auto to also
re-geocode addresses with status "auto". addresses with status "manual" (placed
by hand) are never touched.

Status scheme:
- "auto"    coordinates assigned automatically
- "manual"  coordinates placed manually
- "todo"    no coordinates yet

Results are saved after every batch, so the script can be interrupted and
re-run.

Usage:
    venv/bin/python scripts/geocode.py [--dry-run] [--limit N] [--redo-auto] [--delay SECONDS]
"""

import argparse
import math
import re
import sys
import time
import unicodedata
from pathlib import Path
from typing import TypedDict, TypeGuard

import requests

from archive_validation import read_addresses
from housenumbers import normalize_housenumber
from jsonio import save_json

DATA_DIR = Path(__file__).resolve().parent.parent / "src" / "data"
ADDRESSES_PATH = DATA_DIR / "addresses.geojson"

SEARCH_URL = "https://api3.geo.admin.ch/rest/services/api/SearchServer"
CITY = "Winterthur"
BATCH_SIZE = 25
DEFAULT_DELAY = 0.2
STATUS_AUTO = "auto"
STATUS_MANUAL = "manual"

# Must match MAP_MAX_BOUNDS in src/core/config.ts.
MAP_MAX_BOUNDS = {
    "lat_min": 47.285750,
    "lat_max": 47.624215,
    "lon_min": 8.443680,
    "lon_max": 8.986130,
}


class ResultAttributes(TypedDict, total=False):
    origin: str
    num: int
    detail: str
    lon: float
    lat: float


class SearchResult(TypedDict, total=False):
    attrs: ResultAttributes


class SearchResponse(TypedDict, total=False):
    results: list[SearchResult]


def normalize(text: str) -> str:
    """Normalize a street name for comparison ('Römerstrasse' -> 'roemerstrasse')."""
    text = text.lower().strip()
    text = (
        text.replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
    )
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]", "", text)


def finite_number(value: object) -> TypeGuard[float]:
    return (
        isinstance(value, (float, int))
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def matches_address(detail: str, street: str, number: str) -> bool:
    match = re.fullmatch(
        r"(.+?)\s+([0-9]+(?:\s*[a-z])?)(?:[,\s]+(?:[0-9]{4}\s+)?winterthur(?:\s+[0-9]{4})?)?",
        detail.strip(),
        re.IGNORECASE,
    )
    return bool(
        match
        and normalize(street)
        and normalize(match[1]) == normalize(street)
        and normalize_housenumber(match[2]) == number
    )


def geocode(street: str, housenumber: str) -> tuple[float, float] | None:
    """Return (lon, lat) if the query resolves to a matching address."""
    number = normalize_housenumber(housenumber)
    parsed = re.fullmatch(r"([0-9]+)[a-z]?", number)
    if not parsed:
        return None

    params: dict[str, str | int] = {
        "type": "locations",
        "origins": "address",
        "searchText": f"{street} {housenumber} {CITY}",
        "limit": 10,
    }
    res = requests.get(SEARCH_URL, params=params, timeout=30)
    if res.status_code == 429:
        raise RuntimeError("Rate limited (HTTP 429), retry later.")
    res.raise_for_status()

    response: SearchResponse = res.json()
    if not isinstance(response, dict) or not isinstance(response.get("results"), list):
        raise RuntimeError("Invalid geocoding response")

    matches = set()
    for result in response["results"]:
        if not isinstance(result, dict) or not isinstance(result.get("attrs"), dict):
            raise RuntimeError("Invalid geocoding result")
        attrs = result["attrs"]
        if attrs.get("origin") != "address":
            continue
        detail = attrs.get("detail")
        if not isinstance(detail, str) or type(attrs.get("num")) is not int:
            raise RuntimeError("Invalid address metadata")
        if attrs["num"] != int(parsed[1]) or not matches_address(
            detail, street, number
        ):
            continue

        lon, lat = attrs.get("lon"), attrs.get("lat")
        if not finite_number(lon) or not finite_number(lat):
            raise RuntimeError("Invalid geocoding coordinates")
        matches.add((lon, lat))

    return matches.pop() if len(matches) == 1 else None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--limit", type=int, default=None, help="max lookups this run")
    parser.add_argument(
        "--redo-auto",
        action="store_true",
        help="also re-geocode addresses with status 'auto'",
    )
    parser.add_argument(
        "--target",
        default="todo",
        help="comma-separated address statuses to geocode (default: todo)",
    )
    parser.add_argument(
        "--ids",
        type=str,
        default=None,
        help="comma-separated house ids to restrict the run to (e.g. from update-archive --apply)",
    )
    parser.add_argument(
        "--delay",
        type=float,
        default=DEFAULT_DELAY,
        help=f"seconds between API calls (default {DEFAULT_DELAY})",
    )
    args = parser.parse_args()
    if args.limit is not None and args.limit <= 0:
        parser.error("--limit must be positive")
    if not math.isfinite(args.delay) or args.delay < 0:
        parser.error("--delay must be finite and nonnegative")
    if args.ids is not None and not all(s.strip() for s in args.ids.split(",")):
        parser.error("--ids requires nonempty address IDs")

    targets = {s.strip() for s in args.target.split(",") if s.strip()}
    targets.discard(STATUS_MANUAL)
    if args.redo_auto:
        targets.add(STATUS_AUTO)

    addresses = read_addresses(ADDRESSES_PATH)
    features = addresses["features"]

    wanted_ids = (
        {s.strip() for s in args.ids.split(",") if s.strip()} if args.ids else None
    )

    todo = [
        feature
        for feature in features
        if feature["properties"].get("status") in targets
        and (wanted_ids is None or feature["properties"]["id"] in wanted_ids)
    ]
    if args.limit is not None:
        todo = todo[: args.limit]

    print(f"{len(todo)} addresses to geocode ({', '.join(sorted(targets))})")

    matched = 0
    unmatched = 0
    saved = 0

    for index, feature in enumerate(todo, start=1):
        props = feature["properties"]
        try:
            result = geocode(props["street"], props["housenumber"])
        except (RuntimeError, requests.RequestException) as err:
            if not args.dry_run and matched:
                save_json(ADDRESSES_PATH, addresses)
            print(f"Aborted after {index - 1} lookups: {err}", file=sys.stderr)
            return 1

        if result:
            lon, lat = result
            if not (
                MAP_MAX_BOUNDS["lat_min"] <= lat <= MAP_MAX_BOUNDS["lat_max"]
                and MAP_MAX_BOUNDS["lon_min"] <= lon <= MAP_MAX_BOUNDS["lon_max"]
            ):
                print(
                    f"  OUT OF BOUNDS: {props['street']} {props['housenumber']} "
                    f"-> {lat}, {lon} (unchanged)",
                )
                unmatched += 1
            else:
                matched += 1
                feature["geometry"] = {"type": "Point", "coordinates": [lon, lat]}
                props["status"] = STATUS_AUTO
        else:
            unmatched += 1

        if index % BATCH_SIZE == 0:
            print(f"  {index}/{len(todo)} matched={matched} unmatched={unmatched}")
            if not args.dry_run and matched != saved and index < len(todo):
                save_json(ADDRESSES_PATH, addresses, checkpoint=True)
                saved = matched

        time.sleep(args.delay)

    if args.dry_run:
        print(f"Dry run: matched={matched} unmatched={unmatched}, file not modified.")
        return 0

    if matched:
        save_json(ADDRESSES_PATH, addresses)
    print(f"Done. matched={matched} unmatched={unmatched}")
    if matched:
        print(f"Written to {ADDRESSES_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
