import { populateSelect } from "./dom-builder.ts";

export function updateNeighbourhoodOptions(
  selectElement: HTMLSelectElement,
  districtToNeighbourhoods: ReadonlyMap<string, string[]>,
  selectedDistrict: string,
) {
  const previousValue = selectElement.value;

  const neighbourhoods = selectedDistrict
    ? (districtToNeighbourhoods.get(selectedDistrict) ?? [])
    : [...districtToNeighbourhoods.values()]
        .flat()
        .sort((a, b) => a.localeCompare(b));

  const selected = neighbourhoods.includes(previousValue) ? previousValue : "";
  populateSelect(selectElement, neighbourhoods, {
    selected,
    allLabel: "All neighbourhoods",
  });
}
