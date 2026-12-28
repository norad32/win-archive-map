import { getRequiredElement, initDomRefs } from "../ui/dom-refs.ts";
import { bindFilters } from "./filters.ts";
import { bindSidebar } from "./sidebar.ts";
import { bindShare, restoreView } from "./share.ts";
import { resetDetails, showDetails, showError } from "../ui/details-panel.ts";
import { createResultStatus, updateLastUpdated } from "../ui/status.ts";
import { createMap } from "./map.ts";
import { initAboutModal } from "../ui/about-modal.ts";
import { bindDiscovery } from "../ui/discovery.ts";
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
  const status = createResultStatus(refs.statsEl);
  const entryCount = getRequiredElement("entryCount");
  const { openDetails, close } = bindSidebar(refs, signal);
  const modal = initAboutModal();
  const initial = restoreView(location.hash, refs);
  const map = createMap("map", clickPin, signal, initial);
  const leaflet = map.map;
  const discovery = bindDiscovery(map.visit, signal);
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
        status.show(result);
        discovery.results(result.pins);
      }
    },
    select(entries, locationId) {
      const locationStep = [
        ...detailsEl.querySelectorAll(".location-nav button"),
      ].findIndex((button) => button === document.activeElement);
      void showDetails(
        detailsEl,
        entries,
        signal,
        locationId,
        locationId ? map.locationNavigation(locationId) : undefined,
      ).catch(optionalError);
      const actions = locationId && discovery.actions(locationId);

      if (actions) {
        detailsEl.querySelector(".location-nav")?.after(actions);
      }

      openDetails(entries.length, locationStep);
    },
    error,
  });

  function clickPin(pin: Pin) {
    if (getRequiredElement("app").classList.contains("map-only")) {
      getRequiredElement("fullscreenBtn").click();
    }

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
        const count = status.pending(criteria);
        discovery.results([]);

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
