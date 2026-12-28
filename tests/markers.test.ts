import assert from "node:assert/strict";
import { describe, it, afterEach } from "node:test";
import { setupDom } from "./dom.ts";
import {
  makePinIcon,
  makeClusterIcon,
  createMarkerPool,
} from "../src/map/markers.ts";
import { Config } from "../src/core/config.ts";
import type { Pin } from "../src/core/domain.ts";

setupDom();
await import(new URL("../src/vendor/leaflet.js", import.meta.url).href);
Object.assign(globalThis, { L: window.L });
const maps: L.Map[] = [];

afterEach(() => {
  for (const map of maps.splice(0)) {
    map.remove();
  }
});

function buildMarkersForGroups(
  groups: Pin[],
  click: (pin: Pin) => void,
  map: L.Map,
  key: string | null = null,
) {
  const pool = createMarkerPool(click, map);
  const markers = groups.map(pool.get);
  pool.select(key);
  return markers;
}

function width(icon: L.DivIcon) {
  const size = icon.options.iconSize;
  assert.ok(Array.isArray(size));
  return size[0];
}

function html(icon: L.DivIcon) {
  const content = icon.options.html;
  assert.ok(typeof content === "string");
  return content;
}

function markerHtml(marker: L.Marker) {
  const icon = marker.options.icon;
  assert.ok(icon instanceof L.DivIcon);
  return html(icon);
}

function fakeMap(onFly: (target: L.LatLngExpression) => void = () => {}) {
  const map = L.map(document.createElement("div")).setView([47, 8], 13);
  maps.push(map);

  map.flyTo = (target) => {
    onFly(target);
    return map;
  };

  return map;
}

it("get_Should_ReuseMarker_If_CountChanges", () => {
  const pool = createMarkerPool(() => {}, fakeMap());
  const group: Pin = { key: "a", coordinates: [8.7, 47.5], count: 1, index: 0 };
  const marker = pool.get(group);
  assert.equal(pool.get({ ...group, count: 2 }), marker);
});

it("get_Should_ShareIcon_If_MarkersHaveSameSize", () => {
  const pool = createMarkerPool(() => {}, fakeMap());
  const first: Pin = { key: "a", coordinates: [8.7, 47.5], count: 1, index: 0 };
  const second = { ...first, key: "b", index: 1 };
  assert.equal(pool.get(first).options.icon, pool.get(second).options.icon);
});

it("get_Should_UseCurrentCount_If_ExistingMarkerClicked", () => {
  let count;
  const pool = createMarkerPool((item) => {
    count = item.count;
  }, fakeMap());
  const group: Pin = { key: "a", coordinates: [8.7, 47.5], count: 1, index: 0 };
  const marker = pool.get(group);
  pool.get({ ...group, count: 3 });
  marker.fire("click");
  assert.equal(count, 3);
});

describe("makePinIcon", () => {
  it("makePinIcon_Should_UseMinSize_If_CountIsOne", () => {
    assert.equal(width(makePinIcon(1)), Config.PIN_MIN_SIZE);
  });

  it("makePinIcon_Should_UseMaxSize_If_CountReachesMaxCount", () => {
    assert.equal(width(makePinIcon(Config.PIN_MAX_COUNT)), Config.PIN_MAX_SIZE);
  });

  it("makePinIcon_Should_ClampSize_If_CountExceedsMaxCount", () => {
    assert.equal(width(makePinIcon(100000)), Config.PIN_MAX_SIZE);
  });

  it("makePinIcon_Should_SizeBetweenMinAndMax_If_CountIsMidRange", () => {
    const size = width(makePinIcon(10));
    assert.ok(size > Config.PIN_MIN_SIZE && size < Config.PIN_MAX_SIZE);
  });

  it("makePinIcon_Should_RenderLionSvg_If_Selected", () => {
    const icon = makePinIcon(5, { selected: true });

    assert.ok(html(icon).includes("pin-lion"));
    assert.ok(icon.options.className?.includes("pin-marker--selected"));
    assert.equal(width(icon), Config.LION_PIN_SIZE);
  });

  it("makePinIcon_Should_NotRenderLion_If_NotSelected", () => {
    const icon = makePinIcon(5);

    assert.ok(!html(icon).includes("pin-lion"));
    assert.ok(html(icon).includes("pin-hole"));
  });
});

describe("makeClusterIcon", () => {
  it("makeClusterIcon_Should_SizeBySummedEntryCount_If_ClusterHasChildren", () => {
    const cluster = {
      getAllChildMarkers: () => [
        { options: { entryCount: 3 } },
        { options: { entryCount: 7 } },
      ],
    };
    const icon = makeClusterIcon(cluster);

    assert.equal(width(icon), width(makePinIcon(10)));
  });

  it("makeClusterIcon_Should_AddCountTooltip_If_ClusterHasChildren", () => {
    const cluster = {
      getAllChildMarkers: () => [{ options: { entryCount: 4 } }],
    };
    const icon = makeClusterIcon(cluster);

    assert.ok(html(icon).includes("<title>4 entries</title>"));
  });
});

describe("buildMarkersForGroups", () => {
  const groups: Pin[] = [
    { key: "a", coordinates: [8.7, 47.5], count: 2, index: 0 },
    { key: "b", coordinates: [8.71, 47.51], count: 1, index: 1 },
  ];

  it("buildMarkersForGroups_Should_CreateOneMarkerPerGroup_If_Called", () => {
    const markers = buildMarkersForGroups(groups, () => {}, fakeMap());

    assert.equal(markers.length, 2);
  });

  it("buildMarkersForGroups_Should_RestoreLionIcon_If_GroupMatchesSelectedKey", () => {
    const markers = buildMarkersForGroups(groups, () => {}, fakeMap(), "b");

    assert.ok(markers[0] && markers[1]);
    assert.ok(markerHtml(markers[1]).includes("pin-lion"));
    assert.ok(!markerHtml(markers[0]).includes("pin-lion"));
  });

  it("buildMarkersForGroups_Should_SwapSelectedIconOnMarkerClick", () => {
    const markers = buildMarkersForGroups(groups, () => {}, fakeMap());

    assert.ok(markers[0] && markers[1]);
    markers[0].fire("click");

    assert.ok(markerHtml(markers[0]).includes("pin-lion"));
    markers[1].fire("click");
    assert.ok(markerHtml(markers[1]).includes("pin-lion"));
    assert.ok(!markerHtml(markers[0]).includes("pin-lion"));
  });

  it("buildMarkersForGroups_Should_CallOnClickWithGroup_If_MarkerClicked", () => {
    let clicked: string | undefined;
    const markers = buildMarkersForGroups(
      groups,
      (group) => (clicked = group.key),
      fakeMap(),
    );

    markers[1]?.fire("click");

    assert.equal(clicked, "b");
  });

  it("buildMarkersForGroups_Should_FlyToMarker_If_MapProvided", () => {
    let flownTo: L.LatLngExpression | undefined;
    const map = fakeMap((latlng) => (flownTo = latlng));
    const markers = buildMarkersForGroups(groups, () => {}, map);

    markers[0]?.fire("click");

    assert.deepEqual(flownTo, [47.5, 8.7]);
  });
});
