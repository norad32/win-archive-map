#!/usr/bin/env python3
"""Spell-check the titles in src/data/archive.json.

Titles are German (Swiss spelling) full of street names, house names and
person names that a dictionary cannot know, so checking is word-based with a
multi-layer whitelist:

1. street names from addresses.geojson (full names and parts, e.g.
   "Römerstrasse" and "Römer")
2. words from the Winterthur-Glossar titles (glossary.json)
3. scripts/spellcheck-whitelist.json — a human-editable, sorted list that
   grows with --accept

Tokens are whole words: accented letters stay part of the word ("Apéro"),
apostrophe name forms ("Egg'sches") and abbreviations ("Dr.", "ca.") are
skipped instead of producing fragments.

Everything else is checked with LanguageTool (German, local server; the
first run downloads it once). Swiss orthography is enforced separately:
titles containing "ß" are reported regardless of the whitelist.

The script only reports; nothing in archive.json is modified.

Usage:
    venv/bin/python scripts/spell-check.py [--output spellcheck-report.md]
        [--min-count 1] [--accept "Wort1,Wort2"] [--no-languagetool]
        [--limit N]
"""

import argparse
import re
import sys
import time
from bisect import bisect_right
from collections import Counter
from pathlib import Path
from typing import TYPE_CHECKING

from jsonio import load_json, save_json
from records import Addresses, Article, Record

if TYPE_CHECKING:
    from language_tool_python import LanguageTool

DATA_DIR = Path(__file__).resolve().parent.parent / "src" / "data"
SCRIPTS_DIR = Path(__file__).resolve().parent
ARCHIVE_PATH = DATA_DIR / "archive.json"
ADDRESSES_PATH = DATA_DIR / "addresses.geojson"
GLOSSARY_PATH = DATA_DIR / "glossary.json"
WHITELIST_PATH = SCRIPTS_DIR / "spellcheck-whitelist.json"

# Unicode letters (incl. é, à, ß), apostrophes kept so name forms like
# "Egg'sches" stay whole; a trailing period marks abbreviations.
TOKEN_RE = re.compile(r"([^\W\d_']+(?:['\u2019][^\W\d_']+)*)(\.?)", re.UNICODE)

LT_BATCH_SIZE = 200
SPELLING_RULE_PREFIXES = ("SWISS_GERMAN", "MORFOLOGIK", "HUNSPELL", "SPELL")


def tokenize(title: str) -> list[str]:
    """Whole words suitable for checking.

    - accented letters are part of words ("Apéro" stays one word)
    - name forms with apostrophes ("Egg'sches") are skipped entirely
    - short tokens followed by a period are abbreviations ("Dr.", "ca.")
      and skipped; long sentence-final words are still checked
    """
    words = []
    for match in TOKEN_RE.finditer(title or ""):
        token, period = match.group(1), match.group(2)
        if "'" in token or "\u2019" in token:
            continue
        if period and len(token) <= 5:
            continue
        if len(token) >= 2:
            words.append(token)
    return words


def build_known_words() -> set[str]:
    known = set()

    addresses = load_json(ADDRESSES_PATH, Addresses)
    seen: set[str] = set()
    for feature in addresses.get("features", []):
        properties = feature.get("properties")
        street = (properties.get("street") if properties else None) or ""
        if street in seen:
            continue
        seen.add(street)
        for part in re.split(r"[\s\-\./]+", street):
            if part:
                known.add(part.lower())
        known.add(re.sub(r"[^a-zäöü]", "", street.lower()))

    glossary = load_json(GLOSSARY_PATH, list[Article])
    for article in glossary:
        for text in (article.get("title"), article.get("subtitle")):
            for word in tokenize(text or ""):
                known.add(word.lower())

    if WHITELIST_PATH.exists():
        known.update(word.lower() for word in load_json(WHITELIST_PATH, list[str]))

    return known


def ensure_whitelist_file() -> None:
    if not WHITELIST_PATH.exists():
        save_json(WHITELIST_PATH, [])
        print(f"Created empty {WHITELIST_PATH}")


def check_with_languagetool(candidates: Counter[str]) -> set[str]:
    """Return the candidate words LanguageTool flags as misspelled.

    Titles contain both "Richtung" and lowercase "richtung"; the German
    speller only knows the capitalized noun, so a word is flagged only when
    both its original and its Capitalized form fail.
    """
    from language_tool_python import LanguageTool

    tool = LanguageTool("de-CH")
    try:
        as_is = _check_batched(tool, list(candidates))
        capitalized = _check_batched(tool, [word.capitalize() for word in candidates])
        return {
            word
            for word in candidates
            if word.lower() in as_is and word.lower() in capitalized
        }
    finally:
        tool.close()


