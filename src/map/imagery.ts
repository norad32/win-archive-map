import { Config } from "../core/config.ts";
import { control, getRequiredElement } from "../ui/dom-refs.ts";

const IMAGERY_DEBOUNCE_MS = 65;
const preference = "geoleo.edition";

function remembered(): Edition | undefined {
  try {
    const [mode, value] = (localStorage.getItem(preference) ?? "").split(":");

    if (mode === "digitalMap" || mode === "aerialImage") {
      const year = value ? Number(value) : null;
      return catalog[mode].years.includes(year) ? { mode, year } : undefined;
    }
  } catch {
    return;
  }
}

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

function closestEdition(mode: Mode, year: number | null) {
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
  const play = control("playYears", "button");
  const today = control("todayBtn", "button");
  const compare = control("compareBtn", "button");
  const divider = control("divide", "input");
  const direction = control("splitDirection", "select");
  const line = getRequiredElement("splitLine");
  const comparison = getRequiredElement("comparison");
  const pastLabel = getRequiredElement("pastLabel");
  const start = initial ?? remembered();
  let historic = start?.year ?? 1945;
  let modern: L.TileLayer | undefined;
  let playback: number | undefined;
  let preview = false;
  let comparing = false;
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
    pastLabel.textContent = text;
    today.title =
      index === Number(slider.max)
        ? `Return to ${historic}`
        : "Show today (hold T)";
  }

  function tile(year: number | null) {
    return L.tileLayer(tilePath(mode, year), {
      className: mode === "digitalMap" && year === null ? "current-map" : "",
      attribution:
        '&copy; <a href="https://www.swisstopo.admin.ch/">swisstopo</a>',
      minZoom: Config.MAP_MIN_ZOOM,
      maxZoom: Config.MAP_MAX_ZOOM,
      maxNativeZoom: Config.MAP_MAX_NATIVE_ZOOM,
      crossOrigin: "anonymous",
      referrerPolicy: "no-referrer",
    }).addTo(map);
  }

  function axis() {
    const { x: w, y: h } = map.getSize();
    const dx = direction.value === "horizontal" ? 0 : w;
    const dy =
      direction.value === "vertical"
        ? 0
        : direction.value === "falling"
          ? -h
          : h;
    return { w, h, dx, dy, length: Math.hypot(dx, dy) };
  }

  function split() {
    if (!modern || !current) {
      return;
    }

    const ratio = divider.valueAsNumber;
    const { w, h, dx, dy, length } = axis();

    if (!length) {
      return;
    }

    const offset = ratio / 100 - 0.5;
    const cx = w / 2 + dx * offset;
    const cy = h / 2 + dy * offset;
    const origin = map.containerPointToLayerPoint([cx, cy]);
    const angle = Math.atan2(dy, dx);
    const nx = dx / length;
    const ny = dy / length;

    function corner(normal: number, along: number) {
      return `${origin.x + length * (normal * nx - along * ny)}px ${origin.y + length * (normal * ny + along * nx)}px`;
    }

    function half(sign: number) {
      return `polygon(${corner(0, -2)},${corner(0, 2)},${corner(sign, 2)},${corner(sign, -2)})`;
    }

    const left = current.getContainer();
    const right = modern.getContainer();
    comparison.style.setProperty("--split", `${ratio}%`);
    comparison.style.setProperty("--angle", `${angle}rad`);
    comparison.style.setProperty("--travel", `${length}px`);
    comparison.style.setProperty("--handle-x", `${cx}px`);
    comparison.style.setProperty("--handle-y", `${cy}px`);

    if (left && right) {
      left.style.clipPath = half(-2);
      right.style.clipPath = half(2);
    }
  }

  function syncComparison() {
    const enabled = comparing && selection().year !== null && !preview;
    comparison.hidden = !enabled;
    direction.hidden = !enabled;
    compare.setAttribute("aria-pressed", String(enabled));

    if (enabled) {
      modern ??= tile(null);
      split();
    } else {
      modern?.remove();
      modern = undefined;
      const container = current?.getContainer();

      if (container) {
        container.style.clipPath = "";
      }
    }
  }

  function show() {
    updateEdition();
    const year = preview ? null : selection().year;
    const label = `${catalog[mode].name} ${year ?? "current"}`;

    if (label === attribution) {
      syncComparison();
      return;
    }

    if (current) {
      current.remove();
      map.attributionControl.removeAttribution(attribution);
    }

    current = tile(year);
    syncComparison();
    attribution = label;
    map.attributionControl.addAttribution(label);
  }

  function selection(): Edition {
    return { mode, year: catalog[mode].years[slider.valueAsNumber] ?? null };
  }

  function stop() {
    clearInterval(playback);
    playback = undefined;
    play.title = "Play timeline";
    play.setAttribute("aria-label", play.title);
    play.querySelector("path")!.setAttribute("d", "M7 4l13 8-13 8z");
  }

  function change(index: number, save = true) {
    clearTimeout(timer);
    slider.value = String(index);
    const { year } = selection();

    if (year !== null) {
      historic = year;
    } else {
      comparing = false;
    }

    show();

    if (save) {
      try {
        localStorage.setItem(preference, `${mode}:${year ?? ""}`);
      } catch {
        return;
      }
    }
  }

  function activate(next: Mode, year = selection().year, save = true) {
    stop();
    modern?.remove();
    modern = undefined;
    mode = next;
    const { years } = catalog[mode];
    slider.max = String(years.length - 1);

    for (const button of buttons) {
      const active = button.dataset.mode === mode;
      button.classList.toggle("btn-primary", active);
      button.classList.toggle("btn-secondary", !active);
      button.setAttribute("aria-pressed", String(active));
    }

    ticks.replaceChildren(
      ...years.map((year, i) => {
        const tick = document.createElement("button");
        tick.tabIndex = -1;
        tick.className = "year-tick-label";
        tick.textContent = String(year ?? "Today");

        tick.onclick = () => {
          stop();
          change(i);
        };

        return tick;
      }),
    );
    change(closestEdition(mode, year), save);
  }

  previous.addEventListener(
    "click",
    () => {
      stop();
      change(slider.valueAsNumber - 1);
    },
    { signal },
  );
  nextEdition.addEventListener(
    "click",
    () => {
      stop();
      change(slider.valueAsNumber + 1);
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
      stop();
      updateEdition();
      clearTimeout(timer);
      timer = window.setTimeout(
        () => change(slider.valueAsNumber),
        IMAGERY_DEBOUNCE_MS,
      );
    },
    { signal },
  );
  slider.addEventListener("change", () => change(slider.valueAsNumber), {
    signal,
  });
  play.addEventListener(
    "click",
    () => {
      if (playback !== undefined) {
        stop();
        return;
      }

      if (selection().year === null) {
        change(0);
      }

      play.title = "Pause timeline";
      play.setAttribute("aria-label", play.title);
      play.querySelector("path")!.setAttribute("d", "M8 5v14m8-14v14");
      playback = window.setInterval(() => {
        change(slider.valueAsNumber + 1);

        if (selection().year === null) {
          stop();
        }
      }, 2200);
    },
    { signal },
  );
  today.addEventListener(
    "click",
    () => {
      stop();
      change(closestEdition(mode, selection().year === null ? historic : null));
    },
    { signal },
  );
  compare.addEventListener(
    "click",
    () => {
      stop();
      comparing = !comparing;

      if (comparing && selection().year === null) {
        change(closestEdition(mode, historic));
      } else {
        syncComparison();
      }
    },
    { signal },
  );
  map.on("move zoom resize", split);
  divider.addEventListener("input", split, { signal });
  line.addEventListener(
    "pointerdown",
    (event) => {
      line.setPointerCapture(event.pointerId);
      divider.focus({ preventScroll: true });
    },
    { signal },
  );
  line.addEventListener(
    "pointermove",
    (event) => {
      if (!line.hasPointerCapture(event.pointerId)) {
        return;
      }

      const { left, top } = comparison.getBoundingClientRect();
      const { dx, dy, length, w, h } = axis();
      const projection =
        (event.clientX - left - w / 2) * dx +
        (event.clientY - top - h / 2) * dy;
      divider.value = String(50 + (100 * projection) / (length * length));
      split();
    },
    { signal },
  );
  direction.addEventListener("change", split, { signal });

  function release() {
    if (preview) {
      preview = false;
      show();
    }
  }

  window.addEventListener(
    "keyup",
    (event) => {
      if (event.key.toLowerCase() === "t") {
        release();
      }
    },
    { signal },
  );
  window.addEventListener("blur", release, { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        stop();
        release();
      }
    },
    { signal },
  );
  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(timer);
      stop();
      map.off("move zoom resize", split);
      comparison.hidden = true;
    },
    { once: true },
  );
  activate(start?.mode ?? mode, start?.year ?? null, false);
  today.addEventListener(
    "preview",
    () => {
      if (!preview && selection().year !== null) {
        stop();
        preview = true;
        show();
        edition.textContent = "Today";
      }
    },
    { signal },
  );
  return selection;
}
