"""Resumable scraping and field extraction for the Bildarchiv."""

import time
from itertools import islice
from typing import TYPE_CHECKING

from bs4 import BeautifulSoup

from archive_common import MASTER_PATH, Options, load_blacklist, save_blacklist
from jsonio import load_json, save_json
from records import Record

if TYPE_CHECKING:
    from playwright.sync_api import Page

BASE_URL = "https://bilddatenbank.winterthur.ch/ims_publisher"
START_URL = f"{BASE_URL}/start"
DETAIL_URL = f"{BASE_URL}/detailspopup"
DEFAULT_MAX_ID = 100_000
DEFAULT_BATCH_SIZE = 100
DEFAULT_PAGE_DELAY = 0.2
SAVE_EVERY = 25
FETCH_ATTEMPTS = 3
MAX_FIELD_LENGTH = 16_384

FIELDS = {
    "signature": "Signatur",
    "title": "Titel",
    "year": "Jahr",
    "district": "Stadtkreis",
    "street": "Strasse",
    "housenumber": "Hausnummer",
}


def _table_fields(soup: BeautifulSoup) -> dict[str, str] | None:
    fields = {}
    for row in soup.find_all("tr"):
        cells = row.find_all("td")
        if len(cells) >= 2:
            key = cells[0].get_text(strip=True)
            value = cells[1].get_text(strip=True)
            if key and value:
                fields[key] = value
    return fields or None


def fetch_fields(page: Page, archive_id: int) -> dict[str, str] | None:
    """Fetch one detail page and return fields or None if no data."""
    url = f"{DETAIL_URL}?id={archive_id}"
    for attempt in range(1, FETCH_ATTEMPTS + 1):
        try:
            page.goto(url, wait_until="networkidle", timeout=30_000)
            html = page.content()
        except Exception:
            print(f"  FETCH ERROR: id={archive_id} attempt {attempt}/{FETCH_ATTEMPTS}")
            time.sleep(2)
            continue

        soup = (
            None
            if "session timeout" in html.lower()
            else BeautifulSoup(html, "html.parser")
        )
        if soup is None or soup.find("form", id="prepare_tab_form"):
            page.goto(START_URL, wait_until="networkidle", timeout=30_000)
            continue

        return _table_fields(soup)

    return None


def build_record(archive_id: int, fields: dict[str, str]) -> Record:
    def get(key: str) -> str | None:
        raw = fields.get(FIELDS[key], "").strip()
        return raw or None

    record: Record = {
        "id": str(archive_id),
        "signature": get("signature"),
        "title": get("title"),
        "year": get("year"),
        "district": get("district"),
        "neighbourhood": None,
        "street": get("street"),
        "housenumber": get("housenumber"),
        "loc": None,
    }

    if not record["signature"] or any(
        isinstance(value, str) and (len(value) > MAX_FIELD_LENGTH or "\0" in value)
        for value in record.values()
    ):
        raise ValueError(f"Invalid archive metadata for id {archive_id}")

    return record


def pending_ids(master: list[Record], blacklist: set[int], max_id: int) -> list[int]:
    scraped = {int(record["id"]) for record in master}
    return [i for i in range(0, max_id + 1) if i not in scraped and i not in blacklist]


def scrape_batch(args: Options) -> int:
    from playwright.sync_api import sync_playwright

    master = load_json(MASTER_PATH, list[Record]) if MASTER_PATH.exists() else []
    known_ids = {int(record["id"]) for record in master}
    blacklist = load_blacklist()

    if args.ids:
        targets = args.ids
    else:
        pending = (
            i
            for i in range(args.max_id + 1)
            if i not in known_ids and i not in blacklist
        )
        targets = (
            list(islice(pending, args.batch_size))
            if args.batch_size >= 0
            else list(pending)[: args.batch_size]
        )
    blacklisted = [i for i in targets if i in blacklist]
    targets = [i for i in targets if i not in known_ids and i not in blacklist]
    if blacklisted:
        print(
            f"  SKIPPED (blacklisted): {blacklisted} — remove them from "
            f"archive-blacklist.json to re-scrape",
        )
    if not targets:
        print("Nothing to scrape: no pending ids in selection.")
        return 0

    print(f"Scraping {len(targets)} ids ({targets[0]}..{targets[-1]})")
    user_agent = (
        "win-archive-map-update/1.0 (+https://github.com/norad32/win-archive-map)"
    )
    ok_count = 0
    blacklist_count = 0
    saved_records = 0
    saved_exclusions = 0

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=not args.no_headless)
        page = browser.new_context(user_agent=user_agent).new_page()
        page.goto(START_URL, wait_until="networkidle", timeout=30_000)

        for index, archive_id in enumerate(targets, start=1):
            fields = fetch_fields(page, archive_id)
            time.sleep(args.page_delay)

            if fields is None:
                blacklist_count += 1
                blacklist.add(archive_id)
                print(f"  BLACKLIST: id={archive_id} (no data)")
            else:
                record = build_record(archive_id, fields)
                master.append(record)
                known_ids.add(archive_id)
                ok_count += 1
                print(
                    f"  OK: id={archive_id} {record['signature'] or '-'} {record['title'] or ''}"
                )

            final = index == len(targets)
            if args.dry_run or (not final and index % SAVE_EVERY):
                continue

            if ok_count and (final or ok_count != saved_records):
                save_json(MASTER_PATH, master, checkpoint=not final)
                saved_records = ok_count

            if blacklist_count and (final or blacklist_count != saved_exclusions):
                save_blacklist(blacklist, checkpoint=not final)
                saved_exclusions = blacklist_count

        browser.close()

    print(
        f"Done. scraped={ok_count} blacklisted={blacklist_count} "
        f"(master now {len(master)} records, blacklist now {len(blacklist)} ids)"
    )
    return 0
