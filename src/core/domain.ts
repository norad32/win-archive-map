import type { FailureCategory } from "./failure.ts";

export type Area = {
  district?: string | null;
  neighbourhood?: string | null;
};

export type Part = Area & { loc: string[]; housenumbers: string[] };

export type Entry = Area & {
  id: string;
  signature: string;
  title?: string | null;
  year?: string | null;
  street?: string | null;
  housenumber?: string | number | null;
  loc: string | string[] | null;
  locationParts?: Part[] | null;
};

export type Criteria = {
  yearFrom?: number;
  yearTo?: number;
  street?: string;
  houseNumberFrom?: string;
  houseNumberTo?: string;
  district?: string;
  neighbourhood?: string;
  title?: string;
};

export type Point = { key: string; coordinates: [number, number] };
export type Group = Point & { entries: Entry[] };
export type Pin = Point & { index: number; count: number };
export type Summary = {
  decades: Map<number, number>;
  counts: Uint32Array;
  matchingRecordCount: number;
  mappedRecordCount: number;
};
export type Catalog = {
  points: Point[];
  total: number;
  lastUpdated: Date | null;
  partial: boolean;
  layerFailure?: FailureCategory;
};

export interface Archive {
  load(): Promise<Catalog>;
  query(criteria: Criteria): Promise<Summary>;
  details(index: number): Promise<Entry[]>;
  dispose(): void;
}
