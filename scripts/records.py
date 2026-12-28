"""Static types for the existing maintenance files, including legacy fields."""

from typing import Required, TypedDict

type HouseNumber = str | int | None
type Terms = str | list[str] | None


class Area(TypedDict, total=False):
    district: str | None
    neighbourhood: str | None


class LocationPart(Area):
    housenumbers: list[str]
    loc: list[str]


class Record(Area, total=False):
    id: Required[str]
    signature: str | None
    title: str | None
    year: str | None
    street: str | None
    housenumber: HouseNumber
    loc: Terms
    locationParts: list[LocationPart] | None


class Article(TypedDict, total=False):
    title: str
    subtitle: str
    category: str
    url: str
    district: str
    neighbourhood: str
    address: Terms
    loc: Terms
    street: Terms
    tags: Terms


class Address(TypedDict):
    id: str
    street: str
    housenumber: str
    status: str


class Place(Area, total=False):
    id: Required[str]
    street: str | None
    housenumber: str | None
    name: str
    status: str


class PointGeometry(TypedDict):
    type: str
    coordinates: list[float] | None


class Feature[Properties](TypedDict):
    type: str
    properties: Properties
    geometry: PointGeometry


class Boundary(TypedDict):
    properties: dict[str, str]
    geometry: dict[str, object]


class Collection[Item](TypedDict):
    features: list[Item]


class Addresses(Collection[Feature[Address]]):
    pass


class Locations(Collection[Feature[Place]]):
    pass
