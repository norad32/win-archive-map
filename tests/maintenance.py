import importlib
import io
import sys
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import jsonio

archive = importlib.import_module("update-archive")
areas = importlib.import_module("update-districts")
glossary = importlib.import_module("convert-glossary")


class Maintenance(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(redirect_stdout(io.StringIO()))
        self.enterContext(patch.object(jsonio, "PRETTIER_BIN", self.root / "absent"))
        for module in (archive, areas):
            for name, value in vars(module).items():
                if name.endswith("_PATH") and isinstance(value, Path):
                    self.enterContext(
                        patch.object(module, name, self.root / value.name)
                    )
        self.enterContext(
            patch.object(archive, "run_script", side_effect=AssertionError)
        )
        self.args = SimpleNamespace(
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
                "features": [
                    dict(
                        properties=dict(
                            id=f"m{i}",
                            street="Marktgasse",
                            housenumber=str(i),
                            status="manual",
                        ),
                        geometry=dict(type="Point", coordinates=[i, 1]),
                    )
                    for i in (1, 3)
                ]
            },
        )

    def run_apply_pipeline_Should_SkipExistingPairs_If_Resumed(self):
        archive.run_apply_pipeline(self.args)
        archive.run_apply_pipeline(self.args)
        self.assertEqual(len(jsonio.load_json(archive.ARCHIVE_PATH)), 1)

    def run_apply_pipeline_Should_ReuseManualPlacements(self):
        archive.run_apply_pipeline(self.args)
        self.assertEqual(jsonio.load_json(archive.ARCHIVE_PATH)[0]["loc"], ["m1", "m3"])

    def run_apply_pipeline_Should_PreserveFiles_If_DryRun(self):
        self.args.dry_run = True
        snapshot = {p: p.read_bytes() for p in self.root.iterdir()}
        archive.run_apply_pipeline(self.args)
        self.assertEqual(snapshot, {p: p.read_bytes() for p in self.root.iterdir()})

    def assign_areas(self):
        archive.run_apply_pipeline(self.args)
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
            path.write_text(jsonio.json.dumps(borders))
        with patch.object(sys, "argv", ["update-districts.py"]):
            areas.main()

    def main_Should_SplitRange_If_AreasDiffer(self):
        self.assign_areas()
        parts = jsonio.load_json(areas.ARCHIVE_PATH)[0]["locationParts"]
        self.assertEqual(
            {p["district"]: p["loc"] for p in parts}, {"East": ["m3"], "West": ["m1"]}
        )

    def main_Should_RebuildStreetLists(self):
        self.assign_areas()
        self.assertEqual(
            jsonio.load_json(areas.STREETS_PATH)["districts"],
            {"West": ["Marktgasse"], "East": ["Marktgasse"]},
        )

    def convert_entries_Should_ExpandAddresses(self):
        result, _ = glossary.convert_entries([{"address": "Marktgasse 1-3"}])
        self.assertEqual(result[0]["loc"], ["marktgasse_1", "marktgasse_3"])

    def save_json_Should_KeepOriginal_If_ReplacementFails(self):
        with patch("os.replace", side_effect=OSError), self.assertRaises(OSError):
            jsonio.save_json(archive.ARCHIVE_PATH, [1])
        self.assertEqual(jsonio.load_json(archive.ARCHIVE_PATH), [])


if __name__ == "__main__":
    tests = unittest.TestSuite(
        Maintenance(name) for name in dir(Maintenance) if "_Should_" in name
    )
    sys.exit(not unittest.TextTestRunner().run(tests).wasSuccessful())
