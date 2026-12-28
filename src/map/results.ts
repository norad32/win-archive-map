import { Config } from "../core/config.ts";
import type { Pin } from "../core/domain.ts";
import { control } from "../ui/dom-refs.ts";
import { makeClusterIcon, createMarkerPool } from "./markers.ts";

const MARKER_BATCH = 800;
const CLUSTER_INTERVAL_MS = 24;

export function createResults(map: L.Map, onClick: (pin: Pin) => void) {
  const fit = control("fitResultsBtn", "button");
  let selected: string | null = null;

  function layer() {
    let complete: (() => void) | undefined;
    const cluster = L.markerClusterGroup({
      iconCreateFunction: makeClusterIcon,
      maxClusterRadius: 40,
      showCoverageOnHover: false,
      chunkedLoading: true,
      chunkInterval: CLUSTER_INTERVAL_MS,
      chunkDelay: 0,
      chunkProgress(processed, total) {
        if (total && processed === total) {
          complete?.();
        }
      },
    });

    async function addMarkers(markers: L.Marker[], signal: AbortSignal) {
      function cancel() {
        cluster.clearLayers();
        complete?.();
      }

      signal.addEventListener("abort", cancel, { once: true });

      try {
        await new Promise<void>((resolve) => {
          complete = resolve;
          cluster.addLayers(markers);
        });
      } finally {
        signal.removeEventListener("abort", cancel);
        complete = undefined;
      }
    }

    return {
      cluster,
      addMarkers,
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

    const markers: L.Marker[] = [];

    for (
      let start = active.pins.length;
      start < pins.length;
      start += MARKER_BATCH
    ) {
      markers.push(...pins.slice(start, start + MARKER_BATCH).map(pool.get));

      if (pins.length - active.pins.length > MARKER_BATCH) {
        await new Promise((resolve) => setTimeout(resolve, 0));

        if (signal.aborted) {
          return false;
        }
      }
    }

    if (markers.length) {
      await active.addMarkers(markers, signal);

      if (signal.aborted) {
        active.pins = [];
        return false;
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
