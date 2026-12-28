export const Config = Object.freeze({
  ARCHIVE_URL: "data/archive.json",
  ADDRESSES_URL: "data/addresses.geojson",
  LOCATIONS_URL: "data/locations.geojson",
  STREETS_URL: "data/streets.json",
  DISTRICTS_GEOJSON_URL: "data/districts.geojson",
  NEIGHBOURHOODS_GEOJSON_URL: "data/neighbourhoods.geojson",
  GLOSSARY_URL: "data/glossary.json",

  GITHUB_REPO: "norad32/win-archive-map",

  MOBILE_BREAKPOINT: 932,

  OUTLINE_COLOR: "#d81400",

  MAP_INITIAL_CENTER: [47.5001, 8.724] satisfies [number, number],
  MAP_INITIAL_ZOOM: 13,
  MAP_MIN_ZOOM: 11,
  MAP_MAX_ZOOM: 20,
  MAP_MAX_NATIVE_ZOOM: 18,
  MAP_MAX_BOUNDS: [
    [47.28575, 8.44368],
    [47.624215, 8.98613],
  ] satisfies [[number, number], [number, number]],

  PIN_MIN_SIZE: 28,
  PIN_MAX_SIZE: 44,
  PIN_MAX_COUNT: 1000,
  LION_PIN_SIZE: 80,
});
