import type { initDomRefs } from "./dom-refs.ts";
import type { Criteria } from "../core/search.ts";

type Fields = {
  [
    K in keyof ReturnType<typeof initDomRefs> as ReturnType<
      typeof initDomRefs
    >[K] extends HTMLInputElement | HTMLSelectElement
      ? K
      : never
  ]: { value: string };
};

function year(raw: string, fallback: number) {
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export function readFilterFormValues(refs: Fields): Criteria {
  return {
    yearFrom: year(refs.yearFromEl.value, -Infinity),
    yearTo: year(refs.yearToEl.value, Infinity),
    street: refs.streetInputEl.value.trim(),
    houseNumberFrom: refs.streetFromEl.value.trim(),
    houseNumberTo: refs.streetToEl.value.trim(),
    district: refs.districtSelectEl.value.trim(),
    neighbourhood: refs.neighbourhoodSelectEl.value.trim(),
    title: refs.titleSearchEl.value.trim(),
  };
}
