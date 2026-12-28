import { getRequiredElement } from "./dom-refs.ts";
import { el } from "./dom-builder.ts";

function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ß/g, "ss")
    .replace(/([aou])e/g, "$1");
}

export function bindStreetSuggestions(
  input: HTMLInputElement,
  data: HTMLDataListElement,
  signal: AbortSignal,
) {
  const list = getRequiredElement("streetMatches");
  let names: { name: string; key: string }[] = [];
  let previous: Element | null = null;
  let active = -1;

  function close() {
    list.hidePopover();
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  }

  function choose(value: string) {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    close();
  }

  function show() {
    close();
    const query = normalize(input.value.trim());

    if (!query || input !== document.activeElement) {
      return;
    }

    const prefix: string[] = [];
    const other: string[] = [];

    for (const { name, key } of names) {
      if (key.startsWith(query)) {
        prefix.push(name);
      } else if (key.includes(query)) {
        other.push(name);
      }
    }

    const matches = prefix.concat(other).slice(0, 8);

    if (!matches.length || matches[0] === input.value) {
      return;
    }

    list.replaceChildren(
      ...matches.map((value, index) => {
        const option = el("div", { role: "option" }, value);
        option.id = `street-${index}`;
        option.onclick = () => choose(value);
        return option;
      }),
    );
    const rect = input.getBoundingClientRect();
    const below = innerHeight - rect.bottom;
    const above = below < 190 && rect.top > below;
    Object.assign(list.style, {
      left: `${rect.left}px`,
      width: `${rect.width}px`,
      top: above ? "auto" : `${rect.bottom + 4}px`,
      bottom: above ? `${innerHeight - rect.top + 4}px` : "auto",
      maxHeight: `${Math.min(260, (above ? rect.top : below) - 12)}px`,
    });
    list.showPopover();
    input.setAttribute("aria-expanded", "true");
  }

  input.addEventListener("input", show, { signal });
  input.addEventListener("focus", show, { signal });
  input.addEventListener("blur", close, { signal });
  list.addEventListener("mousedown", (e) => e.preventDefault(), { signal });
  window.addEventListener("resize", close, { signal });
  getRequiredElement("filters").addEventListener("scroll", close, { signal });
  signal.addEventListener("abort", close, { once: true });
  input.addEventListener(
    "keydown",
    (event) => {
      if (!list.matches(":popover-open")) {
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        close();
      } else if (event.key === "Enter") {
        event.preventDefault();
        choose(list.children[Math.max(active, 0)]!.textContent);
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const n = list.children.length;
        active =
          active < 0
            ? event.key === "ArrowDown"
              ? 0
              : n - 1
            : (active + (event.key === "ArrowDown" ? 1 : -1) + n) % n;

        for (const [index, child] of [...list.children].entries()) {
          child.setAttribute("aria-selected", String(index === active));
        }

        const option = list.children[active]!;
        option.scrollIntoView({ block: "nearest" });
        input.setAttribute("aria-activedescendant", option.id);
      }
    },
    { signal },
  );

  return {
    refresh() {
      if (data.firstElementChild !== previous) {
        previous = data.firstElementChild;
        names = [...data.options].map(({ value: name }) => ({
          name,
          key: normalize(name),
        }));
        show();
      }
    },
  };
}
