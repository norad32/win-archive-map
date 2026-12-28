import type { Map as LeafletMap } from "leaflet";
import { Config } from "../core/config.ts";
import { initDomRefs } from "../ui/dom-refs.ts";
import { loadBoundaryData } from "../core/boundary.ts";
import {
  populateDistrictOptions,
  loadStreets,
  populateStreetOptions,
} from "../ui/districts.ts";
import { updateNeighbourhoodOptions } from "../ui/neighbourhood-select.ts";
import { showDetails, showError } from "../ui/details-panel.ts";
import { updateStats, updateLastUpdated } from "../ui/status.ts";
import { createMap } from "./map.ts";
import { initAboutModal } from "../ui/about-modal.ts";
import { readFilterFormValues } from "../ui/form.ts";
import type { Pin } from "../core/search.ts";
import { createController } from "./controller.ts";
import { archiveClient } from "./client.ts";

export function mount() {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const refs = initDomRefs();
  const {
    sidebarEl,
    sidebarToggleEl,
    detailsEl,
    districtSelectEl: district,
    neighbourhoodSelectEl: area,
  } = refs;

  if (
    !sidebarEl ||
    !sidebarToggleEl ||
    !refs.clearFiltersBtnEl ||
    !refs.fitResultsBtnEl
  ) {
    throw new Error("Missing sidebar controls");
  }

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
    select: (entries, locationId) =>
      void showDetails(detailsEl, entries, signal, locationId).catch(
        optionalError,
      ),
    error,
  });

  const sidebar = (open: boolean) => {
    sidebarEl.classList.toggle("open", open);
    sidebarToggleEl.setAttribute("aria-expanded", String(open));
  };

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

  void loadBoundaryData(signal, (data) => {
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
    modal.destroy();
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
