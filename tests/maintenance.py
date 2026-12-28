import importlib
import io
import json
import sys
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import archive_apply
import archive_blacklist
import archive_common as archive
import archive_report
import archive_scrape
import geocode
import housenumbers
import jsonio
from archive_common import Options
from records import Record

areas = importlib.import_module("update-districts")
glossary = importlib.import_module("convert-glossary")
articles = importlib.import_module("update-glossary")
comparison = importlib.import_module("diff-archive")
spelling = importlib.import_module("spell-check")
fixture = Path(__file__).parent / "fixtures" / "maintenance.json"


class Maintenance(unittest.TestCase):
    def setUp(self) -> None:
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.output = self.enterContext(redirect_stdout(io.StringIO()))
        self.enterContext(patch.object(jsonio, "PRETTIER_BIN", self.root / "absent"))
        for module in (
            archive,
            archive_apply,
            archive_blacklist,
            archive_scrape,
            areas,
        ):
            for name, value in vars(module).items():
                if name.endswith("_PATH") and isinstance(value, Path):
                    self.enterContext(
                        patch.object(module, name, self.root / value.name)
                    )
        self.enterContext(
            patch.object(archive_apply, "run_script", side_effect=AssertionError)
        )
        self.enterContext(patch.object(archive_blacklist, "run_script"))
        self.args = Options(
            ids=None,
            all=True,
            dry_run=False,
            skip_geocode=True,
            skip_districts=True,
            skip_spellcheck=True,
        )
        jsonio.save_json(archive.ARCHIVE_PATH, [])
        jsonio.save_json(
            archive.MASTER_PATH,
            [dict(id="1", signature="A", street="Marktgasse", housenumber="1-3")],
        )
        jsonio.save_json(
            archive.ADDRESSES_PATH,
            {
                "type": "FeatureCollection",
                "features": [
                    dict(
                        type="Feature",
                        properties=dict(
                            id=f"m{i}",
                            street="Marktgasse",
                            housenumber=str(i),
                            status="manual",
                        ),
                        geometry=dict(type="Point", coordinates=[i, 1]),
                    )
                    for i in (1, 3)
                ],
            },
        )

    def records(self) -> list[Record]:
        return jsonio.load_json(archive.ARCHIVE_PATH, list[Record])

    def blacklist_fixture(self) -> None:
        jsonio.save_json(archive_blacklist.DECISIONS_PATH, {"A": "blacklist"})
        records = [dict(id=str(i), signature=f"A{i}", loc=None) for i in (201, 202)]
        jsonio.save_json(archive.MASTER_PATH, records)
        records[1]["loc"] = "adlergarten"
        jsonio.save_json(archive.ARCHIVE_PATH, records)

    def run_blacklist_groups_Should_PreserveLocatedArchiveRecord_If_MasterIsUnplaced(
        self,
    ) -> None:
        self.blacklist_fixture()
        archive_blacklist.run_blacklist_groups(self.args)
        self.assertEqual(
            self.records(), [dict(id="202", signature="A202", loc="adlergarten")]
        )

    def run_blacklist_groups_Should_MatchPreview_If_ChangesAreApplied(self) -> None:
        self.blacklist_fixture()
        self.args.dry_run = True
        archive_blacklist.run_blacklist_groups(self.args)
        self.args.dry_run = False
        archive_blacklist.run_blacklist_groups(self.args)
        for name, path in (
            ("archive", archive.ARCHIVE_PATH),
            ("master", archive.MASTER_PATH),
        ):
            removed = 2 - len(jsonio.load_json(path, list[Record]))
            self.assertIn(
                f"{name}: would remove {removed} records", self.output.getvalue()
            )
        self.assertEqual(archive.load_blacklist(), {201})

    def run_blacklist_groups_Should_RejectMalformedInputBeforeWriting(self) -> None:
        self.blacklist_fixture()
        archive.ARCHIVE_PATH.write_text('[{"id":"201","signature":"A201","loc":false}]')
        with self.assertRaises(ValueError):
            archive_blacklist.run_blacklist_groups(self.args)
        self.assertEqual(archive.load_blacklist(), set())

    def scrape(self, count: int, fields: Mock) -> None:
        args = Options(
            ids=list(range(2, count + 2)),
            no_headless=False,
            dry_run=False,
            page_delay=0,
        )
        with (
            patch("playwright.sync_api.sync_playwright"),
            patch.object(archive_scrape, "fetch_fields", fields),
        ):
            archive_scrape.scrape_batch(args)

    def scrape_batch_Should_FormatOnlyOnce_If_BatchEndsOnCheckpoint(self) -> None:
        with patch.object(archive_scrape, "save_json", wraps=jsonio.save_json) as save:
            self.scrape(100, Mock(return_value={"Signatur": "ABC"}))
        self.assertEqual(
            [call.kwargs["checkpoint"] for call in save.call_args_list],
            [True, True, True, False],
        )

    def scrape_batch_Should_KeepCheckpoint_If_Interrupted(self) -> None:
        with self.assertRaises(KeyboardInterrupt):
            self.scrape(
                26, Mock(side_effect=[{"Signatur": "ABC"}] * 25 + [KeyboardInterrupt])
            )
        self.assertEqual(len(jsonio.load_json(archive.MASTER_PATH, list[Record])), 26)

    def scrape_batch_Should_LeaveMasterAlone_If_AllExcluded(self) -> None:
        with patch.object(archive_scrape, "save_json") as save:
            self.scrape(30, Mock(return_value=None))
        save.assert_not_called()

    def save_json_Should_BypassFormatter_If_Checkpoint(self) -> None:
        with (
            patch.object(jsonio, "PRETTIER_BIN", archive.MASTER_PATH),
            patch("subprocess.run") as formatter,
        ):
            jsonio.save_json(archive.ARCHIVE_PATH, [1], checkpoint=True)
        formatter.assert_not_called()

    def save_json_Should_SkipReplacement_If_Identical(self) -> None:
        with patch("os.replace") as replace:
            jsonio.save_json(archive.ARCHIVE_PATH, [])
        replace.assert_not_called()

    def run_apply_pipeline_Should_SkipSaving_If_NothingMerged(self) -> None:
        archive_apply.run_apply_pipeline(self.args)
        with patch.object(archive_apply, "save_json") as save:
            archive_apply.run_apply_pipeline(self.args)
        save.assert_not_called()

    def run_apply_pipeline_Should_SkipExistingPairs_If_Resumed(self) -> None:
        archive_apply.run_apply_pipeline(self.args)
        archive_apply.run_apply_pipeline(self.args)
        self.assertEqual(len(self.records()), 1)

    def run_apply_pipeline_Should_ReuseManualPlacements(self) -> None:
        archive_apply.run_apply_pipeline(self.args)
        self.assertEqual(self.records()[0]["loc"], ["m1", "m3"])

    def run_apply_pipeline_Should_PreserveFiles_If_DryRun(self) -> None:
        self.args.dry_run = True
        snapshot = {p: p.read_bytes() for p in self.root.iterdir()}
        archive_apply.run_apply_pipeline(self.args)
        self.assertEqual(snapshot, {p: p.read_bytes() for p in self.root.iterdir()})

    def assign_areas(self) -> None:
        archive_apply.run_apply_pipeline(self.args)
        jsonio.save_json(areas.LOCATIONS_PATH, {"features": []})
        borders = {
            "features": [
                dict(
                    properties=dict(district=name, neighbourhood=name),
                    geometry=dict(
                        type="Polygon",
                        coordinates=[[[x, 0], [x + 2, 0], [x + 2, 2], [x, 2], [x, 0]]],
                    ),
                )
                for x, name in [(0, "West"), (2, "East")]
            ]
        }
        for path in [areas.DISTRICTS_PATH, areas.NEIGHBOURHOODS_PATH]:
            path.write_text(json.dumps(borders))
        with patch.object(sys, "argv", ["update-districts.py"]):
            areas.main()

    def main_Should_SplitRange_If_AreasDiffer(self) -> None:
        self.assign_areas()
        parts = self.records()[0]["locationParts"] or []
        self.assertEqual(
            {p["district"]: p["loc"] for p in parts}, {"East": ["m3"], "West": ["m1"]}
        )

    def main_Should_RebuildStreetLists(self) -> None:
        self.assign_areas()
        self.assertEqual(
            jsonio.load_json(areas.STREETS_PATH, dict[str, dict[str, list[str]]])[
                "districts"
            ],
            {"West": ["Marktgasse"], "East": ["Marktgasse"]},
        )

    def convert_entries_Should_ExpandAddresses(self) -> None:
        result, _ = glossary.convert_entries([{"address": "Marktgasse 1-3"}])
        self.assertEqual(result[0]["loc"], ["marktgasse_1", "marktgasse_3"])

    def save_json_Should_KeepOriginal_If_ReplacementFails(self) -> None:
        with patch("os.replace", side_effect=OSError), self.assertRaises(OSError):
            jsonio.save_json(archive.ARCHIVE_PATH, [1])
        self.assertEqual(jsonio.load_json(archive.ARCHIVE_PATH), [])

    def fetch_fields_Should_ReopenSession_If_Expired(self) -> None:
        page = Mock()
        page.content.side_effect = [
            "Session timeout",
            "<tr><td>Titel</td><td>Haus</td></tr>",
        ]
        self.assertEqual(archive_scrape.fetch_fields(page, 1), {"Titel": "Haus"})

    def build_record_Should_RejectMissingSignature(self) -> None:
        with self.assertRaises(ValueError):
            archive_scrape.build_record(1, {"Titel": "Haus"})

    def build_record_Should_RejectOversizedField(self) -> None:
        with self.assertRaises(ValueError):
            archive_scrape.build_record(
                1, {"Signatur": "A" * (archive_scrape.MAX_FIELD_LENGTH + 1)}
            )

    def pending_ids_Should_ExcludeKnownAndBlacklistedIds(self) -> None:
        self.assertEqual(archive_scrape.pending_ids([{"id": "2"}], {1}, 3), [0, 3])

    def signature_prefix_Should_TrimDelimiters(self) -> None:
        self.assertEqual(archive_blacklist.signature_prefix("ALBU_1-101-046"), "ALBU")

    def diff_record_Should_IgnoreDerivedDistrict(self) -> None:
        self.assertEqual(
            archive_report.diff_record({"id": "1"}, {"id": "1", "district": "Other"}),
            [],
        )

    def pair_records_Should_PreferMatchingSignature_If_IdRepeats(self) -> None:
        first = {"id": "1", "signature": "A"}
        second = {"id": "1", "signature": "B"}
        pairs, *_ = comparison.pair_records([second], [first, second])
        self.assertEqual(pairs, [(second, second)])

    def parse_entries_Should_ExcludeSubtitleFromTitle(self) -> None:
        data = articles.parse_entries(
            '<div class="featured-item"><a href="/t"><div class="featured-item__heading">Haus<span>Ort</span></div></a></div>'
        )
        self.assertEqual(data[0]["title"], "Haus")

    def check_batched_Should_IgnoreSpacesBetweenWords(self) -> None:
        tool = Mock()
        tool.check.return_value = [
            SimpleNamespace(rule_id="SPELL", offset=offset, error_length=1)
            for offset in (4, 5)
        ]
        self.assertEqual(spelling._check_batched(tool, ["Haus", "Dach"]), {"dach"})

    def unroll_housenumber_Should_MatchSharedAddressExamples(self) -> None:
        examples: dict[str, list[str]] = json.loads(fixture.read_text())["houses"]
        for raw, expected in examples.items():
            with self.subTest(raw=raw):
                self.assertEqual(housenumbers.unroll_housenumber(raw), (expected, []))

    def geocode_Should_UseMapBounds(self) -> None:
        bounds = geocode.MAP_MAX_BOUNDS
        self.assertEqual(
            [
                [bounds["lat_min"], bounds["lon_min"]],
                [bounds["lat_max"], bounds["lon_max"]],
            ],
            json.loads(fixture.read_text())["bounds"],
        )

    def sort_file_Should_OrderIdsNaturally(self) -> None:
        archive.ARCHIVE_PATH.write_text('[{"id":"10"},{"id":"2"}]')
        jsonio.sort_file(archive.ARCHIVE_PATH)
        self.assertEqual([row["id"] for row in self.records()], ["2", "10"])


if __name__ == "__main__":
    tests = unittest.TestSuite(
        Maintenance(name) for name in dir(Maintenance) if "_Should_" in name
    )
    sys.exit(not unittest.TextTestRunner().run(tests).wasSuccessful())
