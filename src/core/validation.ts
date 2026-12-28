import type { Area, Entry, Part } from "./search.ts";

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
    throw new Error("Invalid feature collection");
  }

  return data.features;
}
