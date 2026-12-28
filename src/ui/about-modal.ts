import { control, getRequiredElement } from "./dom-refs.ts";

export function initAboutModal(signal: AbortSignal) {
  function bind(trigger: string, id: string) {
    const opener = getRequiredElement(trigger);
    const dialog = control(id, "dialog");
    const close = () => dialog.close();

    opener.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        opener.focus({ preventScroll: true });
        dialog.showModal();
        dialog.scrollTop = 0;
      },
      { signal },
    );
    getRequiredElement(`${id}Close`).addEventListener("click", close, {
      signal,
    });
    dialog.addEventListener(
      "click",
      (event) => {
        if (event.target === dialog) {
          close();
        }
      },
      { signal },
    );
    signal.addEventListener("abort", close, { once: true });
  }

  bind("privacyLink", "privacyModal");
  bind("aboutBtn", "aboutModal");
}
