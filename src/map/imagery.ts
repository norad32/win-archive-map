import { Config } from "../core/config.ts";
import { control, getRequiredElement } from "../ui/dom-refs.ts";

const IMAGERY_DEBOUNCE_MS = 65;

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

export function imagery(map: L.Map, signal: AbortSignal) {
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
      timer = window.setTimeout(show, IMAGERY_DEBOUNCE_MS);
    },
    { signal },
  );
  slider.addEventListener("change", show, { signal });
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  activate(mode);
}
