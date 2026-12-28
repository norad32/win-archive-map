import { Config } from "../core/config.ts";
import type { Pin } from "../core/domain.ts";
import { control } from "../ui/dom-refs.ts";
import { makeClusterIcon, createMarkerPool } from "./markers.ts";
import { mapPadding } from "./padding.ts";

const ALL_MARKER_BATCH = 700;
const FILTERED_MARKER_BATCH = 400;

export function createResults(map: L.Map, onClick: (pin: Pin) => void) {
  const fit = control("fitResultsBtn", "button");
  let selected: string | null = null;

  function layer() {
    return {
      cluster: L.markerClusterGroup({
        iconCreateFunction: makeClusterIcon,
        maxClusterRadius: 40,
        showCoverageOnHover: false,
      }),
      pool: createMarkerPool(onClick, map),
      pins: [] as Pin[],
    };
  }

  const all = layer();
  const filtered = layer();
  let active = all;

  async function renderGroups({
    pins,
    isUnfiltered,
    signal,
  }: {
    pins: Pin[];
    isUnfiltered: boolean;
    signal: AbortSignal;
  }) {
    const next = isUnfiltered ? all : filtered;

    if (active !== next) {
      active.cluster.remove();
      active = next;
    }

    const { cluster, pool } = active;
    const previous = active.pins;
    const prefix =
      previous.length <= pins.length &&
      previous.every((p, i) => p.key === pins[i]?.key);

    if (!prefix) {
      cluster.clearLayers();
      active.pins = [];
    }

    const changed: L.Marker[] = [];

    for (const [i, prior] of active.pins.entries()) {
      const pin = pins[i];

      if (pin && pin.count !== prior.count) {
        changed.push(pool.get(pin));
        previous[i] = pin;
      }
    }

    if (changed.length) {
      cluster.refreshClusters(changed);
    }

    if (!map.hasLayer(cluster)) {
      cluster.addTo(map);
    }

    while (active.pins.length < pins.length) {
      const start = active.pins.length;
      const batch = pins.slice(
        start,
        start + (isUnfiltered ? ALL_MARKER_BATCH : FILTERED_MARKER_BATCH),
      );
      cluster.addLayers(batch.map(pool.get));
      active.pins.push(...batch);

      if (active.pins.length < pins.length) {
        await new Promise((resolve) => setTimeout(resolve, 0));

        if (signal.aborted) {
          return false;
        }
      }
    }

    active.pins = pins;
    pool.select(selected);
    fit.hidden = pins.length === 0;
    return true;
  }

  function fitToResults() {
    const bounds = active.cluster.getBounds();

    if (bounds.isValid()) {
      const padding = mapPadding(map);
      const halfPin = Config.PIN_MAX_SIZE / 2;

      map.fitBounds(bounds, {
        maxZoom: Config.MAP_MAX_ZOOM,
        animate: false,
        paddingTopLeft: [halfPin, padding.top + Config.PIN_MAX_SIZE],
        paddingBottomRight: [halfPin, padding.bottom],
      });
    }
  }

  return {
    renderGroups,
    fitToResults,
    setSelected(key: string) {
      selected = key;
    },
  };
}
