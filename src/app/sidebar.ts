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
    const collapsed = mobile.matches && !open;

    if (collapsed && sidebarEl.contains(document.activeElement)) {
      sidebarToggleEl.focus({ preventScroll: true });
    }

    sidebarEl.inert = collapsed;
    sidebarEl.classList.toggle("open", open);
    sidebarToggleEl.setAttribute("aria-expanded", String(!collapsed));
  };

  sidebar(sidebarEl.classList.contains("open"));
  mobile.addEventListener("change", () => sidebar(false), { signal });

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
