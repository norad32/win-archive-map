import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readFilterFormValues } from "../src/ui/form.ts";
import { createSearch } from "./search.ts";
import {
  type Entry,
  type Group,
  type Pin,
  type Point,
} from "../src/core/domain.ts";
import { controllerFixture } from "./controller.ts";

type Row = Pick<Entry, "id"> & Partial<Entry>;
type FilterGroup = Point & { entries: Row[] };

function record(row: Row, loc: string | null): Entry {
  return { loc, signature: row.id, ...row };
}

function input(value = "") {
  return { value, listeners: {} };
}

function buildSetup({
  entries,
  groups,
  unlocated = [],
}: {
  entries: Row[];
  groups: FilterGroup[];
  unlocated?: Row[];
}) {
  const domRefs = {
    yearFromEl: input(),
    yearToEl: input(),
    streetInputEl: input(),
    streetFromEl: input(),
    streetToEl: input(),
    districtSelectEl: input(),
    neighbourhoodSelectEl: input(),
    titleSearchEl: input(),
  };
  const engine = createSearch(
    groups.map((group) => ({
      ...group,
      entries: group.entries.map((row) => record(row, group.key)),
    })),
    unlocated.map((row) => record(row, null)),
  );
  let rendered: Group[] = [];
  let stats = { matchingRecordCount: 0, total: 0 };

  function runFilterNow() {
    const { counts, matchingRecordCount } = engine.query(
      readFilterFormValues(domRefs),
    );
    stats = { matchingRecordCount, total: entries.length };
    rendered = groups
      .map((group, index) => ({ ...group, entries: engine.details(index) }))
      .filter((_, index) => counts[index]);
  }

  return {
    domRefs,
    getRendered: () => rendered,
    getStats: () => stats,
    runFilterNow,
  };
}

const GROUPS: FilterGroup[] = [
  {
    key: "römerstrasse_8",
    coordinates: [8.735, 47.5],
    entries: [
      {
        id: "1",
        title: "Römerstrasse 8, Lindengut",
        year: "1956",
        street: "Römerstrasse",
        district: "Winterthur-Stadt",
        neighbourhood: "Altstadt",
      },
      {
        id: "2",
        title: "Römerstrasse 8, Renovation",
        year: "1970",
        street: "Römerstrasse",
        district: "Winterthur-Stadt",
        neighbourhood: "Altstadt",
      },
    ],
  },
  {
    key: "marktgasse_1",
    coordinates: [8.72, 47.499],
    entries: [
      {
        id: "3",
        title: "Marktgasse 1, Apotheker",
        year: "1930",
        street: "Marktgasse",
        district: "Winterthur-Stadt",
        neighbourhood: "Altstadt",
      },
    ],
  },
];

const UNLOCATED = [
  {
    id: "4",
    title: "Waldfriedhof",
    year: "1945",
    street: null,
    district: "Other",
  },
];

