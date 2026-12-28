import { buildSearch } from "../src/core/search.ts";
import type { Entry, Group } from "../src/core/domain.ts";

export function createSearch(groups: Group[], unplaced: Entry[]) {
  const builder = buildSearch(groups, unplaced);
  let step = builder.next();

  while (!step.done) {
    step = builder.next();
  }

  return step.value;
}
