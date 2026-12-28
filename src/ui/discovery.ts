import type { Pin } from "../core/domain.ts";
import { copyText } from "../map/coordinates.ts";
import { el } from "./dom-builder.ts";
import { control } from "./dom-refs.ts";

export function locationName(key: string) {
  const place = key.replace(/^poi:/, "").replaceAll("_", " ");
  return place.charAt(0).toUpperCase() + place.slice(1);
}

function closest(pins: Pin[], current: Pin) {
  const [lon, lat] = current.coordinates;
  const origin = L.latLng(lat, lon);
  const neighbours: { pin: Pin; distance: number }[] = [];

  for (const pin of pins) {
    if (pin === current) {
      continue;
    }

    const [x, y] = pin.coordinates;
    const distance = origin.distanceTo([y, x]);

    if (neighbours.length === 5 && neighbours[4]!.distance <= distance) {
      continue;
    }

    neighbours.push({ pin, distance });
    neighbours.sort((a, b) => a.distance - b.distance);

    if (neighbours.length > 5) {
      neighbours.pop();
    }
  }

  return neighbours;
}

export function bindDiscovery(visit: (pin: Pin) => void, signal: AbortSignal) {
  const surprise = control("surprise", "button");
  let pins: Pin[] = [];

  surprise.addEventListener(
    "click",
    () => {
      const pin = pins[Math.floor(Math.random() * pins.length)];

      if (pin) {
        visit(pin);
      }
    },
    { signal },
  );

  function actions(key: string) {
    const pin = pins.find((p) => p.key === key);

    if (!pin) {
      return;
    }

    const feedback = el("span", { role: "status" });
    const copy = el("button", { className: "btn-secondary" }, "Copy address");

    copy.onclick = async () => {
      const address = locationName(key);
      const ok = await copyText(address);
      feedback.textContent = ok
        ? "Address copied"
        : `Copy manually: ${address}`;
    };

    const block = el("div", { className: "location-actions" }, [
      copy,
      feedback,
    ]);

    if (pins.length > 1) {
      const nearby = el(
        "details",
        { className: "nearby" },
        el("summary", {}, "Nearby locations"),
      );
      nearby.addEventListener(
        "toggle",
        () => {
          for (const { pin: other, distance } of closest(pins, pin)) {
            const label =
              distance >= 1000
                ? `${(distance / 1000).toFixed(1)} km`
                : `${Math.round(distance)} m`;
            const button = el("button", {}, [
              locationName(other.key),
              el("span", {}, label),
            ]);
            button.onclick = () => visit(other);
            nearby.append(button);
          }
        },
        { once: true },
      );
      block.append(nearby);
    }

    return block;
  }

  function results(next: Pin[]) {
    pins = next;
    surprise.disabled = !pins.length;
  }

  return { actions, results };
}
