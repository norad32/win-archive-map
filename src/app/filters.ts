import { loadStreets, type StreetsData } from "../core/streets.ts";
import type { initDomRefs } from "../ui/dom-refs.ts";
import type { Criteria } from "../core/domain.ts";
import type { createMap } from "./map.ts";
import { readFilterFormValues } from "../ui/form.ts";
import { loadBoundaryData } from "../core/boundary.ts";
import {
  populateDistrictOptions,
  populateStreetOptions,
} from "../ui/districts.ts";
import { updateNeighbourhoodOptions } from "../ui/neighbourhood-select.ts";

export function bindFilters(
  refs: ReturnType<typeof initDomRefs>,
  map: ReturnType<typeof createMap>,
  filter: (criteria: Criteria) => void,
  optionalError: (reason: unknown) => void,
  signal: AbortSignal,
) {
  const { districtSelectEl: district, neighbourhoodSelectEl: neighbourhood } =
    refs;

  if (!refs.clearFiltersBtnEl || !refs.fitResultsBtnEl) {
    throw new Error("Missing filter controls");
  }

  let streets: StreetsData | undefined;

  function apply() {
    filter(readFilterFormValues(refs));
  }

  let streetScope: string | undefined;

  function refreshStreetOptionsAndBoundaries() {
    const scope = JSON.stringify([district.value, neighbourhood.value]);

    if (streets && scope !== streetScope) {
      streetScope = scope;
      populateStreetOptions(
        refs.streetOptionsEl,
        streets,
        district.value,
        neighbourhood.value,
      );
    }

    map.boundaryLayers.render(district.value, neighbourhood.value);
  }

  function refreshNeighbourhoodOptions() {
    updateNeighbourhoodOptions(
      neighbourhood,
      map.boundaryLayers.getDistrictToNeighbourhoods(),
      district.value,
    );
    refreshStreetOptionsAndBoundaries();
  }

  void loadStreets(signal)
    .then((data) => {
      if (signal.aborted) {
        return;
      }

      streets = data;
      populateDistrictOptions(district, streets);
      refreshStreetOptionsAndBoundaries();
    })
    .catch(optionalError);

  void loadBoundaryData(signal, (data) => {
    if (signal.aborted) {
      return;
    }

    map.boundaryLayers.setData(data);
    refreshNeighbourhoodOptions();
  })
    .then((data) => {
      if (data.errors.length) {
        optionalError(data.errors[0]);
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
      refreshNeighbourhoodOptions();
      apply();
    },
    { signal },
  );
  neighbourhood.addEventListener(
    "change",
    () => {
      refreshStreetOptionsAndBoundaries();
      apply();
    },
    { signal },
  );
  refs.clearFiltersBtnEl.addEventListener(
    "click",
    () => {
      const districtChanged = district.value !== "";

      for (const field of [
        ...fields,
        refs.streetInputEl,
        district,
        neighbourhood,
      ]) {
        field.value = "";
      }

      if (districtChanged) {
        refreshNeighbourhoodOptions();
      } else {
        refreshStreetOptionsAndBoundaries();
      }

      apply();
    },
    { signal },
  );
  refs.fitResultsBtnEl.addEventListener("click", map.fitToResults, { signal });
  apply();
}
