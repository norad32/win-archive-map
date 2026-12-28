import { loadGlossary } from "../core/glossary-loader.ts";
import { el } from "./dom-builder.ts";
import {
  buildCustomLink,
  buildReportIssueUrl,
  buildSignatureLink,
  glossaryUrl,
} from "../core/link-builder.ts";
import { matchGroup, type PreparedArticle } from "../core/glossary.ts";
import type { Entry } from "../core/domain.ts";
import { extractFirstYear, extractYearRange } from "../core/parse.ts";
import { locationName, type LocationActions } from "./discovery.ts";
import { formatCount } from "./status.ts";

type Related = PreparedArticle & { url: string };
const PAGE_SIZE = 25;
type Navigation = {
  position: number;
  total: number;
  move: (offset: number) => void;
};
const renders = new WeakMap<HTMLElement, object>();

export function resetDetails(details: HTMLElement, placeholder: Node) {
  renders.delete(details);
  delete details.dataset.failure;
  details.replaceChildren(placeholder);
  details.scrollTop = 0;
}

export function showError(detailsEl: HTMLElement, message: string) {
  renders.delete(detailsEl);
  detailsEl.replaceChildren();
  detailsEl.append(
    el(
      "div",
      { className: "error-banner", role: "alert" },
      el("p", {}, message),
    ),
  );
}

export async function showDetails(
  detailsEl: HTMLElement,
  entries: Entry[],
  signal?: AbortSignal,
  locationId?: string,
  navigation?: Navigation,
  actions?: LocationActions,
) {
  const token = {};
  delete detailsEl.dataset.failure;
  renders.set(detailsEl, token);
  const current = () => !signal?.aborted && renders.get(detailsEl) === token;
  detailsEl.replaceChildren();

  if (!entries || entries.length === 0) {
    detailsEl.append(
      el("p", { className: "placeholder" }, "No details available."),
    );
    return;
  }

  if (navigation && locationId) {
    const heading = el("div", { className: "location-heading" }, [
      el("div", { className: "location-address" }, [
        el("h2", {}, locationName(locationId)),
        actions?.copy,
      ]),
      el(
        "span",
        {},
        `Location ${formatCount(navigation.position + 1)} of ${formatCount(navigation.total)}`,
      ),
      actions?.feedback,
    ]);
    const header = el("div", { className: "location-nav" }, heading);

    if (navigation.total > 1) {
      header.append(
        stepButton("Previous location", () => navigation.move(-1)),
        stepButton("Next location", () => navigation.move(1)),
      );
    }

    detailsEl.append(header);
  }

  const glossarySlot = el("div");
  detailsEl.append(glossarySlot);

  if (actions?.nearby) {
    detailsEl.append(actions.nearby);
  }

  const related = loadGlossary(signal)
    .then((glossary) => {
      if (!current()) {
        return;
      }

      const matches = collectGlossaryMatches(entries, glossary);

      if (matches.length) {
        const anchor = detailsEl.scrollTop
          ? glossarySlot.nextElementSibling
          : null;
        const top = anchor?.getBoundingClientRect().top ?? 0;
        const section = buildGlossarySection(matches);
        glossarySlot.append(section);

        if (anchor) {
          detailsEl.scrollTop += anchor.getBoundingClientRect().top - top;
        }
      }
    })
    .catch(() => {
      if (current()) {
        glossarySlot.append(
          el(
            "p",
            { className: "error-inline" },
            "Related glossary articles are unavailable right now.",
          ),
        );
      }
    });

  renderRecords(detailsEl, entries, locationId);
  await related;
}

function stepButton(label: string, action: () => void) {
  const button = el(
    "button",
    { "aria-label": label, title: label, className: "step" },
    el(
      "span",
      { "aria-hidden": "true" },
      label.startsWith("Previous") ? "‹" : "›",
    ),
  );
  button.addEventListener("click", action);
  return button;
}

function sortRecords(entries: Entry[], order: string) {
  if (order === "archive") {
    return entries;
  }

  const direction = order === "oldest" ? 1 : -1;
  return entries
    .map((entry) => ({ entry, year: extractFirstYear(entry.year) }))
    .sort((a, b) => {
      if (Number.isNaN(a.year) || Number.isNaN(b.year)) {
        return Number(Number.isNaN(a.year)) - Number(Number.isNaN(b.year));
      }

      return direction * (a.year - b.year);
    })
    .map(({ entry }) => entry);
}

