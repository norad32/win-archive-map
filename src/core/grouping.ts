import type { Entry, Group, Point } from "./search.ts";

export function groupFeatures(
  entries: Entry[],
  locationsById: ReadonlyMap<string, Point["repCoord"]>,
) {
  const groups = new Map<string, { group: Group; members: Set<string> }>();

  for (const entry of entries) {
    const parts = entry.locationParts?.length ? entry.locationParts : [null];

    for (const part of parts) {
      const locationEntry: Entry = part
        ? {
            ...entry,
            loc: part.loc,
            district: part.district ?? null,
            neighbourhood: part.neighbourhood ?? null,
            housenumber:
              part.housenumbers?.join(", ") || (entry.housenumber ?? null),
          }
        : entry;
      const { loc } = locationEntry;

      if (!loc) {
        continue;
      }

      const locIds = Array.isArray(loc) ? loc : [loc];

      for (const locId of locIds) {
        const coord = locationsById.get(locId);

        if (!coord) {
          continue;
        }

        let target = groups.get(locId);

        if (!target) {
          target = {
            group: { key: locId, repCoord: coord, entries: [] },
            members: new Set(),
          };
          groups.set(locId, target);
        }

        const key = JSON.stringify([
          entry.id,
          entry.signature,
          locationEntry.district,
          locationEntry.neighbourhood,
        ]);
        const { group, members: seen } = target;

        if (!seen.has(key)) {
          seen.add(key);
          group.entries.push(locationEntry);
        }
      }
    }
  }

  const result: Group[] = [];

  for (const { group } of groups.values()) {
    group.entries.sort((a, b) => {
      const ya = Number.parseInt(a.year ?? "", 10) || 0;
      const yb = Number.parseInt(b.year ?? "", 10) || 0;
      return ya - yb;
    });
    result.push(group);
  }

  return result;
}
