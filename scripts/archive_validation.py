"""Runtime checks for datasets used by archive maintenance."""

import math
import re
from pathlib import Path

from jsonio import load_json
from records import Addresses, Locations, Record


def nonempty(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip()) and "\0" not in value


def strings(value: object) -> bool:
    return isinstance(value, list) and all(nonempty(item) for item in value)


def validate_records(records: list[Record], source: str) -> None:
    if not isinstance(records, list):
        raise ValueError(f"Expected an array in {source}")

    for index, record in enumerate(records):
        context = f"{source} row {index}"
        if not isinstance(record, dict):
            raise ValueError(f"Invalid record in {context}")

        key = record.get("id")
        if not isinstance(key, str) or not re.fullmatch(r"0|[1-9][0-9]*", key):
            raise ValueError(f"Invalid id in {context}")
        if not nonempty(record.get("signature")):
            raise ValueError(f"Missing signature in {context}")

        for field in ("title", "year", "street", "district", "neighbourhood"):
            value = record.get(field)
            if value is not None and not isinstance(value, str):
                raise ValueError(f"Invalid {field} in {context}")

        number = record.get("housenumber")
        if number is not None and type(number) not in (str, int):
            raise ValueError(f"Invalid house number in {context}")

        loc = record.get("loc")
        if loc is not None and not (nonempty(loc) or strings(loc)):
            raise ValueError(f"Invalid loc in {context}")

        parts = record.get("locationParts")
        if parts is not None:
            ids = loc if isinstance(loc, list) else [loc]
            if not isinstance(parts, list) or any(
                not isinstance(part, dict)
                or not strings(part.get("loc"))
                or not strings(part.get("housenumbers"))
                or not all(item in ids for item in part["loc"])
                for part in parts
            ):
                raise ValueError(f"Invalid locationParts in {context}")


def read_records(path: Path) -> list[Record]:
    records = load_json(path, list[Record])
    validate_records(records, path.name)
    return records


def validate_points(addresses: Addresses | Locations, *, houses: bool) -> None:
    if (
        not isinstance(addresses, dict)
        or addresses.get("type") != "FeatureCollection"
        or not isinstance(addresses.get("features"), list)
    ):
        raise ValueError("Invalid address collection")

    seen: set[str] = set()
    for index, feature in enumerate(addresses["features"]):
        if (
            not isinstance(feature, dict)
            or feature.get("type") != "Feature"
            or not isinstance(feature.get("properties"), dict)
            or not isinstance(feature.get("geometry"), dict)
        ):
            raise ValueError(f"Invalid address feature {index}")

        props = feature["properties"]
        if not nonempty(props.get("id")) or props["id"] in seen:
            raise ValueError(f"Missing or duplicate address id at feature {index}")
        seen.add(props["id"])

        if props.get("status") not in ("auto", "todo", "manual"):
            raise ValueError(f"Invalid status at feature {index}")
        for field in ("street", "housenumber"):
            if props.get(field) is not None or (houses and props["status"] != "manual"):
                if not nonempty(props.get(field)):
                    raise ValueError(f"Invalid {field} at feature {index}")

        geometry = feature["geometry"]
        point = geometry.get("coordinates")
        if geometry.get("type") != "Point" or "coordinates" not in geometry:
            raise ValueError(f"Invalid geometry at feature {index}")
        if point is not None and (
            not isinstance(point, list)
            or len(point) != 2
            or not all(type(v) in (int, float) and math.isfinite(v) for v in point)
            or abs(point[0]) > 180
            or abs(point[1]) > 90
        ):
            raise ValueError(f"Invalid coordinates at feature {index}")


def read_addresses(path: Path) -> Addresses:
    addresses = load_json(path, Addresses)
    validate_points(addresses, houses=True)
    return addresses


def read_locations(path: Path) -> Locations:
    places = load_json(path, Locations)
    validate_points(places, houses=False)
    return places
