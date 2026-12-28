import { Config } from "./config.ts";
import { AppFailure } from "./failure.ts";
import { requestJson } from "./request.ts";
import { object, strings } from "../core/validation.ts";

export type StreetsData = {
  districts: Map<string, string[]>;
  neighbourhoods: Map<string, string[]>;
};

function lists(value: unknown) {
  if (!object(value)) {
    throw new AppFailure("validation");
  }

  const result = new Map<string, string[]>();

  for (const [area, streets] of Object.entries(value)) {
    if (!strings(streets)) {
      throw new AppFailure("validation");
    }

    result.set(area, streets);
  }

  return result;
}

export async function loadStreets(signal?: AbortSignal): Promise<StreetsData> {
  const { data } = await requestJson(Config.STREETS_URL, signal);

  if (!object(data)) {
    throw new AppFailure("validation");
  }

  return {
    districts: lists(data.districts),
    neighbourhoods: lists(data.neighbourhoods),
  };
}
