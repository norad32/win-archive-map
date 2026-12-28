import { Config } from "../core/config.ts";
import type { Pin } from "../core/domain.ts";
import { control } from "../ui/dom-refs.ts";
import { makeClusterIcon, createMarkerPool } from "./markers.ts";
import { mapPadding } from "./padding.ts";

const MARKER_BATCH = 800;
const CLUSTER_INTERVAL_MS = 24;

export function createResults(map: L.Map, onClick: (pin: Pin) => void) {
  const fit = control("fitResultsBtn", "button");
  let selected: string | null = null;

  function createResultLayer() {
    let resolveInsertion: (() => void) | undefined;
    const cluster = L.markerClusterGroup({
      iconCreateFunction: makeClusterIcon,
      maxClusterRadius: 40,
      showCoverageOnHover: false,
      chunkedLoading: true,
      chunkInterval: CLUSTER_INTERVAL_MS,
      chunkDelay: 0,
      chunkProgress(processed, total) {
        if (total && processed === total) {
          resolveInsertion?.();
        }
      },
    });

    async function addMarkers(markers: L.Marker[], signal: AbortSignal) {
      function cancel() {
        cluster.clearLayers();
        resolveInsertion?.();
      }

      signal.addEventListener("abort", cancel, { once: true });

      try {
        await new Promise<void>((resolve) => {
          resolveInsertion = resolve;
          cluster.addLayers(markers);
        });
      } finally {
        signal.removeEventListener("abort", cancel);
        resolveInsertion = undefined;
      }
    }

    return {
      cluster,
      addMarkers,
      pool: createMarkerPool(onClick, map),
      pins: [] as Pin[],
    };
  }

  const unfilteredLayer = createResultLayer();
  const filteredLayer = createResultLayer();
  let activeLayer = unfilteredLayer;

  async function renderGroups({
    pins,
    isUnfiltered,
    signal,
  }: {
    pins: Pin[];
    isUnfiltered: boolean;
    signal: AbortSignal;
  }) {
    const next = isUnfiltered ? unfilteredLayer : filteredLayer;

    if (activeLayer !== next) {
      activeLayer.cluster.remove();
      activeLayer = next;
    }

    const { cluster, pool } = activeLayer;
    const previous = activeLayer.pins;
    const prefix =
      previous.length <= pins.length &&
      previous.every((p, i) => p.key === pins[i]?.key);

    if (!prefix) {
      cluster.clearLayers();
      activeLayer.pins = [];
    }

    const changed: L.Marker[] = [];

    for (const [i, prior] of activeLayer.pins.entries()) {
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
      let start = activeLayer.pins.length;
      start < pins.length;
      start += MARKER_BATCH
    ) {
      markers.push(...pins.slice(start, start + MARKER_BATCH).map(pool.get));

      if (pins.length - activeLayer.pins.length > MARKER_BATCH) {
        await new Promise((resolve) => setTimeout(resolve, 0));

        if (signal.aborted) {
          return false;
        }
      }
    }

    if (markers.length) {
      await activeLayer.addMarkers(markers, signal);

      if (signal.aborted) {
        activeLayer.pins = [];
        return false;
      }
    }

    activeLayer.pins = pins;
    pool.select(selected);
    fit.hidden = pins.length === 0;
    return true;
  }

  function fitToResults() {
    const bounds = activeLayer.cluster.getBounds();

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

  function visit(pin: Pin) {
    const [lon, lat] = pin.coordinates;
    map.setView([lat, lon], Config.MAP_MAX_ZOOM, { animate: false });
    onClick(pin);
  }

  return {
    renderGroups,
    fitToResults,
    visit,
    locationNavigation(key: string) {
      const pins = activeLayer.pins;
      const position = pins.findIndex((pin) => pin.key === key);

      if (position < 0) {
        return;
      }

      return {
        position,
        total: pins.length,
        move(offset: number) {
          const pin = pins[(position + offset + pins.length) % pins.length];

          if (pin && activeLayer.pins === pins) {
            visit(pin);
          }
        },
      };
    },
    setSelected(key: string | null) {
      selected = key;
      activeLayer.pool.select(key);
    },
  };
}
