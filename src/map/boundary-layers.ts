import { Config } from "../core/config.ts";
import type { BoundaryData } from "../core/boundary.ts";
import type { Boundary } from "../core/validation.ts";

const DISTRICT_STYLE = {
  className: "district-outline",
  color: Config.OUTLINE_COLOR,
  weight: 2,
  opacity: 0.55,
  interactive: false,
  fill: false,
};
const NEIGHBOURHOOD_STYLE = {
  className: "neighbourhood-outline",
  color: Config.OUTLINE_COLOR,
  weight: 1,
  opacity: 0.32,
  interactive: false,
  dashArray: "5 4",
  fill: false,
};

type Outline = { layer: L.GeoJSON; bounds: L.LatLngBounds };

export function createBoundaryLayers(map: L.Map) {
  let districtFeatures: Boundary[] = [];
  let neighbourhoodFeatures: Boundary[] = [];
  let districtToNeighbourhoods = new Map<string, string[]>();

  const cache = new WeakMap<Boundary, Outline>();
  const visible = new Set<Outline>();
  const hidden = new Set<Outline>();
  let candidates: Outline[] = [];

  function setData(data: BoundaryData) {
    ({ districtFeatures, neighbourhoodFeatures, districtToNeighbourhoods } =
      data);
  }

  function getDistrictToNeighbourhoods() {
    return districtToNeighbourhoods;
  }

  function render(selectedDistrict = "", selectedNeighbourhood = "") {
    const container = map.getContainer();
    container.classList.toggle("district-selected", !!selectedDistrict);
    container.classList.toggle(
      "neighbourhood-selected",
      !!selectedNeighbourhood,
    );
    const { districtsToShow, neighbourhoodsToShow } = selectVisibleFeatures(
      selectedDistrict,
      selectedNeighbourhood,
    );

    candidates = [...districtsToShow, ...neighbourhoodsToShow].map(
      (feature) => {
        let outline = cache.get(feature);

        if (!outline) {
          const style = feature.properties.neighbourhood
            ? NEIGHBOURHOOD_STYLE
            : DISTRICT_STYLE;
          const layer = L.geoJSON(feature, { style });
          outline = { layer, bounds: layer.getBounds() };
          cache.set(feature, outline);
        }

        return outline;
      },
    );

    updateViewport();
  }

  function updateViewport() {
    const viewport = map.getBounds().pad(0.15);
    const next = new Set(
      candidates.filter(({ bounds }) => viewport.intersects(bounds)),
    );

    for (const feature of visible) {
      if (!viewport.intersects(feature.bounds)) {
        map.removeLayer(feature.layer);
        visible.delete(feature);
      } else if (!next.has(feature)) {
        setHidden(feature, true);
        visible.delete(feature);
        hidden.add(feature);
      }
    }

    for (const feature of next) {
      if (visible.has(feature)) {
        continue;
      }

      if (hidden.delete(feature)) {
        setHidden(feature, false);
      } else {
        feature.layer.addTo(map);
      }

      visible.add(feature);
    }
  }

  function setHidden(feature: Outline, hide: boolean) {
    feature.layer.eachLayer((layer) => {
      if (layer instanceof L.Path) {
        layer.getElement()?.classList.toggle("boundary-hidden", hide);
      }
    });
  }

  function discardHidden() {
    for (const feature of hidden) {
      map.removeLayer(feature.layer);
    }

    hidden.clear();
  }

  function selectVisibleFeatures(
    selectedDistrict: string,
    selectedNeighbourhood: string,
  ) {
    if (selectedNeighbourhood) {
      const neighbourhoodsToShow = neighbourhoodFeatures.filter(
        (f) => f.properties.neighbourhood === selectedNeighbourhood,
      );
      const parentDistrict = neighbourhoodsToShow[0]?.properties.district;
      const districtsToShow = parentDistrict
        ? districtFeatures.filter(
            (f) => f.properties.district === parentDistrict,
          )
        : [];

      return { districtsToShow, neighbourhoodsToShow };
    }

    if (selectedDistrict) {
      return {
        districtsToShow: districtFeatures.filter(
          (f) => f.properties.district === selectedDistrict,
        ),
        neighbourhoodsToShow: neighbourhoodFeatures.filter(
          (f) => f.properties.district === selectedDistrict,
        ),
      };
    }

    return {
      districtsToShow: districtFeatures,
      neighbourhoodsToShow: neighbourhoodFeatures,
    };
  }

  map.on("movestart", discardHidden);
  map.on("zoomend moveend", updateViewport);
  return { setData, getDistrictToNeighbourhoods, render };
}
