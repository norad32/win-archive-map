import { getRequiredElement } from "../ui/dom-refs.ts";

export function mapPadding(map: L.Map) {
  const area = map.getContainer().getBoundingClientRect();
  const zoom = map.getContainer().querySelector(".leaflet-control-zoom");
  const timeline =
    getRequiredElement("layerSelectorPanel").getBoundingClientRect();
  const top = (zoom?.getBoundingClientRect().bottom ?? area.top) - area.top;
  const limit = area.height / 3;

  return {
    top: Math.min(limit, top + 8),
    bottom: Math.min(limit, area.bottom - timeline.top + 8),
  };
}
