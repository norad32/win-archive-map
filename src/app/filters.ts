import { loadStreets } from "../core/streets.ts";
import { extractYearRange } from "../core/parse.ts";
import { getRequiredElement, type initDomRefs } from "../ui/dom-refs.ts";
import { bindStreetSuggestions } from "../ui/street-suggestions.ts";
import { el } from "../ui/dom-builder.ts";
import type { createController } from "./controller.ts";
import type { createMap } from "./map.ts";
import { readFilterFormValues } from "../ui/form.ts";
import { loadBoundaryData } from "../core/boundary.ts";
import {
  populateDistrictOptions,
  createStreetOptions,
} from "../ui/districts.ts";
import { updateNeighbourhoodOptions } from "../ui/neighbourhood-select.ts";

export function bindFilters(
  refs: ReturnType<typeof initDomRefs>,
  boundaryLayers: ReturnType<typeof createMap>["boundaryLayers"],
  controller: Pick<
    ReturnType<typeof createController>,
    "filter" | "fitToResults"
  >,
  optionalError: (reason: unknown) => void,
  signal: AbortSignal,
) {
  const { districtSelectEl: district, neighbourhoodSelectEl: neighbourhood } =
    refs;

  if (!refs.clearFiltersBtnEl || !refs.fitResultsBtnEl) {
    throw new Error("Missing filter controls");
  }

  let updateStreets: ReturnType<typeof createStreetOptions> | undefined;
  const chart = getRequiredElement("yearChart");
  const clearButtons = new Map<
    HTMLInputElement | HTMLSelectElement,
    HTMLButtonElement
  >();
  const suggestions = bindStreetSuggestions(
    refs.streetInputEl,
    refs.streetOptionsEl,
    signal,
  );

  function apply() {
    for (const [field, button] of clearButtons) {
      button.hidden = !field.value;
    }

    controller.filter(readFilterFormValues(refs));
  }

  function refreshStreetOptionsAndBoundaries() {
    updateStreets?.(district.value, neighbourhood.value);
    suggestions.refresh();
    boundaryLayers.render(district.value, neighbourhood.value);
  }

  function refreshNeighbourhoodOptions() {
    updateNeighbourhoodOptions(
      neighbourhood,
      boundaryLayers.getDistrictToNeighbourhoods(),
      district.value,
    );
    refreshStreetOptionsAndBoundaries();
  }

  void loadStreets(signal)
    .then((data) => {
      if (signal.aborted) {
        return;
      }

      updateStreets = createStreetOptions(refs.streetOptionsEl, data);
      const previous = district.value;
      populateDistrictOptions(district, data);

      if (previous !== district.value) {
        refreshNeighbourhoodOptions();
        apply();
      } else {
        refreshStreetOptionsAndBoundaries();
      }
    })
    .catch(optionalError);

  void loadBoundaryData(signal, (data) => {
    if (signal.aborted) {
      return;
    }

    boundaryLayers.setData(data);

    if (!data.neighbourhoodFeatures.length && neighbourhood.value) {
      refreshStreetOptionsAndBoundaries();
      return;
    }

    const previous = neighbourhood.value;
    refreshNeighbourhoodOptions();

    if (previous !== neighbourhood.value) {
      apply();
    }
  })
    .then((data) => {
      if (data.errors.length) {
        optionalError(data.errors[0]);
      }
    })
    .catch(optionalError);

  const fields = [
    refs.titleSearchEl,
    refs.streetInputEl,
    refs.yearFromEl,
    refs.yearToEl,
    refs.streetFromEl,
    refs.streetToEl,
  ];

  for (const field of [...fields, district, neighbourhood]) {
    const name =
      field.labels?.[0]?.textContent ??
      field.getAttribute("aria-label") ??
      field.id;
    const button = el(
      "button",
      { className: "clear-one", "aria-label": `Clear ${name}` },
      "×",
    );
    const parent = field.parentElement!;

    if (parent.classList.contains("number-input")) {
      const wrap = el("div", { className: "number-field" });
      field.replaceWith(wrap);
      wrap.append(field);
      signal.addEventListener("abort", () => wrap.replaceWith(field), {
        once: true,
      });
    }

    field.after(button);
    clearButtons.set(field, button);

    button.onclick = () => {
      field.value = "";

      if (field === district) {
        refreshNeighbourhoodOptions();
      } else if (field === neighbourhood) {
        refreshStreetOptionsAndBoundaries();
      }

      apply();
      field.focus();
    };

    signal.addEventListener("abort", () => button.remove(), { once: true });
  }

  chart.addEventListener(
    "click",
    ({ target }) => {
      if (target instanceof Element) {
        const range =
          target.closest<HTMLElement>("[data-years]")?.dataset.years;

        if (range) {
          const [from, to] = range.split("-");
          refs.yearFromEl.value = from ?? "";
          refs.yearToEl.value = to ?? "";
          chart.hidePopover();
          apply();
        }
      }
    },
    { signal },
  );

  for (const field of fields) {
    field.addEventListener("input", apply, { signal });
  }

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

      for (const field of [...fields, district, neighbourhood]) {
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
  refs.fitResultsBtnEl.addEventListener("click", controller.fitToResults, {
    signal,
  });
  refs.detailsEl.addEventListener(
    "click",
    ({ target }) => {
      if (!(target instanceof HTMLButtonElement) || !target.dataset.filter) {
        return;
      }

      const value = target.textContent;

      switch (target.dataset.filter) {
        case "year": {
          const range = extractYearRange(value);

          if (!range) {
            return;
          }

          refs.yearFromEl.value = String(range.start);
          refs.yearToEl.value = String(range.end);
          break;
        }

        case "district":
          district.value = value;
          neighbourhood.value = "";
          refreshNeighbourhoodOptions();
          break;
        case "neighbourhood":
          neighbourhood.value = value;
          refreshStreetOptionsAndBoundaries();
          break;

        default: {
          refs.streetInputEl.value =
            target.dataset.street?.split("/")[0]?.trim() ?? "";
          const numbers =
            target.dataset.filter === "housenumber"
              ? value.match(/\d+/g)
              : null;
          refs.streetFromEl.value = numbers?.[0] ?? "";
          refs.streetToEl.value =
            numbers && numbers.length > 1 ? numbers.at(-1)! : "";
          break;
        }
      }

      const filters = getRequiredElement("filtersBtn");
      filters.click();
      filters.focus();
      apply();
    },
    { signal },
  );
  apply();
}
