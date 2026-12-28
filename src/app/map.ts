import { Config } from "../core/config.ts";
import { imagery } from "../map/imagery.ts";
import { coordinates } from "../map/coordinates.ts";
import { createResults } from "../map/results.ts";
import { createBoundaryLayers } from "../map/boundary-layers.ts";
import type { Pin } from "../core/domain.ts";
import { control } from "../ui/dom-refs.ts";
import { bindMarkerKeys } from "../map/markers.ts";
import type { restoreView } from "./share.ts";
import { bindMapTools } from "../map/tools.ts";

export function createMap(
  id: string,
  onClick: (pin: Pin) => void,
  signal: AbortSignal,
  initial?: ReturnType<typeof restoreView>,
) {
  const map = L.map(id, {
    minZoom: Config.MAP_MIN_ZOOM,
    maxBounds: Config.MAP_MAX_BOUNDS,
    maxBoundsViscosity: 1,
    zoomControl: false,
  }).setView(
    initial?.center ?? Config.MAP_INITIAL_CENTER,
    initial?.zoom ?? Config.MAP_INITIAL_ZOOM,
  );
  L.control.zoom({ position: "topright" }).addTo(map);
  const edition = imagery(map, signal, initial?.edition);
  coordinates(map, signal);
  bindMarkerKeys(map, signal);
  bindMapTools(map, signal);
  const boundaries = control("boundariesBtn", "button");

  function setHidden(hidden: boolean) {
    map.getContainer().classList.toggle("hide-boundaries", hidden);
    boundaries.setAttribute("aria-pressed", String(!hidden));
    boundaries.title = hidden ? "Show boundaries" : "Hide boundaries";
  }

  setHidden(initial?.hideBoundaries ?? false);
  boundaries.addEventListener(
    "click",
    () => setHidden(boundaries.getAttribute("aria-pressed") === "true"),
    { signal },
  );
  return {
    map,
    edition,
    ...createResults(map, onClick),
    boundaryLayers: createBoundaryLayers(map),
  };
}
