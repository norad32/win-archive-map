"""Plan and validate archive updates before publishing referenced addresses first."""

from dataclasses import dataclass, field

from archive_common import (
    ADDRESSES_PATH,
    ARCHIVE_PATH,
    LOCATIONS_PATH,
    MASTER_PATH,
    Options,
    load_blacklist,
    run_maintenance_step,
)
from archive_identity import Identity, index_records, reconcile
from archive_validation import (
    read_addresses,
    read_locations,
    read_records,
    validate_points,
    validate_records,
)
from housenumbers import address_id, unroll_housenumber
from jsonio import save_json
from records import Addresses, Record


@dataclass
class ApplyPlan:
    archive: list[Record]
    addresses: Addresses
    additions: list[Record] = field(default_factory=list)
    new_houses: list[str] = field(default_factory=list)
    geocode: set[str] = field(default_factory=set)
    review: dict[str, str] = field(default_factory=dict)
    skipped: int = 0
    remaining: int = 0


def location_ids(record: Record) -> list[str]:
    loc = record.get("loc")
    return loc if isinstance(loc, list) else [loc] if loc else []


class AddressIndex:
    def __init__(self, plan: ApplyPlan, places: set[str]) -> None:
        self.plan = plan
        self.places = places
        self.status: dict[str, str] = {}
        self.by_pair: dict[tuple[str, str], str | None] = {}
        for feature in plan.addresses["features"]:
            props = feature["properties"]
            key = props["id"]
            if key in places:
                raise ValueError(f"Address ID also exists in locations: {key}")
            self.status[key] = props["status"]
            if props.get("street") and props.get("housenumber"):
                pair = (props["street"], props["housenumber"])
                self.by_pair[pair] = None if pair in self.by_pair else key

    def add(self, street: str, house: str) -> str:
        key = address_id(street, house)
        while key in self.status or key in self.places:
            key += "_2"

        self.by_pair[street, house] = key
        self.status[key] = "todo"
        self.plan.addresses["features"].append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": None},
                "properties": {
                    "id": key,
                    "street": street,
                    "housenumber": house,
                    "status": "todo",
                },
            }
        )
        self.plan.new_houses.append(key)
        return key

    def locate(self, source: Record, existing: Record | None) -> list[str]:
        street = source.get("street")
        houses, failed = unroll_housenumber(source.get("housenumber"))
        references = location_ids(existing) if existing else []
        if not street or failed or not houses:
            return []

        if existing is not None:
            if existing.get("street") not in (None, street) or existing.get(
                "housenumber"
            ) not in (None, source.get("housenumber")):
                return []
        elif any(
            (street, house) in self.by_pair and self.by_pair[street, house] is None
            for house in houses
        ):
            self.plan.review[source["id"]] = "ambiguous address"
            return []

        ids = []
        for house in houses:
            key = self.by_pair.get((street, house))
            if existing is not None:
                expected = address_id(street, house)
                if (
                    key is None
                    and expected in references
                    and expected not in self.status
                    and expected not in self.places
                    and (street, house) not in self.by_pair
                ):
                    key = self.add(street, house)
                if key is None or key not in references:
                    continue
            elif key is None:
                key = self.add(street, house)

            if self.status[key] == "todo":
                self.plan.geocode.add(key)
            ids.append(key)
        return ids


def create_apply_plan(
    master: list[Record],
    archive: list[Record],
    addresses: Addresses,
    options: Options,
    *,
    places: set[str],
    blacklist: set[int],
) -> ApplyPlan:
    sources, existing = index_records(master, archive)
    plan = ApplyPlan(
        archive.copy(), {**addresses, "features": addresses["features"].copy()}
    )
    index = AddressIndex(plan, places)
    selection = None if options.ids is None else set(map(str, options.ids))
    for key, source in sources.items():
        matches = existing.get(key, [])
        identity = reconcile(source, matches)
        if selection is not None and key not in selection:
            if identity is Identity.NEW:
                plan.remaining += 1
            continue
        if int(key) in blacklist:
            plan.review[key] = "blacklisted master ID"
            continue
        if identity in (
            Identity.CHANGED_SIGNATURE,
            Identity.CONFLICT,
            Identity.DUPLICATE,
        ):
            plan.review[key] = identity.value
            continue
        if matches:
            if selection is not None:
                plan.skipped += 1
                index.locate(source, matches[0])
            continue
        if (
            selection is None
            and not options.all
            and len(plan.additions) >= options.batch_size
        ):
            plan.remaining += 1
            continue

        ids = index.locate(source, None)
        if key in plan.review:
            continue
        entry: Record = {
            "id": key,
            "signature": source.get("signature"),
            "title": source.get("title"),
            "year": source.get("year"),
            "district": source.get("district"),
            "neighbourhood": source.get("neighbourhood"),
        }
        if street := source.get("street"):
            entry["street"] = street
        if source.get("housenumber") not in (None, ""):
            entry["housenumber"] = source.get("housenumber")
        entry["loc"] = ids[0] if len(ids) == 1 else ids or None
        plan.additions.append(entry)
        plan.archive.append(entry)
    return plan


def validate_apply_plan(plan: ApplyPlan) -> None:
    validate_records(plan.archive, "planned archive")
    validate_points(plan.addresses, houses=True)
    known = {item["properties"]["id"] for item in plan.addresses["features"]}
    for entry in plan.additions:
        if not known.issuperset(location_ids(entry)):
            raise ValueError(f"Missing address for ID {entry['id']}")


def commit_apply_plan(plan: ApplyPlan, options: Options) -> None:
    if plan.new_houses:
        save_json(ADDRESSES_PATH, plan.addresses)

    if plan.geocode and not options.skip_geocode:
        run_maintenance_step("geocode.py", ["--ids", ",".join(sorted(plan.geocode))])

    if plan.additions:
        save_json(ARCHIVE_PATH, plan.archive)

    if not options.skip_districts:
        run_maintenance_step("update-districts.py")
    if plan.additions and not options.skip_spellcheck:
        run_maintenance_step("spell-check.py", optional=True)


def run_apply_pipeline(options: Options) -> None:
    locations = read_locations(LOCATIONS_PATH)
    plan = create_apply_plan(
        read_records(MASTER_PATH) if MASTER_PATH.exists() else [],
        read_records(ARCHIVE_PATH),
        read_addresses(ADDRESSES_PATH),
        options,
        places={feature["properties"]["id"] for feature in locations["features"]},
        blacklist=load_blacklist(),
    )
    validate_apply_plan(plan)
    for key, reason in plan.review.items():
        print(f"Manual review: ID {key} ({reason})")

    merged = len(plan.additions)
    houses = len(plan.new_houses)
    if options.dry_run:
        preview = [record["id"] for record in plan.additions[:20]]
        print(
            f"Dry run apply: would merge {merged} records, skip {plan.skipped} existing, "
            f"add {houses} houses. First ids: {preview}"
        )
        if plan.geocode and not options.skip_geocode:
            print(f"Would geocode {len(plan.geocode)} addresses.")
        return

    commit_apply_plan(plan, options)
    print(
        f"Applied master: merged={merged} skipped={plan.skipped} newHouses={houses} "
        f"(archive now {len(plan.archive)} entries, sorted by id, "
        f"{plan.remaining} master records still unapplied)"
    )
