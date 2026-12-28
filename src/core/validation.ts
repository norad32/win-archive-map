import type { Feature, Polygon, MultiPolygon } from "geojson";
import { AppFailure } from "./failure.ts";
import type { Area, Entry, Part } from "./domain.ts";

export function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function strings(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

export function coordinate(
  value: unknown,
): value is [number, number, ...number[]] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    value.every(Number.isFinite) &&
    Math.abs(Number(value[0])) <= 180 &&
    Math.abs(Number(value[1])) <= 90
  );
}

function optionalText(value: unknown) {
  return value === undefined || value === null || typeof value === "string";
}

function area(
  row: Record<string, unknown>,
): row is Record<string, unknown> & Area {
  return optionalText(row.district) && optionalText(row.neighbourhood);
}

function part(value: unknown): value is Part {
  return (
    object(value) &&
    area(value) &&
    strings(value.loc) &&
    strings(value.housenumbers)
  );
}

export function entry(value: unknown): value is Entry {
  return (
    object(value) &&
    typeof value.id === "string" &&
    typeof value.signature === "string" &&
    optionalText(value.title) &&
    optionalText(value.year) &&
    optionalText(value.street) &&
    area(value) &&
    (optionalText(value.housenumber) || Number.isFinite(value.housenumber)) &&
    (value.loc === null ||
      typeof value.loc === "string" ||
      strings(value.loc)) &&
    (value.locationParts === undefined ||
      value.locationParts === null ||
      (Array.isArray(value.locationParts) && value.locationParts.every(part)))
  );
}

export function features(data: unknown): unknown[] {
  if (!object(data) || !Array.isArray(data.features)) {
    throw new AppFailure("validation");
  }

  return data.features;
}

export type Boundary = Feature<
  Polygon | MultiPolygon,
  { district: string; neighbourhood?: string }
>;

function polygon(rings: unknown) {
  return (
    Array.isArray(rings) &&
    rings.length > 0 &&
    rings.every(
      (ring: unknown) =>
        Array.isArray(ring) &&
        ring.length >= 4 &&
        ring.every(coordinate) &&
        ring[0]?.length === ring.at(-1)?.length &&
        ring[0]?.every((v, i) => v === ring.at(-1)?.[i]),
    )
  );
}

export function boundary(value: unknown): value is Boundary {
  if (
    !object(value) ||
    value.type !== "Feature" ||
    !object(value.properties) ||
    !object(value.geometry)
  ) {
    return false;
  }

  const { neighbourhood, district } = value.properties;
  const { type, coordinates } = value.geometry;
  return (
    typeof district === "string" &&
    (neighbourhood === undefined || typeof neighbourhood === "string") &&
    (type === "Polygon"
      ? polygon(coordinates)
      : type === "MultiPolygon" &&
        Array.isArray(coordinates) &&
        coordinates.length > 0 &&
        coordinates.every(polygon))
  );
}

export type Terms = string | string[] | null | undefined;
export type Article = {
  title: string;
  url?: string;
  category?: string;
  subtitle?: string;
  loc?: Terms;
  street?: Terms;
  district?: Terms;
  neighbourhood?: Terms;
  tags?: Terms;
};

export function article(value: unknown): value is Article {
  if (
    !object(value) ||
    typeof value.title !== "string" ||
    typeof value.url !== "string"
  ) {
    return false;
  }

  return (
    ["category", "subtitle"].every(
      (key) => value[key] === undefined || typeof value[key] === "string",
    ) &&
    ["loc", "street", "district", "neighbourhood", "tags"].every(
      (key) =>
        value[key] == null ||
        typeof value[key] === "string" ||
        strings(value[key]),
    )
  );
}