describe("createFilters", () => {
  it("createFilters_Should_ShowAllEntries_If_NoFilterCriteria", () => {
    const { runFilterNow, getRendered, getStats } = buildSetup({
      entries: GROUPS.flatMap((g) => g.entries),
      groups: GROUPS,
      unlocated: UNLOCATED,
    });

    runFilterNow();

    assert.equal(getStats().matchingRecordCount, 4);
    assert.equal(getStats().total, 3);
    assert.equal(getRendered().length, 2);
  });

  it("createFilters_Should_FilterByYearRange_If_BothBoundsAreSet", () => {
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: [],
      groups: GROUPS,
    });
    domRefs.yearFromEl.value = "1940";
    domRefs.yearToEl.value = "1960";

    runFilterNow();

    const matchingRecordCount = getRendered().flatMap((g) => g.entries);
    assert.deepEqual(
      matchingRecordCount.map((e) => e.id),
      ["1"],
    );
  });

  it("createFilters_Should_IncludeLaterYears_If_OnlyFromBoundIsSet", () => {
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: [],
      groups: GROUPS,
    });
    domRefs.yearFromEl.value = "1956";

    runFilterNow();

    assert.deepEqual(
      getRendered().flatMap((group) => group.entries.map((entry) => entry.id)),
      ["1", "2"],
    );
  });

  it("createFilters_Should_IncludeEarlierYears_If_OnlyToBoundIsSet", () => {
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: [],
      groups: GROUPS,
    });
    domRefs.yearToEl.value = "1956";

    runFilterNow();

    assert.deepEqual(
      getRendered().flatMap((group) => group.entries.map((entry) => entry.id)),
      ["1", "3"],
    );
  });

  it("createFilters_Should_MatchDecade_If_BoundFallsWithinDecade", () => {
    const groups: FilterGroup[] = [
      {
        key: "decade",
        coordinates: [8.7, 47.5],
        entries: [
          { id: "1", title: "Nineties", year: "90er" },
          { id: "2", title: "Eighties", year: "1980er-Jahre" },
          { id: "3", title: "Nineties with question", year: "1990er-Jahre?" },
        ],
      },
    ];
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: groups[0]?.entries ?? [],
      groups,
    });
    domRefs.yearFromEl.value = "1995";

    runFilterNow();

    assert.deepEqual(
      getRendered().flatMap((group) => group.entries.map((entry) => entry.id)),
      ["1", "3"],
    );
  });

  it("createFilters_Should_MatchOverlappingDecade_If_RangePartiallyOverlaps", () => {
    const groups: FilterGroup[] = [
      {
        key: "decade",
        coordinates: [8.7, 47.5],
        entries: [{ id: "1", title: "Eighties", year: "1980er-Jahre" }],
      },
    ];
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: groups[0]?.entries ?? [],
      groups,
    });
    domRefs.yearFromEl.value = "1985";
    domRefs.yearToEl.value = "1995";

    runFilterNow();

    assert.deepEqual(
      getRendered().flatMap((group) => group.entries.map((entry) => entry.id)),
      ["1"],
    );
  });

  it("createFilters_Should_ExcludeEntriesWithoutParsedYear_If_YearBoundIsSet", () => {
    const groups: FilterGroup[] = [
      {
        key: "years",
        coordinates: [8.7, 47.5],
        entries: [
          { id: "year", title: "Year", year: "um 1956" },
          { id: "missing", title: "No year", year: null },
          { id: "invalid", title: "Invalid year", year: "undatiert" },
        ],
      },
    ];
    const unlocated = [
      { id: "unlocated-missing", title: "Unlocated no year", year: null },
    ];
    const { domRefs, runFilterNow, getRendered, getStats } = buildSetup({
      entries: [...(groups[0]?.entries ?? []), ...unlocated],
      groups,
      unlocated,
    });
    domRefs.yearFromEl.value = "1956";

    runFilterNow();

    assert.deepEqual(
      getRendered().flatMap((group) => group.entries.map((entry) => entry.id)),
      ["year"],
    );
    assert.equal(getStats().matchingRecordCount, 1);
  });

  it("createFilters_Should_FilterByStreet_If_StreetSet", () => {
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: [],
      groups: GROUPS,
    });
    domRefs.streetInputEl.value = "Marktgasse";

    runFilterNow();

    assert.deepEqual(
      getRendered().flatMap((g) => g.entries.map((e) => e.id)),
      ["3"],
    );
  });

  it("createFilters_Should_MatchNumericStreetSuffix_If_StreetTypedWithoutSuffix", () => {
    const groups: FilterGroup[] = [
      {
        key: "numbered-streets",
        coordinates: [8.7, 47.5],
        entries: [
          { id: "plain", street: "18" },
          { id: "lettered", street: "18c" },
          { id: "other-letter", street: "18d" },
          { id: "longer", street: "180" },
        ],
      },
    ];
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: groups[0]?.entries ?? [],
      groups,
    });
    domRefs.streetInputEl.value = "18";

    runFilterNow();

    assert.deepEqual(
      getRendered().flatMap((group) => group.entries.map((entry) => entry.id)),
      ["plain", "lettered", "other-letter"],
    );
  });

  it("createFilters_Should_FilterHouseNumbersOnSelectedStreet_If_RangeSet", () => {
    const groups: FilterGroup[] = [
      {
        key: "tösstalstrasse",
        coordinates: [8.7, 47.5],
        entries: [
          { id: "low", street: "Tösstalstrasse", housenumber: "1" },
          { id: "inside", street: "Tösstalstrasse", housenumber: "18c" },
          { id: "upper", street: "Tösstalstrasse", housenumber: "200" },
          { id: "above", street: "Tösstalstrasse", housenumber: "276" },
          { id: "other-street", street: "Marktgasse", housenumber: "50" },
        ],
      },
    ];
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: groups[0]?.entries ?? [],
      groups,
    });
    domRefs.streetInputEl.value = "Tösstalstrasse";
    domRefs.streetFromEl.value = "1";
    domRefs.streetToEl.value = "200";

    runFilterNow();

    assert.deepEqual(
      getRendered().flatMap((group) => group.entries.map((entry) => entry.id)),
      ["low", "inside", "upper"],
    );
  });

  it("createFilters_Should_MatchOpenHouseNumberBound_If_OnlyOneBoundSet", () => {
    const groups: FilterGroup[] = [
      {
        key: "numbered-street",
        coordinates: [8.7, 47.5],
        entries: [
          { id: "below", street: "Street", housenumber: "9" },
          { id: "at", street: "Street", housenumber: "10" },
          { id: "above", street: "Street", housenumber: "11b" },
        ],
      },
    ];
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: groups[0]?.entries ?? [],
      groups,
    });
    domRefs.streetInputEl.value = "Street";
    domRefs.streetFromEl.value = "10";

    runFilterNow();

    assert.deepEqual(
      getRendered().flatMap((group) => group.entries.map((entry) => entry.id)),
      ["at"],
    );
  });

  it("createFilters_Should_ExactlyMatchHouseNumber_If_OnlyToBoundSet", () => {
    const groups: FilterGroup[] = [
      {
        key: "numbered-street",
        coordinates: [8.7, 47.5],
        entries: [
          { id: "exact", street: "Street", housenumber: "10" },
          { id: "higher", street: "Street", housenumber: "11" },
        ],
      },
    ];
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: groups[0]?.entries ?? [],
      groups,
    });
    domRefs.streetInputEl.value = "Street";
    domRefs.streetToEl.value = "10";

    runFilterNow();

    assert.deepEqual(
      getRendered().flatMap((group) => group.entries.map((entry) => entry.id)),
      ["exact"],
    );
  });

  it("createFilters_Should_MatchHouseRanges_If_RangeOverlapsFilterBounds", () => {
    const groups: FilterGroup[] = [
      {
        key: "street",
        coordinates: [8.7, 47.5],
        entries: [
          { id: "overlap", street: "Street", housenumber: "190-210" },
          { id: "outside", street: "Street", housenumber: "201-220" },
        ],
      },
    ];
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: groups[0]?.entries ?? [],
      groups,
    });
    domRefs.streetInputEl.value = "Street";
    domRefs.streetFromEl.value = "1";
    domRefs.streetToEl.value = "200";

    runFilterNow();

    assert.deepEqual(
      getRendered().flatMap((group) => group.entries.map((entry) => entry.id)),
      ["overlap"],
    );
  });

  it("createFilters_Should_MatchStreetComponent_If_EntryHasSlashSeparatedStreetListing", () => {
    const groups: FilterGroup[] = [
      {
        key: "combined-street",
        coordinates: [8.7, 47.5],
        entries: [
          {
            id: "combined",
            title: "Stadthausstrasse/Marktgasse/Untertor",
            year: "1950",
            street: "Stadthausstrasse/Marktgasse/Untertor",
          },
        ],
      },
    ];
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: groups[0]?.entries ?? [],
      groups,
    });
    domRefs.streetInputEl.value = "Marktgasse";

    runFilterNow();

    assert.deepEqual(
      getRendered().flatMap((group) => group.entries.map((entry) => entry.id)),
      ["combined"],
    );
  });

  it("createFilters_Should_FilterByDistrictAndNeighbourhood_If_Set", () => {
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: [],
      groups: GROUPS,
    });
    domRefs.districtSelectEl.value = "Winterthur-Stadt";
    domRefs.neighbourhoodSelectEl.value = "Altstadt";

    runFilterNow();

    assert.equal(getRendered().length, 2);
  });

  it("createFilters_Should_MatchAllTitleWords_If_MultipleWordsEntered", () => {
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: [],
      groups: GROUPS,
    });
    domRefs.titleSearchEl.value = "römerstrasse lindengut";

    runFilterNow();

    assert.deepEqual(
      getRendered().flatMap((g) => g.entries.map((e) => e.id)),
      ["1"],
    );
  });

  it("createFilters_Should_CountEntryOnce_If_LocSpansSeveralHouses", () => {
    const entry = {
      id: "1",
      title: "Haus 31-35",
      year: "1950",
      street: "Street",
      signature: "sig-1",
    };
    const multiGroups: FilterGroup[] = ["31", "33", "35"].map((number) => ({
      key: `street_${number}`,
      coordinates: [8.7, 47.5],
      entries: [{ ...entry }],
    }));
    const { runFilterNow, getStats, getRendered } = buildSetup({
      entries: [entry],
      groups: multiGroups,
    });

    runFilterNow();

    assert.equal(getRendered().length, 3);
    assert.equal(getStats().matchingRecordCount, 1);
  });

  it("createFilters_Should_CountOneArchiveEntryOnce_If_LocationIsSplitByBoundaries", () => {
    const base = {
      id: "2",
      signature: "sig-2",
      title: "Bahnhofstrasse 1-5",
      year: "1950",
      street: "Bahnhofstrasse",
    };
    const splitGroups: FilterGroup[] = [
      {
        key: "bahnhofstrasse_1",
        coordinates: [8.7, 47.5],
        entries: [
          {
            ...base,
            district: "Winterthur-Stadt",
            neighbourhood: "Altstadt",
            housenumber: "1, 3",
          },
        ],
      },
      {
        key: "bahnhofstrasse_5",
        coordinates: [8.702, 47.502],
        entries: [
          {
            ...base,
            district: "Veltheim",
            neighbourhood: "Rosenberg",
            housenumber: "5",
          },
        ],
      },
    ];
    const { runFilterNow, getStats, getRendered } = buildSetup({
      entries: [base],
      groups: splitGroups,
    });

    runFilterNow();

    assert.equal(getRendered().length, 2);
    assert.equal(getStats().matchingRecordCount, 1);
  });

  it("createFilters_Should_FilterSplitEntryByPartDistrict_If_DistrictSelected", () => {
    const base = {
      id: "2",
      signature: "sig-2",
      title: "Bahnhofstrasse 1-5",
      year: "1950",
      street: "Bahnhofstrasse",
    };
    const groups: FilterGroup[] = [
      {
        key: "bahnhofstrasse_1",
        coordinates: [8.7, 47.5],
        entries: [
          {
            ...base,
            district: "Winterthur-Stadt",
            neighbourhood: "Altstadt",
            housenumber: "1, 3",
          },
        ],
      },
      {
        key: "bahnhofstrasse_5",
        coordinates: [8.702, 47.502],
        entries: [
          {
            ...base,
            district: "Töss",
            neighbourhood: "Schlosstal",
            housenumber: "5",
          },
        ],
      },
    ];
    const { domRefs, runFilterNow, getRendered, getStats } = buildSetup({
      entries: [base],
      groups,
    });
    domRefs.districtSelectEl.value = "Töss";

    runFilterNow();

    assert.deepEqual(
      getRendered().map((group) => group.key),
      ["bahnhofstrasse_5"],
    );
    assert.equal(getRendered()[0]?.entries[0]?.housenumber, "5");
    assert.equal(getStats().matchingRecordCount, 1);
  });

  it("createFilters_Should_CountSeparateSignaturesSeparately_If_IdsAreShared", () => {
    const base = {
      id: "3",
      title: "Shared id",
      year: "1950",
      street: "Street",
    };
    const entries = [
      { ...base, signature: "sig-a" },
      { ...base, signature: "sig-b" },
    ];
    const groups: FilterGroup[] = [
      {
        key: "street_1",
        coordinates: [8.7, 47.5],
        entries: entries.map((entry) => ({ ...entry })),
      },
      {
        key: "street_2",
        coordinates: [8.71, 47.51],
        entries: entries.map((entry) => ({ ...entry })),
      },
    ];
    const { runFilterNow, getStats } = buildSetup({ entries, groups });

    runFilterNow();

    assert.equal(getStats().matchingRecordCount, 2);
  });

  it("createFilters_Should_CountMatchingUnlocatedEntries_If_UnlocatedPresent", () => {
    const { runFilterNow, getStats } = buildSetup({
      entries: [],
      groups: GROUPS,
      unlocated: UNLOCATED,
    });
    runFilterNow();

    assert.equal(getStats().matchingRecordCount, 4);
  });

  it("createFilters_Should_CountMatchingUnlocatedEntries_If_TitleFilterMatches", () => {
    const { domRefs, runFilterNow, getStats } = buildSetup({
      entries: [],
      groups: GROUPS,
      unlocated: UNLOCATED,
    });
    domRefs.titleSearchEl.value = "Waldfriedhof";

    runFilterNow();

    assert.equal(getStats().matchingRecordCount, 1);
  });

  it("createFilters_Should_SkipEmptyGroups_If_NoEntryMatches", () => {
    const { domRefs, runFilterNow, getRendered } = buildSetup({
      entries: [],
      groups: GROUPS,
    });
    domRefs.titleSearchEl.value = "Apotheker";

    runFilterNow();

    assert.deepEqual(
      getRendered().map((g) => g.key),
      ["marktgasse_1"],
    );
  });

  it("createFilters_Should_PassGroupKeyAndCoordThrough_If_GroupRendered", () => {
    const { runFilterNow, getRendered } = buildSetup({
      entries: [],
      groups: GROUPS,
    });

    runFilterNow();

    const [group] = getRendered();
    assert.ok(group);
    assert.equal(group.key, "römerstrasse_8");
    assert.deepEqual(group.coordinates, [8.735, 47.5]);
  });

  it("createFilters_Should_NotRun_If_DataNotLoaded", () => {
    const domRefs = {
      yearFromEl: input(),
      yearToEl: input(),
      streetInputEl: input(),
      streetFromEl: input(),
      streetToEl: input(),
      districtSelectEl: input(),
      neighbourhoodSelectEl: input(),
      titleSearchEl: input(),
    };
    let rendered: Pin[] | null = null;
    const controller = controllerFixture(
      {},
      {
        render: ({ pins }) => {
          rendered = pins;
          return Promise.resolve();
        },
      },
    );

    controller.filter(readFilterFormValues(domRefs));

    assert.equal(rendered, null);
  });
});
