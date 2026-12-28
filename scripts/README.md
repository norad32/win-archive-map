# Archive maintenance

Run commands from the repository root. Use one writer at a time and inspect the changes before committing. See [Data formats](../README.md#data-formats) for the archive and map files.

## Setup

Use Python 3.14 on Linux. Install the project’s Node dependencies with `npm ci` for formatting and validation.

```bash
python -m venv venv
venv/bin/python -m pip install --require-hashes -r requirements.txt
```

`npm run check:python` runs Ruff, Black and strict mypy. `npm run test:maintenance` runs offline fixtures in temporary directories. After changing direct dependencies in `requirements.in`, regenerate the Linux lock:

```bash
uv pip compile requirements.in --python 3.14 --generate-hashes -o requirements.txt
```

## Preview and apply a batch

```bash
venv/bin/python scripts/update-archive.py --list-pending
venv/bin/python scripts/update-archive.py --apply --dry-run
venv/bin/python scripts/update-archive.py --diff-report
venv/bin/python scripts/diff-archive.py
```

The dry run uses the current master without network access. A live scrape can change which records enter the batch. The detailed report shows individual field and signature changes. `diff-archive.py` pairs duplicate IDs by signature and reports aggregate differences after normalization.

Choose the command for the stage you want:

| `venv/bin/python scripts/update-archive.py` options | Action                                                      |
| --------------------------------------------------- | ----------------------------------------------------------- |
| None                                                | Scrape the next batch into `archive-master.json`.           |
| `--apply`                                           | Scrape, apply, geocode, refresh areas and check spelling.   |
| `--apply-only`                                      | Apply the next master batch without scraping.               |
| `--apply-only --ids 1200-1299 --dry-run`            | Preview a specific selection. Omit `--dry-run` to apply it. |
| `--blacklist-groups --dry-run`                      | Review proposed group exclusions.                           |

The default batch size is 100 IDs. `--ids` accepts nonnegative IDs and ascending ranges such as `12,34-56`. Use `--all` separately to apply every pending master record. Before running `--blacklist-groups`, check that every counterpart is unplaced, has no address and shares the reviewed signature.

## Recovery

- The scraper saves changed data atomically every 25 IDs and runs Prettier on changed files at completion when available. Resume from the last checkpoint after interruption. Use `scripts/sort-json.py` for explicit formatting.
- Only a direct HTTP 410 Gone from the requested detail URL automatically excludes an ID. Timeouts, redirects, other HTTP errors, unexpected markup and invalid metadata leave it pending. A failed batch skips apply. Three consecutive failed IDs stop the batch early. Inspect the source before retrying.
- Apply validates the plan, saves addresses, geocodes selected `todo` addresses and then saves the archive. Each file is replaced atomically. Retry the same selection to reuse addresses saved before a failure.
- For an incomplete merge, preview `--apply-only --ids ID --dry-run`. If the address is unambiguous and its generated ID matches the archived reference, applying that selection can recreate it while preserving curated links.
- Geocoding needs one coordinate pair for the complete street and house number, including any suffix. Ambiguous or out-of-bounds matches leave status and coordinates unchanged. Retry individual addresses with `venv/bin/python scripts/geocode.py --ids marktgasse_2`.
- Geocoding and district failures cause a nonzero exit. If the archive was already saved, rerun the district update. Optional spell-check and todo report failures produce warnings. To omit individual stages, use `--skip-geocode`, `--skip-districts` or `--skip-spellcheck`.

## Areas, glossary and spelling

```bash
venv/bin/python scripts/update-districts.py --dry-run
venv/bin/python scripts/update-glossary.py --dry-run
venv/bin/python scripts/convert-glossary.py --dry-run
```

Review each preview before removing `--dry-run`. District updates use boundary polygons to refresh area labels, split ranges into `locationParts` and rebuild `streets.json`. Glossary conversion turns legacy strings into `loc`, `street` and `tags` arrays and reports values that require manual review.

```bash
venv/bin/python scripts/spell-check.py
venv/bin/python scripts/spell-check.py --accept "Wort1,Wort2"
```

LanguageTool checks Swiss German spelling (`de-CH`) and writes `spellcheck-report.md`. Archive titles remain unchanged. Street names, glossary vocabulary and `scripts/spellcheck-whitelist.json` are excluded. The report lists `ß` spellings separately.
