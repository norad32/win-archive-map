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

type Related = PreparedArticle & { url: string };
const FIRST_DETAIL_BATCH = 5;
const DETAIL_BATCH = 20;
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

  const related = loadGlossary(signal)
    .then((glossary) => {
      if (!current()) {
        return;
      }

      const matches = collectGlossaryMatches(entries, glossary);

      if (matches.length) {
        const first = detailsEl.scrollTop ? detailsEl.firstElementChild : null;
        const top = first?.getBoundingClientRect().top ?? 0;
        const section = buildGlossarySection(matches);
        detailsEl.prepend(section);

        if (first) {
          detailsEl.scrollTop += first.getBoundingClientRect().top - top;
        }
      }
    })
    .catch(() => {
      if (current()) {
        detailsEl.prepend(
          el(
            "p",
            { className: "error-inline" },
            "Related glossary articles are unavailable right now.",
          ),
        );
      }
    });

  const templates = new Map<string, HTMLDivElement>();
  let index = 0;

  while (index < entries.length && current()) {
    const immediate = index < 2 * FIRST_DETAIL_BATCH;
    const end = Math.min(
      index + (immediate ? FIRST_DETAIL_BATCH : DETAIL_BATCH),
      entries.length,
    );
    const fragment = immediate
      ? document.createDocumentFragment()
      : el("div", {
          className:
            end - index === DETAIL_BATCH
              ? "entry-batch entry-batch--full"
              : "entry-batch",
        });

    for (const row of entries.slice(index, end)) {
      if (index) {
        fragment.append(el("hr", { className: "entry-separator" }));
      }

      fragment.append(buildEntryBlock(templates, row, locationId));
      index++;
    }

    detailsEl.append(fragment);

    if (index < entries.length) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  await related;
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
  block.querySelector("h3")!.textContent = props.title || "Untitled";
  const rows = block.getElementsByTagName("tr");

  for (const [index, [key]] of fields.entries()) {
    rows[index]!.lastElementChild!.textContent = String(props[key]);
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

  return el("div", { className: "entry-block" }, [
    el("h3"),
    el("table", {}, rows),
    el("div", { className: "entry-links" }, links),
  ]);
}

function buildGlossarySection(matches: Related[]) {
  return el("details", { className: "glossary-matches" }, [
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
          match.category
            ? el(
                "span",
                { className: "glossary-category" },
                ` (${match.category})`,
              )
            : null,
        ]),
      ),
    ),
  ]);
}
