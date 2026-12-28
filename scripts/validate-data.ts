import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Config } from "../src/core/config.ts";
import {
  coordinate,
  article,
  boundary,
  entry,
  object,
  strings as list,
} from "../src/core/validation.ts";

export const publicFiles = [
  "archive.json",
  "addresses.geojson",
  "locations.geojson",
  "streets.json",
  "districts.geojson",
  "neighbourhoods.geojson",
  "glossary.json",
];

const knownOutliers = new Map<string, readonly [number, number]>([
  ["locations.geojson:kloster_rheinau", [8.607823015620166, 47.64236229108166]],
  ["addresses.geojson:aspstrasse_13", [7.670505046844482, 46.29310989379883]],
]);

function check(valid: unknown, context: string): asserts valid {
  if (!valid) {
    throw new Error(`Invalid data in ${context}`);
  }
}

const text = (value: unknown) => typeof value === "string";

function array(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

export function validate(files: Record<string, unknown>) {
  const points = new Set<string>();
  const pairs = new Set<string>();
  const report = {
    missingReferences: 0,
    todoPoints: 0,
    unplacedPoints: 0,
    outsideBounds: 0,
  };
  const [[south, west], [north, east]] = Config.MAP_MAX_BOUNDS;

  for (const file of publicFiles.filter((name) => name.endsWith(".geojson"))) {
    const data = files[file];
    check(
      object(data) && data.type === "FeatureCollection" && array(data.features),
      file,
    );

    for (const [i, feature] of data.features.entries()) {
      check(
        object(feature) && object(feature.properties),
        `${file} feature ${i}`,
      );
      const props = feature.properties;
      const context = `${file} feature ${i} (${String(props.id ?? props.district)})`;
      check(feature.type === "Feature" && object(feature.geometry), context);
      const shape = feature.geometry;

      if (file === "addresses.geojson" || file === "locations.geojson") {
        check(text(props.id) && props.id && !points.has(props.id), context);
        points.add(props.id);
        check(
          text(props.status) &&
            ["manual", "auto", "todo"].includes(props.status),
          context,
        );
        check(shape?.type === "Point", context);

        if (props.status === "todo") {
          report.todoPoints++;
        }

        if (shape.coordinates === null) {
          report.unplacedPoints++;
          continue;
        }

        check(coordinate(shape.coordinates), context);
        const [x, y] = shape.coordinates;

        if (x < west || x > east || y < south || y > north) {
          check(
            !(y >= west && y <= east && x >= south && x <= north),
            `${context}: probable longitude/latitude reversal`,
          );
          const known = knownOutliers.get(`${file}:${props.id}`);
          check(
            known && x === known[0] && y === known[1],
            `${context}: unreviewed point outside map bounds`,
          );
          report.outsideBounds++;
        }
      } else {
        check(boundary(feature), context);

        if (file === "neighbourhoods.geojson") {
          check(text(props.neighbourhood), context);
        }
      }
    }
  }

  check(array(files["archive.json"]), "archive.json");

  for (const [index, row] of files["archive.json"].entries()) {
    const context = `archive.json row ${index} (${object(row) ? String(row.id) : "unknown"})`;
    check(entry(row), context);
    const pair = JSON.stringify([row.id, row.signature]);
    check(!pairs.has(pair), context);
    pairs.add(pair);

    const ids = new Set([row.loc].flat());

    if (row.locationParts != null) {
      for (const part of row.locationParts) {
        check(
          part.loc.every((id) => ids.has(id)),
          context,
        );
      }
    }

    if ([...ids].some((id) => id && !points.has(id))) {
      report.missingReferences++;
    }
  }

  check(object(files["streets.json"]), "streets.json");

  for (const area of ["districts", "neighbourhoods"]) {
    const streets = files["streets.json"][area];
    check(
      object(streets) && Object.values(streets).every(list),
      `streets.json ${area}`,
    );
  }

  check(array(files["glossary.json"]), "glossary.json");

  for (const [index, row] of files["glossary.json"].entries()) {
    check(article(row), `glossary.json row ${index}`);
  }

  return report;
}

export function readData(directory: string) {
  return Object.fromEntries(
    publicFiles.map((name) => {
      try {
        const value: unknown = JSON.parse(
          readFileSync(join(directory, name), "utf8"),
        );
        return [name, value] as const;
      } catch (cause) {
        throw new Error(`Cannot read ${name}`, { cause });
      }
    }),
  );
}

if (import.meta.main) {
  console.log(validate(readData("src/data")));
}
