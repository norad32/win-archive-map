import { el } from "../ui/dom-builder.ts";
import { mapPadding } from "./padding.ts";

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotAllowedError") {
      return false;
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();

  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}

export function coordinates(map: L.Map, signal: AbortSignal) {
  let timer: number | undefined;
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  map.on("contextmenu", ({ latlng, originalEvent }: L.LeafletMouseEvent) => {
    originalEvent.preventDefault();
    const text = `${latlng.lat.toFixed(6)}, ${latlng.lng.toFixed(6)}`;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "coord-popup-copy btn-secondary";
    button.textContent = "Copy";

    button.onclick = async () => {
      const copied = await copyText(text);

      if (signal.aborted || !button.isConnected) {
        return;
      }

      button.textContent = copied ? "Copied!" : "Copy failed";
      button.disabled = true;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        button.textContent = "Copy";
        button.disabled = false;
      }, 1500);
    };

    const content = el("div", { className: "coord-popup-body" }, [
      el("code", { className: "coord-popup-text" }, [text]),
      button,
    ]);
    const padding = mapPadding(map);

    L.popup({
      className: "coord-popup",
      closeButton: false,
      maxWidth: Math.min(300, map.getSize().x - 44),
      autoPanPaddingTopLeft: [10, padding.top],
      autoPanPaddingBottomRight: [10, padding.bottom],
    })
      .setLatLng(latlng)
      .setContent(content)
      .openOn(map);
  });
}
