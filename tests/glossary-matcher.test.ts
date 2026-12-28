import { loadGlossary } from "../src/core/glossary-loader.ts";
import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";

import { normalize, matchGroup } from "../src/core/glossary.ts";

function findGlossaryMatches(
  row: Parameters<typeof matchGroup>[0][number],
  glossary: Parameters<typeof matchGroup>[1],
) {
  return matchGroup([row], glossary);
}

describe("loadGlossary", () => {
  const successfulFetch = () =>
    Promise.resolve(
      Response.json([
        {
          title: "Lindengut",
          url: "https://www.winterthur-glossar.ch/lindengut",
          district: "Winterthur-Stadt",
          neighbourhood: "Altstadt",
          loc: ["romerstrasse_8"],
          street: ["Römerstrasse"],
          tags: ["Lindengut", "Römer"],
        },
        {
          title: "Fotofabrik",
          url: "https://www.winterthur-glossar.ch/fotofabrik",
          tags: ["Fotografie"],
        },
      ]),
    );

  beforeEach(() => {
    globalThis.fetch = successfulFetch;
  });

  it("loadGlossary_Should_CancelPendingRequest_If_Disposed", async () => {
    const lifetime = new AbortController();
    globalThis.fetch = (_, { signal } = {}) =>
      new Promise((resolve, reject) => {
        assert.ok(signal);
        signal.addEventListener(
          "abort",
          () => reject(new DOMException("Aborted", "AbortError")),
          {
            once: true,
          },
        );
      });
    const pending = loadGlossary(lifetime.signal);
    lifetime.abort();
    await assert.rejects(pending, { name: "AbortError" });
  });

  it("loadGlossary_Should_AllowRetry_If_FetchFailed", async () => {
    const { signal } = new AbortController();
    let fail = true;
    globalThis.fetch = () =>
      fail ? Promise.resolve(Response.error()) : successfulFetch();

    await assert.rejects(() => loadGlossary(signal));

    fail = false;
    const glossary = await loadGlossary(signal);

    assert.equal(glossary.length, 2);
  });

  it("loadGlossary_Should_ReturnPreparedEntries_If_FetchSucceeds", async () => {
    const glossary = await loadGlossary();

    assert.equal(glossary.length, 2);
    assert.ok(glossary[0]);
    assert.deepEqual(glossary[0]._locs, ["romerstrasse_8"]);
    assert.deepEqual(glossary[0]._streets, ["romerstrasse"]);
    assert.deepEqual(glossary[0]._tags, ["lindengut", "romer"]);
  });

  it("loadGlossary_Should_CacheAndReturnSameInstance_If_CalledTwice", async () => {
    const first = await loadGlossary();
    const second = await loadGlossary();

    assert.equal(first, second);
  });
});

describe("glossary matching", () => {
  const glossary = [
    {
      title: "Lindengut",
      district: "Winterthur-Stadt",
      neighbourhood: "Altstadt",
      loc: ["romerstrasse_8"],
      street: ["Römerstrasse"],
      tags: ["Lindengut", "Römer"],
    },
    {
      title: "Tösstal",
      district: "Töss",
      tags: [],
    },
  ].map(prepareEntry);

  function prepareEntry(entry: {
    title: string;
    district?: string;
    neighbourhood?: string;
    loc?: string[];
    street?: string[];
    tags?: string[];
  }) {
    return {
      ...entry,
      _locs: entry.loc || [],
      _districts: (entry.district ? [entry.district] : []).map(normalize),
      _neighbourhoods: (entry.neighbourhood ? [entry.neighbourhood] : []).map(
        normalize,
      ),
      _streets: (entry.street || []).map(normalize),
      _tags: (entry.tags || []).map(normalize),
    };
  }

  it("findGlossaryMatches_Should_MatchByTag_If_TitleContainsTag", () => {
    const matches = findGlossaryMatches(
      { title: "Römerstrasse 8, Lindengut, Museum" },
      glossary,
    );

    assert.deepEqual(
      matches.map((m) => m.title),
      ["Lindengut"],
    );
  });

  it("findGlossaryMatches_Should_MatchByLocation_If_LocationIdsOverlap", () => {
    const matches = findGlossaryMatches(
      { title: "Ein Foto", loc: ["anderer_ort", "romerstrasse_8"] },
      glossary,
    );

    assert.deepEqual(
      matches.map((m) => m.title),
      ["Lindengut"],
    );
  });

  it("findGlossaryMatches_Should_MatchByStreet_If_StreetIsInArray", () => {
    const streetGlossary = [
      prepareEntry({ title: "Areal", street: ["Bahnstrasse", "Marktgasse"] }),
    ];
    const matches = findGlossaryMatches(
      { title: "Ein Foto", street: ["Bahnstrasse"] },
      streetGlossary,
    );

    assert.deepEqual(
      matches.map((m) => m.title),
      ["Areal"],
    );
  });

  it("findGlossaryMatches_Should_NotMatchByLocation_If_LocationIdsDiffer", () => {
    const matches = findGlossaryMatches(
      { title: "Ein Foto", loc: ["marktgasse_8"] },
      glossary,
    );

    assert.deepEqual(matches, []);
  });

  it("findGlossaryMatches_Should_MatchByNeighbourhood_If_NeighbourhoodEquals", () => {
    const matches = findGlossaryMatches(
      { title: "Etwas anderes", neighbourhood: "Altstadt" },
      glossary,
    );

    assert.deepEqual(
      matches.map((m) => m.title),
      ["Lindengut"],
    );
  });

  it("findGlossaryMatches_Should_MatchByDistrict_If_DistrictEquals", () => {
    const matches = findGlossaryMatches(
      { title: "Etwas anderes", district: "Töss" },
      glossary,
    );

    assert.deepEqual(
      matches.map((m) => m.title),
      ["Tösstal"],
    );
  });

  it("findGlossaryMatches_Should_ReturnEmpty_If_NothingMatches", () => {
    const matches = findGlossaryMatches(
      { title: "Vögel im Wald", district: "Seen" },
      glossary,
    );

    assert.deepEqual(matches, []);
  });

  it("findGlossaryMatches_Should_ReturnEmpty_If_GlossaryIsEmpty", () => {
    assert.deepEqual(findGlossaryMatches({ title: "Lindengut" }, []), []);
  });

  it("findGlossaryMatches_Should_SortMatchesAlphabetically_If_MultipleMatch", () => {
    const sorted = findGlossaryMatches(
      { title: "Tösstal Lindengut", district: "Töss" },
      glossary.toReversed(),
    );

    assert.deepEqual(
      sorted.map((m) => m.title),
      ["Lindengut", "Tösstal"],
    );
  });
});

describe("normalize (used by the glossary matcher)", () => {
  it("normalize_Should_LowercaseAndStripAccents", () => {
    assert.equal(normalize("Römerstrasse"), "romerstrasse");
  });

  it("normalize_Should_CollapseWhitespace_If_TextHasMultipleSpaces", () => {
    assert.equal(normalize("  a   b  "), "a b");
  });

  it("normalize_Should_KeepSlashesAndDashes", () => {
    assert.equal(normalize("Werk 1/2 - Teil"), "werk 1/2 - teil");
  });

  it("normalize_Should_ReturnEmptyString_If_InputIsEmpty", () => {
    assert.equal(normalize(""), "");
    assert.equal(normalize(null), "");
  });
});
