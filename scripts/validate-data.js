import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Config } from "../src/js/config.js";

export const publicFiles = [
  "archive.json",
  "addresses.geojson",
  "locations.geojson",
  "streets.json",
  "districts.geojson",
  "neighbourhoods.geojson",
  "glossary.json",
];

function check(valid, context) {
  if (!valid) {
    throw new Error(`Invalid data in ${context}`);
  }
}

const text = (value) => typeof value === "string";
const list = (value) => Array.isArray(value) && value.every(text);
const object = (value) =>
  value && typeof value === "object" && !Array.isArray(value);

export function coordinate(pair) {
  return (
    Array.isArray(pair) &&
    pair.length >= 2 &&
    pair.every(Number.isFinite) &&
    Math.abs(pair[0]) <= 180 &&
    Math.abs(pair[1]) <= 90
  );
}

function polygon(rings) {
  return (
    Array.isArray(rings) &&
    rings.length &&
    rings.every(
      (ring) =>
        Array.isArray(ring) &&
        ring.length >= 4 &&
        ring.every(coordinate) &&
        ring[0].every((v, i) => v === ring.at(-1)[i]),
    )
  );
}

export function validate(files) {
  const points = new Set();
  const pairs = new Set();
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
      data?.type === "FeatureCollection" && Array.isArray(data.features),
      file,
    );

    for (const [i, feature] of data.features.entries()) {
      const props = feature?.properties;
      const context = `${file} feature ${i} (${props?.id ?? props?.district})`;
      check(feature?.type === "Feature" && object(props), context);
      const shape = feature.geometry;

      if (file === "addresses.geojson" || file === "locations.geojson") {
        check(text(props.id) && props.id && !points.has(props.id), context);
        points.add(props.id);
        check(["manual", "auto", "todo"].includes(props.status), context);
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
          report.outsideBounds++;
        }
      } else {
        check(text(props.district), context);

        if (file === "neighbourhoods.geojson") {
          check(text(props.neighbourhood), context);
        }

        check(
          shape?.type === "Polygon"
            ? polygon(shape.coordinates)
            : shape?.type === "MultiPolygon" &&
                Array.isArray(shape.coordinates) &&
                shape.coordinates.length &&
                shape.coordinates.every(polygon),
          context,
        );
      }
    }
  }

  check(Array.isArray(files["archive.json"]), "archive.json");

  for (const [index, row] of files["archive.json"].entries()) {
    const context = `archive.json row ${index} (${row?.id})`;
    check(text(row?.id) && text(row.signature), context);
    const pair = JSON.stringify([row.id, row.signature]);
    check(!pairs.has(pair), context);
    pairs.add(pair);

    for (const key of [
      "title",
      "year",
      "street",
      "district",
      "neighbourhood",
    ]) {
      check(row[key] == null || text(row[key]), context);
    }

    check(
      row.housenumber == null ||
        text(row.housenumber) ||
        Number.isFinite(row.housenumber),
      context,
    );
    check(row.loc === null || text(row.loc) || list(row.loc), context);
    const ids = new Set([row.loc].flat());

    if (row.locationParts != null) {
      check(Array.isArray(row.locationParts), context);

      for (const part of row.locationParts) {
        check(
          list(part?.loc) &&
            part.loc.every((id) => ids.has(id)) &&
            list(part.housenumbers) &&
            (part.district == null || text(part.district)) &&
            (part.neighbourhood == null || text(part.neighbourhood)),
          context,
        );
      }
    }

    if ([...ids].some((id) => id && !points.has(id))) {
      report.missingReferences++;
    }
  }

  for (const area of ["districts", "neighbourhoods"]) {
    const streets = files["streets.json"]?.[area];
    check(
      object(streets) && Object.values(streets).every(list),
      `streets.json ${area}`,
    );
  }

  check(Array.isArray(files["glossary.json"]), "glossary.json");

  for (const [index, row] of files["glossary.json"].entries()) {
    check(
      text(row?.title) &&
        text(row.url) &&
        ["loc", "street", "tags"].every(
          (k) => row[k] == null || list(row[k]) || text(row[k]),
        ),
      `glossary.json row ${index}`,
    );
  }

  return report;
}

export function readData(directory) {
  return Object.fromEntries(
    publicFiles.map((name) => {
      try {
        return [name, JSON.parse(readFileSync(join(directory, name), "utf8"))];
      } catch (cause) {
        throw new Error(`Cannot read ${name}`, { cause });
      }
    }),
  );
}

if (import.meta.main) {
  console.log(validate(readData("src/data")));
}
