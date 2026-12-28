import { Config } from "../core/config.ts";
import type { initDomRefs } from "../ui/dom-refs.ts";

export function bindSidebar(
  { sidebarEl, sidebarToggleEl }: ReturnType<typeof initDomRefs>,
  signal: AbortSignal,
) {
  if (!sidebarEl || !sidebarToggleEl) {
    throw new Error("Missing sidebar controls");
  }

  const mobile = window.matchMedia(
    `(max-width: ${Config.MOBILE_BREAKPOINT}px)`,
  );

  const sidebar = (open: boolean) => {
    sidebarEl.classList.toggle("open", open);
    sidebarToggleEl.setAttribute("aria-expanded", String(open));
  };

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

  return function openOnMobile() {
    if (mobile.matches) {
      sidebar(true);
    }
  };
}
