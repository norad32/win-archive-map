import { getRequiredElement, initDomRefs } from "../ui/dom-refs.ts";
import { bindFilters } from "./filters.ts";
import { bindSidebar } from "./sidebar.ts";
import { bindShare, restoreView } from "./share.ts";
import { resetDetails, showDetails, showError } from "../ui/details-panel.ts";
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
  const placeholder = detailsEl.querySelector(".placeholder")!;
  const coverage = getRequiredElement("coverage");
  const empty = getRequiredElement("emptyResults");
  const filterCount = getRequiredElement("filterCount");
  const entryCount = getRequiredElement("entryCount");
  const { openDetails, close } = bindSidebar(refs, signal);
  const modal = initAboutModal();
  const initial = restoreView(location.hash, refs);
  const map = createMap("map", clickPin, signal, initial);
  const leaflet = map.map;
  bindShare(leaflet, map.edition, refs, signal);

  if (initial) {
    history.replaceState(
      history.state,
      "",
      location.pathname + location.search,
    );
  }

  window.addEventListener(
    "hashchange",
    () => {
      if (location.hash.startsWith("#view=")) {
        location.reload();
      }
    },
    { signal },
  );

  function error(category: FailureCategory) {
    detailsEl.dataset.failure = category;
    showError(detailsEl, "Error loading data. Please try reloading the page.");
    openDetails();
  }

  const controller = createController(archiveClient(), {
    fitToResults() {
      if (!refs.fitResultsBtnEl?.hidden) {
        close();
        map.fitToResults();
      }
    },
    ready({ lastUpdated, partial, layerFailure }) {
      updateLastUpdated(refs.lastUpdatedEl, lastUpdated);

      if (partial) {
        error(layerFailure ?? "network");
      }
    },
    async render(result) {
      if (await map.renderGroups(result)) {
        updateStats(refs.statsEl, result.matchingRecordCount, result.total);
        empty.hidden = result.matchingRecordCount !== 0;
        const unmapped = result.matchingRecordCount - result.mappedRecordCount;
        coverage.textContent = unmapped
          ? `${result.mappedRecordCount} on map · ${unmapped} without coordinates`
          : "";
      }
    },
    select(entries, locationId) {
      void showDetails(
        detailsEl,
        entries,
        signal,
        locationId,
        locationId ? map.locationNavigation(locationId) : undefined,
      ).catch(optionalError);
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

  bindFilters(
    refs,
    map.boundaryLayers,
    {
      fitToResults: controller.fitToResults,
      filter(criteria) {
        const count = [
          criteria.title,
          criteria.street,
          criteria.district,
          criteria.neighbourhood,
          criteria.houseNumberFrom || criteria.houseNumberTo,
          Number.isFinite(criteria.yearFrom) ||
            Number.isFinite(criteria.yearTo),
        ].filter(Boolean).length;
        filterCount.textContent = count ? String(count) : "";
        empty.hidden = true;

        if (count && refs.fitResultsBtnEl) {
          refs.fitResultsBtnEl.hidden = false;
        }

        if (entryCount.textContent) {
          entryCount.textContent = "";
          resetDetails(detailsEl, placeholder);
        }

        map.setSelected(null);
        controller.filter(criteria);
      },
    },
    optionalError,
    signal,
  );
  const observer = new ResizeObserver(() => leaflet.invalidateSize());
  observer.observe(leaflet.getContainer());

  function dispose() {
    if (signal.aborted) {
      return;
    }

    lifetime.abort();
    resetDetails(detailsEl, placeholder);
    entryCount.textContent = "";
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
