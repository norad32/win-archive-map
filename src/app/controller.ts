import type { Archive, Catalog, Criteria, Entry, Pin } from "../core/domain.ts";
import { isUnfiltered } from "../core/search.ts";
import { categorize, type FailureCategory } from "../core/failure.ts";

const FILTER_DEBOUNCE_MS = 25;

type View = {
  ready: (catalog: Catalog) => void;
  render: (result: {
    pins: Pin[];
    matchingRecordCount: number;
    mappedRecordCount: number;
    decades: Map<number, number>;
    total: number;
    isUnfiltered: boolean;
    signal: AbortSignal;
  }) => Promise<void>;
  fitToResults: () => void;
  select: (entries: Entry[], locationId?: string) => void;
  error: (category: FailureCategory) => void;
};

export function createController(archive: Archive, view: View) {
  let catalog: Catalog | undefined;
  let criteria: Criteria = {};
  let revision = 0;
  let renderedRevision = -1;
  let fitRequested = false;
  let selection = 0;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rendering: AbortController | undefined;

  async function query(version: number) {
    if (!catalog || disposed) {
      return;
    }

    let stage: FailureCategory = "search";

    try {
      const { counts, matchingRecordCount, mappedRecordCount, decades } =
        await archive.query(criteria);

      if (disposed || version !== revision) {
        return;
      }

      const pins: Pin[] = [];
      const { points } = catalog;
      counts.forEach((count, index) => {
        const point = points[index];

        if (count && point) {
          pins.push({ ...point, index, count });
        }
      });
      stage = "rendering";
      rendering = new AbortController();
      await view.render({
        pins,
        matchingRecordCount,
        mappedRecordCount,
        decades,
        total: catalog.total,
        isUnfiltered: isUnfiltered(criteria),
        signal: rendering.signal,
      });

      if (!disposed && version === revision) {
        renderedRevision = version;

        if (fitRequested) {
          fitRequested = false;
          view.fitToResults();
        }
      }
    } catch (error) {
      if (!disposed && revision === version) {
        fitRequested = false;
        view.error(categorize(error, stage));
      }
    }
  }

  function fitToResults() {
    if (disposed) {
      return;
    }

    if (renderedRevision === revision) {
      view.fitToResults();
    } else {
      fitRequested = true;
    }
  }

  async function load() {
    try {
      catalog = await archive.load();

      if (!disposed) {
        view.ready(catalog);
        await query(revision);
      }
    } catch (error) {
      if (!disposed) {
        view.error(categorize(error, catalog ? "rendering" : "network"));
      }
    }
  }

  function filter(values: Criteria) {
    criteria = values;
    revision++;
    rendering?.abort();
    const version = revision;
    clearTimeout(timer);

    if (catalog && !disposed) {
      timer = setTimeout(() => query(version), FILTER_DEBOUNCE_MS);
    }
  }

  async function select(index: number) {
    if (disposed || (catalog && renderedRevision !== revision)) {
      return;
    }

    selection++;
    const id = selection;
    const version = revision;

    try {
      const entries = await archive.details(index);

      if (!disposed && selection === id && revision === version) {
        view.select(entries, catalog?.points[index]?.key);
      }
    } catch (error) {
      if (!disposed && selection === id && revision === version) {
        view.error(categorize(error, "rendering"));
      }
    }
  }

  function dispose() {
    disposed = true;
    rendering?.abort();
    clearTimeout(timer);
    archive.dispose();
  }

  return { load, filter, fitToResults, select, dispose };
}
