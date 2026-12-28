import { Config } from "../core/config.ts";
import type { Pin } from "../core/domain.ts";
import { control } from "../ui/dom-refs.ts";
import { makeClusterIcon, createMarkerPool } from "./markers.ts";

const ALL_MARKER_BATCH = 700;
const FILTERED_MARKER_BATCH = 400;

export function createResults(
  map: L.Map,
  onClick: (pin: Pin) => void,
  signal: AbortSignal,
) {
  const fit = control("fitResultsBtn", "button");
  let selected: string | null = null;
  let revision = 0;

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
  }: {
    pins: Pin[];
    isUnfiltered: boolean;
  }) {
    revision++;
    const version = revision;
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

        if (signal.aborted || version !== revision) {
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
      map.fitBounds(bounds, { maxZoom: Config.MAP_MAX_ZOOM, animate: false });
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
