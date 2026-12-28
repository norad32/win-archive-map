import type { Map as LeafletMap } from "leaflet";
import { Config } from "../core/config.ts";
import { initDomRefs } from "../js/dom/dom-refs.js";
import { loadBoundaryData } from "../js/data/boundary.js";
import {
  populateDistrictOptions,
  loadStreets,
  populateStreetOptions,
} from "../js/data/districts.js";
import { updateNeighbourhoodOptions } from "../js/ui/neighbourhood-select.js";
import { showDetails, showError } from "../js/ui/details-panel.js";
import { updateStats, updateLastUpdated } from "../js/ui/status.js";
import { createMap } from "./map.ts";
import { initAboutModal } from "../js/ui/about-modal.js";
import { readFilterFormValues } from "../js/ui/form.js";
import type { Pin } from "../core/search.ts";
import { createController } from "./controller.ts";
import { archiveClient } from "./client.ts";

type Form = {
  [K in keyof ReturnType<typeof initDomRefs>]: K extends `${string}SelectEl`
    ? HTMLSelectElement
    : K extends
          | "titleSearchEl"
          | "yearFromEl"
          | "yearToEl"
          | "streetInputEl"
          | "streetFromEl"
          | "streetToEl"
      ? HTMLInputElement
      : HTMLElement;
};

export function mount() {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const refs = initDomRefs() as Form;
  const {
    sidebarEl,
    sidebarToggleEl,
    detailsEl,
    districtSelectEl: district,
    neighbourhoodSelectEl: area,
  } = refs;
  const mobile = window.matchMedia(
    `(max-width: ${Config.MOBILE_BREAKPOINT}px)`,
  );
  const modal = initAboutModal();
  let streets: Awaited<ReturnType<typeof loadStreets>> | undefined;
  const map = createMap("map", clickPin, signal);
  const leaflet: LeafletMap = map.map;

  function error() {
    showError(detailsEl, "Error loading data. Please try reloading the page.");
  }

  const controller = createController(archiveClient(), {
    ready({ lastUpdated, partial }) {
      updateLastUpdated(refs.lastUpdatedEl, lastUpdated);

      if (partial) {
        error();
      }
    },
    async render(pins, shown, total, complete) {
      if (await map.renderGroups(pins, complete)) {
        updateStats(refs.statsEl, shown, total);
      }
    },
    select: (entries) =>
      void showDetails(detailsEl, entries, signal).catch(optionalError),
    error,
  });

  function sidebar(open: boolean) {
    sidebarEl.classList.toggle("open", open);
    sidebarToggleEl.setAttribute("aria-expanded", String(open));
  }

  function clickPin(pin: Pin) {
    map.setSelected(pin.key);
    void controller.select(pin.index);

    if (mobile.matches) {
      sidebar(true);
    }
  }

  function apply() {
    controller.filter(readFilterFormValues(refs));
  }

  let streetScope: string | undefined;

  function options() {
    const scope = JSON.stringify([district.value, area.value]);

    if (streets && scope !== streetScope) {
      streetScope = scope;
      populateStreetOptions(
        refs.streetOptionsEl,
        streets,
        district.value,
        area.value,
      );
    }

    map.boundaryLayers.render(district.value, area.value);
  }

  function areas() {
    updateNeighbourhoodOptions(
      area,
      map.boundaryLayers.getDistrictToNeighbourhoods(),
      district.value,
    );
    options();
  }

  function optionalError() {
    if (!signal.aborted && !detailsEl.querySelector(".entry-block")) {
      error();
    }
  }

  void loadStreets(signal)
    .then((data) => {
      if (signal.aborted) {
        return;
      }

      streets = data;
      populateDistrictOptions(district, streets);
      options();
    })
    .catch(optionalError);

  void loadBoundaryData(signal, (data: unknown) => {
    if (signal.aborted) {
      return;
    }

    map.boundaryLayers.setData(data);
    areas();
  })
    .then((data) => {
      if (data.errors.length) {
        optionalError();
      }
    })
    .catch(optionalError);

  const fields = [
    refs.titleSearchEl,
    refs.yearFromEl,
    refs.yearToEl,
    refs.streetFromEl,
    refs.streetToEl,
  ];

  for (const field of fields) {
    field.addEventListener("input", apply, { signal });
  }

  refs.streetInputEl.addEventListener("change", apply, { signal });
  district.addEventListener(
    "change",
    () => {
      refs.streetInputEl.value = "";
      areas();
      apply();
    },
    { signal },
  );
  area.addEventListener(
    "change",
    () => {
      options();
      apply();
    },
    { signal },
  );
  refs.clearFiltersBtnEl.addEventListener(
    "click",
    () => {
      const districtChanged = district.value !== "";

      for (const field of [...fields, refs.streetInputEl, district, area]) {
        field.value = "";
      }

      if (districtChanged) {
        areas();
      } else {
        options();
      }

      apply();
    },
    { signal },
  );
  refs.fitResultsBtnEl.addEventListener("click", map.fitToResults, { signal });
  sidebarToggleEl.addEventListener(
    "click",
    () => sidebar(!sidebarEl.classList.contains("open")),
    { signal },
  );
  document.addEventListener(
    "click",
    ({ target }) => {
      if (
        mobile.matches &&
        target instanceof Element &&
        !sidebarEl.contains(target) &&
        !sidebarToggleEl.contains(target) &&
        !target.closest(".leaflet-marker-icon")
      ) {
        sidebar(false);
      }
    },
    { capture: true, signal },
  );

  const observer = new ResizeObserver(() => leaflet.invalidateSize());
  observer.observe(leaflet.getContainer());

  function dispose() {
    if (signal.aborted) {
      return;
    }

    lifetime.abort();
    observer.disconnect();
    controller.dispose();
    modal?.destroy();
    leaflet.remove();
  }

  window.addEventListener(
    "pagehide",
    (event) => {
      if (!event.persisted) {
        dispose();
      }
    },
    { signal },
  );
  apply();
  void controller.load();
  return dispose;
}

export const dispose = mount();
