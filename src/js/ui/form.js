function year(raw, fallback) {
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export function readFilterFormValues(refs) {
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
