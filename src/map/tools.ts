import { Config } from "../core/config.ts";
import { control, getRequiredElement } from "../ui/dom-refs.ts";

function viewHistory(map: L.Map, signal: AbortSignal) {
  const back = control("mapBack", "button");
  const forward = control("mapForward", "button");
  const capture = () => ({ center: map.getCenter(), zoom: map.getZoom() });
  const views = [capture()];
  let cursor = 0;
  let restoring = false;

  function update() {
    back.disabled = cursor === 0;
    forward.disabled = cursor === views.length - 1;
  }

  function visit(offset: number) {
    const next = views[cursor + offset];

    if (!next) {
      return;
    }

    restoring = true;
    cursor += offset;
    map.setView(next.center, next.zoom, { animate: false });
    restoring = false;
    update();
  }

  map.on("moveend", () => {
    if (restoring) {
      return;
    }

    const current = views[cursor]!;
    const next = capture();

    if (
      next.zoom === current.zoom &&
      next.center.equals(current.center, 0.000001)
    ) {
      return;
    }

    views.splice(cursor + 1, views.length, next);

    if (views.length > 50) {
      views.shift();
    }

    cursor = views.length - 1;
    update();
  });

  back.addEventListener("click", () => visit(-1), { signal });
  forward.addEventListener("click", () => visit(1), { signal });
  update();
}

export function bindMapTools(map: L.Map, signal: AbortSignal) {
  L.control.scale({ imperial: false, maxWidth: 85 }).addTo(map);
  viewHistory(map, signal);
  const app = getRequiredElement("app");
  const menu = getRequiredElement("toolsPanel");
  const markers = control("markersBtn", "button");
  const full = control("fullscreenBtn", "button");
  const fullscreenLabel = getRequiredElement("fullscreenLabel");
  const mapArea = getRequiredElement("mapArea");

  function updateFullscreen() {
    const active =
      !!document.fullscreenElement || app.classList.contains("map-only");
    fullscreenLabel.textContent = active ? "Exit fullscreen" : "Fullscreen";
    full.setAttribute("aria-pressed", String(active));
    map.invalidateSize();
  }

  function fallback() {
    app.classList.toggle("map-only");
    updateFullscreen();
  }

  full.addEventListener(
    "click",
    () => {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(updateFullscreen);
      } else if (
        document.fullscreenEnabled &&
        !app.classList.contains("map-only")
      ) {
        void app.requestFullscreen().catch(fallback);
      } else {
        fallback();
      }
    },
    { signal },
  );
  document.addEventListener("fullscreenchange", updateFullscreen, { signal });
  getRequiredElement("resetView").addEventListener(
    "click",
    () => {
      map.setView(Config.MAP_INITIAL_CENTER, Config.MAP_INITIAL_ZOOM, {
        animate: false,
      });
    },
    { signal },
  );
  markers.addEventListener(
    "click",
    () => {
      const hidden = map.getContainer().classList.toggle("hide-markers");
      markers.setAttribute("aria-pressed", String(!hidden));
      getRequiredElement("markerLabel").textContent = hidden
        ? "Show markers"
        : "Hide markers";
    },
    { signal },
  );
  menu.addEventListener(
    "click",
    (event) => {
      if (event.target instanceof Element && event.target.closest("button")) {
        menu.hidePopover();
      }
    },
    { signal },
  );

  const shortcuts = new Map([
    ["r", "resetView"],
    ["b", "boundariesBtn"],
    ["m", "markersBtn"],
    ["f", "fullscreenBtn"],
    ["s", "surprise"],
    ["[", "mapBack"],
    ["]", "mapForward"],
    ["p", "playYears"],
    ["c", "compareBtn"],
  ]);
  document.addEventListener(
    "keydown",
    (event) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        (event.target instanceof HTMLElement &&
          event.target.closest(
            "input:not([type=range]), select, textarea, [contenteditable]",
          )) ||
        !getRequiredElement("aboutModalOverlay").hidden ||
        document.querySelector(":popover-open")
      ) {
        return;
      }

      if (event.key === "Escape" && app.classList.contains("map-only")) {
        fallback();
        return;
      }

      if (event.key === "/") {
        event.preventDefault();

        if (app.classList.contains("map-only")) {
          fallback();
        }

        getRequiredElement("filtersBtn").click();
        getRequiredElement("titleSearch").focus();
        return;
      }

      if (mapArea.inert) {
        return;
      }

      const key = event.key.toLowerCase();
      const id = shortcuts.get(key);

      if (id) {
        event.preventDefault();
        getRequiredElement(id).click();
      } else if (key === "t") {
        getRequiredElement("todayBtn").dispatchEvent(new Event("preview"));
      }
    },
    { signal },
  );
}
