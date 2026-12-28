import { Config } from "../core/config.ts";
import { getRequiredElement, type initDomRefs } from "../ui/dom-refs.ts";

export function bindSidebar(
  {
    sidebarEl,
    sidebarToggleEl,
    detailsEl,
    clearFiltersBtnEl,
    fitResultsBtnEl,
  }: ReturnType<typeof initDomRefs>,
  signal: AbortSignal,
) {
  if (!sidebarEl || !sidebarToggleEl) {
    throw new Error("Missing sidebar controls");
  }

  const mobile = window.matchMedia(
    `(max-width: ${Config.MOBILE_BREAKPOINT}px)`,
  );
  const filters = getRequiredElement("filters");
  const filtersBtn = getRequiredElement("filtersBtn");
  const detailsBtn = getRequiredElement("detailsBtn");
  const count = getRequiredElement("entryCount");
  const map = getRequiredElement("mapArea");
  const toggleLabel = sidebarToggleEl.querySelector("span");
  const toggleIcon = sidebarToggleEl.querySelector("use");

  const sidebar = (open: boolean) => {
    sidebarEl.classList.toggle("open", open);
    sidebarToggleEl.setAttribute("aria-expanded", String(open));
    map.inert = open;
    toggleIcon?.setAttribute("href", open ? "#cross" : "#filtersIcon");

    if (toggleLabel) {
      toggleLabel.textContent = open ? "Close" : "Filters";
    }
  };

  function view(details: boolean) {
    filters.hidden = details;
    detailsEl.hidden = !details;
    filtersBtn.setAttribute("aria-pressed", String(!details));
    detailsBtn.setAttribute("aria-pressed", String(details));
  }

  function close() {
    if (mobile.matches) {
      sidebar(false);
      sidebarToggleEl?.focus();
    }
  }

  sidebar(false);
  view(false);
  mobile.addEventListener("change", () => sidebar(false), { signal });
  filtersBtn.addEventListener("click", () => view(false), { signal });
  detailsBtn.addEventListener("click", () => view(true), { signal });
  clearFiltersBtnEl?.addEventListener("click", () => view(false), { signal });
  fitResultsBtnEl?.addEventListener("click", close, { signal });

  sidebarToggleEl.addEventListener(
    "click",
    () => {
      const open = !sidebarEl.classList.contains("open");

      if (open) {
        view(false);
      }

      sidebar(open);
    },
    { signal },
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && sidebarEl.classList.contains("open")) {
        close();
      }
    },
    { signal },
  );
  document.addEventListener(
    "click",
    ({ target }) => {
      if (
        sidebarEl.classList.contains("open") &&
        target instanceof Element &&
        !sidebarEl.contains(target) &&
        !sidebarToggleEl.contains(target)
      ) {
        sidebar(false);
      }
    },
    { capture: true, signal },
  );

  return function openDetails(entries?: number) {
    count.textContent = entries ? String(entries) : "";
    view(true);
    detailsEl.scrollTop = 0;
    sidebarEl.scrollTop = 0;

    if (mobile.matches) {
      sidebar(true);
    }

    detailsBtn.focus({ preventScroll: true });
  };
}
