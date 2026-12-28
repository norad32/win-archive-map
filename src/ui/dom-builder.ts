type Child = Node | string | number | null | undefined | false;
type Props = {
  className?: string;
  dataset?: Record<string, string>;
  onClick?: EventListener;
  value?: string;
  href?: string;
  target?: string;
  rel?: string;
  title?: string | null;
  type?: string;
  role?: string;
  [key: `aria-${string}` | `data-${string}`]: string;
};

export function el<T extends keyof HTMLElementTagNameMap>(
  tag: T,
  props: Props = {},
  children: Child | Child[] = [],
) {
  const node = document.createElement(tag);

  for (const [key, value] of Object.entries(props)) {
    if (value == null) {
      continue;
    }

    if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === "className" && typeof value === "string") {
      node.className = value;
    } else if (key === "dataset") {
      Object.assign(node.dataset, value);
    } else if (
      typeof value === "string" &&
      (["value", "href", "target", "rel", "title", "type", "role"].includes(
        key,
      ) ||
        /^(aria|data)-/.test(key))
    ) {
      node.setAttribute(key, value);
    } else {
      throw new TypeError("Unsupported element property");
    }
  }

  appendChildren(node, children);
  return node;
}

function appendChildren(node: HTMLElement, children: Child | Child[]) {
  const list = Array.isArray(children) ? children : [children];

  for (const child of list) {
    if (child == null || child === false) {
      continue;
    }

    node.append(
      child instanceof Node ? child : document.createTextNode(String(child)),
    );
  }
}

export function setChildren(node: HTMLElement, children: Child[]) {
  node.replaceChildren();
  appendChildren(node, children);
}

function option(text: string, value = text, selected = false) {
  return new Option(text, value, false, selected);
}

export function populateSelect(
  selectEl: HTMLSelectElement,
  items: string[],
  opts: { allLabel?: string; allValue?: string; selected?: string } = {},
) {
  const { allLabel = "All", allValue = "", selected } = opts;
  const options = [
    option(allLabel, allValue, selected === allValue),
    ...items.map((item) => option(item, item, item === selected)),
  ];
  selectEl.replaceChildren(...options);
}