function renderRecords(
  container: HTMLElement,
  entries: Entry[],
  locationId?: string,
) {
  const templates = new Map<string, HTMLDivElement>();
  const list = el("div", { className: "record-list" });
  const count = Math.ceil(entries.length / PAGE_SIZE);
  const sort = el("select", { "aria-label": "Sort records" }, [
    el("option", { value: "archive" }, "Archive"),
    el("option", { value: "oldest" }, "Oldest"),
    el("option", { value: "newest" }, "Newest"),
  ]);
  const page = el(
    "select",
    { "aria-label": "Record page" },
    Array.from({ length: count }, (_, i) =>
      el(
        "option",
        { value: String(i) },
        `${i * PAGE_SIZE + 1}–${Math.min(entries.length, (i + 1) * PAGE_SIZE)}`,
      ),
    ),
  );
  const back = stepButton("Previous page", () =>
    display(page.selectedIndex - 1),
  );
  const next = stepButton("Next page", () => display(page.selectedIndex + 1));
  let rows = entries;

  function display(index: number) {
    page.selectedIndex = index;
    back.disabled = index === 0;
    next.disabled = index === count - 1;
    const start = index * PAGE_SIZE;
    list.replaceChildren(...rows.slice(start, start + PAGE_SIZE).map(record));
    container.scrollTop = 0;
  }

  if (entries.length > 1) {
    const toolbar = el("div", { className: "record-tools" }, sort);

    if (count > 1) {
      toolbar.append(back, page, next);
    }

    container.append(toolbar);
  }

  container.append(list);
  page.addEventListener("change", () => display(page.selectedIndex));
  display(0);

  function record(row: Entry) {
    const block = el(
      "details",
      { className: "entry-block" },
      el("summary", {}, [
        el("span", { className: "record-date" }, row.year || "Undated"),
        el("h3", {}, row.title || "Untitled"),
      ]),
    );

    if (entries.length <= 5) {
      block.append(buildEntryBlock(templates, row, locationId));
    } else {
      block.addEventListener(
        "toggle",
        () => {
          block.append(buildEntryBlock(templates, row, locationId));
        },
        { once: true },
      );
    }

    block.open = entries.length === 1;
    return block;
  }

  sort.addEventListener("change", () => {
    rows = sortRecords(entries, sort.value);
    display(0);
  });
}

function collectGlossaryMatches(entries: Entry[], glossary: PreparedArticle[]) {
  const unique = new Map<string, Related>();

  for (const match of matchGroup(entries, glossary)) {
    const url = glossaryUrl(match.url);

    if (url && !unique.has(url)) {
      unique.set(url, { ...match, url });
    }
  }

  return [...unique.values()];
}

function hasDisplayValue(value: string | number | null | undefined) {
  return value != null && String(value).trim() !== "";
}

const metadata = [
  ["year", "Year"],
  ["street", "Street"],
  ["housenumber", "House number"],
  ["district", "District"],
  ["neighbourhood", "Neighbourhood"],
] as const;

function buildEntryBlock(
  templates: Map<string, HTMLDivElement>,
  props: Entry,
  locationId?: string,
) {
  const fields = metadata.filter(([key]) => hasDisplayValue(props[key]));
  const signatureLink = buildSignatureLink(props);
  const shape =
    (signatureLink ? "signature:" : "") + fields.map(([key]) => key).join(",");
  let template = templates.get(shape);

  if (!template) {
    template = entryTemplate(
      fields.map(([, label]) => label),
      !!signatureLink,
    );
    templates.set(shape, template);
  }

  const block = template.cloneNode(true) as HTMLDivElement;
  const rows = block.getElementsByTagName("tr");

  for (const [index, [key]] of fields.entries()) {
    const cell = rows[index]!.lastElementChild!;
    const value = String(props[key]);

    if (
      (key === "year" && !extractYearRange(value)) ||
      (key === "housenumber" && !/^\d/.test(value))
    ) {
      cell.textContent = value;
    } else {
      const button = el(
        "button",
        {
          className: "metadata-filter",
          title: `Filter by ${value}`,
          "data-filter": key,
        },
        value,
      );

      if (props.street) {
        button.dataset.street = props.street;
      }

      cell.append(button);
    }
  }

  if (signatureLink) {
    block.querySelector<HTMLAnchorElement>(".btn-primary")!.href =
      signatureLink;
  }

  block.querySelector<HTMLAnchorElement>(".btn-secondary")!.href =
    buildCustomLink(props);
  block.querySelector<HTMLAnchorElement>(".report-error-link")!.href =
    buildReportIssueUrl(props, locationId);
  return block;
}

function entryTemplate(labels: string[], hasSignature: boolean) {
  const rows = labels.map((label) =>
    el("tr", {}, [el("td", { className: "key" }, label), el("td")]),
  );

  const links = [];

  if (hasSignature) {
    links.push(
      el(
        "a",
        {
          className: "btn-primary",
          href: "",
          target: "_blank",
          rel: "noopener noreferrer",
          title: "View this exact record in the Bildarchiv Winterthur",
        },
        "View in Bildarchiv",
      ),
    );
  }

  links.push(
    el(
      "a",
      {
        className: "btn-secondary",
        href: "",
        target: "_blank",
        rel: "noopener noreferrer",
        title:
          "Search for this and similar records in the Bildarchiv Winterthur",
      },
      "Search in Bildarchiv",
    ),
    el(
      "a",
      {
        className: "report-error-link",
        href: "",
        target: "_blank",
        rel: "noopener noreferrer",
      },
      "Report incorrect metadata",
    ),
  );

  return el("div", { className: "record-body" }, [
    el("table", {}, rows),
    el("div", { className: "entry-links" }, links),
  ]);
}

function buildGlossarySection(matches: Related[]) {
  return el("details", { className: "glossary-matches related-list" }, [
    el("summary", {}, `Winterthur-Glossar (${matches.length})`),
    el(
      "ul",
      {},
      matches.map((match) =>
        el("li", {}, [
          el(
            "a",
            {
              href: match.url,
              target: "_blank",
              rel: "noopener noreferrer",
            },
            match.subtitle ? `${match.title} – ${match.subtitle}` : match.title,
          ),
          match.category ? el("span", {}, ` (${match.category})`) : null,
        ]),
      ),
    ),
  ]);
}
