import { Config } from "../core/config.ts";
import type { Pin } from "../core/domain.ts";

declare module "leaflet" {
  interface MarkerOptions {
    entryCount?: number;
  }
}

export function bindMarkerKeys(map: L.Map, signal: AbortSignal) {
  const pane = map.getPanes().markerPane;
  let active: HTMLElement | undefined;

  const observer = new MutationObserver(() => {
    if (!active || !pane.contains(active)) {
      active = pane.querySelector<HTMLElement>(".pin-marker") ?? undefined;
    }

    for (const pin of pane.querySelectorAll<HTMLElement>(".pin-marker")) {
      const index = pin === active ? 0 : -1;

      if (pin.tabIndex !== index) {
        pin.tabIndex = index;
      }
    }
  });
  observer.observe(pane, {
    childList: true,
    subtree: true,
    attributeFilter: ["tabindex"],
  });
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });

  pane.addEventListener(
    "keydown",
    (event) => {
      const target = event.target;

      if (!(target instanceof HTMLElement) || !target.matches(".pin-marker")) {
        return;
      }

      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        target.click();
        return;
      }

      if (!event.key.startsWith("Arrow")) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      const pins = [...pane.querySelectorAll<HTMLElement>(".pin-marker")];
      const step =
        event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
      const next =
        pins[(pins.indexOf(target) + step + pins.length) % pins.length];

      if (next) {
        active = next;
        target.tabIndex = -1;
        next.tabIndex = 0;
        next.focus({ preventScroll: true });
      }
    },
    { signal },
  );
}

export function makeClusterIcon(cluster: {
  getAllChildMarkers(): { options: { entryCount?: number } }[];
}) {
  const children = cluster.getAllChildMarkers();
  const total = children.reduce(
    (sum, marker) => sum + (marker.options.entryCount || 1),
    0,
  );
  const size = sizeForCount(total);
  return L.divIcon({
    className: "pin-marker pin-cluster",
    html: `<svg viewBox="0 0 40 40" aria-label="${children.length} locations, ${total} entries"><title>${total} entries</title><circle cx="20" cy="20" r="18" stroke="white" stroke-width="2.5"/><text x="20" y="25" text-anchor="middle" fill="white" font-size="${children.length >= 100 ? 13 : 16}" font-weight="700">${children.length}</text></svg>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export function createMarkerPool(
  onMarkerClick: (locationGroup: Pin) => void,
  map: L.Map,
) {
  const markers = new Map<string, { marker: L.Marker; locationGroup: Pin }>();
  const icons = new Map<number, L.DivIcon>();
  let selectedMarker: L.Marker | null = null;

  function iconFor(count: number) {
    const size = sizeForCount(count);
    let icon = icons.get(size);

    if (!icon) {
      icon = makePinIcon(count);
      icons.set(size, icon);
    }

    return icon;
  }

  function selectMarker(marker: L.Marker | null) {
    if (selectedMarker === marker) {
      return;
    }

    if (selectedMarker) {
      selectedMarker.setIcon(iconFor(selectedMarker.options.entryCount ?? 1));
      selectedMarker.setZIndexOffset(0);
    }

    if (marker) {
      marker.setIcon(
        makePinIcon(marker.options.entryCount ?? 1, { selected: true }),
      );
      marker.setZIndexOffset(1000);
    }

    selectedMarker = marker;
  }

  function get(locationGroup: Pin) {
    const [lon, lat] = locationGroup.coordinates;
    const count = locationGroup.count;
    const cached = markers.get(locationGroup.key);

    if (cached) {
      cached.locationGroup = locationGroup;
      const existing = cached.marker;

      if (existing.options.entryCount !== count) {
        existing.options.entryCount = count;
        existing.options.title = `${count} entries`;

        if (
          existing !== selectedMarker &&
          existing.options.icon !== iconFor(count)
        ) {
          existing.setIcon(iconFor(count));
        }

        const element = existing.getElement?.();

        if (element) {
          element.title = existing.options.title;
        }
      }

      return existing;
    }

    const marker = L.marker([lat, lon], {
      icon: iconFor(count),
      entryCount: count,
      title: `${count} entries`,
      zIndexOffset: 0,
    });
    const item = { marker, locationGroup };
    markers.set(locationGroup.key, item);

    marker.on("click", () => {
      selectMarker(marker);
      onMarkerClick(item.locationGroup);

      if (map) {
        const targetZoom = Math.min(
          Math.max(map.getZoom() + 2, 15),
          Config.MAP_MAX_ZOOM,
        );

        if (
          targetZoom === map.getZoom() &&
          map.getCenter().equals([lat, lon])
        ) {
          return;
        }

        map.flyTo([lat, lon], targetZoom, {
          animate: true,
          duration: 0.5,
        });
      }
    });

    return marker;
  }

  return {
    get,
    select: (key: string | null) =>
      selectMarker(key ? (markers.get(key)?.marker ?? null) : null),
  };
}

function sizeForCount(count: number) {
  const clamped = Math.min(Math.max(count, 1), Config.PIN_MAX_COUNT);
  const ratio = Math.log10(clamped) / Math.log10(Config.PIN_MAX_COUNT);
  return Math.round(
    Config.PIN_MIN_SIZE + (Config.PIN_MAX_SIZE - Config.PIN_MIN_SIZE) * ratio,
  );
}

const PIN_HEAD =
  '<path class="pin-head" d="M32 59C28 52 10 41 10 29a22 22 0 1 1 44 0c0 12-18 23-22 30Z" stroke="white" stroke-width="3"/>';
const PIN_HOLE = '<circle class="pin-hole" cx="32" cy="30" r="9"/>';
const GEOLEO =
  '<path class="pin-lion" d="M51 30 L46 33.8 L48.5 39.5 L42.3 40.3 L41.5 46.5 L35.8 44 L32 49 L28.3 44 L22.5 46.5 L21.8 40.3 L15.6 39.5 L18 33.8 L13 30 L18 26.3 L15.6 20.5 L21.8 19.8 L22.5 13.6 L28.3 16 L32 11 L35.8 16 L41.5 13.6 L42.3 19.8 L48.5 20.5 L46 26.3 Z"/>' +
  '<circle class="pin-lion" cx="32" cy="30" r="11"/>' +
  '<circle class="pin-eye" cx="27.5" cy="26.5" r="1.6"/>' +
  '<circle class="pin-eye" cx="36.5" cy="26.5" r="1.6"/>' +
  '<path class="pin-eye" d="M29.3 31.3 L34.7 31.3 L32 34.6 Z"/>' +
  '<path class="pin-whiskers" d="M32 34.6 V36.6 M32 36.6 Q29.5 39.2 26.8 37.4 M32 36.6 Q34.5 39.2 37.2 37.4"/>';

export function makePinIcon(count: number, { selected = false } = {}) {
  const size = selected ? Config.LION_PIN_SIZE : sizeForCount(count);
  const body = selected ? PIN_HEAD + GEOLEO : PIN_HEAD + PIN_HOLE;

  return L.divIcon({
    className: selected ? "pin-marker pin-marker--selected" : "pin-marker",
    html: `<svg viewBox="0 0 64 64">${body}</svg>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, Math.round(size * (59 / 64))],
  });
}
