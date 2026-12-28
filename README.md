<div align="center">
  <img src="src/assets/favicon.svg" width="128" alt="Win Archive Map logo" />
</div>

# Win Archive Map

Win Archive Map is an interactive map for exploring historical photographs from the [Bildarchiv Winterthur](https://bilddatenbank.winterthur.ch). Browse records in their geographic context, compare historic maps and aerial imagery, and follow related [Winterthur-Glossar](https://www.winterthur-glossar.ch/) articles.

**[Open the live map](https://norad32.github.io/win-archive-map/)**

## Using the map

- Search words in a title, or filter by district, neighbourhood, street or house number. In **Photo year range**, leave either end blank for an open-ended search, or enter the same year twice for an exact year.
- Choose **Digital Map** or **Aerial Image**, then use the timeline to browse historic editions. Switching layers keeps the displayed year or selects the closest available edition.
- Click a timeline year or press Play to advance through editions every 2.2 seconds. Then and now switches between the last historical edition and today. Compare opens a draggable divider. Choose vertical, horizontal or either diagonal above the timeline. Use the slider's arrow keys for fine adjustments.
- Choose **By decade** for photo year presets and a chart of matching records with coordinates. Select a bar to apply its decade. A dated record counts once per overlapping decade, even when mapped at multiple locations. The chart excludes undated records.
- Street suggestions prioritise names starting with the typed text and accept spellings such as `Romerstrasse` or `Roemerstrasse` for `Römerstrasse`. Choose with the arrow keys and Enter, or click a suggestion.
- The dice button (**Surprise me**) selects a random matching location. **Nearby locations** lists the five closest other matching places by straight-line distance.
- Numbered circles group nearby locations. Select a circle to zoom in or a pin to browse matching records. With a marker focused, use the arrow keys to move between markers and Enter or Space to activate one.
- In **Details**, move between matching locations, copy an address, sort by year, choose a page and expand a record to see its metadata. Select an underlined value to filter by it. Changing a filter clears the selection.
- The three-dot menu includes previous and next map views, reset, marker visibility, fullscreen and keyboard shortcuts. The scale shows ground distance in metres or kilometres.
- Keyboard shortcuts: `/` search, `S` surprise, `B` boundaries, `M` markers, `F` fullscreen, `R` reset view, `[` and `]` previous and next view, `P` play or pause, `C` compare. Hold `T` to see today temporarily.
- The entry count shows matching mapped records out of all records with coordinates. A record on several markers counts once. The summary lists excluded matches without coordinates separately.
- Use the boundary button below the zoom controls to hide or show outlines. **Share map** opens a link preview with your current position, zoom, edition, boundary visibility and filters.
- **View in Bildarchiv** searches by archive signature for the exact entry.
- **Search in Bildarchiv** searches by street, house number and year, and also matches similar entries.
- **Zoom to results** fits filtered markers.
- **Clear Filters** resets all filters.
- Right-click the map to show coordinates, then choose **Copy**.
- Use **Report incorrect metadata** in a record's details to report incorrect information or a misplaced marker.

## Privacy

**About → Read the privacy notice** explains data processing, third-party services and your rights. Before publishing, confirm the controller's full identity and private contact address, the hosting and tile providers' processing locations, safeguards and log retention, and any additional legal requirements for the intended audience. The notice follows the [Swiss privacy notice guidance](https://www.edoeb.admin.ch/de/datenschutzerklaerungen-im-internet).

Search and filtering run on your device. The app uses no analytics, saves no search history and requests no device location. The static host receives requests for public files and your IP address. Your browser may cache those files.

Map choices, filters and up to 50 recent map positions are kept in memory only until reload. The app does not write cookies, local storage, session storage or IndexedDB.

Searches leave the address bar unchanged. **Copy link** writes a shareable URL to your clipboard. Anyone with the link can read its filters. They are stored in the URL fragment after `#`, which the browser excludes from HTTP requests. The app removes that fragment from the address bar after restoring the view.

The map loads imagery directly from `wmts.geo.admin.ch`. The tile provider sees your IP address, the visible area, zoom level, imagery type and map edition. Zooming to results can reveal an area of interest. Tile requests omit credentials and the referring page.

Following external links opens the selected destination. Bildarchiv receives a signature or a search based on the record. Opening a report sends the prefilled metadata to GitHub even before submission. Submitted issues are public. These URLs may appear in your browser history. The app writes coordinates, addresses and share links to your clipboard only when you select the respective copy action.

## Contributing and reporting problems

For a misplaced marker or incorrect archive information, open the record and select **Report incorrect metadata**. The GitHub issue includes the archive ID, signature and selected location ID alongside the displayed metadata. Describe the problem and, if known, provide the correct location or coordinates. You can also [browse or open issues](https://github.com/norad32/win-archive-map/issues). Contributions to location research, metadata verification, code and documentation are welcome.

Keep in mind this will have no bearing on the metadata of the actual Bildarchiv. But i will report differences from time to time.

## Data formats

Source data lives in `src/data/`.

### `archive.json` application archive

A JSON array containing one record per Bildarchiv record. `id` and `signature` identify the source record. `loc` joins it to map points.

| Field                       | Meaning                                                                                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`                        | Bildarchiv record id, stored as a string.                                                                                                                                |
| `signature`                 | Bildarchiv signature. Together with `id`, identifies a record in the viewer. Maintenance flags signature changes for review.                                             |
| `title`, `year`             | Archive title and date text.                                                                                                                                             |
| `street`, `housenumber`     | Street and house number when provided. House numbers can be strings or numbers.                                                                                          |
| `district`, `neighbourhood` | Derived area labels. Can be `null`. For a range spanning areas, these are `null` on the parent record.                                                                   |
| `loc`                       | Address/POI id, an array of ids for a range, or `null` when no map point is assigned.                                                                                    |
| `locationParts`             | Optional array when a range crosses areas. Each part has `district`, `neighbourhood`, `housenumbers` and that segment's `loc` ids. The archive record is not duplicated. |

Example of one archive record split across two neighbourhoods:

```json
{
  "id": "1889",
  "signature": "Technikumstrasse 61_53",
  "title": "Technikumstrasse, Archplatz, Blick vom Bahnhofplatz gegen Osten",
  "year": "1948",
  "district": null,
  "neighbourhood": null,
  "street": "Technikumstrasse",
  "housenumber": "81-84",
  "loc": [
    "technikumstrasse_81",
    "technikumstrasse_82",
    "technikumstrasse_83",
    "technikumstrasse_84"
  ],
  "locationParts": [
    {
      "district": "Winterthur-Stadt",
      "neighbourhood": "Altstadt",
      "housenumbers": ["82", "84"],
      "loc": ["technikumstrasse_82", "technikumstrasse_84"]
    },
    {
      "district": "Winterthur-Stadt",
      "neighbourhood": "Heiligberg",
      "housenumbers": ["81", "83"],
      "loc": ["technikumstrasse_81", "technikumstrasse_83"]
    }
  ]
}
```

### `archive-master.json` scrape master

A JSON array of records scraped from the Bildarchiv before locations are assigned. Each record has `id`, `signature`, `title`, `year`, `district`, `street`, and `housenumber`. The scraper sets `neighbourhood` and `loc` to `null`. The application identifies records by `(id, signature)`. Maintenance expects one master record per ID and automatically adds only new IDs. A changed signature or multiple archive rows for one ID require manual review.

### `addresses.geojson` street addresses

A GeoJSON `FeatureCollection` with one Point feature per individual house number. Ranges and lists are expanded (`31-35` becomes `31`, `33`, `35`, `18c` remains `18c`).

```json
{
  "type": "Feature",
  "geometry": { "type": "Point", "coordinates": [8.735, 47.5] },
  "properties": {
    "id": "römerstrasse_8",
    "street": "Römerstrasse",
    "housenumber": "8",
    "status": "auto"
  }
}
```

- `geometry.coordinates` uses GeoJSON order: `[longitude, latitude]`, it is `null` if the address is not located yet.
- `properties.id` is the stable key referenced by archive `loc` values.
- `properties.status` is `auto` (assigned automatically), `manual` (placed by hand), or `todo` (not yet located).
- District and neighbourhood labels are stored on archive entries, not address features.

### `locations.geojson` curated places

A GeoJSON `FeatureCollection` of points that are not ordinary house addresses, such as parks, buildings and historic sites. Properties include a stable `id`, `status`, optional `street` and `housenumber`, and derived `district` and `neighbourhood` values when coordinates are available.

### Other data files

- `streets.json`: an object with `districts` and `neighbourhoods` maps. Each area maps to a list of streets, a street may belong to multiple areas.
- `districts.geojson`, `neighbourhoods.geojson`: polygon FeatureCollections used to draw boundaries and derive area assignments. Neighbourhood properties include their parent district and area number.
- `glossary.json`: an array of Winterthur-Glossar records with `title`, `subtitle`, `category`, `url`, and optional matching arrays `loc` (archive location IDs), `street`, and `tags`, plus optional `district` and `neighbourhood`.

## Data maintenance

The Bildarchiv scrape is long-running. `update-archive.py` processes one batch at a time (100 ids by default) and saves progress so runs can be resumed over multiple sessions.

Every 25 IDs the scraper atomically saves changed data as sorted JSON. It runs Prettier once per changed file at completion when available. After an interruption the latest checkpoint remains readable. Use `scripts/sort-json.py` for explicit formatting.

The scraper excludes an ID automatically only on a direct HTTP 410 Gone response from the requested detail URL. Timeouts, redirects, other HTTP errors, unexpected markup and invalid metadata leave the ID pending. A failed batch exits with an error and skips apply. Three consecutive failed IDs stop the batch early. Inspect the source before retrying. The detailed report compares individual fields and lists signature changes. `diff-archive.py` pairs duplicate IDs by signature and reports aggregate differences after normalization.

```bash
venv/bin/python scripts/update-archive.py --list-pending
venv/bin/python scripts/update-archive.py                     # scrape next batch into archive-master.json
venv/bin/python scripts/update-archive.py --apply             # scrape, apply, geocode, update areas, spell-check
venv/bin/python scripts/update-archive.py --apply-only        # apply next master batch without scraping
venv/bin/python scripts/update-archive.py --apply-only --ids 1200-1299
venv/bin/python scripts/update-archive.py --apply-only --dry-run
venv/bin/python scripts/update-archive.py --apply --dry-run  # preview both stages without network access
venv/bin/python scripts/update-archive.py --blacklist-groups --dry-run
venv/bin/python scripts/update-archive.py --diff-report     # detailed scrape/apply report
venv/bin/python scripts/diff-archive.py
```

`--apply --dry-run` previews the current master. A live scrape can change which records enter the batch. `--ids` accepts individual nonnegative IDs and ascending ranges, for example `12,34-56`. Use `--all` separately to apply every pending master record. Group exclusions require every counterpart to be unplaced, without an address, and covered by the same reviewed signature. Check the preview before running `--blacklist-groups`.

### Recovery

Run one writer at a time. Apply validates the plan, saves addresses, geocodes selected `todo` addresses and then saves the archive. Replacements are atomic per file. A failed run can leave extra addresses on disk. Retry the same apply selection to reuse them. For an older incomplete merge, run `--apply-only --ids ID --dry-run`, inspect the preview and repeat without `--dry-run`. This can recreate a missing address if its generated ID matches the archived reference and the address is unambiguous. It leaves curated links intact.

Geocoding requires a unique coordinate pair for a complete street and house number, including any suffix. Ambiguous and out-of-bounds results leave the previous status and coordinates unchanged. To retry outstanding addresses directly, run `venv/bin/python scripts/geocode.py --ids marktgasse_2` with the relevant address IDs.

Geocoding and district update failures cause a nonzero exit. If the archive was already saved, rerun `venv/bin/python scripts/update-districts.py` to refresh area labels, split ranges and street suggestions. Optional spell-check and todo report failures produce warnings. Use `--skip-geocode`, `--skip-districts` or `--skip-spellcheck` to omit individual steps deliberately.

### Updating areas and glossary

```bash
venv/bin/python scripts/update-districts.py [--dry-run]
venv/bin/python scripts/update-glossary.py [--dry-run]
venv/bin/python scripts/convert-glossary.py [--dry-run]
```

`update-districts.py` checks address and curated-place coordinates against boundary polygons, updates archive and POI area labels, creates `locationParts` for ranges crossing areas, and rebuilds `streets.json`. `convert-glossary.py` converts legacy address/street/tag strings into `loc`, `street` and `tags` arrays, address IDs are generated from street names and house numbers, and unparsable values are reported for manual review.

### Spell-checking titles

```bash
venv/bin/python scripts/spell-check.py
venv/bin/python scripts/spell-check.py --accept "Wort1,Wort2"
```

Titles are German (Swiss spelling). Street names, glossary vocabulary and `scripts/spellcheck-whitelist.json` are excluded. LanguageTool (`de-CH`) reports likely misspellings in `spellcheck-report.md`. The script reports but does not edit archive titles. Swiss `ß` spellings are reported separately.

## Technology and credits

- **Frontend:** Strict TypeScript ES modules, HTML and CSS. A dedicated worker loads, groups and searches archive records. It returns location counts and supplies detail rows on request. If worker startup fails, the same search engine runs locally on the main thread.
- **Mapping:** [Leaflet 1.9.4](src/vendor/leaflet.LICENSE.txt) and [Leaflet.markercluster 2.0.0](src/vendor/markercluster.LICENSE.txt). Both are served locally.
- **Build:** esbuild bundles the app.
- **Tests and code quality:** `node:test` with coverage, Playwright, TypeScript, ESLint, Knip, Prettier, Python `unittest`, mypy, Ruff and Black.
- **Python data tools:** Playwright and BeautifulSoup scrape the dynamic Bildarchiv. Requests handles HTTP, Shapely performs point-in-polygon matching and `language_tool_python` provides German spell-checking.
- **Photographs and metadata:** [Bildarchiv Winterthur](https://bilddatenbank.winterthur.ch).
- **Related articles:** [Winterthur-Glossar](https://www.winterthur-glossar.ch).
- **Boundaries:** [Kanton Zürich open geodata](https://www.geolion.zh.ch), licensed under [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.de).
- **Address geocoding:** [geo.admin.ch](https://www.geo.admin.ch/).
- **Map tiles and historical aerial imagery:** [swisstopo](https://www.swisstopo.admin.ch).
- **Map library and clustering:** [Leaflet](https://leafletjs.com) and [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster).

## Local development

Use Node 24 and Python 3.14 on Linux. Set up the local environment:

```bash
npm ci
python -m venv venv
venv/bin/python -m pip install --require-hashes -r requirements.txt
npx playwright install chromium firefox webkit
npm run dev
```

Open `http://127.0.0.1:8000/`. The dev server watches the app, worker, HTML and CSS. Restart it after data or asset changes. Stop it before verifying a release because both commands write `dist/`.

`npm run check:python` checks Ruff, Black and strict mypy. `npm run test:maintenance` runs offline fixtures in temporary directories. Edit direct Python pins in `requirements.in` and regenerate the Linux lock with `uv pip compile requirements.in --python 3.14 --generate-hashes -o requirements.txt`.

`npm run knip` checks unused files, exports and dependencies. The optional development tools `dependency-cruiser`, `ts-morph` and `vitest` are excluded from dependency warnings.

Node runs the TypeScript unit tests, benchmarks and data validator directly. `npm run typecheck` uses the TypeScript 7 compiler installed as `typescript-compiler`. ESLint still needs the TypeScript 6 API, so the `typescript` package stays at 6.0.3 until `typescript-eslint` supports 7.

## Verification and recovery

- `npm run verify` runs type-aware lint, strict browser, worker and test type checks, unit tests, offline Python fixtures, the production build, full archive comparisons and Playwright tests on three browser engines. On Linux the browsers may require system packages listed by `npx playwright install-deps --dry-run`.
- `npm run validate:data` checks the seven published datasets. It reports missing joins, points marked `todo`, missing coordinates and viewport outliers separately. It rejects probable coordinate reversals and new outliers. The two exceptions are pinned to their current coordinates in `scripts/validate-data.ts`: `kloster_rheinau` is outside the city and the historical automatic match for `aspstrasse_13` still needs manual confirmation. The build verifies vendor checksums, exact artifact membership, JSON round trips and the compressed script budget. It never publishes the scrape master.
- `npm run test:parity` compares query results and detail ordering with `tests/fixtures/archive-baseline.json`. After an intentional data update, inspect changed counts, joins and sample details first. Use `npm run test:parity -- --record` to refresh the fixture, review the diff and check related browser expectations. Keep this separate from search logic changes.
- `npm run bench` measures ten cold and warm loads, broad and rapid searches, the first record summary and the first page with glossary links on the production build. It uses a phone viewport, local tile fixtures and 4× CPU slowdown. The local server shares 10 Mbit/s between page and worker downloads with 100 ms latency per request. Worker round trips include message transfer. Render time runs from receipt of the counts to the statistics update. Rapid input timing starts at the last keystroke. `npm run bench:memory` compares page and worker heaps across 20 cycles. Run each on an idle machine.
- For visual comparisons, set `MAP_SCREENSHOTS` to a new output directory when running `npm run test:e2e`. Set `MAP_REFERENCE` to the previous screenshot directory for a byte comparison on the same system. `MAP_DIST` selects an alternate local build.
- Pin each GitHub Action to its full commit SHA with the exact release tag in a comment. Verify the tag against the upstream repository when updating both values. The workflow checks run Zizmor on changes under `.github/`.
- GitHub Actions verifies the build and deploys only successful updates to `main`. For recovery, record the previous good revision, revert only the faulty commits locally and repeat verification. Check search, marker selection, both imagery modes and external destinations under `/win-archive-map/`. Preserve unrelated changes and keep code and data from the same verified build together.

## License and author

Application code is licensed under [MIT](LICENSE). Data retains the licences and attribution requirements of its respective sources.

Made with ❤️ by [norad32](https://github.com/norad32).