def _check_batched(tool: LanguageTool, words: list[str]) -> set[str]:
    flagged: set[str] = set()
    for start in range(0, len(words), LT_BATCH_SIZE):
        batch = words[start : start + LT_BATCH_SIZE]
        text = " ".join(batch)
        try:
            matches = tool.check(text)
        except Exception as err:
            print(f"LanguageTool batch failed ({err}); skipping batch", file=sys.stderr)
            continue

        starts: list[int] = []
        position = 0
        for word in batch:
            starts.append(position)
            position += len(word) + 1

        flagged_positions = set()
        for match in matches:
            if not str(match.rule_id).upper().startswith(SPELLING_RULE_PREFIXES):
                continue
            midpoint = match.offset + match.error_length // 2
            i = bisect_right(starts, midpoint) - 1
            if i >= 0 and midpoint < starts[i] + len(batch[i]):
                flagged_positions.add(i)
        flagged.update(
            word.lower() for i, word in enumerate(batch) if i in flagged_positions
        )
    return flagged


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--output", default="spellcheck-report.md")
    parser.add_argument(
        "--min-count", type=int, default=1, help="only report words seen >= N times"
    )
    parser.add_argument(
        "--accept",
        type=str,
        default="",
        help="comma-separated words to add to the whitelist",
    )
    parser.add_argument(
        "--no-languagetool",
        action="store_true",
        help="skip LanguageTool, report ß only",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="only check the first N entries (testing)",
    )
    args = parser.parse_args()

    ensure_whitelist_file()

    if args.accept:
        accepted = [w.strip() for w in args.accept.split(",") if w.strip()]
        whitelist = set(load_json(WHITELIST_PATH, list[str]))
        whitelist.update(word.lower() for word in accepted)
        save_json(WHITELIST_PATH, sorted(whitelist))
        print(f"Whitelist now {len(whitelist)} words")

    archive = load_json(ARCHIVE_PATH, list[Record])
    if args.limit:
        archive = archive[: args.limit]
    print(f"Checking {len(archive)} titles")

    known_words = build_known_words()
    print(f"Known words (streets, glossary, whitelist): {len(known_words)}")

    counts: Counter[str] = Counter()
    examples: dict[str, str] = {}
    sharp_s: list[tuple[str, str]] = []
    for record in archive:
        title = record.get("title") or ""
        for word in tokenize(title):
            counts[word] += 1
            examples.setdefault(word, record.get("id") or "?")
        if "ß" in title:
            sharp_s.append((record.get("id") or "?", title))

    unknown = Counter(
        {
            word: count
            for word, count in counts.items()
            if word.lower() not in known_words and count >= args.min_count
        }
    )

    flagged: set[str] = set()
    if not args.no_languagetool and unknown:
        started = time.perf_counter()
        print("Running LanguageTool (de-CH) ...")
        flagged = check_with_languagetool(unknown)
        print(
            f"LanguageTool flagged {len(flagged)} words in {time.perf_counter() - started:.1f}s"
        )

    suspicious = sorted(
        ((word, count) for word, count in unknown.items() if word.lower() in flagged),
        key=lambda item: (-item[1], item[0].lower()),
    )

    lines = ["# Spell-check report", ""]
    lines.append(f"- Titles checked: {len(archive)}")
    lines.append(f"- Distinct words: {len(counts)}")
    lines.append(f"- Flagged by LanguageTool: {len(suspicious)}")
    lines.append(f"- Titles with ß (Swiss spelling): {len(sharp_s)}")

    if sharp_s:
        lines.append("")
        lines.append("## Titles with ß")
        for record_id, title in sharp_s[:100]:
            lines.append(f"- `{record_id}` {title}")
        if len(sharp_s) > 100:
            lines.append(f"- ... and {len(sharp_s) - 100} more")

    def word_section(title: str, items: list[tuple[str, int]]) -> None:
        if not items:
            return
        lines.append("")
        lines.append(f"## {title} ({len(items)})")
        for word, count in items[:200]:
            lines.append(f"- **{word}** ×{count} (e.g. id `{examples[word]}`)")
        if len(items) > 200:
            lines.append(f"- ... and {len(items) - 200} more")

    word_section("Likely misspellings (LanguageTool)", suspicious)

    report = "\n".join(lines) + "\n"
    Path(args.output).write_text(report, encoding="utf-8")
    print(f"Report written to {args.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
