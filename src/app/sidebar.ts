import { Config } from "../core/config.ts";
import { formatCount } from "../ui/status.ts";
import { getRequiredElement, type initDomRefs } from "../ui/dom-refs.ts";

export function bindSidebar(
  {
    sidebarEl,
    sidebarToggleEl,
    detailsEl,
    clearFiltersBtnEl,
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
  const viewSwitch = filtersBtn.parentElement;

  const view = (panel: "filters" | "details" | null) => {
    if (!panel && sidebarEl.contains(document.activeElement)) {
      (detailsEl.hidden ? filtersBtn : detailsBtn).focus({
        preventScroll: true,
      });
    }

    filters.hidden = panel !== "filters";
    detailsEl.hidden = panel !== "details";
    filtersBtn.setAttribute("aria-pressed", String(!filters.hidden));
    detailsBtn.setAttribute("aria-pressed", String(!detailsEl.hidden));
    sidebarEl.hidden = !panel;
    sidebarEl.inert = !panel;
    sidebarToggleEl.hidden = !mobile.matches || !panel;
    map.inert = !sidebarToggleEl.hidden;
  };

  function close() {
    if (mobile.matches) {
      const button = detailsEl.hidden ? filtersBtn : detailsBtn;
      view(null);
      button.focus({ preventScroll: true });
    }
  }

  function resetLayout() {
    view(mobile.matches ? null : detailsEl.hidden ? "filters" : "details");
  }

  resetLayout();
  mobile.addEventListener("change", resetLayout, { signal });
  filtersBtn.addEventListener("click", () => view("filters"), { signal });
  detailsBtn.addEventListener("click", () => view("details"), { signal });
  clearFiltersBtnEl?.addEventListener("click", () => view("filters"), {
    signal,
  });
  sidebarToggleEl.addEventListener("click", close, { signal });

  document.addEventListener(
    "keydown",
    (event) => {
      if (
        event.key === "Escape" &&
        !sidebarToggleEl.hidden &&
        !event.defaultPrevented &&
        !(event.target instanceof HTMLOptionElement)
      ) {
        close();
      }
    },
    { signal },
  );
  document.addEventListener(
    "click",
    ({ target }) => {
      if (
        !sidebarToggleEl.hidden &&
        target instanceof Element &&
        !sidebarEl.contains(target) &&
        !viewSwitch?.contains(target)
      ) {
        view(null);
      }
    },
    { capture: true, signal },
  );

  const openDetails = (entries?: number, locationStep = -1) => {
    count.textContent = entries ? formatCount(entries) : "";
    view("details");
    detailsEl.scrollTop = 0;
    sidebarEl.scrollTop = 0;

    const focus =
      locationStep < 0
        ? detailsBtn
        : (detailsEl.querySelectorAll<HTMLButtonElement>(
            ".location-nav button",
          )[locationStep] ?? detailsBtn);
    focus.focus({ preventScroll: true });
  };

  return { openDetails, close };
}
