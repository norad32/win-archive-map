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

export type Mode = keyof typeof catalog;

export type Edition = { mode: Mode; year: number | null };

export function closestEdition(mode: Mode, year: number | null) {
  const years = catalog[mode].years;

  if (year === null) {
    return years.length - 1;
  }

  let best = 0;
  let distance = Infinity;

  for (const [index, candidate] of years.entries()) {
    if (candidate !== null && Math.abs(year - candidate) < distance) {
      best = index;
      distance = Math.abs(year - candidate);
    }
  }

  return best;
}

export function tilePath(mode: Mode, year: number | null) {
  const { current, historic } = catalog[mode];
  const datedMap = year !== null && mode === "digitalMap";
  const stamp = datedMap ? `${year}1231` : (year ?? "current");
  return `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.${year === null ? current : historic}/default/${stamp}/3857/{z}/{x}/{y}.${datedMap ? "png" : "jpeg"}`;
}

export function imagery(map: L.Map, signal: AbortSignal, initial?: Edition) {
  const slider = control("yearSlider", "input");
  const ticks = getRequiredElement("yearRangeLabels");
  const edition = getRequiredElement("edition");
  const previous = control("previousEdition", "button");
  const nextEdition = control("nextEdition", "button");
  const buttons = document.querySelectorAll<HTMLButtonElement>(".mode-btn");
  let mode: Mode = "digitalMap";
  let current: L.TileLayer | undefined;
  let attribution = "";
  let timer: number | undefined;

  function updateEdition() {
    const index = slider.valueAsNumber;
    const text = String(catalog[mode].years[index] ?? "Today");
    edition.textContent = text;
    slider.setAttribute("aria-valuetext", text);
    slider.style.setProperty(
      "--progress",
      `${(100 * index) / Number(slider.max)}%`,
    );
    previous.disabled = index === 0;
    nextEdition.disabled = slider.value === slider.max;
    ticks.querySelector(".active")?.classList.remove("active");
    ticks.children[index]?.classList.add("active");
  }

  function show() {
    updateEdition();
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
      className: mode === "digitalMap" && year === null ? "current-map" : "",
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
  }

  function selection(): Edition {
    return { mode, year: catalog[mode].years[slider.valueAsNumber] ?? null };
  }

  function activate(next: Mode, year = selection().year) {
    clearTimeout(timer);
    mode = next;
    const { years } = catalog[mode];
    slider.max = String(years.length - 1);
    slider.value = String(closestEdition(mode, year));

    for (const button of buttons) {
      const active = button.dataset.mode === mode;
      button.classList.toggle("btn-primary", active);
      button.classList.toggle("btn-secondary", !active);
      button.setAttribute("aria-pressed", String(active));
    }

    ticks.replaceChildren(
      ...years.map((year) => {
        const tick = document.createElement("span");
        tick.className = "year-tick-label";
        tick.textContent = String(year ?? "Today");
        return tick;
      }),
    );
    show();
  }

  previous.addEventListener(
    "click",
    () => {
      slider.stepDown();
      show();
    },
    { signal },
  );
  nextEdition.addEventListener(
    "click",
    () => {
      slider.stepUp();
      show();
    },
    { signal },
  );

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
      updateEdition();
      clearTimeout(timer);
      timer = window.setTimeout(show, IMAGERY_DEBOUNCE_MS);
    },
    { signal },
  );
  slider.addEventListener("change", show, { signal });
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  activate(initial?.mode ?? mode, initial?.year ?? null);
  return selection;
}
