import { initDomRefs } from "../ui/dom-refs.ts";
import { bindFilters } from "./filters.ts";
import { bindSidebar } from "./sidebar.ts";
import { showDetails, showError } from "../ui/details-panel.ts";
import { updateStats, updateLastUpdated } from "../ui/status.ts";
import { createMap } from "./map.ts";
import { initAboutModal } from "../ui/about-modal.ts";
import type { Pin } from "../core/domain.ts";
import { createController } from "./controller.ts";
import { archiveClient } from "./client.ts";
import { categorize, type FailureCategory } from "../core/failure.ts";

export function mount() {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const refs = initDomRefs();
  const { detailsEl } = refs;
  const openDetails = bindSidebar(refs, signal);
  const modal = initAboutModal();
  const map = createMap("map", clickPin, signal);
  const leaflet = map.map;

  function error(category: FailureCategory) {
    detailsEl.dataset.failure = category;
    showError(detailsEl, "Error loading data. Please try reloading the page.");
    openDetails();
  }

  const controller = createController(archiveClient(), {
    fitToResults: map.fitToResults,
    ready({ lastUpdated, partial, layerFailure }) {
      updateLastUpdated(refs.lastUpdatedEl, lastUpdated);

      if (partial) {
        error(layerFailure ?? "network");
      }
    },
    async render(result) {
      if (await map.renderGroups(result)) {
        updateStats(refs.statsEl, result.matchingRecordCount, result.total);
      }
    },
    select(entries, locationId) {
      void showDetails(detailsEl, entries, signal, locationId).catch(
        optionalError,
      );
      openDetails(entries.length);
    },
    error,
  });

  function clickPin(pin: Pin) {
    map.setSelected(pin.key);
    void controller.select(pin.index);
  }

  function optionalError(reason: unknown) {
    if (!signal.aborted && !detailsEl.querySelector(".entry-block")) {
      error(categorize(reason, "rendering"));
    }
  }

  bindFilters(refs, map.boundaryLayers, controller, optionalError, signal);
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
  void controller.load();
  return dispose;
}

export const dispose = mount();
