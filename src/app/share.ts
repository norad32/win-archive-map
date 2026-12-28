import { Config } from "../core/config.ts";
import type { Edition } from "../map/imagery.ts";
import { copyText } from "../map/coordinates.ts";
import { control, type initDomRefs } from "../ui/dom-refs.ts";

type Refs = ReturnType<typeof initDomRefs>;
const MAX_HASH_LENGTH = 8192;
const filters = [
  "titleSearch",
  "streetInput",
  "streetFrom",
  "streetTo",
  "yearFrom",
  "yearTo",
  "districtSelect",
  "neighbourhoodSelect",
] as const;

export function restoreView(hash: string, refs: Refs) {
  if (!hash.startsWith("#view=") || hash.length > MAX_HASH_LENGTH) {
    return;
  }

  const params = new URLSearchParams(hash.slice(1));
  const position = params.get("view")?.split(",").map(Number);
  const [lat, lng, zoom] = position ?? [];
  const [southwest, northeast] = Config.MAP_MAX_BOUNDS;
  const mode = params.get("mode");
  const year = params.has("edition") ? Number(params.get("edition")) : null;

  if (
    position?.length !== 3 ||
    lat === undefined ||
    !(lat >= southwest[0] && lat <= northeast[0]) ||
    lng === undefined ||
    !(lng >= southwest[1] && lng <= northeast[1]) ||
    zoom === undefined ||
    !Number.isInteger(zoom) ||
    zoom < Config.MAP_MIN_ZOOM ||
    zoom > Config.MAP_MAX_ZOOM ||
    (mode !== "digitalMap" && mode !== "aerialImage") ||
    (year !== null && (!Number.isInteger(year) || year < 1850 || year > 2020))
  ) {
    return;
  }

  for (const name of filters) {
    const field = refs[`${name}El`];
    const value = params.get(name) ?? "";

    if (field instanceof HTMLSelectElement && value) {
      field.add(new Option(value, value));
    }

    field.value = value;
  }

  const center: [number, number] = [lat, lng];
  const edition: Edition = { mode, year };
  return {
    center,
    zoom,
    edition,
    hideBoundaries: params.get("boundaries") === "off",
  };
}

function viewLink(map: L.Map, edition: Edition, refs: Refs) {
  const center = map.containerPointToLatLng(map.getSize().divideBy(2));
  const params = new URLSearchParams({
    view: `${center.lat.toFixed(7)},${center.lng.toFixed(7)},${Math.round(map.getZoom())}`,
    mode: edition.mode,
  });

  if (edition.year !== null) {
    params.set("edition", String(edition.year));
  }

  if (map.getContainer().classList.contains("hide-boundaries")) {
    params.set("boundaries", "off");
  }

  for (const name of filters) {
    const value = refs[`${name}El`].value.trim();

    if (value) {
      params.set(name, value);
    }
  }

  return `${location.origin}${location.pathname}#${params}`;
}

export function bindShare(
  map: L.Map,
  edition: () => Edition,
  refs: Refs,
  signal: AbortSignal,
) {
  const panel = control("sharePanel", "div");
  const link = control("shareLink", "input");
  const copy = control("copyLink", "button");
  const status = control("shareStatus", "span");

  panel.addEventListener(
    "beforetoggle",
    (event) => {
      if (event.newState === "open") {
        link.value = viewLink(map, edition(), refs);
        copy.disabled = new URL(link.value).hash.length > MAX_HASH_LENGTH;
        status.textContent = copy.disabled
          ? "Shorten the filters to share this view."
          : "";
      } else {
        link.value = "";
      }
    },
    { signal },
  );

  link.addEventListener("focus", () => link.select(), { signal });

  async function copyLink() {
    const value = link.value;
    const copied = await copyText(value);

    if (!signal.aborted && value === link.value) {
      status.textContent = copied
        ? "Link copied"
        : "Select and copy the link manually.";

      if (!copied) {
        link.focus();
      }
    }
  }

  copy.addEventListener("click", () => void copyLink(), { signal });
}
