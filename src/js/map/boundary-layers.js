import { Config } from "./../config.js";

const DISTRICT_STYLE = { color: Config.OUTLINE_COLOR, weight: 5, fill: false };
const NEIGHBOURHOOD_STYLE = {
  color: Config.OUTLINE_COLOR,
  weight: 3,
  fill: false,
};

export function createBoundaryLayers(map) {
  let districtFeatures = [];
  let neighbourhoodFeatures = [];
  let districtToNeighbourhoods = new Map();

  const cache = new WeakMap();
  const visible = new Set();

  function setData(data) {
    ({ districtFeatures, neighbourhoodFeatures, districtToNeighbourhoods } =
      data);
  }

  function getDistrictToNeighbourhoods() {
    return districtToNeighbourhoods;
  }

  function render(selectedDistrict = "", selectedNeighbourhood = "") {
    const { districtsToShow, neighbourhoodsToShow } = selectVisibleFeatures(
      selectedDistrict,
      selectedNeighbourhood,
    );

    const next = new Set([...districtsToShow, ...neighbourhoodsToShow]);

    for (const feature of visible) {
      if (!next.has(feature)) {
        map.removeLayer(cache.get(feature));
        visible.delete(feature);
      }
    }

    for (const feature of next) {
      if (visible.has(feature)) {
        continue;
      }

      if (!cache.has(feature)) {
        const style = feature.properties.neighbourhood
          ? NEIGHBOURHOOD_STYLE
          : DISTRICT_STYLE;
        cache.set(feature, L.geoJSON(feature, { style }));
      }

      cache.get(feature).addTo(map);
      visible.add(feature);
    }
  }

  function selectVisibleFeatures(selectedDistrict, selectedNeighbourhood) {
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

  return { setData, getDistrictToNeighbourhoods, render };
}
