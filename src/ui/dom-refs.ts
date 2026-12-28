export function getRequiredElement(id: string) {
  const el = document.getElementById(id);

  if (!el) {
    throw new Error(`Required element #${id} not found in the DOM.`);
  }

  return el;
}

export function control<K extends keyof HTMLElementTagNameMap>(
  id: string,
  tag: K,
) {
  const element = getRequiredElement(id);

  if (!hasTag(element, tag)) {
    throw new Error(`Expected ${tag} for #${id}`);
  }

  return element;
}

function hasTag<K extends keyof HTMLElementTagNameMap>(
  element: HTMLElement,
  tag: K,
): element is HTMLElementTagNameMap[K] {
  return element.localName === tag;
}

export function initDomRefs() {
  return {
    detailsEl: getRequiredElement("details"),
    statsEl: getRequiredElement("stats"),
    titleSearchEl: control("titleSearch", "input"),
    yearFromEl: control("yearFrom", "input"),
    yearToEl: control("yearTo", "input"),
    streetInputEl: control("streetInput", "input"),
    streetFromEl: control("streetFrom", "input"),
    streetToEl: control("streetTo", "input"),
    districtSelectEl: control("districtSelect", "select"),
    neighbourhoodSelectEl: control("neighbourhoodSelect", "select"),
    streetOptionsEl: control("streetOptions", "datalist"),
    lastUpdatedEl: document.getElementById("lastUpdated"),
    sidebarToggleEl: document.getElementById("sidebarToggle"),
    sidebarEl: document.getElementById("sidebar"),
    fitResultsBtnEl: document.getElementById("fitResultsBtn"),
    clearFiltersBtnEl: document.getElementById("clearFiltersBtn"),
  };
}
