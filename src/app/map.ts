import { Config } from "../core/config.ts";
import { imagery } from "../map/imagery.ts";
import { coordinates } from "../map/coordinates.ts";
import { createResults } from "../map/results.ts";
import { createBoundaryLayers } from "../map/boundary-layers.ts";
import type { Pin } from "../core/domain.ts";
import { control } from "../ui/dom-refs.ts";
import { bindMarkerKeys } from "../map/markers.ts";

export function createMap(
  id: string,
  onClick: (pin: Pin) => void,
  signal: AbortSignal,
) {
  const map = L.map(id, {
    minZoom: Config.MAP_MIN_ZOOM,
    maxBounds: Config.MAP_MAX_BOUNDS,
    maxBoundsViscosity: 1,
    zoomControl: false,
  }).setView(Config.MAP_INITIAL_CENTER, Config.MAP_INITIAL_ZOOM);
  L.control.zoom({ position: "topright" }).addTo(map);
  imagery(map, signal);
  coordinates(map, signal);
  bindMarkerKeys(map, signal);
  const boundaries = control("boundariesBtn", "button");
  boundaries.addEventListener(
    "click",
    () => {
      const hidden = map.getContainer().classList.toggle("hide-boundaries");
      boundaries.setAttribute("aria-pressed", String(!hidden));
      boundaries.title = hidden ? "Show boundaries" : "Hide boundaries";
    },
    { signal },
  );
  return {
    map,
    ...createResults(map, onClick),
    boundaryLayers: createBoundaryLayers(map),
  };
}
