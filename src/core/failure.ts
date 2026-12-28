export type FailureCategory =
  "network" | "validation" | "worker" | "rendering" | "search";

export class AppFailure extends Error {
  readonly category: FailureCategory;

  constructor(category: FailureCategory) {
    super(category);
    this.category = category;
  }
}

export function categorize(error: unknown, fallback: FailureCategory) {
  return error instanceof AppFailure ? error.category : fallback;
}
