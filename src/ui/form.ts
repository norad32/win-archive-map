import type { Criteria } from "../core/domain.ts";

type Field = { value: string };

interface FilterForm {
  yearFromEl: Field;
  yearToEl: Field;
  streetInputEl: Field;
  streetFromEl: Field;
  streetToEl: Field;
  districtSelectEl: Field;
  neighbourhoodSelectEl: Field;
  titleSearchEl: Field;
}

function year(raw: string, fallback: number) {
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export function readFilterFormValues(refs: FilterForm): Criteria {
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
