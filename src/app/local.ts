import { createDataStore } from "../js/data/data-store.js";
import { createSearch, type Archive, type Group } from "../core/search.ts";

export function localArchive(
  store: ReturnType<typeof createDataStore>,
): Archive {
  let engine: ReturnType<typeof createSearch>;

  return {
    async load() {
      await store.load();

      if (!store.isLoaded()) {
        throw new Error("Archive unavailable");
      }

      const groups: Group[] = store.getGroups();
      engine = createSearch(groups, store.getUnlocatedEntries());
      return {
        points: groups.map(({ key, repCoord }) => ({ key, repCoord })),
        total: store.getTotalCount(),
        lastUpdated: store.getLastUpdated(),
        partial: false,
      };
    },
    async query(criteria) {
      return engine.query(criteria);
    },
    async details(index) {
      return engine.details(index);
    },
    dispose: store.abort,
  };
}
