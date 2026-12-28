import { Config } from "../core/config.ts";
import { el } from "../ui/dom-builder.ts";
import { control, getRequiredElement } from "../ui/dom-refs.ts";
import { makeClusterIcon, createMarkerPool } from "../map/markers.ts";
import { createBoundaryLayers } from "../map/boundary-layers.ts";
import type { Pin } from "../core/search.ts";

const catalog = {
  digitalMap: {
    name: "digital map",
    years: [1850, 1881, 1896, 1921, 1945, 1970, 1990, 2000, 2010, 2020, null],
    current: "pixelkarte-farbe",
    historic: "zeitreihen",
  },
  aerialImage: {
    name: "aerial image",
    years: [1931, 1945, 1970, 1990, 2000, 2011, null],
    current: "swissimage",
    historic: "swissimage-product",
  },
};

type Mode = keyof typeof catalog;

export function tilePath(mode: Mode, year: number | null) {
  const { current, historic } = catalog[mode];
  const datedMap = year !== null && mode === "digitalMap";
  const stamp = datedMap ? `${year}1231` : (year ?? "current");
  return `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.${year === null ? current : historic}/default/${stamp}/3857/{z}/{x}/{y}.${datedMap ? "png" : "jpeg"}`;
}

function imagery(map: L.Map, signal: AbortSignal) {
  const slider = control("yearSlider", "input");
  const ticks = getRequiredElement("yearRangeLabels");
  const buttons = document.querySelectorAll<HTMLButtonElement>(".mode-btn");
  let mode: Mode = "digitalMap";
  let current: L.TileLayer | undefined;
  let attribution = "";
  let timer: number | undefined;

  function show() {
    const { name, years } = catalog[mode];
    const year = years[Number(slider.value)] ?? null;
    const label = `${name} ${year ?? "current"}`;

    if (label === attribution) {
      return;
    }

    if (current) {
      current.remove();
      map.attributionControl.removeAttribution(attribution);
    }

    current = L.tileLayer(tilePath(mode, year), {
      attribution:
        '&copy; <a href="https://www.swisstopo.admin.ch/">swisstopo</a>',
      minZoom: Config.MAP_MIN_ZOOM,
      maxZoom: Config.MAP_MAX_ZOOM,
      maxNativeZoom: Config.MAP_MAX_NATIVE_ZOOM,
      crossOrigin: "anonymous",
      referrerPolicy: "no-referrer",
    }).addTo(map);
    attribution = label;
    map.attributionControl.addAttribution(label);
    slider.setAttribute("aria-valuetext", String(year ?? "Today"));
  }

  function activate(next: Mode) {
    clearTimeout(timer);
    mode = next;
    const { years } = catalog[mode];
    slider.max = String(years.length - 1);
    slider.value = slider.max;

    for (const button of buttons) {
      const active = button.dataset.mode === mode;
      button.classList.toggle("active", active);
      button.classList.toggle("btn-primary", active);
      button.classList.toggle("btn-secondary", !active);
      button.setAttribute("aria-pressed", String(active));
    }

    ticks.replaceChildren(
      ...years.map((year, i) => {
        const tick = document.createElement("span");
        tick.className = "year-tick-label";
        tick.classList.toggle(
          "year-tick-hidden",
          years.length > 7 && i % 2 !== 0 && i !== years.length - 1,
        );
        tick.textContent = String(year ?? "Today");
        return tick;
      }),
    );
    show();
  }

  for (const button of buttons) {
    button.addEventListener(
      "click",
      () =>
        activate(
          button.dataset.mode === "aerialImage" ? "aerialImage" : "digitalMap",
        ),
      { signal },
    );
  }

  slider.addEventListener(
    "input",
    () => {
      clearTimeout(timer);
      timer = window.setTimeout(show, 65);
    },
    { signal },
  );
  slider.addEventListener("change", show, { signal });
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  activate(mode);
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotAllowedError") {
      return false;
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();

  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}

function coordinates(map: L.Map, signal: AbortSignal) {
  let timer: number | undefined;
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  map.on("contextmenu", ({ latlng, originalEvent }: L.LeafletMouseEvent) => {
    originalEvent.preventDefault();
    const text = `${latlng.lat.toFixed(6)}, ${latlng.lng.toFixed(6)}`;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "coord-popup-copy btn-secondary";
    button.textContent = "Copy";

    button.onclick = async () => {
      const copied = await copyText(text);

      if (signal.aborted || !button.isConnected) {
        return;
      }

      button.textContent = copied ? "Copied!" : "Copy failed";
      button.disabled = true;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        button.textContent = "Copy";
        button.disabled = false;
      }, 1500);
    };

    const content = el("div", { className: "coord-popup-body" }, [
      el("code", { className: "coord-popup-text" }, [text]),
      button,
    ]);
    L.popup({ className: "coord-popup", closeButton: false, autoPan: false })
      .setLatLng(latlng)
      .setContent(content)
      .openOn(map);
  });
}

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
  imagery(map, signal);
  coordinates(map, signal);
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

  async function renderGroups(pins: Pin[], complete: boolean) {
    revision++;
    const version = revision;
    const next = complete ? all : filtered;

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
      const batch = pins.slice(start, start + (complete ? 700 : 400));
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
    map,
    renderGroups,
    fitToResults,
    setSelected(key: string) {
      selected = key;
    },
    boundaryLayers: createBoundaryLayers(map),
  };
}
