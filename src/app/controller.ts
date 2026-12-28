import type { Archive, Catalog, Criteria, Entry, Pin } from "../core/search.ts";
import { isUnfiltered } from "../core/search.ts";

type View = {
  ready: (catalog: Catalog) => void;
  render: (
    pins: Pin[],
    shown: number,
    total: number,
    complete: boolean,
  ) => Promise<void>;
  select: (entries: Entry[], locationId?: string) => void;
  error: () => void;
};

export function createController(archive: Archive, view: View) {
  let catalog: Catalog | undefined;
  let criteria: Criteria = {};
  let revision = 0;
  let selection = 0;
  let disposed = false;
  let timer: number | undefined;

  async function query(version: number) {
    if (!catalog || disposed) {
      return;
    }

    try {
      const { counts, shown } = await archive.query(criteria);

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
      await view.render(pins, shown, catalog.total, isUnfiltered(criteria));
    } catch {
      if (!disposed && revision === version) {
        view.error();
      }
    }
  }

  async function load() {
    try {
      catalog = await archive.load();

      if (!disposed) {
        view.ready(catalog);
        await query(revision);
      }
    } catch {
      if (!disposed) {
        view.error();
      }
    }
  }

  function filter(values: Criteria) {
    criteria = values;
    revision++;
    const version = revision;
    clearTimeout(timer);

    if (catalog && !disposed) {
      timer = window.setTimeout(() => query(version), 25);
    }
  }

  async function select(index: number) {
    selection++;
    const id = selection;
    const version = revision;

    try {
      const entries = await archive.details(index);

      if (!disposed && selection === id && revision === version) {
        view.select(entries, catalog?.points[index]?.key);
      }
    } catch {
      if (!disposed && selection === id) {
        view.error();
      }
    }
  }

  function dispose() {
    disposed = true;
    clearTimeout(timer);
    archive.dispose();
  }

  return { load, filter, select, dispose };
}
