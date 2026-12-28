import { getRequiredElement } from "./dom-refs.ts";

export function initAboutModal() {
  const aboutBtnEl = getRequiredElement("aboutBtn");
  const aboutModalOverlayEl = getRequiredElement("aboutModalOverlay");
  const aboutModalEl = getRequiredElement("aboutModal");
  const aboutModalCloseEl = getRequiredElement("aboutModalClose");
  let previousFocus: HTMLElement | null = null;

  function handleTabKey(e: KeyboardEvent) {
    if (e.key !== "Tab") {
      return;
    }

    const focusable = getModalFocusableElements(aboutModalEl);

    const first = focusable[0];
    const last = focusable.at(-1);

    if (!first || !last) {
      return;
    }

    const current = document.activeElement;

    if (e.shiftKey && current === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && current === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function handleEscapeKey(e: KeyboardEvent) {
    if (e.key === "Escape" && !aboutModalOverlayEl.hidden) {
      close();
    }
  }

  function handleBackdropClick(e: MouseEvent) {
    if (e.target === aboutModalOverlayEl) {
      close();
    }
  }

  function open() {
    previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    aboutModalOverlayEl.hidden = false;
    aboutModalCloseEl.focus();

    document.addEventListener("keydown", handleTabKey);
    document.addEventListener("keydown", handleEscapeKey);
  }

  function close() {
    aboutModalOverlayEl.hidden = true;

    document.removeEventListener("keydown", handleTabKey);
    document.removeEventListener("keydown", handleEscapeKey);

    previousFocus?.focus();
  }

  function destroy() {
    close();
    aboutBtnEl.removeEventListener("click", open);
    aboutModalCloseEl.removeEventListener("click", close);
    aboutModalOverlayEl.removeEventListener("click", handleBackdropClick);
  }

  aboutBtnEl.addEventListener("click", open);
  aboutModalCloseEl.addEventListener("click", close);
  aboutModalOverlayEl.addEventListener("click", handleBackdropClick);

  return { open, close, destroy };
}

function getModalFocusableElements(modalEl: HTMLElement) {
  return Array.from(
    modalEl.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
    ),
  );
}
