"""Merge pending records, reuse addresses and run enabled maintenance steps."""

from itertools import islice

from archive_common import (
    ADDRESSES_PATH,
    ARCHIVE_PATH,
    MASTER_PATH,
    Options,
    run_script,
)
from housenumbers import address_id, unroll_housenumber
from jsonio import load_json, save_json
from records import Addresses, Record

STATUS_TODO = "todo"


def run_apply_pipeline(args: Options) -> None:
    master = load_json(MASTER_PATH, list[Record]) if MASTER_PATH.exists() else []
    archive = load_json(ARCHIVE_PATH, list[Record])
    addresses = load_json(ADDRESSES_PATH, Addresses)

    existing_pairs = {(record["id"], record.get("signature")) for record in archive}

    if args.ids is not None:
        id_set = {str(i) for i in args.ids}
        candidates = [record for record in master if record["id"] in id_set]
    else:
        unapplied = (
            record
            for record in master
            if (record["id"], record.get("signature")) not in existing_pairs
        )
        if args.all:
            candidates = list(unapplied)
        elif args.batch_size < 0:
            candidates = list(unapplied)[: args.batch_size]
        else:
            candidates = list(islice(unapplied, args.batch_size))

    existing_house_ids = {f["properties"]["id"] for f in addresses.get("features", [])}
    house_by_pair = {
        (props.get("street"), props.get("housenumber")): props["id"]
        for feature in addresses.get("features", [])
        if (props := feature["properties"]).get("street") and props.get("housenumber")
    }

    merged = 0
    skipped = 0
    new_houses = 0
    new_house_ids = []
    for record in candidates:
        if (record["id"], record.get("signature")) in existing_pairs:
            skipped += 1
            continue

        entry: Record = {
            "id": record["id"],
            "signature": record.get("signature"),
            "title": record.get("title"),
            "year": record.get("year"),
            "district": record.get("district"),
            "neighbourhood": record.get("neighbourhood"),
        }
        street = record.get("street")
        raw_housenumber = record.get("housenumber")
        if street:
            entry["street"] = street
        if raw_housenumber:
            entry["housenumber"] = raw_housenumber

        houses, failed = (
            unroll_housenumber(raw_housenumber)
            if street and raw_housenumber
            else ([], [])
        )
        if street and houses and not failed:
            locs = []
            for house in houses:
                pair = (street, house)
                house_id = house_by_pair.get(pair)
                if house_id is None:
                    house_id = address_id(street, house)
                    while house_id in existing_house_ids:
                        house_id += "_2"
                    house_by_pair[pair] = house_id
                    existing_house_ids.add(house_id)
                    addresses.setdefault("features", []).append(
                        {
                            "type": "Feature",
                            "geometry": {"type": "Point", "coordinates": None},
                            "properties": {
                                "id": house_id,
                                "street": street,
                                "housenumber": house,
                                "status": STATUS_TODO,
                            },
                        }
                    )
                    new_houses += 1
                    new_house_ids.append(house_id)
                locs.append(house_id)
            entry["loc"] = locs[0] if len(locs) == 1 else locs
        else:
            entry["loc"] = None

        archive.append(entry)
        existing_pairs.add((record["id"], record.get("signature")))
        merged += 1

    if args.dry_run:
        preview = [record["id"] for record in candidates[:20]]
        print(
            f"Dry run apply: would merge {merged} records, skip {skipped} existing, "
            f"add {new_houses} houses. First ids: {preview}"
        )
        return

    if merged:
        save_json(ARCHIVE_PATH, archive)

    if new_houses:
        save_json(ADDRESSES_PATH, addresses)

    remaining = sum(
        1
        for record in master
        if (record["id"], record.get("signature")) not in existing_pairs
    )
    print(
        f"Applied master: merged={merged} skipped={skipped} newHouses={new_houses} "
        f"(archive now {len(archive)} entries, sorted by id; "
        f"{remaining} master records still unapplied)"
    )

    if new_houses and not args.skip_geocode:
        run_script("geocode.py", ["--ids", ",".join(new_house_ids)])
    if not args.skip_districts:
        run_script("update-districts.py")
    if merged and not args.skip_spellcheck:
        run_script("spell-check.py")
